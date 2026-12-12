# Third-party code

- `vendor/agentify-website/` is the `agentify-website` skill from
  [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web)
  (licence: see `vendor/AGENTIC-WEB-LICENSE`, Apache 2.0). Its `runtime/` folder is the
  browser runtime, copied into every built site unchanged (`runtime/LICENSE.txt`), together
  with the build script and local server used by `tools/make.mjs`.
- Everything else in this repository (the three sites, the vault, the claim window and the
  build tool) is MIT licensed, see `LICENSE`.
