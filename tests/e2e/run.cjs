// End-to-end check in a real browser, with a scripted stand-in for the AI provider, so it
// needs no key and costs nothing. It proves the plumbing, not the model's wording:
//   A  an assistant on Campus asks Bazaar and Bus Stand (after consent cards)
//   B  a claim started from Campus opens Bazaar's own window; the contact is shown ONLY there
//   C  "this is mine" on the own site opens the claim form on the page
// Needs Playwright:  npm i -D playwright && npx playwright install chromium
// Run:  npm run test:e2e   (builds dist/ first)
const { chromium } = require("playwright");
const { spawn } = require("node:child_process");
const assert = require("node:assert/strict");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..", "..");
const SERVER = path.join(ROOT, "vendor", "agentify-website", "scripts", "serve_site.mjs");
const SITES = [["campus", 8080], ["market", 8081], ["busstand", 8083]];
const SECRETS = ["Kareem Tea Stall", "0300-0000011", "orange cat"];
const sse = (parts) => parts.map((p) => `data: ${JSON.stringify(p)}\n\n`).join("") + "data: [DONE]\n\n";

function reply(body) {
  const msgs = body.messages;
  const sys = String(msgs[0].content || "");
  const last = msgs[msgs.length - 1];
  const userMsg = [...msgs].reverse().find((m) => m.role === "user");
  const text = typeof userMsg?.content === "string" ? userMsg.content : JSON.stringify(userMsg?.content);
  const names = (body.tools || []).map((t) => t.function.name);
  const call = (i, name, args) => ({ index: i, id: `call_${i}_${Math.random().toString(36).slice(2)}`, type: "function", function: { name, arguments: JSON.stringify(args) } });
  if (last.role === "tool") {
    const from = msgs.map((m) => m.role).lastIndexOf("assistant");
    const results = msgs.slice(from).filter((m) => m.role === "tool").map((m) => String(m.content).slice(0, 4000));
    return { content: `Here is what I found: ${results.join(" | ")}` };
  }
  if (/^PEER:/.test(text)) {
    const m = text.match(/start claim for item (\w+)/);
    return { tool_calls: [m ? call(0, "website_claim_item", { id: m[1] }) : call(0, "website_search_items", { text: "wallet" })] };
  }
  if (/lost a black leather wallet/.test(text)) {
    const partners = names.filter((n) => /_lostfound$/.test(n));
    return { tool_calls: [call(0, "website_search_items", { text: "black wallet" }), ...partners.map((n, i) => call(i + 1, n, { request: "PEER: black wallet, any found?" }))] };
  }
  if (/claim m1/.test(text)) return { tool_calls: [call(0, "market_lostfound", { request: "PEER: start claim for item m1" })] };
  if (/grey backpack is mine/.test(text)) return { tool_calls: [call(0, "website_open_claim_form", { id: "c1" })] };
  return { content: "ok" };
}

async function newPage(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await ctx.addInitScript(() => {
    const now = new Date().toISOString();
    localStorage.setItem("nsweb-byok-profiles-v1", JSON.stringify({ version: 1, selectedId: "p1", updatedAt: now, profiles: [{ id: "p1", name: "mock", key: "test-key", model: "mock-model", router: "http://mock-llm.test/v1", updatedAt: now }] }));
  });
  await ctx.route("http://mock-llm.test/**", async (route) => {
    const req = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST,OPTIONS" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    let body = null;
    try { body = req.postDataJSON(); } catch { /* not JSON */ }
    if (!body || !body.messages) return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: '{"data":[]}' });
    const r = reply(body);
    const delta = {};
    if (r.content) delta.content = r.content;
    if (r.tool_calls) delta.tool_calls = r.tool_calls;
    return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: sse([{ model: "mock-model", choices: [{ index: 0, delta, finish_reason: null }] }, { model: "mock-model", choices: [{ index: 0, delta: {}, finish_reason: r.tool_calls ? "tool_calls" : "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }]) });
  });
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.goto("http://127.0.0.1:8080/");
  await page.waitForFunction(() => /connected/i.test(document.querySelector("#assistant-status")?.textContent || ""), null, { timeout: 15000 });
  page.send = async (t) => { await page.fill("#ns-input", t); await page.press("#ns-input", "Enter"); };
  return page;
}

const chat = (page) => page.locator("#ns-msgs").innerText();
const noSecrets = (text) => { for (const s of SECRETS) assert.ok(!text.toLowerCase().includes(s.toLowerCase()), `chat leaked: ${s}`); };

async function scenarioA(browser) {
  const page = await newPage(browser);
  await page.send("I lost a black leather wallet. Has anyone found one on campus or nearby?");
  for (let i = 0; i < 2; i++) {
    await page.waitForSelector(".ns-consent-actions", { timeout: 20000 });
    const card = await page.locator(".ns-consent").last().innerText();
    assert.match(card, /Contact (Bazaar|Bus Stand) Lost & Found on your behalf\?/);
    assert.match(card, /PEER: black wallet/);
    await page.locator(".ns-consent-actions button", { hasText: /^Allow$/ }).first().click();
    await page.waitForTimeout(2500);
  }
  await page.waitForFunction(() => /Here is what I found/.test(document.querySelector("#ns-msgs")?.innerText || ""), null, { timeout: 20000 });
  const text = await chat(page);
  assert.match(text, /Black leather wallet/, "Bazaar's wallet reached the chat");
  assert.match(text, /Brown wallet/, "Bus Stand's wallet reached the chat");
  noSecrets(text);
  assert.deepEqual(page.errors, []);
  await page.context().close();
}

async function scenarioB(browser) {
  const page = await newPage(browser);
  await page.send("The black leather wallet is mine, claim m1.");
  await page.waitForSelector(".ns-consent-actions", { timeout: 20000 });
  await page.locator(".ns-consent-actions button", { hasText: /^Allow$/ }).first().click();
  const open = page.getByRole("button", { name: /Open Bazaar Lost & Found/ });
  await open.waitFor({ timeout: 20000 });
  const [popup] = await Promise.all([page.waitForEvent("popup", { timeout: 15000 }), open.click()]);
  await popup.waitForSelector("#answer", { timeout: 15000 });
  assert.match(await popup.innerText("body"), /Which picture is behind the ID window\?/);
  await popup.fill("#answer", "blue dog");
  await popup.press("#answer", "Enter");
  await popup.waitForFunction(() => /does not match/.test(document.body.innerText));
  await popup.fill("#answer", "Orange Cat");
  await popup.press("#answer", "Enter");
  await popup.waitForSelector(".contact", { timeout: 10000 });
  assert.match(await popup.textContent(".contact"), /Kareem Tea Stall/);
  await popup.getByRole("button", { name: /Close/ }).click();
  await page.waitForFunction(() => /CLAIM-M1/.test(document.querySelector("#ns-msgs")?.innerText || ""), null, { timeout: 20000 });
  noSecrets(await chat(page));
  assert.deepEqual(page.errors, []);
  await page.context().close();
}

async function scenarioC(browser) {
  const page = await newPage(browser);
  await page.send("I think the grey backpack is mine (c1).");
  await page.waitForSelector('[data-id="c1"] input', { timeout: 20000 });
  assert.equal(await page.locator('[data-id="c1"].flash').count(), 1);
  assert.match(await page.locator('[data-id="c1"] label').innerText(), /Which book is inside/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
}

(async () => {
  const servers = SITES.map(([s, p]) => spawn(process.execPath, [SERVER, path.join(ROOT, "dist", s), "--port", String(p)], { stdio: "ignore" }));
  await new Promise((r) => setTimeout(r, 1500));
  const browser = await chromium.launch();
  let failed = 0;
  for (const [name, fn] of [["A: asks the other sites after consent", scenarioA], ["B: claim opens the owner's own window, contact never reaches the chat", scenarioB], ["C: claim form opens on the page", scenarioC]]) {
    try { await fn(browser); console.log("PASS", name); } catch (e) { failed++; console.log("FAIL", name, "\n", e.message); }
  }
  await browser.close();
  servers.forEach((s) => s.kill());
  process.exit(failed ? 1 : 0);
})();
