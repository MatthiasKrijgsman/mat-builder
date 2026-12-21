import type { BlockId, BuilderDocument } from "../core/types.ts";
import { safeUrl } from "../core/safe-url.ts";

/*
 * Pre-send checks — docs/06 §Checks. The things an email can get wrong that
 * no renderer can fix for the author: a picture nobody described, a button
 * that goes nowhere, an inbox line left to chance, an email Gmail will clip.
 *
 * Pure and server-safe: a backend can run the same checks before a send
 * that the preview shows while editing.
 */

export type EmailCheckCode =
    | "image-missing-src"
    | "image-missing-alt"
    | "button-missing-link"
    | "button-placeholder-link"
    | "button-missing-label"
    | "missing-preview-text";

export interface EmailCheckIssue {
    code: EmailCheckCode;
    /** "warning" = likely a mistake; "info" = worth a look */
    severity: "warning" | "info";
    /** The block to fix; absent for a document-level issue */
    blockId?: BlockId;
    /** English description, for logs and as a fallback for the editor's labels */
    message: string;
}

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** The link every new button starts with — shipping it is almost never intended. */
const PLACEHOLDER_LINKS = new Set(["https://example.com", "https://example.com/", "http://example.com", "#"]);

/** Checks the preset's own blocks; unknown block types are left alone. Document order. */
export function checkEmailDocument(document: BuilderDocument): EmailCheckIssue[] {
    const issues: EmailCheckIssue[] = [];
    const root = document.blocks[document.rootId];
    if (root && text(root.props.previewText) === "") {
        issues.push({
            code: "missing-preview-text",
            severity: "info",
            message: "No preview text: the inbox will show the email's first words after the subject.",
        });
    }

    const visit = (id: BlockId, seen: Set<BlockId>): void => {
        const node = document.blocks[id];
        if (!node || seen.has(id)) return;
        seen.add(id);
        if (node.type === "image") {
            if (!safeUrl(node.props.src)) {
                issues.push({ code: "image-missing-src", severity: "warning", blockId: id, message: "Image has no source and will not be sent." });
            } else if (text(node.props.alt) === "") {
                issues.push({
                    code: "image-missing-alt",
                    severity: "warning",
                    blockId: id,
                    message: "Image has no alt text: screen readers skip it, and it is blank when images are blocked.",
                });
            }
        } else if (node.type === "button") {
            const href = text(node.props.href);
            if (text(node.props.label) === "") {
                issues.push({ code: "button-missing-label", severity: "warning", blockId: id, message: "Button has no label." });
            }
            if (!safeUrl(href)) {
                issues.push({ code: "button-missing-link", severity: "warning", blockId: id, message: "Button has no link." });
            } else if (PLACEHOLDER_LINKS.has(href)) {
                issues.push({
                    code: "button-placeholder-link",
                    severity: "warning",
                    blockId: id,
                    message: "Button still links to the placeholder address.",
                });
            }
        }
        for (const children of Object.values(node.children)) for (const child of children) visit(child, seen);
    };
    if (root) visit(root.id, new Set());
    return issues;
}

/**
 * Gmail clips a message whose HTML is over ~102 KB behind a "View entire
 * message" link — which also hides the unsubscribe footer and breaks open
 * tracking. The figure is the HTML's size in bytes, not characters.
 */
export const EMAIL_CLIP_BYTES = 102 * 1024;

/** The size of rendered HTML in bytes (UTF-8), as a mail server counts it. */
export function emailHtmlBytes(html: string): number {
    return new TextEncoder().encode(html).length;
}

/** "ok" under 80% of the clip limit, "near" up to it, "over" beyond. */
export function emailSizeStatus(bytes: number): "ok" | "near" | "over" {
    return bytes > EMAIL_CLIP_BYTES ? "over" : bytes > EMAIL_CLIP_BYTES * 0.8 ? "near" : "ok";
}
