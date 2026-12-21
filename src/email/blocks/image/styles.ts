import type { CSSProperties } from "react";
import {
    borderToCss,
    DEFAULT_WIDTH_PCT,
    defaultBorder,
    defaultEffects,
    defaultLayout,
    defaultSpacing,
    effectsToCss,
    cssKeyword,
    cssNumber,
    normalizeBorderWidth,
    paddingToCss,
    sideShorthand,
    verticalAlignToCss,
    type BorderValue,
    type EffectsValue,
    type LayoutValue,
    type SizeValue,
    type SpacingValue,
} from "../../../style-props/index.ts";
import { toPlacement, type Placement } from "../../align.ts";

/**
 * How the picture fills a box whose width AND height are both set (Figma's
 * image fill modes): "cover" fills the box and crops what overflows,
 * "contain" fits the whole picture inside it, "fill" stretches it to the box.
 */
export type ImageFit = "cover" | "contain" | "fill";

export const IMAGE_FITS: readonly ImageFit[] = ["cover", "contain", "fill"];

export interface EmailImageProps {
    src: string;
    alt: string;
    /** Optional link target — wraps the image in an anchor */
    href: string;
    /**
     * The picture shown in dark mode instead of `src` — a light logo for a
     * dark page, say. Only used when the email's dark mode is "Custom dark
     * colors" (docs/06 §Dark mode): it ships hidden next to the light one and
     * the clients that take a dark version swap the two. Empty = no swap.
     */
    darkSrc?: string;
    /** width: fixed px (capped at 100%), full, % of available width, or hug (intrinsic) */
    size: SizeValue;
    /**
     * Only matters once the height is fixed. Absent on documents stored
     * before the option existed, which read as "fill" — the stretch every
     * fixed-height image had; new images are created with "cover".
     */
    fit?: ImageFit;
    /** horizontal = where the picture sits in its parent: "auto" follows the
     *  parent container's alignment (resolved by the parent before render —
     *  ../../align.ts), any other value overrides it (margin-auto technique) */
    layout: LayoutValue;
    border: BorderValue;
    /** padding on the picture; margin = space around it, emitted as padding on
     *  a wrapper (the picture's own margin axis is the alignment auto-margins) */
    spacing: SpacingValue;
    effects: EffectsValue;
}

export const emailImageDefaults: EmailImageProps = {
    src: "",
    alt: "",
    href: "",
    darkSrc: "",
    size: { width: "fixed", widthPx: 552, height: "hug", heightPx: 100 },
    // No `fit` here: defaults are filled in under stored props on both
    // surfaces, so a default would re-crop every image stored before the
    // option. New images get "cover" from the block's onCreate instead.
    layout: { ...defaultLayout, horizontal: "auto" },
    border: defaultBorder,
    spacing: defaultSpacing,
    effects: defaultEffects,
};

const hasInset = (props: EmailImageProps): boolean => {
    const padding = props.spacing?.padding;
    const border = normalizeBorderWidth(props.border?.width);
    return [padding?.top, padding?.right, padding?.bottom, padding?.left, border.top, border.right, border.bottom, border.left].some(
        (side) => cssNumber(side) > 0,
    );
};

/** The fit in effect: none while the height follows the picture. */
export const emailImageFit = (props: EmailImageProps): ImageFit | undefined =>
    props.size?.height === "fixed" ? cssKeyword(props.fit, IMAGE_FITS, "fill") : undefined;

/** Where the picture sits. A document stored before images had a layout
 *  centred them; an unresolved "auto" (a parent that does not place) is start. */
export const emailImagePlacement = (props: EmailImageProps): Placement =>
    props.layout?.horizontal === undefined ? "center" : toPlacement(props.layout.horizontal);

export const emailImageStyles = (props: EmailImageProps): CSSProperties => {
    const horizontal = emailImagePlacement(props);
    const fit = emailImageFit(props);
    return {
        width:
            props.size?.width === "fixed" ? props.size.widthPx
            : props.size?.width === "full" ? "100%"
            : props.size?.width === "percent" ? `${props.size.widthPct ?? DEFAULT_WIDTH_PCT}%`
            : "auto",
        maxWidth: "100%",
        height: props.size?.height === "fixed" ? props.size.heightPx : "auto",
        // Crop or letterbox instead of stretching. Where a client drops
        // object-fit (Yahoo, the Gmail apps on non-Gmail accounts) the picture
        // stretches to the box as "fill" does; Outlook on Windows never sees
        // the height at all (email.tsx).
        ...(fit && fit !== "fill" ? { objectFit: fit, objectPosition: "center" } : {}),
        display: "block",
        // Padding and border sit INSIDE the stated width, as on the canvas (a
        // border-box there). Only emitted when there is any, and best effort:
        // where box-sizing is stripped (Yahoo, AOL) the picture is wider by them.
        ...(hasInset(props) ? { boxSizing: "border-box" as const } : {}),
        marginLeft: horizontal === "start" ? 0 : "auto",
        marginRight: horizontal === "end" ? 0 : "auto",
        ...borderToCss(props.border),
        ...paddingToCss(props.spacing),
        ...effectsToCss(props.effects),
        ...verticalAlignToCss(props.layout),
    };
};

/** Space around the image — the wrapper's padding on both surfaces, since the
 *  picture's own margins carry its alignment. Undefined when there is none. */
export const emailImageMarginPadding = (props: EmailImageProps): string | undefined => {
    const margin = props.spacing?.margin;
    if (!margin) return undefined;
    const sides = [margin.top, margin.right, margin.bottom, margin.left].map((n) => cssNumber(n));
    return sides.some((n) => n !== 0) ? sideShorthand(margin) : undefined;
};
