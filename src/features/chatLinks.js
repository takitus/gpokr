/* Clickable chat links (the "chatLinks" switch), as the classic add-on had
 * them. ui2 escapes a chat message to plain text, so a URL someone posts can
 * only be copied. This turns any http(s):// or www. address in a chat line
 * into a link that opens in a new tab.
 *
 * ui2 writes each line's HTML once and leaves it alone, so the text nodes
 * are rewritten in place: the line reads the same (textContent is unchanged),
 * names and anything already a link are skipped, and a line ui2 redraws is
 * simply linked again when it comes back. Only http and https ever become
 * links; anything that does not parse as a URL stays text. */

import { watchChatRows } from "../lib/chatPane.js";

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>()]+/gi;
const HAS_URL = /\b(?:https?:\/\/|www\.)/i;
const TRAILING = /[.,!?;:'")\]}>]+$/;   // punctuation after a URL is not part of it
const SKIP = "a, .iogc-chatProfileLink, button";

function linkText(t) {
    const text = t.nodeValue;
    let m, last = 0, frag = null;
    URL_RE.lastIndex = 0;
    while ((m = URL_RE.exec(text))) {
        let raw = m[0];
        const trail = raw.match(TRAILING);
        if (trail) raw = raw.slice(0, -trail[0].length);
        const href = /^www\./i.test(raw) ? "https://" + raw : raw;
        let ok = false;
        try { const u = new URL(href); ok = u.protocol === "http:" || u.protocol === "https:"; } catch (e) { /* not a URL */ }
        if (!ok) continue;
        if (!frag) frag = document.createDocumentFragment();
        frag.append(text.slice(last, m.index));
        const a = document.createElement("a");
        a.href = href;
        a.textContent = raw;
        a.target = "_blank";
        a.rel = "noopener noreferrer nofollow";
        a.className = "gpt-chat-link";
        frag.append(a);
        last = m.index + raw.length;
    }
    if (!frag) return;
    frag.append(text.slice(last));
    t.replaceWith(frag);
}

function linkLine(row) {
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT, {
        acceptNode(t) {
            const p = t.parentElement;
            if (p && p.closest(SKIP)) return NodeFilter.FILTER_REJECT;
            return HAS_URL.test(t.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        },
    });
    const found = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) found.push(n);
    found.forEach(linkText);
}

export function startChatLinks() {
    const watch = watchChatRows(linkLine);
    // A link opens its page and does nothing else: ui2's row handlers (the
    // reaction picker) do not get the click.
    const onClick = (e) => {
        if (e.target.closest && e.target.closest("a.gpt-chat-link")) e.stopPropagation();
    };
    document.addEventListener("click", onClick, true);

    return () => {
        watch.stop();
        document.removeEventListener("click", onClick, true);
        // Back to plain text, as ui2 drew it.
        for (const a of document.querySelectorAll("a.gpt-chat-link")) a.replaceWith(a.textContent);
        for (const row of watch.rows()) row.normalize();
    };
}
