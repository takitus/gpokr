/* Groups at the two ends of ui2's controls bar (the strip under the table)
 * that features put their own controls in: 🥳 celebrate on the left, share
 * hand on the right. ui2 has no slot there, so the groups are kept in place
 * by hand, out of the bar's flow (style.css), so ui2's own buttons never
 * move.
 *
 * attach(el, order, side) puts el in that side's group, ordered by order,
 * and is cheap enough to call every frame; detach(el) takes it out, and a
 * group goes when it is empty. */

const BAR = "#GGame .iogc-Controls";

export const bar = () => document.querySelector(BAR);

function group(side, make) {
    const b = bar();
    if (!b) return null;
    const cls = "gpt-controls-" + side;
    let box = b.querySelector(":scope > ." + cls);
    if (!box && make) {
        box = document.createElement("div");
        box.className = "gpt-root gpt-controls-group " + cls;
        b.prepend(box);
    }
    return box;
}

export function attach(el, order, side = "left") {
    const box = group(side, true);
    if (!box) { detach(el); return false; }
    el.dataset.gptOrder = order;
    if (el.parentNode !== box) {
        const next = [...box.children].find((k) => Number(k.dataset.gptOrder) > order);
        box.insertBefore(el, next || null);
    }
    return true;
}

export function detach(el) {
    const box = el.parentNode;
    el.remove();
    if (box && box.classList && box.classList.contains("gpt-controls-group") && !box.children.length) box.remove();
}

/* Whether ui2's betting buttons are up (my turn, or pre-action choices):
 * then the left group must stay narrow enough to clear them. */
export function bettingShown() {
    const b = bar();
    const btn = b && b.querySelector(".gbetting-controls .ui-actions button");
    return !!(btn && btn.getBoundingClientRect().width);
}
