# Mohalla Lost & Found Web

**One question, three websites, and the finder's contact goes only to the real owner.**

Three small lost-and-found sites (a campus, a market and a bus stand). Each is its own
website on its own address, with its own list of found items and its own AI agent. When
you describe what you lost, your assistant searches its own board and, after you approve
each one on a card, asks the other sites' agents. Nothing is central: no shared database
and no server. Every agent runs in your browser, on **your** AI key.

This is an entry for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/).
It follows the MVP profile of the
[Worldwide Agentic Web spec](https://github.com/cognizant-ai-labs/agentic-web).

## Try it live

| Site | Address |
| --- | --- |
| Campus Lost & Found | https://mohalla-lf-campus-pk8.web.app |
| Bazaar Lost & Found | https://mohalla-lf-bazaar-pk8.web.app |
| Bus Stand Lost & Found | https://mohalla-lf-busstand-pk8.web.app |

Open any one, expand **AI model settings**, and add your own key (or choose **Connect with
OpenRouter**). Then try: *"I lost a black leather wallet. Has anyone found one on campus or
nearby?"*, allow the two partner cards, and then: *"The black leather wallet is mine. Please
start the claim for item m1."* A window opens on the Bazaar site. The demo proof answer is
`orange cat`. Every demo item has its own answer: see [DEMO-ANSWERS.md](DEMO-ANSWERS.md) (12 fake items per site).

**Tested with** an OpenRouter free model (NVIDIA Nemotron 3.5 Super VL), from Pakistan, on all
three live sites: search across sites, partner consent cards, and the claim window all work.
Free models are rate limited and sometimes unavailable in a region, so if one fails, pick another
tool-calling model in the settings.

## Why it is built this way

| Problem | What this project does |
| --- | --- |
| A lost wallet is found in a place you never visited | One question reaches every site; each agent answers from its own board only |
| Anyone could claim an item and get the finder's number | The finder seals the contact with a **proof answer** only the owner knows (e.g. what is inside the cover) |
| A chatbot could be talked into revealing a number | **The AI never holds a secret.** The proof answer is typed into the page's own form, or into a window on the *other* site; the contact is shown there and never passes through the chat |
| You cannot tell who said what | Every reply names the site that gave it and links to it |
| A claim should need a human | Claiming opens the owning site's own window, where you type the answer yourself |

## What a visitor sees

1. Open any of the sites and ask: *"I lost a black leather wallet."*
2. The assistant searches its own board and shows a **card** per partner site: "Contact
   Bazaar Lost & Found on your behalf?" with the exact words it would send. You allow or decline.
3. Matches from all sites come back with the site name and link.
4. *"The black leather wallet is mine."* A window opens **on the Bazaar site**. You answer the
   proof question there. If it is right, the finder's contact appears in that window only.
5. Found something? The assistant opens the report form with the public details; you type the
   secret answer and your contact into the form yourself.

## How it maps to the spec

- Each site publishes `agent-manifest.json` and `<name>.network.json` (built from
  `shared/network.template.hocon` with the spec's `build_network.mjs`), plus the unchanged
  `runtime/` that runs the network in the browser. No server-side code.
- **Site actions** (`site-actions.js`): `search_items` (read), `open_claim_form` and
  `open_report_form` (write; they only open a form on the page).
- **Action bridge** (`bridge/`): a partner's assistant can call `search_items` (public data only)
  and `claim_item`. `claim_item` is an *irreversible* action that **confirms in a window**
  and may only be called by the sibling sites (`callerOrigins`), never `*`.
- **Peers**: `allowed_peers` lists the two sibling origins, `peer_policy` is `closed`, and each
  partner call needs the visitor's consent card.
- **Bring your own key**: the visitor picks the provider (Otari, OpenRouter or any
  OpenAI-compatible router) in the settings panel. The site host pays nothing.
- A request that starts with `PEER:` runs in a "peer mode" that answers only from the site's
  own board and never calls other partners, so requests cannot chain.

## The secret vault (`shared/js/vault.js`)

The finder's contact is encrypted with AES-GCM under a key derived (PBKDF2, 150,000
iterations) from the proof answer. Without the right answer the contact does not exist
anywhere in the page, the data file or the chat. Wrong answers are limited to 5 per item per
session. **Honest limits:** a very guessable answer can be tried offline by someone who copies
the sealed data, so choose a hard-to-guess detail; a production deployment should also check
on a server. In this static demo, items reported by visitors are stored only in that
visitor's browser, and partner sites can read only each site's published list.

## Run it

Needs Node.js 22 or newer.

```bash
npm run build:local     # builds dist/campus, dist/market, dist/busstand
npm run serve           # http://127.0.0.1:8080  :8081  :8083
```

Open http://127.0.0.1:8080/, expand **AI model settings**, paste a key (or use "Connect with
OpenRouter"), **Save and start**. For a local check use a key with a low spending limit, then
choose **Delete setup** under **Advanced settings** and close the tab: on local hosts the
runtime also keeps a cookie copy of saved settings.

Demo proof answers (fake data) are in `sites/*.json`, for example Bazaar's black wallet:
*"Which picture is behind the ID window?"* → `orange cat`.

## Tests

```bash
npm test             # vault, board rules, build checks (no secrets in dist/, valid networks)
npm run test:e2e     # real browser with a scripted AI stand-in (needs Playwright)
```

The end-to-end test proves that the cross-site search, the consent cards and the claim window
work, and that the finder's contact and the proof answer **never appear in the chat**.

## Deploy (free)

Each site must be on its own origin so that they are separate sites. Firebase Hosting (free
Spark plan) allows several sites in one project:

```bash
firebase hosting:sites:create YOUR-campus-id
firebase hosting:sites:create YOUR-market-id
firebase hosting:sites:create YOUR-busstand-id
firebase target:apply hosting campus YOUR-campus-id
firebase target:apply hosting market YOUR-market-id
firebase target:apply hosting busstand YOUR-busstand-id
# put the three https://....web.app URLs in sites/prod-urls.json
npm run build:prod
firebase deploy --only hosting
```

`firebase.json` already sends `Access-Control-Allow-Origin: *` for the public agent files and the
sandbox CSP the spec asks for.

## Make your own

Fork it for your own campus, mall or town: edit `sites/*.json` (names, colours, items, sample
queries), add or remove sites, and run `npm run build:prod`. Items are sealed at build time, so
the published files never hold plain-text secrets.

## Files

- `shared/` the page (`index.template.html`, `script.js`, `styles.css`), the assistant actions
  (`site-actions.js`, `bridge/`), the rules (`js/board.js`, `js/vault.js`) and the network
  template. Copied into each site by `tools/make.mjs`.
- `sites/` the three site descriptions (and `prod-urls.json`).
- `vendor/agentify-website/` the spec's skill (runtime, build script, local server), unchanged.
- `tests/` unit, build and end-to-end tests.

## Data and privacy

The assistant sends the visitor's messages and the public board data it reads to the AI
provider the visitor chooses, using the visitor's own key. Nothing is stored on a server.
Everything in the network files, including instructions, is public. All data here is demo data:
do not enter real personal details.

## Licence

MIT, see `LICENSE`. Third-party code is listed in `NOTICE.md`.
