/* Starts GPokr Tools v3 under the Chrome shim. Loaded as a module into the
 * page's MAIN world by content.js, or imported by hand from a local server
 * while developing. Settings come from the extension's storage through
 * window.postMessage({__gpt: "settings"}); without the extension (dev) every
 * switch sits at its manifest default.
 *
 * The real ui2 host takes over once the site lists the extension: if it has
 * already loaded a copy (window.__ui2 is set up by the host when it activates
 * any extension), the shim stands down instead of running a second one. */

import { findClient, createContext } from "./host.js";
import { startSettingsRail } from "./settingsRail.js";

const HERE = new URL(".", import.meta.url);
// The extension's root: src/, extension.json and every asset (style.css,
// vendor/, 3d/, assets/) resolve against it, the same layout the ui2 build
// publishes.
const ROOT = new URL("../", HERE);
const LOG = (...a) => console.log("[gpokr-tools shim]", ...a);

function settingsStore(manifest) {
    let gotFirst;
    const first = new Promise((res) => { gotFirst = res; });
    const defaults = {};
    for (const s of manifest.settings || []) defaults[s.key] = s.default;
    const store = { values: { ...defaults }, subs: new Set() };
    store.subscribe = (fn) => { store.subs.add(fn); return () => store.subs.delete(fn); };
    store.apply = (incoming) => {
        const next = { ...defaults, ...(incoming || {}) };
        for (const k of Object.keys(next)) {
            if (next[k] === store.values[k]) continue;
            store.values[k] = next[k];
            for (const fn of store.subs) fn(k, next[k]);
        }
    };
    addEventListener("message", (e) => {
        if (e.source !== window || !e.data || e.data.__gpt !== "settings") return;
        adoptLegacy(manifest.id, e.data.legacy);
        store.apply(e.data.values);
        gotFirst();
    });
    // Without the extension (a dev import) nothing answers; go with defaults.
    store.ready = Promise.race([first, new Promise((res) => setTimeout(res, 800))]);
    return store;
}

/* The classic add-on's button lists, nicknames and notes, copied once into
 * the storage v3 reads (the host's own local-storage layout), never over
 * anything v3 has saved. */
const isMap = (v) => !!v && typeof v === "object" && !Array.isArray(v);
function adoptLegacy(id, legacy) {
    if (!legacy) return;
    for (const k of ["chatButtons", "betButtons", "playerNicks", "playerNotes"]) {
        const key = `ext.${id}.${k}`;
        const ok = k.startsWith("player") ? isMap(legacy[k]) : Array.isArray(legacy[k]);
        try {
            if (ok && localStorage.getItem(key) === null) {
                localStorage.setItem(key, JSON.stringify(legacy[k]));
            }
        } catch (e) { /* storage blocked */ }
    }
}

/* v3 is "takitus-tools", the id of ui2's bundled 3.0.0, which a registry
 * build replaces once it is newer. For a while (2026-10-21/22) it ran as
 * "takitus-gpokr-tools"; what it saved then is the newest copy, so it comes
 * back over the older "takitus-tools" values, once. The bundled copy's own
 * document ("doc") is never touched. */
const OLD_ID = "takitus-gpokr-tools";
function adoptOldId(id) {
    if (id === OLD_ID) return;
    try {
        const from = `ext.${OLD_ID}.`, to = `ext.${id}.`, done = to + "adopted-" + OLD_ID;
        if (localStorage.getItem(done) !== null) return;
        const keys = [];
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && k.startsWith(from) && k !== from + "doc") keys.push(k);
        }
        for (const k of keys) localStorage.setItem(to + k.slice(from.length), localStorage.getItem(k));
        localStorage.setItem(done, "1");
    } catch (e) { /* storage blocked */ }
}

async function main() {
    if (window.__gptShim) return;
    window.__gptShim = { version: 0 };

    // extension.json is ui2's manifest for this extension (the Chrome one has
    // the root manifest.json to itself).
    const manifest = await (await fetch(new URL("extension.json", ROOT))).json();
    adoptOldId(manifest.id);
    const settings = settingsStore(manifest);
    window.postMessage({ __gpt: "hello" }, "*");
    await settings.ready;

    // The rail button and its panel are the shim's own, so its styles are too.
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = new URL("shim.css", HERE).href;
    document.head.appendChild(css);
    // A flip applies at once; the extension saves it and echoes it back.
    const stopRail = startSettingsRail(manifest, settings, (key, value) => {
        settings.apply({ ...settings.values, [key]: value });
        window.postMessage({ __gpt: "set", key, value }, "*");
    });

    let ext = null;
    let client = null;
    let ctx = null;
    let stop = null;

    const teardown = () => {
        try { if (typeof stop === "function") stop(); } catch (e) { LOG("deactivate threw", e); }
        try { if (ctx) ctx.__dispose(); } catch (e) { LOG(e); }
        stop = ctx = null;
    };

    const tick = async () => {
        if (window.__ui2 && !window.__gptShim.native) {
            // The site's own host is running extensions; don't double up.
            window.__gptShim.native = true;
            LOG("ui2's extension host is active; the shim stands down");
            teardown();
            return;
        }
        const c = findClient();
        if (c === client) return;
        teardown();
        client = c;
        if (!client) return;
        try {
            if (!ext) ext = (await import(new URL("src/index.js", ROOT).href)).default;
            ctx = createContext({ client, manifest, base: ROOT.href, settings });
            stop = await ext.activate(ctx);
            window.__gptShim.ctx = ctx;
            LOG("activated on", client.table && client.table.data && client.table.data.tableInfo && client.table.data.tableInfo.name);
        } catch (e) {
            LOG("did not start", e);
            teardown();
        }
    };

    window.__gptShim.teardown = () => { clearInterval(timer); teardown(); stopRail(); css.remove(); };
    const timer = setInterval(tick, 1000);
    tick();
}

main();
