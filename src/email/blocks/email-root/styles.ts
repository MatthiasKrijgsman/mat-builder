import type { CSSProperties } from "react";
import {
    cssColor,
    cssFontFamily,
    cssNumber,
    defaultTypography,
    paddingToCss,
    type SizeMode,
    symmetricSides,
    SYSTEM_FONT_STACK,
    typographyToCss,
    uniformSides,
    type SpacingValue,
    type TypographyValue,
} from "../../../style-props/index.ts";
import type { RichTextTheme } from "../../rich-text/styles.ts";
import type { EmailDarkColors } from "../../dark-mode.ts";

/*
 * Shared style mapping — the single source of truth consumed by BOTH the
 * editor render (index.tsx) and the output render (email.tsx), so visual
 * props can't drift (docs/06 §Two renders per block). Email-safe CSS only:
 * no flex/grid properties in these objects.
 */

/** The two width modes an email page has: a fixed measure, or edge to edge.
 *  No "percent"/"hug" — the page has nothing to be a fraction of, and nothing
 *  outside it to hug. */
export type EmailRootWidthMode = Extract<SizeMode, "fixed" | "full">;

/**
 * Document-wide text styles — the nearest an email has to Figma's shared
 * styles: every link and every heading in every text block follows these,
 * and a run's own formatting (a coloured word, a bold phrase) still wins.
 */
export interface EmailTextStyles {
    link: { color: string; underline: boolean };
    /** fontFamily "" = the base font; fontWeight is a CSS weight (400–700) */
    heading: { fontFamily: string; fontWeight: number };
}

export const defaultEmailTextStyles: EmailTextStyles = {
    link: { color: "#067df7", underline: true },
    heading: { fontFamily: "", fontWeight: 500 },
};

export interface EmailRootProps {
    /** Page background behind the email — content backgrounds belong to containers */
    backgroundColor: string;
    /** Fixed measure, or full-bleed content (documents written before the mode
     * existed have no value here and read as "fixed") */
    contentWidthMode: EmailRootWidthMode;
    /** Content width in px when the mode is "fixed" (~600 survives every client) */
    contentWidth: number;
    /** padding only — space between the page edge and the content container */
    spacing: SpacingValue;
    /** Base typography inherited by all content (alignment is per-block) */
    typography: TypographyValue;
    /** Link and heading styles shared by all copy. Optional: documents stored
     *  before the option read as the defaults, which are what they rendered with. */
    textStyles?: EmailTextStyles;
    /**
     * What the email asks of a client in dark mode (docs/06 §Dark mode).
     * "light" (the default, also for documents stored without the prop) asks
     * it not to recolor the email (color-scheme: light only, plus Outlook.com
     * overrides). "auto" leaves it to each client. "custom" ships a dark
     * version of the email — `darkColors`, and each image's dark picture —
     * for the clients that can be handed one.
     */
    colorScheme?: "auto" | "light" | "custom";
    /**
     * "custom" only: the author's dark counterpart per light color, keyed by
     * the color as the output writes it (`colorKey`) and by what it is used
     * for. A color with no entry gets a suggested one (`suggestDarkColor`).
     */
    darkColors?: EmailDarkColors;
    /**
     * Experimental, off unless set: keeps a button with a white label on a
     * solid fill as designed in Gmail's dark mode (a one-color gradient over
     * the fill plus CSS blend modes around the label — button/email.tsx).
     * Not verified on a device; if Gmail ever changes how it recolors, the
     * label could become unreadable.
     */
    gmailButtonFix?: boolean;
    /**
     * The preheader: the line an inbox shows after the subject. Emitted as
     * hidden text at the very top of the body, padded so the client does not
     * fill the rest of the line with the email's first visible words. May
     * hold merge-tag tokens. Empty = none.
     */
    previewText?: string;
    /** The document `<title>`: what a screen reader announces and a browser
     *  tab shows for the web version. May hold merge-tag tokens. Empty = none. */
    title?: string;
    /** BCP 47 language tag for `<html lang>` — it picks the screen reader's
     *  voice and the hyphenation rules. Empty or malformed reads as "en". */
    lang?: string;
}

export const emailRootDefaults: EmailRootProps = {
    backgroundColor: "#FFFFFF",
    contentWidthMode: "fixed",
    contentWidth: 600,
    colorScheme: "light",
    previewText: "",
    title: "",
    lang: "en",
    spacing: { padding: symmetricSides(24, 12), margin: uniformSides(0) },
    typography: { ...defaultTypography, fontFamily: SYSTEM_FONT_STACK },
    textStyles: defaultEmailTextStyles,
};

export const emailRootBodyStyles = (props: EmailRootProps): CSSProperties => {
    // Alignment stays per-block; the root only sets the base text style
    const { textAlign: _textAlign, ...baseTypography } = typographyToCss(props.typography);
    return {
        backgroundColor: cssColor(props.backgroundColor),
        margin: 0,
        ...paddingToCss(props.spacing),
        ...baseTypography,
    };
};

export const emailRootContainerStyles = (props: EmailRootProps): CSSProperties => ({
    // Full bleed still goes through maxWidth: react-email's <Container> ships a
    // 37.5em default that a plain `width` would not override.
    maxWidth: props.contentWidthMode === "full" ? "100%" : cssNumber(props.contentWidth, emailRootDefaults.contentWidth),
});

/** The fixed content width in px (the design width every px figure in the output is based on). */
export const emailRootContentWidth = (props: EmailRootProps): number =>
    Math.round(cssNumber(props.contentWidth, emailRootDefaults.contentWidth));

/** A BCP 47 tag as far as an attribute needs checking: letters, digits and hyphens. */
const LANG = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{1,8})*$/;

/** The `lang` the output declares — the stored tag when well-formed, else "en". */
export const emailRootLang = (props: EmailRootProps): string => {
    const lang = typeof props.lang === "string" ? props.lang.trim() : "";
    return LANG.test(lang) ? lang : "en";
};

const HEADING_WEIGHTS: readonly number[] = [400, 500, 600, 700];

/** The root's text styles as the theme every `RichText` in the document renders with. */
export const emailRootTextTheme = (props: Partial<EmailRootProps> | undefined): RichTextTheme => {
    const styles = props?.textStyles;
    const color = cssColor(styles?.link?.color) ?? defaultEmailTextStyles.link.color;
    const fontFamily = cssFontFamily(styles?.heading?.fontFamily);
    const weight = cssNumber(styles?.heading?.fontWeight, defaultEmailTextStyles.heading.fontWeight);
    return {
        link: { color, textDecoration: styles?.link?.underline === false ? "none" : "underline" },
        heading: {
            fontWeight: HEADING_WEIGHTS.includes(weight) ? weight : defaultEmailTextStyles.heading.fontWeight,
            ...(fontFamily ? { fontFamily } : {}),
        },
    };
};
