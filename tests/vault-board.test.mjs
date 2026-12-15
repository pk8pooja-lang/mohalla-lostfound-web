// Rules of the vault and the board. Run: npm test
import assert from "node:assert/strict";
import test from "node:test";
import { normalize, open, seal } from "../shared/js/vault.js";
import { Board, CATEGORIES, MAX_WRONG } from "../shared/js/board.js";

const SECRET_CONTACT = "Tea stall, 0300-1111111";
const site = async () => ({
  id: "t", name: "Test board", items: [
    { id: "t1", title: "Black wallet", category: "Wallet or money", place: "Gate", daysAgo: 1, description: "Black leather wallet.", proofQuestion: "Which picture is inside?", vault: await seal("Orange cat", SECRET_CONTACT) },
    { id: "t2", title: "House keys", category: "Keys", place: "Library", daysAgo: 3, description: "Two keys on a ring.", proofQuestion: "What is the tag number?", vault: await seal("47", "Library desk, 0300-2222222") },
  ],
});
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const fixed = () => "2026-12-11";

test("normalize ignores case, spaces and punctuation", () => {
  assert.equal(normalize("  Orange   CAT! "), "orange cat");
  assert.equal(normalize(null), "");
});

test("the vault opens only with the right answer", async () => {
  const vault = await seal("Orange cat", SECRET_CONTACT);
  assert.equal(await open("orange   cat.", vault), SECRET_CONTACT);
  assert.equal(await open("black dog", vault), null);
  assert.equal(await open("", vault), null);
  assert.ok(!JSON.stringify(vault).includes("0300"), "the sealed object holds no plain contact");
  await assert.rejects(() => seal("  !! ", "x"));
});

test("public views never carry the vault, the answer or the contact", async () => {
  const board = new Board(await site(), memory(), fixed);
  const text = JSON.stringify(board.search({}));
  for (const secret of ["vault", "ct", "salt", "orange", SECRET_CONTACT, "0300"]) {
    assert.ok(!text.toLowerCase().includes(secret.toLowerCase()) || secret === "ct" || secret === "salt", `leaked ${secret}`);
  }
  assert.ok(text.includes("Which picture is inside?"), "the proof QUESTION is public");
});

test("search ranks by matching words and filters by category", async () => {
  const board = new Board(await site(), memory(), fixed);
  assert.deepEqual(board.search({ text: "lost black wallet" }).map((i) => i.id), ["t1"]);
  assert.equal(board.search({ text: "keys" })[0].id, "t2");
  assert.equal(board.search({ text: "spaceship" }).length, 0);
  assert.equal(board.search({ category: "Keys" }).length, 1);
  assert.equal(board.search({}).length, 2);
  assert.equal(board.search({ text: "a the my" }).length, 2, "stop words alone match everything");
  assert.equal(board.search({}).find((i) => i.id === "t1").foundOn, "2026-12-10");
});

test("a claim reveals the contact only for the right answer, and locks after too many wrong ones", async () => {
  const board = new Board(await site(), memory(), fixed);
  const bad = await board.claim("t1", "grey dog");
  assert.equal(bad.ok, false);
  assert.ok(!JSON.stringify(bad).includes("0300"));
  assert.equal((await board.claim("t1", "")).ok, false);
  const good = await board.claim("t1", " ORANGE cat ");
  assert.equal(good.ok, true);
  assert.equal(good.contact, SECRET_CONTACT);
  assert.equal((await board.claim("nope", "x")).ok, false);
  const locked = new Board(await site(), memory(), fixed);
  for (let i = 0; i < MAX_WRONG; i++) {
    await locked.claim("t2", `wrong ${i}`);
  }
  const after = await locked.claim("t2", "47");
  assert.equal(after.ok, false, "even the right answer is refused after the lock");
  assert.match(after.reason, /Too many/);
});

test("reporting validates, seals, stores and can then be claimed", async () => {
  const store = memory();
  const board = new Board(await site(), store, fixed);
  const fields = { title: "Red scarf", category: "Clothing", place: "Chai stall", description: "Long red woollen scarf.", proofQuestion: "What is stitched on the tag?", proofAnswer: "Lahore Mills", contact: "Chai stall, 0300-3333333" };
  assert.equal((await board.report({ ...fields, title: "x" })).field, "title");
  assert.equal((await board.report({ ...fields, category: "Weapons" })).field, "category");
  assert.equal((await board.report({ ...fields, proofAnswer: "ab" })).field, "proofAnswer");
  assert.equal((await board.report({ ...fields, description: "Scarf from Lahore Mills, red." })).field, "proofAnswer", "secret inside the public description is refused");
  const done = await board.report(fields);
  assert.equal(done.ok, true);
  assert.ok(!JSON.stringify(done).includes("0300") && !JSON.stringify(done).toLowerCase().includes("lahore"));
  assert.ok(!store.getItem("lf:t:reports").includes("0300"), "stored report holds no plain contact");
  assert.equal(board.search({}).length, 3);
  const claimed = await new Board(await site(), store, fixed).claim(done.item.id, "lahore mills");
  assert.equal(claimed.contact, "Chai stall, 0300-3333333");
  assert.ok(CATEGORIES.includes("Clothing"));
});

test("search understands synonyms, Roman Urdu words, plurals and one-letter typos", async () => {
  const board = new Board(await site(), memory(), fixed);
  assert.equal(board.search({ text: "mera batua kho gaya" })[0].id, "t1");
  assert.equal(board.search({ text: "chabi" })[0].id, "t2");
  assert.equal(board.search({ text: "walet" })[0].id, "t1");
  assert.equal(board.search({ text: "key" })[0].id, "t2");
  assert.equal(board.search({ text: "kala wallet" })[0].id, "t1");
  assert.equal(board.search({ text: "show me everything" }).length, 2);
  assert.equal(board.search({ text: "id" }).length, 0, "a short word matches whole words only");
  assert.equal(board.search({ text: "spaceship" }).length, 0);
});
