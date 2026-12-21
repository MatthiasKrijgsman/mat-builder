/*
 * Finding the colors in rendered email HTML — shared by the two dark-mode
 * passes (./light-only.ts, ./dark-mode.ts; docs/06 §Dark mode). Server-safe.
 *
 * Every color in the output is an inline declaration, and an inline style
 * cannot be overridden from a `<style>` rule without something to select the
 * element by. So a pass walks every tag carrying a `style` attribute, reads
 * the colors it declares, and adds a class per color it wants to address.
 *
 * Both passes run on the HTML BEFORE the Outlook conditional comments are
 * expanded (./mso.ts), so VML markup — still encoded in its markers — keeps
 * its own colors. A string pass over React's output, which always
 * double-quotes `style`.
 */

/** What a color is used for on an element. */
export type EmailColorKind = "text" | "background" | "border";

export const EMAIL_COLOR_KINDS: readonly EmailColorKind[] = ["text", "background", "border"];

/** The CSS property a rule sets to override each kind. */
export const COLOR_KIND_PROPERTY: Record<EmailColorKind, string> = {
    text: "color",
    background: "background-color",
    border: "border-color",
};

const TAG_WITH_STYLE = /<([a-zA-Z][\w-]*)(\s[^<>]*?)?\sstyle="([^"]*)"([^<>]*)>/g;

/** The value of `property` in an inline style string (the last one wins, as in CSS). */
function declared(style: string, property: string): string | undefined {
    let value: string | undefined;
    for (const part of style.split(";")) {
        const colon = part.indexOf(":");
        if (colon < 0) continue;
        if (part.slice(0, colon).trim().toLowerCase() === property) value = part.slice(colon + 1).trim();
    }
    return value;
}

const usable = (value: string | undefined): string | undefined =>
    value && value !== "inherit" && value !== "transparent" && value !== "none" && !/[{}<>]/.test(value) ? value : undefined;

/** `1px solid #e4e4e7` → `#e4e4e7`. The builder writes every border as width, style, color. */
const BORDER_SHORTHAND = /^\S+\s+(?:solid|dashed|dotted)\s+(.+)$/i;
const BORDER_PROPERTIES = ["border", "border-top", "border-right", "border-bottom", "border-left"];

/** The color an inline style declares for `kind`, or undefined. */
export function readColor(style: string, kind: EmailColorKind): string | undefined {
    if (kind === "text") return usable(declared(style, "color"));
    if (kind === "background") return usable(declared(style, "background-color"));
    const explicit = usable(declared(style, "border-color"));
    if (explicit) return explicit;
    // One stroke color per element in this builder, so the first side found speaks for all
    for (const property of BORDER_PROPERTIES) {
        const match = BORDER_SHORTHAND.exec(declared(style, property) ?? "");
        const color = usable(match?.[1].trim());
        if (color) return color;
    }
    return undefined;
}

/** Entities in a style attribute are React's escaping; CSS needs the characters. */
const decodeStyle = (style: string): string => style.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

/**
 * Calls `classFor` for every color on every styled tag and adds the class
 * names it returns to the tag (merging into an existing `class`). Returning
 * undefined leaves that color unaddressed.
 */
export function addColorClasses(
    html: string,
    kinds: readonly EmailColorKind[],
    classFor: (kind: EmailColorKind, value: string) => string | undefined,
): string {
    return html.replace(TAG_WITH_STYLE, (tag, name: string, before = "", style: string, after: string) => {
        const css = decodeStyle(style);
        const added = kinds
            .map((kind) => {
                const value = readColor(css, kind);
                return value ? classFor(kind, value) : undefined;
            })
            .filter((cls): cls is string => cls !== undefined);
        if (added.length === 0) return tag;
        const attributes = `${before}${after}`;
        const existing = /\sclass="([^"]*)"/.exec(attributes);
        if (existing) return tag.replace(existing[0], ` class="${existing[1]} ${added.join(" ")}"`);
        return `<${name} class="${added.join(" ")}"${tag.slice(name.length + 1)}`;
    });
}

/** Every distinct color the HTML declares inline, per kind, in order of appearance. */
export function collectColors(html: string, kinds: readonly EmailColorKind[] = EMAIL_COLOR_KINDS): Record<EmailColorKind, string[]> {
    const found: Record<EmailColorKind, string[]> = { text: [], background: [], border: [] };
    const seen = new Set<string>();
    addColorClasses(html, kinds, (kind, value) => {
        const key = `${kind}\u0000${colorKey(value)}`;
        if (!seen.has(key)) {
            seen.add(key);
            found[kind].push(colorKey(value));
        }
        return undefined;
    });
    return found;
}

/** How a color is keyed in a dark palette: lowercase, no whitespace — `#FFF` and `rgba(0, 0, 0, .5)` have one spelling each. */
export const colorKey = (value: string): string => value.trim().toLowerCase().replace(/\s+/g, "");

/**
 * Outlook.com (and the Outlook apps on its engine) marks every element whose
 * colors it changed in dark mode with `data-ogsc` (text) or `data-ogsb`
 * (background). It only honours an attribute selector standing alone or on
 * an element type — `.class[data-ogsb]` never matches — so a rule has to be
 * written as "under any element Outlook touched". Both markers, as separate
 * rules: one selector the webmail rejects must not take the other with it.
 */
export function outlookDarkRules(className: string, declaration: string): string {
    return `[data-ogsc] .${className} { ${declaration} } [data-ogsb] .${className} { ${declaration} }`;
}
