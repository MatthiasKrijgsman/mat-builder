import { Section } from "react-email";
import { safeUrl } from "../../../core/safe-url.ts";
import { cssColor, cssFontFamily, cssNumber, DEFAULT_WIDTH_PCT, defaultTypography, normalizeBorderRadius, normalizeBorderWidth } from "../../../style-props/index.ts";
import { escapeHtml, hideFromMso, msoOnly, vmlColor, vmlFill } from "../../mso.ts";
import { GMAIL_BLEND_CLASSES, GMAIL_FILL_CLASS, isWhite } from "../../dark-mode.ts";
import type { EmailBlockContext, EmailRenderer } from "../../types.ts";
import { emailRootDefaults, type EmailRootProps } from "../email-root/styles.ts";
import { emailButtonStyles, emailButtonWrapperStyles, estimateButtonWidth, type EmailButtonProps } from "./styles.ts";

/*
 * The button is a plain padded anchor: its box is the label's line (font size
 * x line height) plus the padding, exactly what the canvas draws. Outlook on
 * Windows honours neither padding on an anchor nor a corner radius or a
 * gradient, so it gets the "bulletproof" VML version instead (a
 * `v:roundrect`, the buttons.cm pattern) and never sees the anchor.
 *
 * (react-email's own <Button> is not used: it sets its label in a 120%
 * line-height span, which makes the button shorter than its typography says
 * and ignores the Line height control altogether.)
 */

function outlookButton(props: EmailButtonProps, href: string | undefined, ctx: EmailBlockContext): string {
    const radius = normalizeBorderRadius(props.border?.radius);
    const corner = Math.max(radius.topLeft, radius.topRight, radius.bottomRight, radius.bottomLeft);
    const gradient = props.background?.type === "gradient";

    const root = ctx.document.blocks[ctx.document.rootId]?.props as Partial<EmailRootProps> | undefined;
    const base = { ...emailRootDefaults.typography, ...root?.typography };
    const type = { ...defaultTypography, ...props.typography };
    const fontSize = cssNumber(type.fontSize, defaultTypography.fontSize);
    const letterSpacing = cssNumber(type.letterSpacing);
    const padding = props.spacing?.padding;
    const margin = props.spacing?.margin;
    const [top, bottom] = [padding?.top, padding?.bottom].map((n) => cssNumber(n));
    const room = Math.max(1, ctx.availableWidth - cssNumber(margin?.left) - cssNumber(margin?.right));
    const label = props.label ?? "";

    const width = Math.round(
        props.size?.width === "full" ? room
        : props.size?.width === "fixed" ? Math.min(room, cssNumber(props.size.widthPx, room))
        : props.size?.width === "percent" ? (room * cssNumber(props.size.widthPct, DEFAULT_WIDTH_PCT)) / 100
        // VML shapes need a width; a Hug button's is estimated from its label
        : estimateButtonWidth(props, room),
    );
    const borderWidth = normalizeBorderWidth(props.border?.width);
    // The anchor's box: one line of the label, its padding and its border
    const height = Math.round(
        fontSize * cssNumber(type.lineHeight, defaultTypography.lineHeight) +
            top +
            bottom +
            cssNumber(borderWidth.top) +
            cssNumber(borderWidth.bottom),
    );
    // arcsize is the corner radius as a share of the shorter side
    const arcsize = Math.min(50, Math.round((corner / Math.max(1, Math.min(width, height))) * 100));

    const fill = props.background?.type === "none" ? "" : vmlColor(gradient ? props.background.gradient?.from : props.background?.color);
    const strokeWidth = cssNumber(borderWidth.left);
    const stroke = strokeWidth > 0 && vmlColor(props.border?.color)
        ? `strokecolor="${escapeHtml(vmlColor(props.border.color))}" strokeweight="${strokeWidth}px"`
        : `stroke="f"`;
    const font = cssFontFamily(type.fontFamily) ?? cssFontFamily(base.fontFamily) ?? "Arial, sans-serif";
    const color = vmlColor(type.color) || "#ffffff";

    return (
        `<v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word"` +
        (href ? ` href="${escapeHtml(href)}"` : "") +
        ` style="height:${height}px;v-text-anchor:middle;width:${width}px;" arcsize="${arcsize}%" ${stroke}` +
        (fill ? ` fillcolor="${escapeHtml(fill)}"` : ` fill="f"`) +
        `>${gradient ? vmlFill(props.background) : ""}<w:anchorlock/>` +
        `<center style="color:${escapeHtml(color)};font-family:${escapeHtml(font)};font-size:${fontSize}px;font-weight:bold;letter-spacing:${letterSpacing}px;">` +
        `${escapeHtml(label)}</center></v:roundrect>`
    );
}

/**
 * A fixed-width button states its CONTENT width: the canvas sizes it as a
 * border-box, but Yahoo and AOL strip `box-sizing`, and the button would grow
 * by its padding there. Content width + an explicit content-box is the same
 * box everywhere.
 */
function fixedWidthBox(props: EmailButtonProps): { width?: number; boxSizing?: "content-box" } {
    if (props.size?.width !== "fixed") return {};
    const padding = props.spacing?.padding;
    const border = normalizeBorderWidth(props.border?.width);
    const inner =
        cssNumber(props.size.widthPx) - cssNumber(padding?.left) - cssNumber(padding?.right) - cssNumber(border.left) - cssNumber(border.right);
    return { width: Math.max(0, inner), boxSizing: "content-box" };
}

/**
 * The Gmail dark-mode fix (../../dark-mode.ts §Gmail), when the root asks for
 * it and this button qualifies: a white, opaque label on a solid fill. The
 * fill to repeat as a gradient, or undefined.
 */
function gmailProtectedFill(props: EmailButtonProps, ctx: EmailBlockContext): string | undefined {
    const root = ctx.document.blocks[ctx.document.rootId]?.props as Partial<EmailRootProps> | undefined;
    if (root?.gmailButtonFix !== true || props.background?.type !== "solid") return undefined;
    const type = { ...defaultTypography, ...props.typography };
    if (!isWhite(type.color) || cssNumber(type.opacity, 100) < 100) return undefined;
    return cssColor(props.background.color);
}

export const buttonEmail: EmailRenderer<EmailButtonProps> = (props, _children, ctx) => {
    // A refused href (javascript:, data:, …) renders the button without one
    const href = safeUrl(props.href);
    const fill = gmailProtectedFill(props, ctx);
    const [screen, difference] = GMAIL_BLEND_CLASSES;
    return (
        <Section style={emailButtonWrapperStyles(props)}>
            {msoOnly(outlookButton(props, href, ctx))}
            {hideFromMso(
                <a
                    href={href}
                    target="_blank"
                    className={fill ? GMAIL_FILL_CLASS : undefined}
                    style={{
                        maxWidth: "100%",
                        ...emailButtonStyles(props),
                        ...fixedWidthBox(props),
                        ...(fill ? { backgroundImage: `linear-gradient(${fill}, ${fill})` } : {}),
                    }}
                >
                    {fill ? (
                        <span className={screen}>
                            <span className={difference}>{props.label}</span>
                        </span>
                    ) : (
                        props.label
                    )}
                </a>,
            )}
        </Section>
    );
};
