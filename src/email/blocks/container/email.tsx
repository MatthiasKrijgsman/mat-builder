import type { CSSProperties, ReactElement, ReactNode } from "react";
import { Column, Row } from "react-email";
import { safeUrl } from "../../../core/safe-url.ts";
import { withVerticalGap } from "../../gap.ts";
import { escapeHtml, msoOnly, vmlFill } from "../../mso.ts";
import type { EmailBlockContext, EmailRenderer } from "../../types.ts";
import { autoRowWidths, boxWidth, childWidth, containerInnerWidth } from "../../width.ts";
import { parentPlacement } from "../../align.ts";
import { cssNumber, horizontalToTextAlign, verticalToVerticalAlign } from "../../../style-props/index.ts";
import { emailRootDefaults, type EmailRootProps } from "../email-root/styles.ts";
import {
    containerContentHeight,
    emailContainerClipCellStyles,
    emailContainerCellClass,
    emailContainerCellStyles,
    emailContainerStyles,
    columnClaim,
    isAutoRow,
    isPlacedByParent,
    STACK_PAD_CLASS,
    stacksOnMobile,
    stacksReversed,
    type EmailContainerProps,
} from "./styles.ts";

/*
 * Container output (docs/06 §Responsive output, §Outlook on Windows).
 *
 * Horizontal containers that stack use "hybrid" columns: inline-block divs
 * with a max-width, which wrap under each other by themselves once the
 * screen is narrower than the row — no media query needed, so they stack in
 * the clients that drop `<style>` too (the Gmail apps with non-Gmail
 * accounts). The media query still makes stacked columns full width where
 * it runs. Outlook on Windows ignores inline-block and max-width, so it gets
 * a ghost table of fixed-width cells around the same divs. A container that
 * keeps its columns (`stackOnMobile: false`) stays a plain table row.
 *
 * A gradient or image background also ships as VML for Outlook, which paints
 * neither: a `v:rect` behind the content, with the container's padding moved
 * into the shape's inset.
 */

/** The container's own table — react-email's <Section> markup, with its cell exposed: the padding keys go on the td, the rest on the table. */
function section(style: CSSProperties, content: ReactNode, cellStyle?: CSSProperties): ReactElement {
    const table: Record<string, unknown> = {};
    const cell: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(style)) {
        (/^padding(Top|Right|Bottom|Left)?$/.test(key) ? cell : table)[key] = value;
    }
    return (
        <table align="center" width="100%" border={0} cellPadding="0" cellSpacing="0" role="presentation" style={table}>
            <tbody>
                <tr>
                    <td style={{ ...cell, ...cellStyle }}>{content}</td>
                </tr>
            </tbody>
        </table>
    );
}

const sides = (value: unknown) => {
    const record = (value ?? {}) as Record<string, unknown>;
    return { top: cssNumber(record.top), right: cssNumber(record.right), bottom: cssNumber(record.bottom), left: cssNumber(record.left) };
};

/** The VML open/close for a gradient or image background, or null when VML is not needed. */
function outlookBackground(props: EmailContainerProps, ctx: EmailBlockContext): { open: string; close: string } | null {
    const background = props.background;
    const imageUrl = background?.type === "image" ? safeUrl(background.image?.url) : undefined;
    const fill = vmlFill(background, imageUrl);
    if (!fill) return null;
    const border = sides(props.border?.width);
    const width = Math.round(boxWidth(props.size, ctx.availableWidth, props.spacing?.margin) - border.left - border.right);
    const padding = sides(props.spacing?.padding);
    return {
        open:
            `<v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" style="width:${width}px;">${fill}` +
            `<v:textbox inset="${padding.left}px,${padding.top}px,${padding.right}px,${padding.bottom}px" style="mso-fit-shape-to-text:true"><div>`,
        close: "</div></v:textbox></v:rect>",
    };
}

const ALIGN = { start: "left", center: "center", end: "right" } as const;

/**
 * Parent-owned alignment (docs/06 §Alignment): each child narrower than this
 * container — Fixed, Percent or Hug, and not a block that aligns itself — is
 * put in a full-width cell whose `align` places it. `align` on a cell is the
 * one placement every client honours for a nested table: browsers and
 * webmail map it to a block-level text-align, and Outlook on Windows reads
 * it too. Outlook additionally gets a ghost table carrying the same `align`
 * and the child's width in px, because Word ignores `max-width` and reads a
 * table's own alignment before its cell's.
 *
 * Applies to a stack and to an equal row's cells; an auto row sizes each
 * column to its child, so there is nothing left to place.
 */
function placeChildren(props: EmailContainerProps, kids: ReactElement[], ctx: EmailBlockContext): ReactElement[] {
    const nodes = ctx.childNodes.content ?? [];
    const align = ALIGN[parentPlacement("container", props as unknown as Record<string, unknown>)];
    return kids.map((kid, index) => {
        const node = nodes[index];
        if (!node || !isPlacedByParent(node.type, node.ownProps)) return kid;
        const room = childWidth("container", props as unknown as Record<string, unknown>, ctx.availableWidth, "content", index, nodes, ctx.siblingCount);
        const claim = columnClaim(node.ownProps);
        const size = node.ownProps.size as Parameters<typeof boxWidth>[0];
        const margin = (node.ownProps.spacing as { margin?: unknown } | undefined)?.margin;
        // Hug has no width to state: the ghost table shrinks to its content
        const width = claim.kind === "hug" ? undefined : Math.round(boxWidth(size, room, margin));
        return (
            <table key={kid.key ?? index} role="presentation" width="100%" border={0} cellPadding={0} cellSpacing={0}>
                <tbody>
                    <tr>
                        <td align={align}>
                            {msoOnly(
                                `<table role="presentation" align="${align}"${width === undefined ? "" : ` width="${width}"`} border="0" cellpadding="0" cellspacing="0"><tr><td>`,
                            )}
                            {kid}
                            {msoOnly("</td></tr></table>")}
                        </td>
                    </tr>
                </tbody>
            </table>
        );
    });
}

/**
 * Hybrid columns: inline-block divs inside a `font-size: 0` wrapper (it kills
 * the whitespace the prettifier puts between them; each column restores the
 * root's base size), wrapped for Outlook in a ghost table of the same cells.
 *
 * Equal rows: every column `width: 100%` with a px `max-width` of its equal
 * share, so the row fills exactly and the columns wrap once the screen is
 * narrower. Auto rows (docs/06 §Rows): each column has the px width its child
 * claims (`autoRowWidths`) or, for a Hug child, none — it shrinks to its
 * content — and the row's horizontal alignment places the group, through
 * the wrapper's text-align and the ghost table's `align`.
 */
function hybridColumns(props: EmailContainerProps, kids: ReactElement[], ctx: EmailBlockContext): ReactNode {
    const auto = isAutoRow(props);
    const gap = cssNumber(props.layout?.gap);
    const inner = containerInnerWidth(props, ctx.availableWidth);
    const halves = (index: number) => ({
        left: index > 0 ? gap / 2 : 0,
        right: index < kids.length - 1 ? gap / 2 : 0,
    });
    // Column widths including their half-gaps; undefined = shrink to content
    const columns: (number | undefined)[] = auto
        ? autoRowWidths(props, ctx.childNodes.content ?? [], ctx.availableWidth).map((width, index) =>
              width === undefined ? undefined : Math.floor(width + halves(index).left + halves(index).right),
          )
        : kids.map(() => Math.floor(inner / kids.length));
    const valign = verticalToVerticalAlign(props.layout?.vertical ?? "start");
    const textAlign = horizontalToTextAlign(props.layout?.horizontal ?? "start");
    const align = ALIGN[props.layout?.horizontal === "center" || props.layout?.horizontal === "end" ? props.layout.horizontal : "start"];
    const height = containerContentHeight(props);
    const root = ctx.document.blocks[ctx.document.rootId]?.props as Partial<EmailRootProps> | undefined;
    const fontSize = cssNumber(root?.typography?.fontSize, emailRootDefaults.typography.fontSize);
    const shrinks = columns.some((width) => width === undefined);
    const total = columns.reduce<number>((sum, width) => sum + (width ?? 0), 0);
    const ghostWidth = !auto ? inner : shrinks ? undefined : Math.min(inner, total);

    // Reverse stacking: the columns are written last-first and the row laid
    // out right-to-left, so the desktop reads the same and the stack starts
    // with the last column. Each column turns the direction back for its text.
    const reversed = stacksReversed(props);
    const order = kids.map((_child, index) => index);
    if (reversed) order.reverse();
    const rtl = reversed ? ' dir="rtl"' : "";
    const ltr = reversed ? ' dir="ltr"' : "";

    return (
        // Equal rows centre once wrapped (their columns keep the desktop width
        // there); auto rows keep their own alignment. On the desktop an equal
        // row fills exactly, so its wrapper alignment never shows.
        <div dir={reversed ? "rtl" : undefined} style={{ fontSize: 0, textAlign: auto ? textAlign : "center" }}>
            {msoOnly(
                `<table role="presentation"${rtl}${ghostWidth === undefined ? "" : ` width="${ghostWidth}"`} align="${align}" border="0" cellpadding="0" cellspacing="0"><tr>`,
            )}
            {order.map((index) => {
                const child = kids[index];
                const { left: paddingLeft, right: paddingRight } = halves(index);
                const width = columns[index];
                const cellStyle =
                    `padding-left:${paddingLeft}px;padding-right:${paddingRight}px;` + (height !== undefined ? `height:${height}px;` : "");
                const sizing: CSSProperties =
                    width === undefined ? {}
                    : auto ? { width, maxWidth: "100%" }
                    : { width: "100%", maxWidth: width };
                return [
                    msoOnly(
                        `<td${ltr}${width === undefined ? "" : ` width="${width}"`} valign="${valign}" style="${escapeHtml(cellStyle)}">`,
                        `open-${index}`,
                    ),
                    <div
                        key={`col-${index}`}
                        dir={reversed ? "ltr" : undefined}
                        // A Hug column stays its own size on phones too: it keeps
                        // wrapping inline, rather than turning into a full-width block
                        className={width === undefined ? undefined : emailContainerCellClass(props, index, kids.length)}
                        style={{
                            display: "inline-block",
                            ...sizing,
                            verticalAlign: valign,
                            height,
                            fontSize,
                            textAlign,
                        }}
                    >
                        {/* The half-gaps sit on an inner element, so the cell's
                            width is its whole box without box-sizing — which
                            Yahoo and AOL strip, wrapping the row. Outlook reads
                            the ghost cell's padding instead (Word ignores a
                            div's), so the gap is never doubled there. */}
                        {paddingLeft > 0 || paddingRight > 0 ? (
                            <div className={width === undefined || !stacksOnMobile(props) ? undefined : STACK_PAD_CLASS} style={{ paddingLeft, paddingRight }}>
                                {child}
                            </div>
                        ) : (
                            child
                        )}
                    </div>,
                    msoOnly("</td>", `close-${index}`),
                ];
            })}
            {msoOnly("</tr></table>")}
        </div>
    );
}

/** An auto row that keeps its columns on phones: a plain table row, each
 * cell at its column's width (none for Hug), placed by the table's `align`. */
function autoTableRow(props: EmailContainerProps, kids: ReactElement[], ctx: EmailBlockContext): ReactNode {
    const gap = cssNumber(props.layout?.gap);
    const widths = autoRowWidths(props, ctx.childNodes.content ?? [], ctx.availableWidth);
    const valign = verticalToVerticalAlign(props.layout?.vertical ?? "start");
    const align = ALIGN[props.layout?.horizontal === "center" || props.layout?.horizontal === "end" ? props.layout.horizontal : "start"];
    const height = containerContentHeight(props);
    const cells = kids.map((_child, index) => {
        const paddingLeft = index > 0 ? gap / 2 : 0;
        const paddingRight = index < kids.length - 1 ? gap / 2 : 0;
        const width = widths[index];
        return { paddingLeft, paddingRight, width: width === undefined ? undefined : Math.floor(width + paddingLeft + paddingRight) };
    });
    const shrinks = cells.some((cell) => cell.width === undefined);
    const total = cells.reduce((sum, cell) => sum + (cell.width ?? 0), 0);
    return (
        <table
            role="presentation"
            align={align}
            width={shrinks ? undefined : total}
            border={0}
            cellPadding="0"
            cellSpacing="0"
            style={shrinks ? undefined : { width: total, maxWidth: "100%" }}
        >
            <tbody>
                <tr>
                    {kids.map((child, index) => (
                        <td
                            key={index}
                            width={cells[index].width}
                            valign={valign}
                            style={{
                                width: cells[index].width,
                                paddingLeft: cells[index].paddingLeft,
                                paddingRight: cells[index].paddingRight,
                                verticalAlign: valign,
                                height,
                            }}
                        >
                            {child}
                        </td>
                    ))}
                </tr>
            </tbody>
        </table>
    );
}

export const containerEmail: EmailRenderer<EmailContainerProps> = (props, children, ctx) => {
    // An auto row sizes its columns to its children; everywhere else the
    // container's alignment places the ones narrower than it.
    const kids = isAutoRow(props) ? (children.content ?? []) : placeChildren(props, children.content ?? [], ctx);
    const gap = props.layout?.gap ?? 0;
    const height = containerContentHeight(props);
    const vertical = props.layout?.vertical ?? "start";

    let content: ReactNode;
    if (props.direction === "horizontal" && kids.length > 0) {
        content = stacksOnMobile(props) ? (
            hybridColumns(props, kids, ctx)
        ) : isAutoRow(props) ? (
            autoTableRow(props, kids, ctx)
        ) : (
            // Keeps its columns everywhere: a plain row of equal cells.
            <Row>
                {kids.map((child, index) => (
                    <Column key={index} style={emailContainerCellStyles(props, index, kids.length)}>
                        {child}
                    </Column>
                ))}
            </Row>
        );
    } else {
        // Vertical: plain stacked flow; a fixed height or off-top alignment adds a
        // single cell so height/vertical-align have a td to act on (the section
        // styles only the outer table).
        const stacked = withVerticalGap(kids, gap);
        const needsCell = height !== undefined || (vertical !== "start" && vertical !== "stretch");
        content = needsCell ? (
            <Row>
                <Column style={{ height, verticalAlign: verticalToVerticalAlign(vertical) }}>{stacked}</Column>
            </Row>
        ) : (
            stacked
        );
    }

    const clip = emailContainerClipCellStyles(props);
    const vml = outlookBackground(props, ctx);
    if (!vml) return section(emailContainerStyles(props), content, clip);
    // Outlook: padding moves into the shape's inset (mso-padding-alt zeroes
    // the cell's), so the VML paints the whole box.
    return section(
        emailContainerStyles(props),
        <>
            {msoOnly(vml.open)}
            {content}
            {msoOnly(vml.close)}
        </>,
        { msoPaddingAlt: "0px", ...clip } as CSSProperties,
    );
};
