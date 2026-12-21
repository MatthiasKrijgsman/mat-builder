import type { CSSProperties } from "react";
import { Img, Link } from "react-email";
import { DARK_IMAGE_CLASS, LIGHT_IMAGE_CLASS } from "../../dark-mode.ts";
import { hideFromMso } from "../../mso.ts";
import { safeUrl } from "../../../core/safe-url.ts";
import { cssNumber } from "../../../style-props/index.ts";
import type { EmailRenderer } from "../../types.ts";
import { boxWidth } from "../../width.ts";
import { emailImageFit, emailImageMarginPadding, emailImagePlacement, emailImageStyles, type EmailImageProps } from "./styles.ts";

const ALIGN = { start: "left", center: "center", end: "right" } as const;

/**
 * The `width` attribute in px. Outlook on Windows ignores CSS widths on
 * images and draws the file at its own pixel size — a 1200px photo in a
 * 600px email — so every sized image carries the width it has at the design
 * width. Hug has no size to state and is left to the file.
 */
function widthAttribute(props: EmailImageProps, available: number): number | undefined {
    if (!props.size || props.size.width === "hug") return undefined;
    const padding = props.spacing?.padding;
    const border = cssNumber(props.border?.width?.left) + cssNumber(props.border?.width?.right);
    // Margins subtract from the room (the wrapper's padding), as on the canvas
    const inner = boxWidth(props.size, available, props.spacing?.margin) - cssNumber(padding?.left) - cssNumber(padding?.right) - border;
    return Math.max(1, Math.round(inner));
}

export const imageEmail: EmailRenderer<EmailImageProps> = (props, _children, ctx) => {
    // No image without an acceptable source — a refused scheme is the same
    // as no URL at all
    const src = safeUrl(props.src);
    if (!src) return null;
    const width = widthAttribute(props, ctx.availableWidth);
    // A dark-mode picture swaps in only when the email ships a dark version
    // of itself (the root's "Custom dark colors" — ../../dark-mode.ts)
    const root = ctx.document.blocks[ctx.document.rootId]?.props as { colorScheme?: string } | undefined;
    const darkSrc = root?.colorScheme === "custom" ? safeUrl(props.darkSrc) : undefined;
    const picture = (source: string, className?: string) => (
        <Img
            className={className}
            src={source}
            alt={props.alt}
            // The width/height ATTRIBUTES are what Outlook respects (see above);
            // the CSS width stays for every other client, fluid on phones.
            width={width}
            // The height attribute only for a stretch: with "cover" or
            // "contain" Outlook has no object-fit to crop with, so it gets the
            // width alone and draws the picture undistorted at its own ratio.
            height={emailImageFit(props) === "fill" ? props.size.heightPx : undefined}
            style={emailImageStyles(props)}
        />
    );
    const img = darkSrc ? (
        <>
            {picture(src, LIGHT_IMAGE_CLASS)}
            {/* Shipped hidden INLINE and revealed by the dark rules, so a
                client that reads neither (Gmail, Yahoo) only ever shows the
                light picture — and kept from Outlook on Windows altogether,
                which ignores `display: none` here. */}
            {hideFromMso(
                <div className={DARK_IMAGE_CLASS} style={{ display: "none", maxHeight: 0, overflow: "hidden", msoHide: "all" } as CSSProperties}>
                    {picture(darkSrc)}
                </div>,
            )}
        </>
    ) : (
        picture(src)
    );
    const href = safeUrl(props.href);
    const content = href ? <Link href={href}>{img}</Link> : img;

    // A wrapper cell when the image has margins (they are its padding: the
    // one spacing Outlook honours everywhere) or is narrower than its column
    // (alignment: the CSS auto margins do it everywhere but Outlook on
    // Windows, which ignores `margin: auto` — a cell's `align` it honours).
    const margin = emailImageMarginPadding(props);
    if (margin || width === undefined || width < ctx.availableWidth) {
        return (
            <table role="presentation" width="100%" border={0} cellPadding={0} cellSpacing={0}>
                <tbody>
                    <tr>
                        <td
                            align={ALIGN[emailImagePlacement(props)]}
                            style={margin ? { padding: margin } : undefined}
                        >
                            {content}
                        </td>
                    </tr>
                </tbody>
            </table>
        );
    }
    return content;
};
