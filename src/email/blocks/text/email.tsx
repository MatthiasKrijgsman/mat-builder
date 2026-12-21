import type { EmailRenderer } from "../../types.ts";
import { RichText } from "../../rich-text/index.ts";
import { emailRootTextTheme, type EmailRootProps } from "../email-root/styles.ts";
import { emailTextStyles, type EmailTextProps } from "./styles.ts";

export const textEmail: EmailRenderer<EmailTextProps> = (props, _children, ctx) => {
    // Links and headings follow the document's shared text styles (the root's)
    const root = ctx.document.blocks[ctx.document.rootId]?.props as Partial<EmailRootProps> | undefined;
    return (
        <div style={emailTextStyles(props)}>
            <RichText content={props.content} theme={emailRootTextTheme(root)} />
        </div>
    );
};
