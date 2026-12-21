import { hexToRgba, parseColorToHexOpacity } from "../style-props/color.ts";
import { cssColor } from "../style-props/sanitize.ts";
import {
    addColorClasses,
    COLOR_KIND_PROPERTY,
    collectColors,
    colorKey,
    EMAIL_COLOR_KINDS,
    outlookDarkRules,
    type EmailColorKind,
} from "./color-classes.ts";

/*
 * "Custom dark colors" (docs/06 §Dark mode) — the email ships a dark version
 * of itself, and clients that can be told about one show it. Server-safe, a
 * post-render pass over the finished HTML like ./light-only.ts.
 *
 * Every distinct inline color gets a dark counterpart — the author's, from
 * the root's `darkColors`, or a suggested one (`suggestDarkColor`) — and a
 * class to address it by. The dark values then ship three ways:
 *
 * - `@media (prefers-color-scheme: dark)`, with `color-scheme: light dark`
 *   declared so the client knows the email handles both. Apple Mail (macOS,
 *   iOS) and Outlook for Mac.
 * - The same rules under Outlook.com's `data-ogsc` / `data-ogsb` markers
 *   (./color-classes.ts §outlookDarkRules), for Outlook.com and the Outlook
 *   mobile apps — so they show the author's dark colors instead of their own.
 * - Not at all in Gmail (web: no dark recoloring; apps: their own inversion,
 *   untargetable), classic Outlook for Windows, Yahoo and AOL (which strip
 *   the media query). There the email is the light design, treated however
 *   that client treats any email.
 *
 * Images swap the same way (image/email.tsx): the dark picture ships hidden
 * and the same three mechanisms reveal it.
 */

/** The author's dark counterparts, keyed by the light color (`colorKey`) per kind. Absent = suggested. */
export type EmailDarkColors = Partial<Record<EmailColorKind, Record<string, string>>>;

/** Class on the picture shown in light mode, when the image has a dark counterpart. */
export const LIGHT_IMAGE_CLASS = "mb-light-img";
/** Class on the wrapper of the picture shown in dark mode — shipped hidden inline. */
export const DARK_IMAGE_CLASS = "mb-dark-img";

const DARK_META =
    '<meta name="color-scheme" content="light dark" /><meta name="supported-color-schemes" content="light dark" />';
const DARK_ROOT = ":root { color-scheme: light dark; supported-color-schemes: light dark; }";
const DARK_QUERY = "@media (prefers-color-scheme: dark)";

const PREFIX: Record<EmailColorKind, string> = { text: "mb-dc", background: "mb-db", border: "mb-dk" };

/* ── Gmail: the button fix ─────────────────────────────────────────── */

/*
 * Gmail's apps recolor an email in dark mode with no way to address them:
 * no media query, no marker attribute. One thing is known to survive — white
 * text on a solid fill (Rémi Parmentier's blend-mode technique, 2021):
 *
 * - the fill is repeated as a one-color `linear-gradient`, which Gmail does
 *   not treat as a background color and so leaves alone;
 * - the label sits in two wrappers, each black with a blend mode (screen
 *   outside, difference inside), which turn whatever Gmail made of the white
 *   text back into white. The rules are scoped `u + .body`: Gmail replaces
 *   the doctype with a `<u>` element, so they match nowhere else.
 *
 * White only — any other color shifts under the blend. It needs `<style>`,
 * so the Gmail apps on a non-Google account get neither half and recolor as
 * they always did. Opt-in (the root's `gmailButtonFix`) and NOT verified on
 * a device: it rests on undocumented behaviour.
 */

/** Class on `<body>`, for the Gmail-only selector. */
export const GMAIL_BODY_CLASS = "mb-body";
/** Class on an element whose fill is protected by a one-color gradient. */
export const GMAIL_FILL_CLASS = "mb-gf";
const GMAIL_SCREEN_CLASS = "mb-gs";
const GMAIL_DIFFERENCE_CLASS = "mb-gd";

/** The class names of the two wrappers around a protected label, outer first. */
export const GMAIL_BLEND_CLASSES = [GMAIL_SCREEN_CLASS, GMAIL_DIFFERENCE_CLASS] as const;

/** The `<style>` body the root emits when the fix is on. */
export const GMAIL_BLEND_CSS =
    `u + .${GMAIL_BODY_CLASS} .${GMAIL_SCREEN_CLASS} { background: #000; mix-blend-mode: screen; display: inline-block; } ` +
    `u + .${GMAIL_BODY_CLASS} .${GMAIL_DIFFERENCE_CLASS} { background: #000; mix-blend-mode: difference; display: inline-block; }`;

/** Is this color plain, opaque white — the one text color the blend keeps? */
export function isWhite(color: unknown): boolean {
    if (typeof color !== "string") return false;
    if (color.trim().toLowerCase() === "white") return true;
    const parsed = parseColorToHexOpacity(color);
    return parsed !== null && parsed.hex === "#ffffff" && parsed.opacity === 100;
}

/* ── Suggested dark colors ─────────────────────────────────────────── */

function hexToHsl(hex: string): [h: number, s: number, l: number] {
    const int = Number.parseInt(hex.slice(1), 16);
    const [r, g, b] = [(int >> 16) & 255, (int >> 8) & 255, int & 255].map((c) => c / 255);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h / 6, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
    const channel = (t: number): number => {
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        const x = ((t % 1) + 1) % 1;
        const v = x < 1 / 6 ? p + (q - p) * 6 * x : x < 1 / 2 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p;
        return Math.round(Math.min(1, Math.max(0, v)) * 255);
    };
    return `#${[channel(h + 1 / 3), channel(h), channel(h - 1 / 3)].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * The dark counterpart suggested for a color — what a document gets until
 * the author picks their own.
 *
 * A PARTIAL inversion, the policy that stays readable without knowing what
 * sits on what: light backgrounds go dark and dark text goes light, each
 * keeping its hue; everything already suited to a dark page — a dark or
 * brand-colored fill, white text on a button — is left alone. (A full
 * inversion would turn a dark button light under its still-white label.)
 * Colors it cannot parse (keywords) are left alone too.
 */
export function suggestDarkColor(value: string, kind: EmailColorKind): string {
    const parsed = parseColorToHexOpacity(value);
    if (!parsed) return value;
    const [h, s, l] = hexToHsl(parsed.hex);
    let dark: string | undefined;
    if (kind === "text") {
        // Dark text → light: black lands just short of white, mid-tones a little lighter
        if (l < 0.5) dark = hslToHex(h, s, 0.93 - l * 0.36);
    } else if (kind === "background") {
        // Light fills → dark, keeping their ORDER: the lighter of two light
        // fills stays the lighter of the two, so a white card still lifts off
        // a grey page. White lands on a soft near-black; tints keep a trace
        // of their hue.
        if (l > 0.5) dark = hslToHex(h, s * 0.5, 0.07 + (l - 0.5) * 0.18);
    } else if (l > 0.5) {
        // Light strokes → a dim line that still reads on a dark fill
        dark = hslToHex(h, s * 0.5, 0.2 + (1 - l) * 0.4);
    }
    return dark ? hexToRgba(dark, parsed.opacity) : value;
}

/** The dark color in effect for a light one: the author's when it is a color, else the suggestion. */
export function darkColorFor(value: string, kind: EmailColorKind, overrides: EmailDarkColors | undefined): string {
    const chosen = cssColor(overrides?.[kind]?.[colorKey(value)]);
    return chosen ?? suggestDarkColor(value, kind);
}

/* ── The pass ──────────────────────────────────────────────────────── */

/** Every distinct inline color of rendered email HTML, per kind — what a dark palette is built over. */
export function collectEmailColors(html: string): Record<EmailColorKind, string[]> {
    return collectColors(html, EMAIL_COLOR_KINDS);
}

export function applyDarkColors(html: string, overrides?: EmailDarkColors): string {
    const classes = new Map<string, string | null>();
    const dark: string[] = [];
    const outlook: string[] = [];
    const marked = addColorClasses(html, EMAIL_COLOR_KINDS, (kind, value) => {
        const key = `${kind}\u0000${colorKey(value)}`;
        if (classes.has(key)) return classes.get(key) ?? undefined;
        const target = darkColorFor(value, kind, overrides);
        // A color that stays as it is needs no class and no rule
        if (colorKey(target) === colorKey(value)) {
            classes.set(key, null);
            return undefined;
        }
        const name = `${PREFIX[kind]}${classes.size}`;
        classes.set(key, name);
        const declaration = `${COLOR_KIND_PROPERTY[kind]}: ${target} !important;`;
        dark.push(`.${name} { ${declaration} }`);
        outlook.push(outlookDarkRules(name, declaration));
        return name;
    });

    // The image swap, only when a dark picture actually shipped
    if (marked.includes(`class="${DARK_IMAGE_CLASS}"`)) {
        const show = "display: block !important; max-height: none !important; overflow: visible !important;";
        const hide = "display: none !important;";
        dark.push(`.${DARK_IMAGE_CLASS} { ${show} }`, `.${LIGHT_IMAGE_CLASS} { ${hide} }`);
        outlook.push(outlookDarkRules(DARK_IMAGE_CLASS, show), outlookDarkRules(LIGHT_IMAGE_CLASS, hide));
    }

    // The one-color gradient that protects a fill in Gmail (above) would
    // paint over a dark fill here: clients that take the dark version drop it
    if (marked.includes(GMAIL_FILL_CLASS)) {
        const drop = "background-image: none !important;";
        dark.push(`.${GMAIL_FILL_CLASS} { ${drop} }`);
        outlook.push(outlookDarkRules(GMAIL_FILL_CLASS, drop));
    }

    const style = `<style>${DARK_ROOT} ${DARK_QUERY} { ${dark.join(" ")} } ${outlook.join(" ")}</style>`;
    return marked.replace(/<head\b[^>]*>/i, (open) => `${open}${DARK_META}${style}`);
}

/* ── Preview ───────────────────────────────────────────────────────── */

/**
 * Pins rendered HTML to one scheme, for a preview: the dark rules always on,
 * or always off — whatever the viewer's own system is set to. Only rewrites
 * what `applyDarkColors` wrote, so any other HTML passes through unchanged.
 */
export function forceColorScheme(html: string, scheme: "light" | "dark"): string {
    return html
        .split(DARK_QUERY)
        .join(scheme === "dark" ? "@media all" : "@media not all")
        .split(DARK_ROOT)
        .join(`:root { color-scheme: ${scheme}; }`)
        .split(DARK_META)
        .join(`<meta name="color-scheme" content="${scheme}" />`);
}
