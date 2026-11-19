# GPokr Tools

Hand summary, bets by street, player stats, nicknames and notes, custom bet
buttons, quick chat, hand sharing, thrown props and celebrations, card and table
styling, and a 3D table for [gpokr.com](https://gpokr.com)'s ui2 table. Every
feature has its own switch.

It is written once, against ui2's extension API (`activate(ctx)` plus slots), and
ships two ways from this one tree:

- **ui2 extension registry** (`takitus-tools`): `npm run build` writes
  `dist/ui2/`, and `.github/workflows/deploy-ui2.yml` uploads it to
  tools.gpokr.com on a push to `main`. The tablegames admins then add the
  registry entry.
- **Chrome extension:** `content.js` injects `shim/boot.js`, which builds a
  compatible `ctx` from the page's own game client, so the same `src/` runs
  without the registry. The shim stands down if ui2's own host has already
  loaded the extension. `./pack.sh` writes the Web Store zip.

Everything is computed from what is already on your table. The extension never
acts for you: no auto-fold, no auto-bet, no automated play.

## Layout

| Path | Role |
|---|---|
| `src/` | the extension: `index.js` (entry, `activate`), `features/*` (one per switch), `lib/*` |
| `extension.json` | ui2's manifest: id, version, permissions, settings (the switches) |
| `style.css` | the extension's stylesheet, loaded via `ctx.assets.url` |
| `odds.js` | poker math (evaluator, equity, labels), UMD; tested by `odds.test.js` |
| `3d/`, `vendor/three.iife.js` | the WebGL renderers (table, chips, coin, props) and three.js |
| `assets/` | sounds, card backs, 3D models, the logo; everything in it ships |
| `manifest.json` | the Chrome extension's manifest |
| `content.js`, `shim/` | the Chrome shim: settings relay, the stand-in host, the rail settings button |
| `popup.html`, `popup.js` | the Chrome popup: one switch per `extension.json` setting |
| `build.mjs`, `package.json` | the ui2 build (`npm run build` → `dist/ui2/`) |
| `pack.sh`, `pack_ff.sh` | the Chrome (and untested Firefox) packages → `dist/gpokr-tools-<version>*.zip` |
| `assets-src/`, `tools/` | design sources and the scripts that produced `assets/`; never shipped |
| `store/`, `store-listing.txt`, `STORE_LISTING.md`, `BUILD.md` | Web Store screenshots, description, reviewer notes, build instructions |

## Releasing

Bump `version` in both `extension.json` and `manifest.json`.

- Registry: push to `main` and send the URL and sha256 the workflow prints to
  the tablegames admins.
- Chrome: run `./pack.sh` and upload `dist/gpokr-tools-<version>.zip` in the
  Web Store dashboard.

## Development

- `npm install`, then `npm test` (odds), `npm run build` (ui2), and `npm run pack` (Chrome).
- Load unpacked: `chrome://extensions` → Developer mode → **Load unpacked** →
  this folder.
- Without reloading the table, which stands you up: run
  `python3 tools/dev-server.py` and import
  `http://localhost:5174/_v1/shim/boot.js` from the page console. See that
  file for how to reload.
- `launch-debug-chrome.sh` starts a separate Chrome profile with remote
  debugging on :9222, for the chrome-devtools MCP.

## Storage

- Feature switches (Chrome): `chrome.storage.local` under `gpt_settings`.
- Feature data (button lists, nicknames, notes, stats): the host's storage.
  Under the shim that is gpokr.com's `localStorage` (`ext.takitus-tools.*`).
  Under ui2, the stats, notes and nicknames record is the account document that
  ui2's bundled 3.0.0 shares (`src/lib/toolsDoc.js`).
- The shim copies the classic add-on's buttons, nicknames and notes in once.
- Tools users seen in the last 2 days: `ext.takitus-tools.toolsUsers` (user id → last seen).

Nothing is sent anywhere except through gpokr's own client: what you act on, and the presence notes (`gpt.who` / `gpt.hi` / `gpt.roster`) that let tools users at a table find each other (`src/features/toolsUsers.js`).
