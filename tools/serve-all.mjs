#!/usr/bin/env node
// Serves the three local sites on ports 8080, 8081 and 8083 (run `npm run build:local` first).
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const server = path.join(ROOT, "vendor", "agentify-website", "scripts", "serve_site.mjs");
for (const [site, port] of [["campus", 8080], ["market", 8081], ["busstand", 8083]]) {
  const child = spawn(process.execPath, [server, path.join(ROOT, "dist", site), "--port", String(port)], { stdio: "inherit" });
  child.on("exit", (code) => console.log(`${site} server stopped (${code})`));
}
console.log("Open http://127.0.0.1:8080/  (Campus), :8081 (Bazaar), :8083 (Bus Stand). Ctrl+C stops all.");
