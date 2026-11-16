/* ui2's table canvas is one pixi application: the felt, the board, every
 * seat's cards and chips. Its background is transparent, so whatever is
 * behind the canvas shows wherever pixi draws nothing. That is what lets the
 * 3D table sit under it: hide pixi's felt sprite, and ours shows through with
 * ui2's cards and chips still drawn on top.
 *
 * The application is not exported anywhere; it is found through the React
 * tree that owns the canvas. Best effort: if ui2 changes shape, nothing is
 * found and the caller leaves the 2D felt alone. */

function fiberOf(el) {
    const k = el && Object.keys(el).find((n) => n.startsWith("__reactFiber"));
    return k ? el[k] : null;
}

export function findPixiApp() {
    const cv = document.querySelector("#GGame [data-table-shape] canvas");
    let f = fiberOf(cv && cv.parentElement);
    const seen = new Set();
    let app = null;
    const look = (o, depth) => {
        if (app || !o || typeof o !== "object" || seen.has(o) || depth > 3) return;
        seen.add(o);
        if (o.stage && o.renderer && o.ticker) { app = o; return; }
        for (const k of Object.keys(o).slice(0, 40)) {
            try { look(o[k], depth + 1); } catch (e) { /* getters can throw */ }
            if (app) return;
        }
    };
    for (let i = 0; f && i < 12 && !app; i++, f = f.return) {
        look(f.memoizedProps, 0);
        for (let h = f.memoizedState, j = 0; h && j < 30 && !app; h = h.next, j++) look(h.memoizedState, 0);
        if (f.stateNode && !(f.stateNode instanceof Node)) look(f.stateNode, 0);
    }
    return app && app.renderer && app.renderer.view && app.renderer.view.canvas === cv ? app : (app || null);
}

/* The felt: the first layer of the scene, a container holding one sprite,
 * as wide as the table. */
export function findFelt(app) {
    const root = app && app.stage && app.stage.children[0];
    const layer = root && root.children && root.children[0];
    const sprite = layer && layer.children && layer.children.length === 1 ? layer.children[0] : null;
    if (!sprite || !sprite.texture) return null;
    const b = sprite.getBounds ? sprite.getBounds() : null;
    const w = app.renderer.width / (app.renderer.resolution || 1);
    return b && b.width > w * 0.6 ? sprite : null;
}

/* How much bigger than its usual size ui2 is drawing the table right now.
 * ui2 scales the whole table with the window (its --table-scale; players can
 * turn the scaling off in its settings), and draws its chips and cards at that
 * scale. The sizes we draw at in CSS px (chip diameter and thickness, card
 * thickness, the value plates) were tuned at a table scale of about 1.2, the
 * usual window, so they are multiplied by this to keep step with ui2's own. */
const TUNED_AT = 1.2;
export function tableSizeScale() {
    const el = document.querySelector("#GGame .iogc-TableLayout");
    const v = el ? parseFloat(getComputedStyle(el).getPropertyValue("--table-scale")) : NaN;
    return isFinite(v) && v > 0 ? v / TUNED_AT : 1;
}
