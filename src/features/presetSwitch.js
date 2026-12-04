/* The quick preset switcher: a small round button at the bottom right of
 * ui2's table area. It opens a menu of the look presets (lib/presets.js);
 * picking one puts it on the table at once. The menu also saves the current
 * look as a new preset and opens the presets editor.
 *
 * ui2 can rebuild its table area (a new table, a resize), so the button is
 * re-homed whenever the area it sits in is no longer the current one. */

const ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.8 1.8-1.8 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/>' +
    '<circle cx="7.5" cy="11.5" r="1.2" fill="currentColor"/><circle cx="10.5" cy="7.5" r="1.2" fill="currentColor"/>' +
    '<circle cx="15.5" cy="7.5" r="1.2" fill="currentColor"/></svg>';

export function startPresetSwitch(ctx, presets, openManager) {
    const findArea = () => document.querySelector("#GGame .iogc-TableLayout");

    const root = document.createElement("div");
    root.className = "gpt-root gpt-preset-switch";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gpt-preset-switch-btn";
    btn.title = "table presets";
    btn.innerHTML = ICON;
    const menu = document.createElement("div");
    menu.className = "gpt-preset-menu";
    menu.hidden = true;
    root.append(btn, menu);

    // Clicks on the switcher must not reach ui2's table (seat menus etc.).
    for (const t of ["pointerdown", "mousedown", "click"]) root.addEventListener(t, (e) => e.stopPropagation());

    const item = (text, cls, onClick, title) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "gpt-preset-menu-item" + (cls ? " " + cls : "");
        b.textContent = text;
        if (title) b.title = title;
        b.addEventListener("click", onClick);
        return b;
    };
    const render = () => {
        if (menu.hidden) return;
        menu.textContent = "";
        const head = document.createElement("div");
        head.className = "gpt-preset-menu-head";
        head.textContent = "table presets";
        menu.append(head);
        const on = presets.activeId();
        for (const p of presets.list()) {
            menu.append(item(p.name, p.id === on ? "is-on" : "", () => { presets.apply(p.id); render(); }));
        }
        const sep = document.createElement("div");
        sep.className = "gpt-preset-menu-sep";
        menu.append(sep);
        if (!on) {
            menu.append(item("save this look as a preset", "is-action", () => {
                presets.saveCurrent("");
                render();
            }, "keeps the look on the table now; rename it under manage presets"));
        }
        menu.append(item("manage presets…", "is-action", () => { close(); openManager(); }));
    };
    const open = () => { menu.hidden = false; render(); };
    const close = () => { menu.hidden = true; };
    btn.addEventListener("click", () => (menu.hidden ? open() : close()));
    const onDocDown = (e) => { if (!menu.hidden && !root.contains(e.target)) close(); };
    const onKey = (e) => { if (e.key === "Escape" && !menu.hidden) close(); };
    document.addEventListener("pointerdown", onDocDown, true);
    document.addEventListener("keydown", onKey);
    const offPresets = presets.onChange(render);

    let area = null;
    const home = () => {
        const a = findArea();
        if (a === area && root.parentNode === a) return;
        area = a;
        if (!a) { root.remove(); return; }
        if (getComputedStyle(a).position === "static") a.style.position = "relative";
        a.append(root);
    };
    home();
    const timer = setInterval(home, 1000);

    return () => {
        clearInterval(timer);
        offPresets();
        document.removeEventListener("pointerdown", onDocDown, true);
        document.removeEventListener("keydown", onKey);
        root.remove();
    };
}
