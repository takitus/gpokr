/* Every chat line ui2 shows at the table, now and as they arrive. ui2 can
 * swap the chat pane out (a table change, a redraw), so it is looked for
 * again every second and the observer moved to the new one.
 *
 * onRow(row) runs once for each .iogc-chatRow on screen when the pane is
 * found, then for each that is added; rows() lists the current ones. */

export const PANE = "#GGame .iogc-ChatPanel .iogc-MessagePanel-messages";

export function watchChatRows(onRow) {
    let pane = null, observer = null;
    const each = (root) => { for (const row of root.querySelectorAll(".iogc-chatRow")) onRow(row); };
    const attach = () => {
        const next = document.querySelector(PANE);
        if (next === pane) return;
        if (observer) observer.disconnect();
        pane = next;
        observer = null;
        if (!pane) return;
        each(pane);
        observer = new MutationObserver((muts) => {
            for (const m of muts) for (const n of m.addedNodes) {
                if (n.nodeType !== 1) continue;
                const row = n.closest(".iogc-chatRow");
                if (row) onRow(row); else each(n);
            }
        });
        observer.observe(pane, { childList: true, subtree: true });
    };
    attach();
    const timer = setInterval(attach, 1000);
    return {
        rows: () => (pane ? [...pane.querySelectorAll(".iogc-chatRow")] : []),
        stop() { clearInterval(timer); if (observer) observer.disconnect(); observer = null; },
    };
}
