// The board's rules, with no page and no DOM, so the page, the assistant's actions and the
// bridge frame (which has no page) all run the same code.
import { normalize, open, seal } from "./vault.js";

export const CATEGORIES = ["Wallet or money", "Phone or electronics", "Bag", "Keys", "Documents or ID", "Clothing", "Other"];
export const MAX_WRONG = 5;
const STOP = new Set([
  "a", "an", "the", "my", "i", "is", "it", "in", "of", "on", "at", "to", "and", "or", "lost", "found", "any", "have", "has", "did", "anyone", "somebody", "someone", "please", "me", "was",
  "all", "everything", "anything", "show", "list", "what", "which", "there", "been", "are", "were", "can", "you", "do", "does", "find", "looking", "for", "with", "this", "that", "here", "from", "near", "item", "items", "thing", "things",
  // Roman Urdu / Hindi filler words
  "mera", "meri", "mere", "mujhe", "kya", "hai", "hain", "ka", "ki", "ke", "ko", "koi", "kisi", "kahin", "mila", "mili", "mile", "gaya", "gayi", "gaye", "kho", "sab", "sabhi", "se", "main", "aur", "ya", "par", "pe",
]);

// Words that mean the same thing for this board, so "mobile" finds a phone and "batua" a wallet.
// Roman Urdu spellings are included on purpose: this is made for a neighbourhood in Pakistan.
const GROUPS = [
  ["wallet", "purse", "batua", "billfold", "pocketbook", "card holder", "cardholder"],
  ["bag", "backpack", "bagpack", "rucksack", "satchel", "tote", "jhola", "handbag", "trolley", "suitcase", "luggage", "sleeve"],
  ["phone", "mobile", "cellphone", "smartphone", "iphone", "android", "handset"],
  ["earbuds", "earbud", "earphones", "earphone", "headphones", "headphone", "airpods", "earpods"],
  ["charger", "adapter", "adaptor", "powerbank", "power bank"],
  ["laptop", "notebook computer", "macbook"],
  ["key", "keys", "chabi", "chaabi", "keychain", "keyring"],
  ["umbrella", "chhatri", "chatri", "chaata", "brolly"],
  ["glasses", "spectacles", "specs", "eyeglasses", "sunglasses", "chashma", "eyewear"],
  ["id", "cnic", "identity", "licence", "license", "passport"],
  ["book", "books", "kitab", "notebook", "copy", "diary"],
  ["bottle", "flask", "thermos", "tumbler", "sipper"],
  ["watch", "wristwatch", "ghari", "ghadi"],
  ["hoodie", "jacket", "sweater", "coat", "cardigan", "kurta", "shirt", "clothes", "clothing"],
  ["shawl", "chadar", "dupatta", "scarf", "stole", "muffler"],
  ["cap", "hat", "topi"],
  ["bracelet", "bangle", "kangan", "chain", "necklace", "ring", "jewellery", "jewelry"],
  ["beads", "tasbeeh", "tasbih", "rosary"],
  ["lunch box", "lunchbox", "tiffin", "dabba"],
  ["black", "kala", "kali"], ["blue", "neela", "nila"], ["red", "lal"], ["green", "hara", "hari"],
  ["white", "safed"], ["brown", "bhura", "bhoora"], ["grey", "gray"], ["silver", "chandi"], ["yellow", "peela"],
];

const stem = (w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
const SYNONYMS = new Map();
for (const group of GROUPS) {
  const set = new Set(group.map((w) => stem(normalize(w))));
  for (const w of set) {
    SYNONYMS.set(w, new Set([...(SYNONYMS.get(w) || []), ...set]));
  }
}

/** True when two words differ by at most `max` single-letter edits (typos like "walet"). */
function near(a, b, max) {
  if (Math.abs(a.length - b.length) > max) {
    return false;
  }
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length] <= max;
}

/** Does this query word (or a synonym, or a one-typo spelling) appear in the item's text? */
function wordMatches(word, hay, tokens) {
  const base = stem(word);
  const options = SYNONYMS.get(base) || new Set([base]);
  for (const option of options) {
    // Short words must match whole words, so "id" does not match "wide" and "cap" not "capital".
    if (option.length <= 3 ? tokens.some((t) => t === option || stem(t) === option) : hay.includes(option)) {
      return true;
    }
  }
  if (base.length >= 5) {
    const max = base.length >= 8 ? 2 : 1;
    return [...options].some((option) => option.length >= 5 && tokens.some((t) => t.length >= 4 && near(t, option, max)));
  }
  return false;
}

export class Board {
  /**
   * :param site: The generated SITE object: id, name, place, items (sealed, seeded).
   * :param storage: A localStorage-like object for reports made in this browser, or null.
   * :param clock: A function that returns today's date as YYYY-MM-DD.
   */
  constructor(site, storage = null, clock = Board.today) {
    this.site = site;
    this.storage = storage;
    this.clock = clock;
    this.wrong = new Map();
  }

  static today() {
    return new Date().toISOString().slice(0, 10);
  }

  /** Read the reports this browser made on this site. */
  reports() {
    try {
      return JSON.parse(this.storage?.getItem(`lf:${this.site.id}:reports`) || "[]");
    } catch {
      return [];
    }
  }

  saveReports(list) {
    try {
      this.storage?.setItem(`lf:${this.site.id}:reports`, JSON.stringify(list));
    } catch {
      // Storage can be blocked. The report then lasts until the page closes.
      this.memory = list;
    }
  }

  all() {
    const mine = this.memory || this.reports();
    const listed = this.site.items.map((i) => ({ ...i, foundOn: this.daysBefore(i.daysAgo), source: "listed" }));
    return [...listed, ...mine.map((i) => ({ ...i, source: "reported-here" }))];
  }

  /** The date `days` days before today, so the demo items always look recent. */
  daysBefore(days) {
    const date = new Date(`${this.clock()}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - days);
    return date.toISOString().slice(0, 10);
  }

  /**
   * The public face of an item. It has the proof QUESTION, never the answer, and never the
   * sealed contact. Everything an agent or another site may see is built here.
   */
  static publicView(item, siteName) {
    return {
      id: item.id,
      title: item.title,
      category: item.category,
      place: item.place,
      foundOn: item.foundOn,
      description: item.description,
      proofQuestion: item.proofQuestion,
      listedBy: item.source === "reported-here" ? `${siteName} (reported in this browser)` : siteName,
    };
  }

  find(id) {
    return this.all().find((item) => item.id === id) || null;
  }

  ids() {
    return this.all().map((i) => i.id);
  }

  /**
   * Search the board. Words are matched against title, description, category and place.
   * Synonyms (also in Roman Urdu), plurals and one-letter typos still match.
   *
   * :param query: {text?: string, category?: string}
   * :return: Public views, best match first.
   */
  search(query = {}) {
    const words = normalize(query.text || "").split(" ").filter((w) => w.length > 1 && !STOP.has(w));
    const category = query.category && query.category !== "any" ? query.category : "";
    const scored = [];
    for (const item of this.all()) {
      if (category && item.category !== category) {
        continue;
      }
      const hay = normalize(`${item.title} ${item.description} ${item.category} ${item.place}`);
      const tokens = hay.split(" ");
      const score = words.filter((w) => wordMatches(w, hay, tokens)).length;
      if (words.length && score === 0) {
        continue;
      }
      scored.push({ item, score });
    }
    scored.sort((a, b) => b.score - a.score || (b.item.foundOn > a.item.foundOn ? 1 : -1));
    return scored.map((s) => Board.publicView(s.item, this.site.name));
  }

  /**
   * Check a claim attempt without opening anything. Used by the dialogs before they ask.
   */
  claimProblem(id) {
    const item = this.find(id);
    if (!item) {
      return "There is no such item on this board.";
    }
    if ((this.wrong.get(id) || 0) >= MAX_WRONG) {
      return "Too many wrong answers for this item. Please visit the desk of this place in person.";
    }
    return "";
  }

  /**
   * Try to claim an item with a proof answer typed by the visitor.
   *
   * :return: {ok: true, contact, title} on success, otherwise {ok: false, reason}.
   */
  async claim(id, answer) {
    const problem = this.claimProblem(id);
    if (problem) {
      return { ok: false, reason: problem };
    }
    if (!normalize(answer)) {
      return { ok: false, reason: "Type your answer to the proof question.", field: "answer" };
    }
    const item = this.find(id);
    const contact = await open(answer, item.vault);
    if (contact === null) {
      const used = (this.wrong.get(id) || 0) + 1;
      this.wrong.set(id, used);
      return { ok: false, reason: `That answer does not match. ${MAX_WRONG - used} tries left for this item.`, field: "answer" };
    }
    return { ok: true, contact, title: item.title, id };
  }

  /**
   * Add an item found by this visitor to the board of this browser.
   *
   * :param fields: title, category, place, description, proofQuestion, proofAnswer, contact.
   * :return: {ok: true, item} or {ok: false, reason, field}.
   */
  async report(fields) {
    const text = (v) => String(v ?? "").trim();
    const checks = [
      ["title", 3, 80, "Item name needs 3 to 80 characters."],
      ["place", 2, 80, "Where it was found needs 2 to 80 characters."],
      ["description", 5, 300, "Describe the item in 5 to 300 characters. Do not include the secret detail."],
      ["proofQuestion", 5, 120, "Write a proof question of 5 to 120 characters, such as: What is written inside the cover?"],
      ["contact", 5, 120, "Contact needs 5 to 120 characters. Only the owner will see it."],
    ];
    for (const [field, min, max, reason] of checks) {
      const value = text(fields[field]);
      if (value.length < min || value.length > max) {
        return { ok: false, reason, field };
      }
    }
    if (!CATEGORIES.includes(text(fields.category))) {
      return { ok: false, reason: "Pick a category from the list.", field: "category" };
    }
    if (normalize(fields.proofAnswer).length < 3) {
      return { ok: false, reason: "The proof answer needs at least 3 letters or digits.", field: "proofAnswer" };
    }
    if (normalize(fields.proofAnswer) === normalize(fields.description) || normalize(fields.description).includes(normalize(fields.proofAnswer))) {
      return { ok: false, reason: "The proof answer appears in the public description. Keep the secret detail out of it.", field: "proofAnswer" };
    }
    const item = {
      id: `r-${crypto.randomUUID().slice(0, 8)}`,
      title: text(fields.title),
      category: text(fields.category),
      place: text(fields.place),
      foundOn: this.clock(),
      description: text(fields.description),
      proofQuestion: text(fields.proofQuestion),
      vault: await seal(fields.proofAnswer, text(fields.contact)),
    };
    this.saveReports([...(this.memory || this.reports()), item]);
    return { ok: true, item: Board.publicView({ ...item, source: "reported-here" }, this.site.name) };
  }
}
