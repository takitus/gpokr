/* The interaction channel (POST /table/interact) is the only way GPokr Tools
 * clients reach each other, and the server allows each user one send per 2 s,
 * dropping anything sooner without a word. Everything that sends on it goes
 * through here, so a background message (features/toolsUsers.js) never
 * silently eats a throw, and a throw is never stepped on by one. */

export const GAP_MS = 2000;
let lastAt = 0;

/* ms until a send would clear the server's window (plus a margin for clock
 * and network jitter, so a send right at the edge is not lost). */
export function waitLeft(gap = GAP_MS + 100) {
    return Math.max(0, gap - (Date.now() - lastAt));
}

const LOG = (...a) => console.log("[gpokr-tools wire]", ...a);

// The players' names, for the log: user id -> name.
function nameOf(ctx, id) {
    const st = (ctx.state && ctx.state.get()) || {};
    if (st.user && Number(st.user.id) === Number(id)) return "me";
    for (const p of ((st.gameInfo || {}).playerInfo || [])) {
        if (p && p.user && Number(p.user.id) === Number(id)) return p.user.name || p.user.username || String(id);
    }
    return id ? "#" + id : "table";
}
function shown(payload) {
    if (typeof payload !== "string") return payload;
    try { return JSON.parse(payload); } catch (e) { return payload; }
}

/* Logs every message on the interaction channel that reaches this table,
 * from anyone (my own come back too, as the server broadcasts them). */
export function logIncoming(ctx) {
    return ctx.events.on("InteractionEvent", ({ event }) => {
        if (!event) return;
        LOG("recv", event.type, "from", nameOf(ctx, event.fromUserId),
            "to", nameOf(ctx, event.toUserId), shown(event.payload));
    });
}

export function send(ctx, type, payload = "", toUserId = 0) {
    lastAt = Date.now();
    LOG("send", type, "to", nameOf(ctx, toUserId), shown(payload));
    ctx.actions.interact(type, payload, toUserId);
}

/* Sends once the window is clear, if still() says it is still wanted then;
 * done() runs after that attempt either way. The first try is deferred, so the
 * returned cancel is always in the caller's hands before done() can run.
 * For background messages only: a click should fail visibly, not queue. */
export function sendWhenFree(ctx, type, payload, still = () => true, done = () => {}) {
    let timer = 0;
    const go = () => {
        const w = waitLeft();
        if (w > 0) { timer = setTimeout(go, w); return; }
        timer = 0;
        try {
            if (still()) send(ctx, type, typeof payload === "function" ? payload() : payload, 0);
        } finally { done(); }
    };
    timer = setTimeout(go, 0);
    return () => { if (timer) { clearTimeout(timer); timer = 0; done(); } };
}
