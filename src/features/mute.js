/* Mute (the "mute" switch): a quicker way to ui2's own per-player chat mute,
 * which otherwise sits behind a name, the profile, then Player settings.
 *
 * - A 🔇 at the end of every other player's chat line, shown on hover.
 * - "Muted players" in the editors: who is muted, and everyone at this table
 *   or in its chat, each a click from muted or unmuted.
 *
 * The mute is ui2's (the server keeps it for the account, and ui2 drops a
 * muted player's messages as they arrive and badges their seat), so this
 * keeps no list of its own. ui2 only filters messages as they come in, so
 * lines a player posted before the mute are hidden here as well, and shown
 * again on unmute.
 *
 * Needs the host's actions.mute and state.mutes. The Chrome shim has them;
 * ui2's host API 1 does not yet, and there the feature stays out of the way. */

import { watchChatRows } from "../lib/chatPane.js";
import { openPanel, closePanel, isOpen, section, hint, button } from "../lib/panel.js";

const PANEL = "mute";
const SENDER = "b .iogc-chatProfileLink[data-profile-id]";

export function startMute(ctx, editors) {
    if (typeof ctx.actions.mute !== "function") {
        ctx.log("mute: this host has no mute action, so the mute buttons stay off");
        return () => {};
    }
    const st = () => ctx.state.get() || {};
    const myId = () => Number((st().user || {}).id) || 0;
    const mutedIds = () => new Set((st().mutes || []).filter((m) => m && m.chatMuted).map((m) => Number(m.userId)));
    let muted = mutedIds();

    // id -> name, from everyone seen this session (seats and chat), so the
    // list can name a muted player who has since left.
    const names = new Map();
    const learnSeats = () => {
        for (const p of ((st().gameInfo || {}).playerInfo || [])) {
            if (p && p.user && p.user.id) names.set(Number(p.user.id), p.user.name);
        }
    };
    const nameOf = (id) => names.get(id) || "player #" + id;

    const setMuted = (id, on) => {
        if (!id || id === myId()) return;
        ctx.actions.mute(id, on);
        // ui2 updates its state at once and rolls back if the server refuses;
        // either way the subscription below repaints.
    };

    /* ----- chat lines ----- */
    const senderOf = (row) => {
        const link = row.querySelector(SENDER);
        if (!link) return null;
        const id = Number(link.dataset.profileId);
        if (id) names.set(id, link.textContent.trim());
        return id || null;
    };
    const paintRow = (row) => {
        const id = senderOf(row);
        if (!id) return;
        row.classList.toggle("gpt-muted-line", muted.has(id));
        if (id === myId() || row.querySelector(":scope > .gpt-mute-btn")) return;
        const b = document.createElement("button");
        b.type = "button";
        b.className = "gpt-mute-btn";
        b.textContent = "🔇";
        b.title = "mute " + nameOf(id) + "'s chat";
        b.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            setMuted(id, true);
        });
        row.append(b);
    };
    const watch = watchChatRows(paintRow);

    /* ----- the list ----- */
    let redraw = null;
    const openList = () => openPanel(ctx, {
        id: PANEL, title: "Muted players", width: 280,
        build(body) {
            redraw = () => {
                body.textContent = "";
                learnSeats();
                const row = (id, label, on) => {
                    const r = document.createElement("div");
                    r.className = "gpt-row gpt-mute-row";
                    const n = document.createElement("span");
                    n.className = "gpt-row-label";
                    n.textContent = nameOf(id);
                    r.append(n, button(label, () => setMuted(id, on)));
                    return r;
                };
                const mutedBody = section(body, "muted");
                if (!muted.size) mutedBody.append(hint("Nobody is muted."));
                for (const id of [...muted].sort((a, b) => nameOf(a).localeCompare(nameOf(b)))) {
                    mutedBody.append(row(id, "unmute", false));
                }
                const here = new Set();
                for (const p of ((st().gameInfo || {}).playerInfo || [])) if (p && p.user && p.user.id) here.add(Number(p.user.id));
                for (const r of watch.rows()) { const id = senderOf(r); if (id) here.add(id); }
                here.delete(myId());
                for (const id of muted) here.delete(id);
                const hereBody = section(body, "at this table");
                if (!here.size) hereBody.append(hint("Nobody else here yet."));
                for (const id of [...here].sort((a, b) => nameOf(a).localeCompare(nameOf(b)))) {
                    hereBody.append(row(id, "mute", true));
                }
                body.append(hint("This is gpokr's own mute (a name › Player settings › Mute chat): " +
                    "it follows your account, and the player is not told. Their chat is hidden for you; " +
                    "their play is not affected."));
            };
            redraw();
        },
    });
    const offEditors = editors ? editors.set("mute", [{ label: "muted players", open: openList }]) : null;

    // Mutes change in ui2's state (from here, or from its own profile menu).
    const off = ctx.state.subscribe(() => {
        const next = mutedIds();
        if (next.size === muted.size && [...next].every((id) => muted.has(id))) return;
        muted = next;
        for (const r of watch.rows()) paintRow(r);
        if (redraw && isOpen(PANEL)) redraw();
    });

    return () => {
        if (off) off();
        watch.stop();
        if (offEditors) offEditors();
        closePanel(PANEL);
        for (const b of document.querySelectorAll(".gpt-mute-btn")) b.remove();
        for (const r of document.querySelectorAll(".gpt-muted-line")) r.classList.remove("gpt-muted-line");
    };
}
