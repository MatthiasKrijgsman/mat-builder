import type { CSSProperties } from "react";
import {
    backgroundToCss,
    cssNumber,
    DEFAULT_WIDTH_PCT,
    borderToCss,
    defaultBackground,
    defaultBorder,
    defaultEffects,
    defaultLayout,
    defaultSize,
    effectsToCss,
    layoutToCss,
    normalizeBorderWidth,
    sizeToCss,
    spacingToCss,
    uniformSides,
    verticalToVerticalAlign,
    type BackgroundValue,
    type BorderValue,
    type EffectsValue,
    type LayoutValue,
    type SizeValue,
    type SpacingValue,
    type VerticalAlign,
} from "../../../style-props/index.ts";
import { EMAIL_SELF_ALIGNED_TYPES, parentPlacement, resolveSelfAlign, type Placement } from "../../align.ts";

/*
 * Container — the single Figma-style layout block (replaces the old
 * section/columns pair): one `content` container whose direction toggles
 * between vertical (stacked flow) and horizontal (a row of equal-width
 * cells). Horizontal children each render as a table Column in the email
 * output; the canvas mirrors that with equal-width flex cells.
 */

export type ContainerDirection = "vertical" | "horizontal";

export type RowColumns = "equal" | "auto";

export interface EmailContainerProps {
    direction: ContainerDirection;
    /**
     * Horizontal only: below MOBILE_BREAKPOINT the columns stack top to bottom
     * in the output (a `<style>` media query the root emits — see
     * `responsiveStackingCss`). Absent on documents written before the option
     * existed, which read as `true`: stacking is the shippable default.
     */
    stackOnMobile?: boolean;
    /**
     * Horizontal + stacking only: stack the columns last-first, so the column
     * on the right ends up on top (an image-right row that should lead with
     * the image on a phone). The desktop order is untouched: the output
     * writes the columns in reverse and lays the row out right-to-left
     * (`dir="rtl"` on the row, `dir="ltr"` back on each column).
     */
    stackReverse?: boolean;
    /**
     * Horizontal only: how the row sizes its columns (docs/06 §Rows).
     * "auto" is Figma's auto layout: each child's own width decides its
     * column (Fill shares what is left, Fixed/Percent take their size, Hug
     * fits its content) and `layout.horizontal` places the group when nothing
     * fills. "equal" splits the row into equal columns whatever the children
     * say. Absent reads as "equal", which is how every row worked before the
     * option existed; new containers are created with "auto" (onCreate).
     */
    columns?: RowColumns;
    /**
     * Figma's "Clip content": children are cut off at the container's edge —
     * what makes a picture flush with a rounded card follow the card's
     * corners. Off unless set. Best effort in the output: `overflow: hidden`
     * is honoured by Apple Mail, Gmail, Outlook.com and Yahoo on the web, and
     * ignored by Outlook on Windows (which has no rounded corners to clip to).
     */
    clip?: boolean;
    size: SizeValue;
    background: BackgroundValue;
    border: BorderValue;
    spacing: SpacingValue;
    effects: EffectsValue;
    /** layout.gap = space between children; layout.vertical = content/cell alignment */
    layout: LayoutValue;
}

export const emailContainerDefaults: EmailContainerProps = {
    direction: "vertical",
    stackOnMobile: true,
    size: { ...defaultSize, width: "full" },
    background: defaultBackground,
    border: defaultBorder,
    spacing: { padding: uniformSides(24), margin: uniformSides(0) },
    effects: defaultEffects,
    layout: defaultLayout,
};

/** Frame styles — shared by both renders. */
export const emailContainerStyles = (props: EmailContainerProps): CSSProperties => ({
    // Margins subtract from a "full" width instead of overflowing the parent
    ...sizeToCss(props.size, props.spacing?.margin),
    // A fixed width is a design-width figure: on a narrower screen (a phone)
    // the box shrinks with its parent instead of overflowing it
    ...(props.size?.width === "fixed" ? { maxWidth: "100%" } : {}),
    ...backgroundToCss(props.background),
    ...borderToCss(props.border),
    ...spacingToCss(props.spacing),
    ...effectsToCss(props.effects),
    ...layoutToCss(props.layout),
    ...(props.clip ? { overflow: "hidden" } : {}),
});

/**
 * Output only: the content cell repeats the corner radius and the clip. A
 * table does not reliably clip its cells to its own rounded corners, a cell
 * clips its content.
 */
export const emailContainerClipCellStyles = (props: EmailContainerProps): CSSProperties => {
    if (!props.clip) return {};
    const { borderRadius } = borderToCss(props.border);
    return { ...(borderRadius ? { borderRadius } : {}), overflow: "hidden" };
};

/** Fixed height (px) of the container's whole box, when set. */
export const containerFixedHeight = (props: EmailContainerProps): number | undefined =>
    props.size?.height === "fixed" ? cssNumber(props.size.heightPx, defaultSize.heightPx) : undefined;

/**
 * The height (px) the container's CONTENT cell gets when the height is fixed:
 * the box less its vertical padding and border. The canvas frame is a
 * border-box, so the fixed height is the whole box there; in the output the
 * padding sits on the outer cell and this lands on the inner one — handing
 * it the full height would grow the box by the padding.
 */
export const containerContentHeight = (props: EmailContainerProps): number | undefined => {
    const height = containerFixedHeight(props);
    if (height === undefined) return undefined;
    const padding = props.spacing?.padding;
    const border = normalizeBorderWidth(props.border?.width);
    return Math.max(
        0,
        height - cssNumber(padding?.top) - cssNumber(padding?.bottom) - cssNumber(border.top) - cssNumber(border.bottom),
    );
};

/*
 * Responsive stacking (docs/06 §Responsive output).
 *
 * Email has no flexbox. A stacking horizontal container renders "hybrid"
 * columns (container/email.tsx): inline-block divs with a max-width, which
 * wrap under each other by themselves on a narrow screen, even in clients
 * that drop `<style>`. Where a `<style>` media query does run, it makes the
 * stacked columns full width and gives them their gap back as bottom
 * padding. The columns carry a class; the root renderer emits the rule once
 * (`responsiveStackingCss`), scanning the document for the gaps in use.
 * Outlook on Windows reads neither and gets a ghost table, which keeps the
 * columns side by side on the desktop.
 */

/** Below this width (px) horizontal containers stack — the phone / desktop line of most email CSS. */
export const MOBILE_BREAKPOINT = 600;
/** Class on every cell of a container that stacks. */
export const STACK_CLASS = "mb-stack";
/**
 * Class on the element inside a stacking cell that carries the row's half-gaps
 * as side padding — zeroed once stacked. The gap is NOT on the sized cell
 * itself: that would need `box-sizing: border-box` to stay inside the cell's
 * width, which Yahoo and AOL strip, and the columns would wrap there.
 */
export const STACK_PAD_CLASS = "mb-stack-pad";
/** Class carrying the row gap as bottom padding once stacked — one per gap value in use. */
export const stackGapClass = (gap: number): string => `mb-stack-gap-${Math.max(0, Math.round(gap))}`;

/** Does this container's output stack on mobile? (Absent = yes.) */
export const stacksOnMobile = (props: EmailContainerProps): boolean =>
    props.direction === "horizontal" && props.stackOnMobile !== false;

/** Does this container stack its columns last-first? */
export const stacksReversed = (props: EmailContainerProps): boolean => stacksOnMobile(props) && props.stackReverse === true;

/**
 * The class list for horizontal cell `index` of `count`: the stack marker,
 * plus the gap class on every cell but the one that ends up at the bottom of
 * the stack (the last, or the first when the stack is reversed), so the
 * vertical spacing survives the stack. `undefined` when the container keeps
 * its columns.
 */
export const emailContainerCellClass = (props: EmailContainerProps, index: number, count: number): string | undefined => {
    if (!stacksOnMobile(props)) return undefined;
    const gap = props.layout?.gap ?? 0;
    const bottom = stacksReversed(props) ? index === 0 : index === count - 1;
    return gap > 0 && !bottom ? `${STACK_CLASS} ${stackGapClass(gap)}` : STACK_CLASS;
};

/**
 * The `<style>` body the root emits: one media query stacking every marked
 * cell, plus a bottom-padding rule per gap value the document's stacking
 * containers use. Empty when nothing stacks, so a document without
 * horizontal containers ships no `<style>` at all. Scans stored container
 * nodes; a container that only exists inside a composed block's spec is
 * not seen, so its cells stack without their gap.
 */
export function responsiveStackingCss(blocks: Record<string, { type: string; props: Record<string, unknown> }>): string {
    const gaps = new Set<number>();
    let stacks = false;
    for (const node of Object.values(blocks)) {
        if (node.type !== "container") continue;
        const props = { ...emailContainerDefaults, ...(node.props as Partial<EmailContainerProps>) };
        if (!stacksOnMobile(props)) continue;
        stacks = true;
        const gap = props.layout?.gap ?? 0;
        if (gap > 0) gaps.add(Math.max(0, Math.round(gap)));
    }
    if (!stacks) return "";
    const gapRules = [...gaps]
        .sort((a, b) => a - b)
        .map((gap) => ` .${stackGapClass(gap)} { padding-bottom: ${gap}px !important; }`)
        .join("");
    return (
        `@media only screen and (max-width: ${MOBILE_BREAKPOINT}px) {` +
        ` .${STACK_CLASS} { display: block !important; width: 100% !important; max-width: 100% !important; padding-left: 0 !important; padding-right: 0 !important; }` +
        (gaps.size > 0 ? ` .${STACK_PAD_CLASS} { padding-left: 0 !important; padding-right: 0 !important; }` : "") +
        `${gapRules} }`
    );
}

/** Cell styles for horizontal child `index` of `count` — equal split, table-safe. */
export const emailContainerCellStyles = (
    props: EmailContainerProps,
    index: number,
    count: number,
): CSSProperties => {
    const gap = props.layout?.gap ?? 0;
    return {
        width: `${(100 / count).toFixed(2)}%`,
        height: containerContentHeight(props),
        verticalAlign: verticalToVerticalAlign(props.layout?.vertical ?? "start"),
        paddingLeft: index > 0 ? gap / 2 : 0,
        paddingRight: index < count - 1 ? gap / 2 : 0,
        boxSizing: "border-box",
    };
};

const VERTICAL_TO_FLEX: Record<VerticalAlign, CSSProperties["justifyContent"]> = {
    start: "flex-start",
    middle: "center",
    end: "flex-end",
    // "stretch" has no email equivalent (degrades to top) — same on the canvas
    stretch: "flex-start",
};

const PLACEMENT_TO_FLEX: Record<Placement, "flex-start" | "center" | "flex-end"> = {
    start: "flex-start",
    center: "center",
    end: "flex-end",
};

/**
 * Canvas-only frame styles — a flex column so a fixed height can vertically
 * place the content slot (the email render's td vertical-align equivalent).
 */
export const emailContainerEditStyles = (props: EmailContainerProps): CSSProperties => ({
    ...emailContainerStyles(props),
    display: "flex",
    flexDirection: "column",
    justifyContent: VERTICAL_TO_FLEX[props.layout?.vertical ?? "start"],
});

/** Canvas-only slot styles — cell cross-axis alignment for a horizontal row,
 * and for an auto row the group's placement along it. */
export const emailContainerSlotStyles = (props: EmailContainerProps): CSSProperties | undefined =>
    props.direction === "horizontal"
        ? {
              // (No "stretch": the output cannot make columns equally tall, so
              // the canvas does not pretend to.)
              alignItems: VERTICAL_TO_FLEX[props.layout?.vertical ?? "start"] ?? "flex-start",
              ...(isAutoRow(props) ? { justifyContent: PLACEMENT_TO_FLEX[parentPlacement("container", props as unknown as Record<string, unknown>)] } : {}),
          }
        : undefined;

/* ── Rows: column sizing (docs/06 §Rows) ────────────────────────────── */

/** The row's column mode — absent is "equal" (rows written before "auto"). */
export const rowColumns = (props: EmailContainerProps): RowColumns => (props.columns === "auto" ? "auto" : "equal");

/** Is this an auto row — a horizontal container whose children size their own columns? */
export const isAutoRow = (props: EmailContainerProps): boolean =>
    props.direction === "horizontal" && rowColumns(props) === "auto";

/** How a child claims its column in an auto row, read from its own `size`. A
 * block without a size prop (text, divider, spacer) fills. */
export type ColumnClaim =
    | { kind: "fill" }
    | { kind: "fixed"; px: number }
    | { kind: "percent"; pct: number }
    | { kind: "hug" };

export function columnClaim(childProps: Record<string, unknown> | undefined): ColumnClaim {
    const size = childProps?.size as Partial<SizeValue> | undefined;
    switch (size?.width) {
        case "fixed":
            return { kind: "fixed", px: Math.max(0, cssNumber(size.widthPx, defaultSize.widthPx)) };
        case "percent":
            return { kind: "percent", pct: Math.min(100, Math.max(0, cssNumber(size.widthPct, DEFAULT_WIDTH_PCT))) };
        case "hug":
            return { kind: "hug" };
        default:
            return { kind: "fill" };
    }
}

/**
 * Content width (px, at the design width) of each column of an auto row, or
 * `undefined` for a Hug column the output leaves to its content. `inner` is
 * the row's content width; gaps sit between columns. `estimate` may supply a
 * Hug child's width (a button's, from its label): with Fill siblings in the
 * row the output needs every other column in px, so a Hug column without an
 * estimate then shares like a Fill. Everything scales down together if the
 * claims add up to more than the row.
 */
export function autoRowColumns(
    claims: ColumnClaim[],
    inner: number,
    gap: number,
    estimate: (index: number) => number | undefined = () => undefined,
): (number | undefined)[] {
    const space = Math.max(0, inner - gap * Math.max(0, claims.length - 1));
    const fills = claims.some((claim) => claim.kind === "fill");
    const known = claims.map((claim, index) =>
        claim.kind === "fixed" ? Math.min(claim.px, space)
        : claim.kind === "percent" ? (inner * claim.pct) / 100
        // Without a Fill the Hug column is left to its content; with one, the
        // row needs it in px to know what is left to share
        : claim.kind === "hug" ? (fills ? estimate(index) : undefined)
        : undefined,
    );
    // A Hug without an estimate shares like a Fill once something fills
    const sharing = claims.map((claim, index) => claim.kind === "fill" || (fills && known[index] === undefined));
    const claimed = known.reduce<number>((sum, width, index) => sum + (sharing[index] ? 0 : (width ?? 0)), 0);
    const shares = sharing.filter(Boolean).length;
    const share = shares > 0 ? Math.max(0, space - claimed) / shares : 0;
    const widths = claims.map((_claim, index) => (sharing[index] ? share : known[index]));
    const total = widths.reduce<number>((sum, width) => sum + (width ?? 0), 0);
    const scale = total > space && total > 0 ? space / total : 1;
    return widths.map((width) => (width === undefined ? undefined : Math.floor(width * scale)));
}

/**
 * Is this child placed by its parent's alignment wrapper? True for a child
 * narrower than its parent (Fixed, Percent or Hug) that does not draw its
 * own alignment (docs/06 §Alignment). A Fill child has nowhere to go.
 */
export const isPlacedByParent = (childType: string, childProps: Record<string, unknown> | undefined): boolean =>
    !EMAIL_SELF_ALIGNED_TYPES.includes(childType) && columnClaim(childProps).kind !== "fill";

/**
 * Canvas: how a child sits in a container (`ContainerDef.getChildLayout`).
 *
 * - An auto row: the child's own width claims its column (its flex item
 *   style), and a Percent child fills that column instead of taking the
 *   percentage a second time.
 * - A stack, or an equal row's cell: a child narrower than its parent is
 *   placed by the parent's horizontal alignment — the wrapper becomes a flex
 *   column whose cross-axis alignment does the placing (and lets a Hug child
 *   shrink to its content, as a table does in the output).
 *
 * Either way a self-aligned child (image, button) set to "auto" renders with
 * the parent's alignment. The output walk makes the same substitutions
 * (`containerChildProps`) and wraps the same children (container/email.tsx).
 */
export function containerChildLayout(
    parent: EmailContainerProps,
    childProps: Record<string, unknown>,
    childType: string,
): { style?: CSSProperties; props?: Record<string, unknown> } | undefined {
    const resolved = containerChildProps(parent, childProps);
    const props = resolved === childProps ? undefined : resolved;
    if (isAutoRow(parent)) {
        const claim = columnClaim(childProps);
        const style: CSSProperties =
            claim.kind === "fill" ? { flex: "1 1 0%", minWidth: 0 }
            : claim.kind === "percent" ? { flex: `0 1 ${claim.pct}%`, minWidth: 0 }
            : { flex: "0 1 auto", minWidth: 0 };
        return { style, props };
    }
    if (isPlacedByParent(childType, childProps)) {
        const placement = parentPlacement("container", parent as unknown as Record<string, unknown>);
        return { style: { display: "flex", flexDirection: "column", alignItems: PLACEMENT_TO_FLEX[placement] }, props };
    }
    return props ? { props } : undefined;
}

/**
 * The props a child renders with inside `parent`: a Percent child of an auto
 * row fills its column (the percentage sized the COLUMN), and a self-aligned
 * child set to "auto" takes the container's alignment.
 */
export function containerChildProps(parent: EmailContainerProps, childProps: Record<string, unknown>): Record<string, unknown> {
    const aligned = resolveSelfAlign("container", parent as unknown as Record<string, unknown>, childProps);
    if (!isAutoRow(parent) || columnClaim(childProps).kind !== "percent") return aligned;
    return { ...aligned, size: { ...(aligned.size as SizeValue), width: "full" } };
}
