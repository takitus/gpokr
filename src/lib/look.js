/* How the 3D table, its chips and its lights look: the values the classic
 * editors tuned, with the classic defaults, kept in prefs (so they follow the
 * account when the host offers account storage) and pushed to whichever
 * renderers are loaded. One object, saved whole under prefs "look".
 *
 * apply() is safe to call any time: a renderer that is not loaded yet is
 * skipped, and gets the values when it starts (table3d calls apply after
 * enable). */

export const LOOK_DEFAULTS = {
    feltColor: "#2f6360", feltZoom: 0.5, feltDepth: 0,
    leatherColor: "#1d1a16", leatherZoom: 10, leatherDepth: 0.1,
    rimColor: "#671414",  // the band between felt and rail; "" = the original dark teal
    logoOpacity: 0.2,
    bgColor: "",          // "" = ui2's own table-area colour
    backdrop: "cabin",    // "" = no floor; grain, glow, carpet, clover, deco, wood, cabin
    seats: "lodge",       // "" = none; stool, chair, lodge
    seatsTakenOnly: true,  // a seat only where a player sits
    elev: 64,             // camera, degrees above the felt
    cards3d: true,        // board cards as slabs on the felt
    dealAnim: true,       // ...flying in and turning over as they are dealt
    seatCards3d: true,    // other players' face-down cards lying on the felt
    cardThick: 12,        // a card's thickness, CSS px (2 barely reads as 3D at ui2's size)
    chips3d: true,        // bets and pot as discs
    chipDrop: true,       // bets fall in, with a clink
    chipDiam: 26, chipThick: 4, chipRound: 0.8,
    key: { x: -6, y: 15, z: 11 },
    fill: { x: 8, y: 9, z: -6 },
    levels: { key: 1, fill: 1, ambient: 1, lamp: 1 },
};
export const BACKDROPS = ["grain", "glow", "carpet", "clover", "deco", "wood", "cabin"];
// Rim colour presets: [value, label]. "" is the original, a darker shade of the felt.
export const RIM_PRESETS = [["#671414", "red"], ["", "original"]];
export const SEAT_STYLES = ["stool", "chair", "lodge"];
export const SEAT_LABELS = { stool: "stools", chair: "folding chairs", lodge: "lodge chairs" };
// The table area behind ui2's felt; "auto" background is this.
export const UI2_SURROUND = "#16303a";

const clone = (o) => JSON.parse(JSON.stringify(o));

// One-time switch to this release's table look. Whatever the player had
// saved is kept first, as a preset of their own (lib/presets.js), so the
// quick switcher can take them straight back to it; then the whole look goes
// to the defaults, which are the built-in "christmas" template.
const SWITCH_ID = "presets-2026-12";
export const PREVIOUS_PRESET_NAME = "my previous table";
function switchOnce(prefs) {
    const saved = prefs.get("look") || {};
    if (saved.migrated === SWITCH_ID) return;
    const merged = mergeLook(saved);
    const differs = JSON.stringify(merged) !== JSON.stringify(LOOK_DEFAULTS);
    if (differs) {
        const store = prefs.get("lookPresets") || {};
        const list = Array.isArray(store.list) ? store.list.slice() : [];
        list.push({ id: "p" + Date.now().toString(36), name: PREVIOUS_PRESET_NAME, look: merged });
        prefs.set("lookPresets", { ...store, list });
    }
    prefs.set("look", { migrated: SWITCH_ID });
}

/* The defaults with a saved (possibly partial, possibly older) look over them. */
export function mergeLook(saved) {
    const out = clone(LOOK_DEFAULTS);
    for (const k of Object.keys(out)) {
        if (!saved || saved[k] === undefined) continue;
        out[k] = typeof out[k] === "object" ? { ...out[k], ...saved[k] } : saved[k];
    }
    return out;
}

export function createLook(prefs) {
    switchOnce(prefs);
    const look = () => mergeLook(prefs.get("look"));
    let cur = look();
    const subs = new Set();
    prefs.onChange((k) => { if (k === "look") { cur = look(); apply(); subs.forEach((f) => f(cur)); } });
    prefs.ready.then(() => { cur = look(); apply(); subs.forEach((f) => f(cur)); });

    // Live (no save), for a slider mid-drag.
    const live = (patch) => {
        for (const [k, v] of Object.entries(patch)) cur[k] = typeof v === "object" && v ? { ...cur[k], ...v } : v;
        apply();
        subs.forEach((f) => f(cur));
    };
    const save = (patch) => {
        live(patch);
        const saved = { ...(prefs.get("look") || {}) };
        for (const [k, v] of Object.entries(patch)) saved[k] = typeof v === "object" && v ? { ...(saved[k] || {}), ...v } : v;
        prefs.set("look", saved);
    };
    const reset = (keys) => {
        const patch = {};
        for (const k of keys) patch[k] = clone(LOOK_DEFAULTS[k]);
        save(patch);
    };

    function apply() {
        const L = cur;
        const t3d = window.GPE_TABLE3D, coin = window.GPE_COIN, chips = window.GPE_CHIPS;
        const tryCall = (f) => { try { f(); } catch (e) { /* a renderer without that knob */ } };
        if (t3d) {
            tryCall(() => t3d.setFeltColor(L.feltColor));
            tryCall(() => t3d.setLeatherColor(L.leatherColor));
            tryCall(() => t3d.setTexZoom(L.feltZoom, L.leatherZoom));
            tryCall(() => t3d.setTexDepth(L.feltDepth, L.leatherDepth));
            tryCall(() => t3d.setLogoOpacity(L.logoOpacity));
            tryCall(() => t3d.setSurroundColor(L.bgColor || UI2_SURROUND));
            tryCall(() => t3d.setBackdrop(L.backdrop));
            tryCall(() => t3d.setSeats(L.seats));
            tryCall(() => t3d.setSeatsTakenOnly(L.seatsTakenOnly));
            tryCall(() => t3d.setRimColor(L.rimColor));
            tryCall(() => t3d.setChipRound(L.chipRound));
            if (t3d.elevation && t3d.elevation() !== L.elev) tryCall(() => t3d.setElevation(L.elev));
        }
        // The key light's position goes to every renderer, since all of them
        // throw shadows from it; the fill's position is the table's alone.
        for (const api of [coin, chips, t3d]) {
            if (!api) continue;
            if (api.setKeyLight) tryCall(() => api.setKeyLight(L.key.x, L.key.y, L.key.z));
            if (api.setLightLevels) tryCall(() => api.setLightLevels(L.levels));
        }
        if (t3d && t3d.setFillLight) tryCall(() => t3d.setFillLight(L.fill.x, L.fill.y, L.fill.z));
        if (coin && coin.setChipSize) tryCall(() => coin.setChipSize(L.chipDiam, L.chipThick));
        if (chips && chips.setChipSize) tryCall(() => chips.setChipSize(0.55 * (L.chipDiam / 26), 0.17 * (L.chipThick / 4)));
    }

    return {
        get: () => cur,
        live, save, reset, apply,
        subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    };
}
