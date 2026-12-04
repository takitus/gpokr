/* Presets of the whole look (lib/look.js): the table, the cards, the chips
 * and the light, saved under a name and put back in one go. Kept in prefs
 * "lookPresets" as { list: [{ id, name, look }] }. The built-in templates
 * (TEMPLATES) ship with the add-on, are not stored, and can only be picked.
 *
 * Which preset is "on" is not stored either: it is whichever preset matches
 * the current look exactly, so moving a slider after picking one simply
 * leaves no preset selected until the change is saved as one. */

import { mergeLook } from "./look.js";

/* Built-in templates: each is a patch over LOOK_DEFAULTS, so anything it
 * does not name stays at the default. "christmas" is the log-cabin look,
 * which is also the current default; its table values are written out here
 * so the template keeps them if the defaults change later. */
export const TEMPLATES = [
    {
        id: "christmas", name: "christmas", look: {
            feltColor: "#2f6360", feltZoom: 0.5, feltDepth: 0,
            leatherColor: "#1d1a16", leatherZoom: 10, leatherDepth: 0.1,
            rimColor: "#671414", logoOpacity: 0.2, bgColor: "",
            backdrop: "cabin", seats: "lodge", seatsTakenOnly: true,
        },
    },
];
const KEY = "lookPresets";
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function createPresets(prefs, look) {
    const stored = () => {
        const s = prefs.get(KEY) || {};
        return Array.isArray(s.list) ? s.list.filter((p) => p && p.id && p.look) : [];
    };
    const write = (list) => prefs.set(KEY, { ...(prefs.get(KEY) || {}), list });

    // Saved looks come back merged over the defaults, so a preset made before
    // a new look value existed gets that value's default.
    const all = () => [
        ...TEMPLATES.map((t) => ({ id: t.id, name: t.name, builtin: true, look: mergeLook(t.look) })),
        ...stored().map((p) => ({ id: p.id, name: p.name || "untitled", look: mergeLook(p.look) })),
    ];
    const find = (id) => all().find((p) => p.id === id) || null;
    const activeId = () => {
        const cur = look.get();
        const hit = all().find((p) => same(p.look, cur));
        return hit ? hit.id : null;
    };
    const uniqueName = (base) => {
        const names = new Set(all().map((p) => p.name));
        if (!names.has(base)) return base;
        for (let i = 2; ; i++) if (!names.has(`${base} ${i}`)) return `${base} ${i}`;
    };

    return {
        list: all,
        activeId,
        apply(id) {
            const p = find(id);
            if (p) look.save(JSON.parse(JSON.stringify(p.look)));
        },
        /* The current look as a new preset; returns its id. */
        saveCurrent(name) {
            const id = "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
            const clean = String(name || "").trim().slice(0, 40) || uniqueName("my table");
            write([...stored(), { id, name: clean, look: JSON.parse(JSON.stringify(look.get())) }]);
            return id;
        },
        /* Replace a saved preset's look with the current one. */
        update(id) {
            write(stored().map((p) => (p.id === id ? { ...p, look: JSON.parse(JSON.stringify(look.get())) } : p)));
        },
        rename(id, name) {
            const clean = String(name || "").trim().slice(0, 40);
            if (!clean) return;
            write(stored().map((p) => (p.id === id ? { ...p, name: clean } : p)));
        },
        remove(id) { write(stored().filter((p) => p.id !== id)); },
        onChange(fn) {
            const offPrefs = prefs.onChange((k) => { if (k === KEY) fn(); });
            const offLook = look.subscribe(() => fn());
            return () => { offPrefs(); offLook(); };
        },
    };
}
