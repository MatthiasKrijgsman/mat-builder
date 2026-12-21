import type { CSSProperties } from "react";
import {
    backgroundToCss,
    cssNumber,
    borderToCss,
    DEFAULT_WIDTH_PCT,
    defaultBackground,
    defaultBorder,
    defaultEffects,
    defaultLayout,
    defaultSize,
    defaultTypography,
    effectsToCss,
    horizontalToTextAlign,
    normalizeBorderWidth,
    paddingToCss,
    sideShorthand,
    symmetricSides,
    typographyToCss,
    uniformSides,
    verticalAlignToCss,
    type BackgroundValue,
    type BorderValue,
    type EffectsValue,
    type LayoutValue,
    type SizeValue,
    type SpacingValue,
    type TypographyValue,
} from "../../../style-props/index.ts";

export interface EmailButtonProps {
    label: string;
    href: string;
    size: SizeValue;
    background: BackgroundValue;
    border: BorderValue;
    typography: TypographyValue;
    spacing: SpacingValue;
    layout: LayoutValue;
    effects: EffectsValue;
}

export const emailButtonDefaults: EmailButtonProps = {
    label: "Click me",
    href: "https://example.com",
    size: defaultSize,
    background: { ...defaultBackground, type: "solid", color: "#18181b" },
    border: { ...defaultBorder, radius: 6 },
    typography: { ...defaultTypography, color: "#ffffff", align: "center" },
    // padding = inner button padding, margin = space around the button
    spacing: { padding: symmetricSides(12, 20), margin: uniformSides(0) },
    // "auto": the button sits where its parent container aligns it (../../align.ts)
    layout: { ...defaultLayout, horizontal: "auto" },
    effects: defaultEffects,
};

export const emailButtonStyles = (props: EmailButtonProps): CSSProperties => ({
    ...backgroundToCss(props.background),
    ...borderToCss(props.border),
    ...typographyToCss(props.typography),
    ...paddingToCss(props.spacing),
    fontWeight: 600,
    textDecoration: "none",
    // "full" stretches the anchor itself; fixed/percent size the inline-block; hug fits the label
    display: props.size?.width === "full" ? "block" : "inline-block",
    width:
        props.size?.width === "fixed" ? props.size.widthPx
        : props.size?.width === "percent" ? `${props.size.widthPct ?? DEFAULT_WIDTH_PCT}%`
        : undefined,
    boxSizing: "border-box",
    ...effectsToCss(props.effects),
});

/** The alignment wrapper around the button — outer margin is emitted as wrapper
 *  padding because Outlook ignores margins on tables. */
export const emailButtonWrapperStyles = (props: EmailButtonProps): CSSProperties => ({
    textAlign: horizontalToTextAlign(props.layout?.horizontal ?? "start"),
    ...verticalAlignToCss(props.layout),
    padding: props.spacing ? sideShorthand(props.spacing.margin) : undefined,
});

/*
 * Advance widths of a bold sans (Arial Bold, per 1000 units of font size).
 * Nothing measures text server-side, so a Hug button's width is estimated
 * from these: close for Arial/Helvetica, and a little generous for the
 * narrower system fonts — a column that is a few px too wide beats a label
 * that wraps.
 */
const NARROW = 278; // i j l I . , : ; ! ' | and the space
const GLYPH_WIDTHS: Record<string, number> = {
    f: 333, t: 333, r: 389, "-": 333, "(": 333, ")": 333, "[": 333, "]": 333, '"': 474,
    a: 556, c: 556, e: 556, k: 556, s: 556, v: 556, x: 556, y: 556, z: 500,
    b: 611, d: 611, g: 611, h: 611, n: 611, o: 611, p: 611, q: 611, u: 611,
    m: 889, w: 778,
    A: 722, B: 722, C: 722, D: 722, H: 722, K: 722, N: 722, R: 722, U: 722,
    E: 667, P: 667, S: 667, V: 667, X: 667, Y: 667,
    F: 611, L: 611, T: 611, Z: 611, J: 556,
    G: 778, O: 778, Q: 778, M: 833, W: 944,
    "&": 722, "@": 975, "%": 889, "+": 584, "=": 584, "<": 584, ">": 584, "?": 611, "/": 278, "→": 1000,
};
const glyphWidth = (char: string): number =>
    GLYPH_WIDTHS[char] ??
    (/[ijlI.,:;!'|\s]/.test(char) ? NARROW
    : /[0-9$#*_~]/.test(char) ? 556
    // Anything else — accented Latin, other scripts, emoji — at a wide average
    : char.charCodeAt(0) > 0x2e7f ? 1000
    : 620);

/** The width (px) of `text` set in a bold sans at `fontSize`, estimated. */
export function estimateTextWidth(text: string, fontSize: number, letterSpacing = 0): number {
    let units = 0;
    let count = 0;
    for (const char of text) {
        units += glyphWidth(char);
        count += 1;
    }
    return (units / 1000) * fontSize + count * letterSpacing;
}

/**
 * A Hug button's width in px, estimated from its label — nothing measures
 * text server-side. What the Outlook VML shape is sized with, and what an
 * auto row budgets for the button's column. Capped at `room`.
 */
export function estimateButtonWidth(props: EmailButtonProps, room: number): number {
    const fontSize = cssNumber(props.typography?.fontSize, defaultTypography.fontSize);
    const letterSpacing = cssNumber(props.typography?.letterSpacing);
    const padding = props.spacing?.padding;
    const border = normalizeBorderWidth(props.border?.width);
    const label = typeof props.label === "string" ? props.label : "";
    return Math.min(
        room,
        Math.ceil(
            estimateTextWidth(label, fontSize, letterSpacing) +
                cssNumber(padding?.left) +
                cssNumber(padding?.right) +
                cssNumber(border.left) +
                cssNumber(border.right),
        ),
    );
}
