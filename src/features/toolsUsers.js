/* Who else at the table runs GPokr Tools: a smiley on the bottom-left of
 * their avatar.
 *
 * There is no server of ours, so clients find each other over the one channel
 * they share, the interaction broadcast (lib/wire.js). The server stamps the
 * sender (fromUserId) and ui2's own client drops every InteractionEvent (it
 * registers no handler), so these are invisible to players without the tools.
 * Only seated players can send; everyone at the table, watchers too, receives.
 *
 *   gpt.who     "who here uses the tools?" (it also says I do)
 *   gpt.hi      "I use the tools"
 *   gpt.roster  {ids}: the tools users I know are at this table, me included
 *
 * Taking a seat sends one gpt.who. One client answers it with a roster, the
 * one every client picks the same way: rank = how many live tools users sit in
 * lower seats than me (the asker aside), and the answer waits 0.5 s + 2.5 s per
 * rank, cancelled by any roster arriving first. So one roster goes out, and if
 * the expected answerer has gone, the next steps in a few seconds later. Whoever
 * a roster leaves out says gpt.hi. When seats change and no roster has gone out
 * for a few minutes, the same rule re-sends one, for watchers who came since.
 *
 * "Live" is anyone heard on the channel at this table since I got here, or
 * named in a roster here; the election only trusts those. What the smileys
 * show is a memory kept for 2 days per player: hearing from someone directly
 * (any gpt.* or gpe.* message) starts their 2 days over; a roster naming them
 * only adds them if absent and never extends them, so someone vouched for but
 * gone drops off on time. Anyone can POST anything, so payloads are parsed
 * defensively and only ids of players seated here count.
 *
 * Announcing and answering always run; the toolsUsers switch only hides the
 * smileys. */

import { slot } from "../slot.js";
import * as wire from "../lib/wire.js";

const KEY = "toolsUsers";
const KEEP_MS = 2 * 24 * 3600 * 1000;
const T_WHO = "gpt.who", T_HI = "gpt.hi", T_ROSTER = "gpt.roster";
const FIRST_MS = 500, RANK_STEP_MS = 2500, JITTER_MS = 300;
const REROSTER_MS = 3 * 60 * 1000;
const MAX_IDS = 100;

const isId = (n) => Number.isInteger(n) && n > 0;
const jitter = (ms) => Math.floor(Math.random() * ms);

function parse(payload) {
    if (typeof payload !== "string" || payload.length > 1024) return null;
    try {
        const p = JSON.parse(payload);
        return p && typeof p === "object" && !Array.isArray(p) ? p : null;
    } catch (e) { return null; }
}

const SMILEY = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">' +
    '<circle cx="8" cy="8" r="7.2" fill="#ffd43b" stroke="#3b2f00" stroke-width="1.1"/>' +
    '<circle cx="5.6" cy="6.4" r="1" fill="#3b2f00"/><circle cx="10.4" cy="6.4" r="1" fill="#3b2f00"/>' +
    '<path d="M4.6 9.4c.8 1.5 2 2.2 3.4 2.2s2.6-.7 3.4-2.2" fill="none" stroke="#3b2f00" stroke-width="1.1" stroke-linecap="round"/></svg>';

export function startToolsUsers(ctx) {
    const offs = [];
    const hello = () => JSON.stringify({ v: 1, ver: String(ctx.manifest.version || "") });
    const st = () => ctx.state.get() || {};
    const myId = () => Number((st().user || {}).id) || 0;
    const players = () => ((st().gameInfo || {}).playerInfo || []);
    const mySeat = () => {
        const s = st().mySeat;
        return typeof s === "number" && s >= 0 && players()[s] && players()[s].user ? s : -1;
    };
    const canSend = () => mySeat() >= 0;
    const tableKey = () => {
        const info = (st().tableData || {}).tableInfo || {};
        return String(info.id != null ? info.id : info.name || "");
    };
    const seatOf = new Map();   // user id -> seat, for the players seated now
    const readSeats = () => {
        seatOf.clear();
        players().forEach((p, seat) => {
            const id = p && p.user ? Number(p.user.id) : 0;
            if (isId(id)) seatOf.set(id, seat);
        });
    };

    /* ----- the 2-day memory ----- */
    let known = load();
    function load() {
        const raw = ctx.storage.local.get(KEY), out = {}, now = Date.now();
        if (raw && typeof raw === "object") {
            for (const [k, v] of Object.entries(raw)) {
                const id = Number(k);
                if (isId(id) && v && typeof v.at === "number" && now - v.at < KEEP_MS && v.at <= now + 60000) {
                    out[id] = v.hand ? { at: v.at, hand: 1 } : { at: v.at };
                }
            }
        }
        return out;
    }
    let saveTimer = 0;
    const save = () => {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => ctx.storage.local.set(KEY, known), 500);
    };
    const isKnown = (id) => {
        const k = known[id];
        if (!k) return false;
        if (Date.now() - k.at < KEEP_MS) return true;
        delete known[id];
        save();
        return false;
    };
    const heardFrom = (id) => {
        if (!isId(id) || id === myId()) return;
        known[id] = { at: Date.now() };
        save();
    };
    const vouchedFor = (id) => {
        if (!isId(id) || id === myId() || isKnown(id)) return;
        known[id] = { at: Date.now(), hand: 1 };
        save();
    };

    /* ----- this table ----- */
    let table = null;
    let live = new Set();           // user ids heard or named here since I came
    let lastRosterAt = 0;
    let lastWhoAt = 0;
    let wasSeated = false;
    let seatSig = "";
    let rosterTimer = 0, rosterAsked = 0, cancelRosterSend = null;
    let cancelHi = null, cancelWho = null;

    const cancelRoster = () => {
        clearTimeout(rosterTimer);
        rosterTimer = 0;
        if (cancelRosterSend) cancelRosterSend();
        cancelRosterSend = null;
    };
    const cancelAll = () => {
        cancelRoster();
        if (cancelHi) cancelHi();
        if (cancelWho) cancelWho();
        cancelHi = cancelWho = null;
    };

    // How many live tools users sit below me, the asker (if any) aside.
    const rank = (except) => {
        const me = mySeat(), id = myId();
        let n = 0;
        for (const u of live) {
            if (u === id || u === except) continue;
            const s = seatOf.get(u);
            if (s != null && s < me) n++;
        }
        return n;
    };

    const rosterIds = () => {
        const ids = [];
        for (const u of live) if (seatOf.has(u)) ids.push(u);
        if (!ids.includes(myId())) ids.unshift(myId());
        return ids.slice(0, MAX_IDS);
    };

    // A roster, after my rank's wait, unless any roster comes first.
    const scheduleRoster = (except) => {
        if (!canSend() || rosterTimer || cancelRosterSend) return;
        const asked = Date.now();
        rosterAsked = asked;
        rosterTimer = setTimeout(() => {
            rosterTimer = 0;
            const still = () => canSend() && lastRosterAt < asked && rosterAsked === asked;
            if (!still()) return;
            cancelRosterSend = wire.sendWhenFree(ctx, T_ROSTER,
                () => JSON.stringify({ v: 1, ver: String(ctx.manifest.version || ""), ids: rosterIds() }),
                still, () => { cancelRosterSend = null; });
        }, FIRST_MS + rank(except) * RANK_STEP_MS + jitter(JITTER_MS));
    };

    const sayHi = () => {
        if (cancelHi || !canSend()) return;
        const t = setTimeout(() => {
            cancelHi = wire.sendWhenFree(ctx, T_HI, hello, canSend, () => { cancelHi = null; });
        }, 300 + jitter(1200));
        cancelHi = () => { clearTimeout(t); cancelHi = null; };
    };

    const askWho = () => {
        if (cancelWho) return;
        const t = setTimeout(() => {
            cancelWho = wire.sendWhenFree(ctx, T_WHO, hello, () => {
                if (!canSend()) return false;
                lastWhoAt = Date.now();
                return true;
            }, () => { cancelWho = null; });
        }, 1000 + jitter(1000));
        cancelWho = () => { clearTimeout(t); cancelWho = null; };
    };

    offs.push(ctx.events.on("InteractionEvent", ({ event }) => {
        if (!event) return;
        const type = String(event.type || "");
        if (!type.startsWith("gpt.") && !type.startsWith("gpe.")) return;
        const from = Number(event.fromUserId) || 0;
        if (!isId(from)) return;
        readSeats();
        const self = from === myId();
        live.add(from);
        heardFrom(from);
        if (type === T_WHO && !self) {
            scheduleRoster(from);
        } else if (type === T_ROSTER) {
            lastRosterAt = Date.now();
            cancelRoster();
            const p = parse(event.payload);
            const ids = p && Array.isArray(p.ids) ? p.ids.slice(0, MAX_IDS).map(Number).filter(isId) : [];
            for (const id of ids) {
                if (!seatOf.has(id)) continue;
                live.add(id);
                if (id !== from) vouchedFor(id);
            }
            if (!self && !ids.includes(myId())) sayHi();
        }
        paint();
    }));

    /* ----- the smileys ----- */
    const showOn = () => ctx.settings.get("toolsUsers") !== false;
    const views = new Set();     // { el, user }
    function paint() {
        const on = showOn(), me = myId();
        for (const v of views) {
            const seat = v.el.closest(".iogc-PlayerPanel-portrait-container");
            const av = seat && seat.querySelector(".iogc-PlayerPanelAvatar-portrait");
            const id = v.user ? Number(v.user.id) : 0;
            const want = on && !!av && isId(id) && id !== me && isKnown(id);
            if (v.mark && (!want || v.mark.parentElement !== av)) { v.mark.remove(); v.mark = null; }
            if (want && !v.mark) {
                const m = document.createElement("span");
                m.className = "gpt-root gpt-tools-smiley";
                m.innerHTML = SMILEY;
                av.append(m);
                v.mark = m;
            }
        }
    }
    offs.push(ctx.ui.register("seat.badge", slot(ctx, (el, props) => {
        const v = { el, user: props && props.user, mark: null };
        views.add(v);
        paint();
        return {
            update(p) { v.user = p && p.user; paint(); },
            destroy() { views.delete(v); if (v.mark) v.mark.remove(); },
        };
    })));
    offs.push(ctx.settings.onChange("toolsUsers", paint));

    /* ----- the table, once a second ----- */
    const tick = () => {
        const t = tableKey();
        if (t !== table) {
            table = t;
            live = new Set();
            lastRosterAt = 0;
            wasSeated = false;
            seatSig = "";
            cancelAll();
        }
        readSeats();
        const seated = canSend();
        if (seated && !wasSeated) askWho();
        wasSeated = seated;
        const sig = [...seatOf.keys()].sort((a, b) => a - b).join(",");
        if (sig !== seatSig) {
            const first = !seatSig;
            seatSig = sig;
            // Someone sat or left: re-send a roster for watchers who came since
            // the last one, unless my own gpt.who (which draws one) is pending.
            if (!first && seated && !cancelWho && Date.now() - lastWhoAt > 10000
                    && Date.now() - lastRosterAt > REROSTER_MS) scheduleRoster(0);
        }
        paint();
    };
    const timer = setInterval(tick, 1000);
    tick();

    return () => {
        clearInterval(timer);
        cancelAll();
        clearTimeout(saveTimer);
        ctx.storage.local.set(KEY, known);
        offs.forEach((o) => o && o());
        for (const v of views) if (v.mark) v.mark.remove();
        views.clear();
    };
}
