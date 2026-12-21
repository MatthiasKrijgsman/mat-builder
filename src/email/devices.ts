import { createElement, type ReactElement } from "react";
import { visibilityDevices, type BlockVisibility } from "../core/visibility.ts";
import { MOBILE_BREAKPOINT } from "./blocks/container/styles.ts";
import { hideFromMso } from "./mso.ts";

/*
 * Device visibility in the output — docs/06 §Device visibility.
 *
 * A block set to "desktop" or "mobile" (`BlockVisibility.devices`) ships in
 * the email either way; a media query picks which one shows. That makes the
 * fallbacks the thing to get right, because a good share of clients never
 * run the query:
 *
 * - "desktop" (hidden on phones): rendered normally, hidden by the query.
 *   Where `<style>` is dropped (the Gmail apps on non-Gmail accounts) it
 *   simply stays visible on phones too.
 * - "mobile" (shown on phones only): rendered hidden INLINE and revealed by
 *   the query, so a client without the query never shows it — the safe
 *   direction, since the desktop layout is the one designed to stand alone.
 *   Outlook on Windows ignores `display: none` on anything holding a table,
 *   so it never receives the block at all (a `[if !mso]` comment).
 *
 * Both are a wrapper div around the block's own output. The parts of a table
 * (rows, cells) cannot be wrapped in a div and are left alone.
 *
 * Server-safe.
 */

/** Hidden below the breakpoint. */
export const HIDE_MOBILE_CLASS = "mb-hide-mobile";
/** Shown only below the breakpoint. */
export const SHOW_MOBILE_CLASS = "mb-show-mobile";

/** Block types whose output is table structure — a wrapper div would be parsed out of the table. */
const UNWRAPPABLE: readonly string[] = ["email-root", "table-row", "table-cell"];

/** The block's output inside its device wrapper, or untouched when it shows everywhere. */
export function wrapForDevices(
    rendered: ReactElement | null,
    node: { type: string; visibility?: BlockVisibility },
): ReactElement | null {
    const devices = visibilityDevices(node.visibility);
    if (!rendered || devices === "all" || UNWRAPPABLE.includes(node.type)) return rendered;
    if (devices === "desktop") return createElement("div", { className: HIDE_MOBILE_CLASS }, rendered);
    return hideFromMso(
        createElement(
            "div",
            {
                className: SHOW_MOBILE_CLASS,
                style: { display: "none", maxHeight: 0, overflow: "hidden", msoHide: "all" },
            },
            rendered,
        ),
    );
}

/**
 * The `<style>` body for the device wrappers the document uses: empty when
 * none does, so most emails ship nothing for this. Scans stored nodes, like
 * `responsiveStackingCss`.
 */
export function deviceVisibilityCss(blocks: Record<string, { type: string; visibility?: BlockVisibility }>): string {
    let hides = false;
    let shows = false;
    for (const node of Object.values(blocks)) {
        if (UNWRAPPABLE.includes(node.type)) continue;
        const devices = visibilityDevices(node.visibility);
        if (devices === "desktop") hides = true;
        else if (devices === "mobile") shows = true;
    }
    if (!hides && !shows) return "";
    return (
        `@media only screen and (max-width: ${MOBILE_BREAKPOINT}px) {` +
        (hides ? ` .${HIDE_MOBILE_CLASS} { display: none !important; max-height: 0 !important; overflow: hidden !important; }` : "") +
        (shows ? ` .${SHOW_MOBILE_CLASS} { display: block !important; max-height: none !important; overflow: visible !important; }` : "") +
        " }"
    );
}
