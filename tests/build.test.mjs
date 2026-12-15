// Checks the built sites in dist/ (run `npm run build:local` first, or just `npm test`).
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { AgentNetwork, validateNetwork } from "../vendor/agentify-website/runtime/kernel.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITES = ["campus", "market", "busstand"];
const json = async (f) => JSON.parse(await readFile(f, "utf8"));

async function files(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    out.push(...(e.isDirectory() ? await files(p) : [p]));
  }
  return out;
}

for (const id of SITES) {
  const cfg = await json(path.join(ROOT, "sites", `${id}.json`));
  const dir = path.join(ROOT, "dist", id);

  test(`${id}: network validates and matches the manifest`, async () => {
    const network = await json(path.join(dir, `${cfg.network}.network.json`));
    const manifest = await json(path.join(dir, "agent-manifest.json"));
    assert.deepEqual(validateNetwork(new AgentNetwork(network, cfg.network)).errors || [], []);
    assert.equal(manifest.networks[0].name, cfg.network);
    assert.equal(manifest.networks[0].front_man, cfg.frontMan);
    assert.deepEqual(manifest.networks[0].sample_queries, network.metadata.sample_queries);
    assert.equal(manifest.peer_policy.mode, "closed");
    assert.equal(manifest.allowed_peers.length, 2);
    assert.equal(manifest.deployment.mode, "static");
    assert.ok(manifest.actions.bridge.endsWith("action-bridge.html"));
  });

  test(`${id}: every agent tool is registered by the page or the bridge`, async () => {
    const manifest = await json(path.join(dir, "agent-manifest.json"));
    const page = await readFile(path.join(dir, "site-actions.js"), "utf8");
    const bridge = (await readFile(path.join(dir, "bridge", "bridge-actions.js"), "utf8")) + (await readFile(path.join(dir, "bridge", "claim-window.js"), "utf8"));
    for (const name of manifest.actions.agentTools) {
      assert.ok(page.includes(`name: "${name}"`) || bridge.includes(`name: "${name}"`), `${name} is not registered anywhere`);
    }
    assert.ok(!/name: "claim_item"/.test(page), "the claim is made only in the bridge window, never by the page's agent");
  });

  test(`${id}: no proof answer or contact is published in plain text`, async () => {
    const secrets = cfg.items.flatMap((i) => [i.proofAnswer, i.contact]);
    for (const file of await files(dir)) {
      // Only the files that carry data: code files legitimately contain short words like "47".
      if (!/(data\.js|index\.html|\.json|\.hocon)$/.test(file) || file.includes(`${path.sep}runtime${path.sep}`)) {
        continue;
      }
      const text = (await readFile(file, "utf8")).toLowerCase();
      for (const secret of secrets) {
        const word = new RegExp(`(^|[^a-z0-9])${secret.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`);
        assert.ok(!word.test(text), `${path.relative(ROOT, file)} contains "${secret}"`);
      }
    }
  });

  test(`${id}: the shared claim write is limited to the sibling sites`, async () => {
    const data = await readFile(path.join(dir, "js", "data.js"), "utf8");
    const bridge = await readFile(path.join(dir, "bridge", "claim-window.js"), "utf8");
    assert.ok(!/callerOrigins: \[\s*"\*"/.test(bridge));
    assert.ok(bridge.includes("SITE.peers.map"));
    assert.equal((data.match(/"origin":/g) || []).length, 2);
  });
}

for (const id of SITES) {
  test(`${id}: demo data is complete and each proof answer stays out of the public text`, async () => {
    const cfg = await json(path.join(ROOT, "sites", `${id}.json`));
    const ids = cfg.items.map((i) => i.id);
    assert.equal(new Set(ids).size, ids.length, "item ids are unique");
    assert.ok(cfg.items.length >= 10, "enough items for a judge to explore");
    const cats = new Set(cfg.items.map((i) => i.category));
    assert.ok(cats.size >= 4, "several categories");
    for (const i of cfg.items) {
      const pub = `${i.title} ${i.description} ${i.place} ${i.proofQuestion}`.toLowerCase();
      assert.ok(!pub.includes(i.proofAnswer.toLowerCase()), `${i.id}: the answer is in the public text`);
      assert.ok(i.proofAnswer.length >= 2 && i.contact.includes("demo"), `${i.id}: demo answer and demo contact`);
    }
  });
}
