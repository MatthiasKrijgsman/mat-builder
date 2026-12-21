import { Body, Container, Head, Html, Preview } from "react-email";
import type { EmailRenderer } from "../../types.ts";
import { responsiveStackingCss } from "../container/styles.ts";
import { emailRootBodyStyles, emailRootContainerStyles, emailRootContentWidth, emailRootLang, type EmailRootProps } from "./styles.ts";
import { msoOnly } from "../../mso.ts";
import { deviceVisibilityCss } from "../../devices.ts";
import { GMAIL_BLEND_CSS, GMAIL_BODY_CLASS } from "../../dark-mode.ts";

export const emailRootEmail: EmailRenderer<EmailRootProps> = (props, children, ctx) => {
    // The one place the output gets a <style>: the media query that stacks
    // horizontal containers on phones (container/styles.ts). Derived from the
    // document so it names exactly the gaps in use, and omitted entirely when
    // nothing stacks. Set through innerHTML — the CSS is ours, not the
    // author's, and React would otherwise entity-escape it.
    const stacking = [responsiveStackingCss(ctx.document.blocks), deviceVisibilityCss(ctx.document.blocks)]
        .filter(Boolean)
        .join(" ");
    const fixed = props.contentWidthMode !== "full";
    const width = emailRootContentWidth(props);
    const title = typeof props.title === "string" ? props.title.trim() : "";
    const previewText = typeof props.previewText === "string" ? props.previewText.trim() : "";
    const lang = emailRootLang(props);
    const gmailFix = props.gmailButtonFix === true;
    return (
        <Html lang={lang}>
            <Head>
                {/* Without it a phone lays the email out at desktop width and
                    scales it down — and the stacking media query never fires. */}
                <meta name="viewport" content="width=device-width, initial-scale=1" />
                {title && <title>{title}</title>}
                {stacking && <style dangerouslySetInnerHTML={{ __html: stacking }} />}
                {/* The Gmail button fix (../../dark-mode.ts §Gmail): its rules
                    only match inside Gmail, which is also why the body needs
                    a class to hang them on. */}
                {gmailFix && <style dangerouslySetInnerHTML={{ __html: GMAIL_BLEND_CSS }} />}
            </Head>
            <Body lang={lang} className={gmailFix ? GMAIL_BODY_CLASS : undefined} style={emailRootBodyStyles(props)}>
                {/* The preheader: hidden text the inbox shows after the subject */}
                {/* (useTitleTag off: the title is the author's own field, above) */}
                {previewText && <Preview useTitleTag={false}>{previewText}</Preview>}
                {/* Outlook ignores max-width, so it gets a fixed-width
                    "ghost table" around the column that only it can see. */}
                {fixed && msoOnly(`<table role="presentation" width="${width}" align="center" border="0" cellpadding="0" cellspacing="0"><tr><td>`)}
                <Container style={emailRootContainerStyles(props)}>{children.main}</Container>
                {fixed && msoOnly("</td></tr></table>")}
            </Body>
        </Html>
    );
};
