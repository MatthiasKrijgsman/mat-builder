import type { CSSProperties } from "react";
import {
    BORDER_STYLES,
    cssColor,
    cssKeyword,
    cssNumber,
    DEFAULT_WIDTH_PCT,
    defaultSize,
    marginToCss,
    symmetricSides,
    uniformSides,
    type BorderStyle,
    type SizeValue,
    type SpacingValue,
} from "../../../style-props/index.ts";

export interface EmailDividerProps {
    color: string;
    thickness: number;
    /** solid, dashed or dotted. Optional: rules stored before the option are solid. */
    lineStyle?: BorderStyle;
    /**
     * Only the width is used: full, a fixed px length or a % of the available
     * width. A rule shorter than its container is placed by the container's
     * horizontal alignment, like any narrower child (docs/06 §Alignment).
     * Optional: rules stored before the option are full width.
     */
    size?: SizeValue;
    /** margin only — the space around the rule */
    spacing: SpacingValue;
}

export const emailDividerDefaults: EmailDividerProps = {
    color: "#e4e4e7",
    thickness: 1,
    lineStyle: "solid",
    size: { ...defaultSize, width: "full" },
    spacing: { padding: uniformSides(0), margin: symmetricSides(16, 0) },
};

/** The rule's width: "full" (and a Hug, which a line cannot do) is 100%. */
const dividerWidth = (size: SizeValue | undefined): CSSProperties["width"] =>
    size?.width === "fixed" ? cssNumber(size.widthPx, defaultSize.widthPx)
    : size?.width === "percent" ? `${cssNumber(size.widthPct, DEFAULT_WIDTH_PCT)}%`
    : "100%";

export const emailDividerStyles = (props: EmailDividerProps): CSSProperties => ({
    border: "none",
    borderTop: `${cssNumber(props.thickness, emailDividerDefaults.thickness)}px ${cssKeyword(props.lineStyle, BORDER_STYLES, "solid")} ${cssColor(props.color) ?? emailDividerDefaults.color}`,
    margin: 0,
    ...marginToCss(props.spacing),
    width: dividerWidth(props.size),
    // A fixed length shrinks with a narrow screen instead of overflowing it
    ...(props.size?.width === "fixed" ? { maxWidth: "100%" } : {}),
});
