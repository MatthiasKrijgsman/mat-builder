import { addColorClasses, COLOR_KIND_PROPERTY, outlookDarkRules, type EmailColorKind } from "./color-classes.ts";

/*
 * "Keep light colors" (docs/06 §Dark mode) — asks mail clients not to
 * recolor the email in dark mode. Server-safe, a post-render pass over the
 * finished HTML.
 *
 * No email can switch dark mode off everywhere. What this does:
 *
 * - `color-scheme: light only` (meta tags + a :root rule). Apple Mail on
 *   macOS/iOS honours it and keeps the email as designed.
 * - Outlook.com (and Outlook's apps where they share its engine) recolor
 *   partially, and mark each element they changed with `data-ogsc` (text) /
 *   `data-ogsb` (background). Rules on those attributes put the original
 *   colors back: every inline text and background color in the output gets
 *   a class naming it, and `!important` rules per color restore it
 *   (./color-classes.ts §outlookDarkRules).
 *
 * Gmail's apps and classic Outlook for Windows invert regardless — nothing
 * in the HTML opts out there. The one known exception, white text on a solid
 * fill in Gmail, is the opt-in button fix (button/email.tsx).
 */

const LIGHT_ONLY_META =
    '<meta name="color-scheme" content="light only" /><meta name="supported-color-schemes" content="light only" />';

/** The kinds restored, with their class prefix. Borders are left alone: Outlook.com does not recolor them. */
const KINDS: readonly EmailColorKind[] = ["text", "background"];
const PREFIX: Record<EmailColorKind, string> = { text: "mb-lc", background: "mb-lb", border: "mb-lk" };

export function applyLightOnly(html: string): string {
    // One class per distinct value and kind, numbered in order of appearance
    const classes = new Map<string, string>();
    const rules: string[] = [];
    const marked = addColorClasses(html, KINDS, (kind, value) => {
        const key = `${kind}\u0000${value}`;
        let name = classes.get(key);
        if (!name) {
            name = `${PREFIX[kind]}${classes.size}`;
            classes.set(key, name);
            rules.push(outlookDarkRules(name, `${COLOR_KIND_PROPERTY[kind]}: ${value} !important;`));
        }
        return name;
    });

    const style = `<style>:root { color-scheme: light only; supported-color-schemes: light only; } ${rules.join(" ")}</style>`;
    return marked.replace(/<head\b[^>]*>/i, (open) => `${open}${LIGHT_ONLY_META}${style}`);
}
