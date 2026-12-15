// The page: the board, the search box, the claim form and the report form.
// The assistant's actions call the same methods as these buttons (see site-actions.js).
import { Board, CATEGORIES } from "./js/board.js";
import { SITE } from "./js/data.js";

/**
 * Holds the one page object. site-actions.js imports App and reads App.page.
 */
export class App {
  static page = null;
}

const ICONS = {
  "Wallet or money": "👛", "Phone or electronics": "📱", Bag: "🎒", Keys: "🔑",
  "Documents or ID": "🪪", Clothing: "🧥", Other: "📦",
};

/** "today", "yesterday" or "3 days ago", from two YYYY-MM-DD dates. */
function ago(date, today) {
  const days = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${date}T12:00:00Z`)) / 86400000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

class LostFoundPage {
  /**
   * :param doc: The document to draw into.
   * :param storage: localStorage, or null when the browser blocks it.
   */
  constructor(doc, storage) {
    this.doc = doc;
    this.board = new Board(SITE, storage);
    this.open = new Set();
  }

  $(id) {
    return this.doc.getElementById(id);
  }

  start() {
    const category = this.$("search-category");
    const reportCategory = this.$("r-category");
    for (const name of CATEGORIES) {
      category.append(new Option(name, name));
      reportCategory.append(new Option(name, name));
    }
    this.$("search-form").addEventListener("submit", (event) => event.preventDefault());
    this.$("search-text").addEventListener("input", () => this.render());
    category.addEventListener("change", () => this.render());
    this.$("report-form").addEventListener("submit", (event) => this.submitReport(event));
    this.$("empty-report").addEventListener("click", () => this.openReport({}));
    this.$("stat-items").textContent = `${this.board.all().length} items on this board`;
    this.render();
  }

  // ---- reads shared with the assistant ----

  /**
   * What the assistant may know: this site, today's date, and the matching public items.
   * It never includes proof answers or sealed contacts.
   */
  getState(query = {}) {
    const items = this.board.search(query);
    const note = items.length
      ? undefined
      : "Nothing on this board matches. Say so plainly. Offer to ask the other sites, and if the visitor found something themselves, offer to open the report form.";
    return {
      note,
      site: { name: SITE.name, place: SITE.place, url: SITE.url },
      today: this.board.clock(),
      categories: CATEGORIES,
      matches: items.length,
      items,
      otherSites: SITE.peers.map((peer) => ({ name: peer.name, url: peer.url })),
    };
  }

  // ---- operations the buttons and the assistant share ----

  /**
   * Open the claim form of one item, where the visitor types the proof answer. The
   * assistant calls this, but it never receives the answer.
   */
  openClaim(id) {
    const problem = this.board.claimProblem(id);
    if (problem) {
      return { ok: false, reason: problem };
    }
    this.$("search-text").value = "";
    this.$("search-category").value = "any";
    this.open.add(id);
    this.render();
    const card = this.doc.querySelector(`[data-id="${CSS.escape(id)}"]`);
    card?.classList.add("flash");
    card?.scrollIntoView({ block: "center", behavior: "smooth" });
    return {
      ok: true,
      item: Board.publicView(this.board.find(id), SITE.name),
      note: "The claim form is open on the page. The visitor types the answer to the proof question there, not in the chat.",
    };
  }

  /**
   * Fill in the public part of the report form. The secret answer and the contact stay
   * empty: the finder types those on the page.
   */
  openReport(fields) {
    if (!CATEGORIES.includes(fields.category || CATEGORIES[0])) {
      return { ok: false, reason: "Unknown category.", field: "category" };
    }
    const map = { title: "r-title", place: "r-place", description: "r-description", proofQuestion: "r-question" };
    for (const [key, id] of Object.entries(map)) {
      if (typeof fields[key] === "string") {
        this.$(id).value = fields[key].slice(0, 300);
      }
    }
    this.$("r-category").value = fields.category || CATEGORIES[0];
    const details = this.$("report-details");
    details.open = true;
    details.scrollIntoView({ block: "start", behavior: "smooth" });
    return { ok: true, note: "The report form is open and filled in with the public details. The finder types the secret answer and their contact on the page." };
  }

  // ---- drawing ----

  render() {
    const found = this.board.search({ text: this.$("search-text").value, category: this.$("search-category").value });
    const list = this.$("items");
    list.replaceChildren(...found.map((item) => this.card(item)));
    this.$("count").textContent = `${found.length} item${found.length === 1 ? "" : "s"} shown`;
    this.$("empty").hidden = found.length > 0;
    this.drawChips();
  }

  /** Quick filters with counts. They set the same category box the assistant's search uses. */
  drawChips() {
    const select = this.$("search-category");
    const text = this.$("search-text").value;
    const all = this.board.search({ text });
    const buttons = [["any", "All", all.length]];
    for (const name of CATEGORIES) {
      const n = all.filter((i) => i.category === name).length;
      if (n > 0) {
        buttons.push([name, name, n]);
      }
    }
    this.$("chips").replaceChildren(
      ...buttons.map(([value, label, n]) => {
        const button = this.el("button", `${ICONS[value] ? ICONS[value] + " " : ""}${label} · ${n}`, "filter");
        button.type = "button";
        button.setAttribute("aria-pressed", String(select.value === value));
        button.addEventListener("click", () => {
          select.value = value;
          this.render();
        });
        return button;
      }),
    );
  }

  el(tag, text = "", className = "") {
    const node = this.doc.createElement(tag);
    node.textContent = text;
    if (className) {
      node.className = className;
    }
    return node;
  }

  card(item) {
    const card = this.el("article", "", "item");
    card.dataset.id = item.id;
    const chips = this.el("div", "", "chips");
    chips.append(this.el("span", item.category, "chip"), this.el("span", `Found ${ago(item.foundOn, this.board.clock())}`, "chip plain"));
    const head = this.el("div", "", "item-head");
    head.append(this.el("span", ICONS[item.category] || ICONS.Other, "icon"), this.el("h3", item.title));
    head.firstChild.setAttribute("aria-hidden", "true");
    card.append(
      head,
      chips,
      this.el("p", `${item.place}. ${item.description}`),
      this.el("span", `ID ${item.id} · ${item.listedBy}`, "id"),
    );
    if (this.open.has(item.id)) {
      card.append(this.claimForm(item));
    } else {
      const button = this.el("button", "This is mine", "claim-btn");
      button.type = "button";
      button.addEventListener("click", () => {
        this.open.add(item.id);
        this.render();
        this.doc.querySelector(`[data-id="${CSS.escape(item.id)}"] input`)?.focus();
      });
      card.append(button);
    }
    return card;
  }

  claimForm(item) {
    const form = this.el("form", "", "claim-form");
    form.noValidate = true;
    const label = this.el("label", item.proofQuestion);
    label.htmlFor = `a-${item.id}`;
    const input = this.doc.createElement("input");
    input.id = `a-${item.id}`;
    input.autocomplete = "off";
    input.maxLength = 80;
    const message = this.el("p", "", "msg");
    message.setAttribute("role", "status");
    const submit = this.el("button", "Check my answer", "btn");
    submit.type = "submit";
    form.append(label, input, message, submit);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const done = await this.board.claim(item.id, input.value);
      if (done.ok) {
        form.replaceChildren(this.el("p", "Correct. The finder left this contact for you:", "msg ok"), this.el("p", done.contact, "contact"));
      } else {
        message.textContent = done.reason;
        input.focus();
      }
    });
    return form;
  }

  async submitReport(event) {
    event.preventDefault();
    const form = this.$("report-form");
    const message = this.$("report-message");
    const data = Object.fromEntries(new FormData(form).entries());
    message.className = "msg";
    message.textContent = "Locking the details…";
    const done = await this.board.report(data);
    if (!done.ok) {
      message.textContent = done.reason;
      this.doc.querySelector(`[name="${done.field}"]`)?.focus();
      return;
    }
    form.reset();
    message.className = "msg ok";
    message.textContent = `Listed as ${done.item.id}. Your answer and contact are sealed: only someone who answers your question can open them. (Demo: this list is saved in this browser only.)`;
    this.render();
  }
}

if (typeof document !== "undefined") {
  let storage = null;
  try {
    storage = window.localStorage;
  } catch {
    storage = null;
  }
  App.page = new LostFoundPage(document, storage);
  App.page.start();
}
