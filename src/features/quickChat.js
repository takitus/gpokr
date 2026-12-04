/* One-tap chat lines in the chat toolbar. Each button is split in two:
 *
 * - the button itself sends its message with no name in it, so "gg
 *   [playername]" sends "gg";
 * - its ▾ opens a menu of who to address: everyone else seated, then
 *   "all", [playername] (the last player here to bust: stood up with no
 *   chips, or finished the tournament) and [lastwinner] (who took the main
 *   pot of the last hand), nearest the button. The name goes where the
 *   message has a token, or at the end when it has none ("ty" to "ty Bob").
 *
 * Neither token ever names me. Names are nicknames where Player notes gives
 * one. */

import { slot } from "../slot.js";
import { openListEditor } from "../lib/listEditor.js";

export const DEFAULT_CHAT_BUTTONS = [
    { name: "gg", text: "gg [playername]" },
    { name: "nh", text: "nh [lastwinner]" },
    { name: "ty", text: "ty" },
    { name: "wp", text: "wp" },
];

/* A list from storage: strings are tolerated, blank messages dropped, and
 * nothing ever saved means the defaults (an emptied list stays empty). */
export function sanitizeChatButtons(list) {
    if (!Array.isArray(list)) return DEFAULT_CHAT_BUTTONS.map((b) => ({ ...b }));
    return list
        .map((b) => (typeof b === "string" ? { name: "", text: b } : b || {}))
        .map((b) => ({ name: String(b.name || "").trim(), text: String(b.text || "").trim() }))
        .filter((b) => b.text)
        .slice(0, 40);
}

const TOKENS = [/\[playername\]/i, /\[lastwinner\]/i];
const ANY_TOKEN = /\[(?:playername|lastwinner)\]/gi;

// Spaces closed up, and a comma left hanging by a dropped name taken out.
const tidy = (t) => t.replace(/\s+/g, " ").replace(/\s+([,.!?])/g, "$1").replace(/,\s*(?=[.!?]|$)/g, "").trim();

/* The message with no name: every token dropped. */
export function plainMessage(text) {
    return tidy(text.replace(ANY_TOKEN, ""));
}

/* The message addressed to name: in place of its tokens, or after it. */
export function addressedMessage(text, name) {
    if (TOKENS.some((re) => re.test(text))) return tidy(text.replace(ANY_TOKEN, name));
    return tidy(text + " " + name);
}

export function startQuickChat(ctx, tracker, prefs, editors, people) {
    const names = { departed: "", winner: "" };
    let departedAge = 0;
    const offs = [];
    const myName = () => (ctx.state.get().user || {}).name;
    // Nicknames only while Player notes is on: switched off, it is all off.
    const call = (n) => (people && ctx.settings.get("playerNotes") !== false && people.nick(n)) || n;

    // [lastwinner]: the main pot of the hand just played, never me.
    offs.push(tracker.subscribe((hand) => {
        if (!hand || !hand.ended) return;
        const main = hand.winners.find((w) => !w.side);
        if (main && main.name !== myName()) names.winner = main.name;
    }));

    // [playername]: a bust at this table. A one-hand grace, then it expires so
    // gg never names someone long gone.
    offs.push(ctx.events.before("StandUpEvent", ({ event, before }) => {
        const p = before.gameInfo && before.gameInfo.playerInfo && before.gameInfo.playerInfo[event.seat];
        if (p && p.user && p.score === 0 && p.user.name !== myName()) {
            names.departed = p.user.name;
            departedAge = 0;
        }
    }));
    offs.push(ctx.events.on("StartHandEvent", () => {
        if (names.departed && ++departedAge > 1) names.departed = "";
        // Tournament finishes are announced in the log; take one only for a
        // player seated here in the last hand.
        const seated = new Set(Object.values((tracker.get() || {}).seats || {}).map((s) => s.name));
        for (const e of ctx.state.log().slice(-60).reverse()) {
            const m = String(e.html || "").replace(/<[^>]+>/g, "").match(/^\s*(.+?) finishes the tournament \d+(?:st|nd|rd|th)\s*$/i);
            if (m && m[1] !== myName() && seated.has(m[1])) { names.departed = m[1]; departedAge = 0; break; }
        }
    }));

    const buttons = () => sanitizeChatButtons(prefs.get("chatButtons"));
    const views = new Set();

    /* ----- the name menu ----- */
    const menu = document.createElement("div");
    menu.className = "gpt-root gpt-chat-menu";
    menu.hidden = true;
    document.body.append(menu);
    let menuFor = null;   // the ▾ it is open under
    const closeMenu = () => {
        menu.hidden = true;
        if (menuFor) menuFor.setAttribute("aria-expanded", "false");
        menuFor = null;
    };
    // Everyone seated but me, in seat order.
    const others = () => ((ctx.state.get().gameInfo || {}).playerInfo || [])
        .filter((p) => p && p.user && p.user.name && p.user.name !== myName())
        .map((p) => p.user.name);
    const openMenu = (arrow, b, send) => {
        if (menuFor === arrow) { closeMenu(); return; }
        closeMenu();
        menu.textContent = "";
        const item = (label, name, note) => {
            const it = document.createElement("button");
            it.type = "button";
            it.className = "gpt-chat-menu-item";
            it.disabled = !name;
            it.append(label);
            if (note) {
                const n = document.createElement("span");
                n.className = "gpt-chat-menu-note";
                n.textContent = note;
                it.append(n);
            }
            if (name) {
                const msg = addressedMessage(b.text, name);
                it.title = "sends: " + msg;
                it.addEventListener("click", () => { send(msg); closeMenu(); });
            }
            menu.append(it);
        };
        // It opens upward from the chat bar, so the bottom is nearest the
        // button: the players first, then "all", then the two tokens.
        const table = others();
        for (const n of table) item(call(n), call(n), call(n) !== n ? n : "");
        if (table.length) {
            const sep = document.createElement("div");
            sep.className = "gpt-chat-menu-sep";
            menu.append(sep);
        }
        item("all", "all");
        const winner = names.winner ? call(names.winner) : "";
        const departed = names.departed ? call(names.departed) : "";
        // Named once known (with the handle beside a nickname, as above);
        // the token and "nobody yet" until then.
        const token = (label, raw, shown) => {
            if (shown) item(shown, shown, shown !== raw ? raw : "");
            else item(label, "", "nobody yet");
        };
        token("[playername]", names.departed, departed);
        token("[lastwinner]", names.winner, winner);
        menuFor = arrow;
        arrow.setAttribute("aria-expanded", "true");
        menu.hidden = false;
        // Over the chat bar, which sits at the bottom of the table.
        const r = arrow.getBoundingClientRect();
        const w = menu.offsetWidth, h = menu.offsetHeight;
        menu.style.left = Math.max(4, Math.min(r.right - w, innerWidth - w - 4)) + "px";
        menu.style.top = (r.top - h - 4 >= 4 ? r.top - h - 4 : r.bottom + 4) + "px";
    };
    const onDown = (e) => {
        if (menu.hidden || menu.contains(e.target) || (menuFor && menuFor.contains(e.target))) return;
        closeMenu();
    };
    const onKey = (e) => { if (e.key === "Escape" && !menu.hidden) closeMenu(); };
    document.addEventListener("mousedown", onDown, true);
    document.addEventListener("keydown", onKey);
    offs.push(() => {
        document.removeEventListener("mousedown", onDown, true);
        document.removeEventListener("keydown", onKey);
        menu.remove();
    });

    const draw = (el) => {
        if (menuFor && el.contains(menuFor)) closeMenu();
        el.textContent = "";
        for (const b of buttons()) {
            const pair = document.createElement("span");
            pair.className = "gpt-chat-split";
            const main = document.createElement("button");
            main.type = "button";
            main.className = "gpt-chat-btn gpt-chat-main";
            main.textContent = b.name || b.text;
            const plain = plainMessage(b.text);
            if (plain !== main.textContent) main.title = plain ? "sends: " + plain : "nothing to send without a name: pick one from ▾";
            main.addEventListener("click", () => { if (plain) viewOf(el).props.send(plain); });
            const arrow = document.createElement("button");
            arrow.type = "button";
            arrow.className = "gpt-chat-btn gpt-chat-arrow";
            arrow.textContent = "▾";
            arrow.title = "send it to someone";
            arrow.setAttribute("aria-haspopup", "menu");
            arrow.setAttribute("aria-expanded", "false");
            arrow.addEventListener("click", () => openMenu(arrow, b, (m) => viewOf(el).props.send(m)));
            pair.append(main, arrow);
            el.append(pair);
        }
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "gpt-chat-btn gpt-chat-edit";
        edit.textContent = "✎";
        edit.title = "edit chat buttons";
        edit.addEventListener("click", openEditor);
        el.append(edit);
    };
    // The view an element belongs to, for the props it has now.
    const viewOf = (el) => [...views].find((x) => x.el === el) || { props: {} };

    function openEditor() {
        openListEditor({
            title: "Chat buttons",
            addLabel: "+ Add button",
            hint: "Name is the button label (defaults to the message). The button sends the message with no name; " +
                "its ▾ picks someone to address — all, [lastwinner], [playername] or a player at the table. " +
                "Put [playername] or [lastwinner] where the name should go; without either it goes at the end. " +
                "Add, rename, remove, or drag ⠿ to reorder.",
            items: buttons(),
            blank: () => ({ name: "", text: "" }),
            renderRow(row, b, { onChange }) {
                const name = document.createElement("input");
                name.type = "text";
                name.className = "gpt-chat-name";
                name.value = b.name;
                name.placeholder = "name";
                name.title = "button label (defaults to the message)";
                const txt = document.createElement("input");
                txt.type = "text";
                txt.className = "gpt-chat-text";
                txt.value = b.text;
                txt.placeholder = "message (use [playername])";
                name.addEventListener("input", () => { b.name = name.value; });
                txt.addEventListener("input", () => { b.text = txt.value; });
                name.addEventListener("change", onChange);
                txt.addEventListener("change", onChange);
                row.append(name, txt);
            },
            save: (list) => prefs.set("chatButtons", sanitizeChatButtons(list)),
        });
    }

    offs.push(prefs.onChange((k) => { if (k === "chatButtons") for (const v of views) draw(v.el); }));
    if (editors) offs.push(editors.set("quickChat", [{ label: "edit", open: openEditor }]));
    prefs.ready.then(() => { for (const v of views) draw(v.el); });

    offs.push(ctx.ui.register("chat.toolbar", slot(ctx, (el, props) => {
        el.classList.add("gpt-root", "gpt-chat-btns");
        const v = { el, props };
        views.add(v);
        draw(el);
        return {
            update(p) { v.props = p; },
            destroy() { views.delete(v); },
        };
    })));

    return () => { offs.forEach((o) => o && o()); views.clear(); };
}
