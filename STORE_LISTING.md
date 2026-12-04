# Store listing / reviewer text

Copy into the Chrome Web Store dashboard fields and AMO's "Notes for reviewer".
The public description is `store-listing.txt`. Keep both accurate if the code
changes — the point is that a reviewer can check every claim against the source
in a couple of minutes.

## Single purpose (CWS)

GPokr Tools improves the poker table on gpokr.com for the signed-in player: a
hand summary, bets by street, per-player statistics, nicknames and notes, custom
bet buttons, quick-chat buttons, clickable chat links, a shortcut to gpokr's
own per-player mute, hand sharing, cosmetic table interactions, a marker on
other players who use the extension, and card and table styling. It runs only on gpokr.com and does nothing on any other
site.

## Permission justification — `storage`

Stores the user's switches (which features are on) in `chrome.storage.local`.
The features' own data — bet and chat button lists, nicknames, notes and hand
statistics computed from the table's own game events — is kept in gpokr.com's
`localStorage` in the user's browser. The extension has no backend and transmits
none of it.

## Site access justification

Every feature is rendered into gpokr.com's own table, so the content script and
web-accessible resources are limited to `https://gpokr.com/*` and
`https://www.gpokr.com/*`. No other host is requested and no code runs anywhere
else.

## Remote code

No remote code. Every executable file ships in the package, including
`vendor/three.iife.js` (an unmodified three.js build for the optional 3D table
and the prop animations). Nothing is fetched and executed at runtime.

How it runs, since it is not a plain content script: gpokr's table is a React
app, and the features need its in-page game client. `content.js` (isolated
world) adds one `<script type="module">` whose `src` is the packaged
`shim/boot.js`, a `chrome-extension://` URL. That module imports
`src/index.js` and its modules, and loads `3d/*.js` and `vendor/three.iife.js`,
all from the package. `content.js` passes the user's switches to it with
`window.postMessage`, and accepts back only boolean values for alphanumeric keys
(see the `"set"` handler).

## Data handling

No data is collected. The extension has no server, no analytics, no telemetry
and no ads. Its only network activity is:

1. Actions the user takes, sent through gpokr's own game client (the same calls
   the site's buttons make): a chat line, a cosmetic interaction (thrown prop or
   celebration), a shared hand, or muting/unmuting a player (gpokr's own mute,
   the call its profile menu makes).
2. Presence notes on the same interaction channel, so extension users at a
   table can mark each other (`src/features/toolsUsers.js`): when the user sits
   down, a `gpt.who` / `gpt.hi` carrying only the extension's version, and at
   most one `gpt.roster` reply carrying the gpokr user ids of extension users
   seated at that table. They go to gpokr's server and the players at that table
   only; gpokr's own client ignores them, and nothing else is in them.
3. Loading playing-card images from `img.iogc.org`, gpokr's own image host, for
   the hand summary.

## Where to look (reviewer)

- `content.js` — the whole isolated-world part: settings relay and the module
  injection.
- `shim/host.js` — the context the features run against; `actions` lists every
  call that reaches the game client.
- `extension.json` — the list of features and their switches.
- `BUILD.md` — how the minified files are produced from the sources.
