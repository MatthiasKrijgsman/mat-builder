import { describe, expect, it } from "vitest";
import { insertBlock, updateProps } from "../core/commands.ts";
import { createDocument } from "../core/document.ts";
import { createRegistry } from "../core/registry.ts";
import { checkEmailDocument, EMAIL_CLIP_BYTES, emailHtmlBytes, emailSizeStatus } from "./check.ts";
import { emailBlocks } from "./index.tsx";
import { renderEmail } from "./render.ts";

const registry = createRegistry(emailBlocks);

function build(type: string, patch: Record<string, unknown>) {
    let document = createDocument(registry, "email-root");
    document = updateProps(document, { id: document.rootId, patch: { previewText: "Hello" } });
    const containerId = document.blocks[document.rootId].children.main[0];
    const inserted = insertBlock(document, { type, at: { parentId: containerId, container: "content", index: 0 } }, registry);
    return { document: updateProps(inserted.document, { id: inserted.blockId, patch }), id: inserted.blockId };
}

describe("checkEmailDocument (docs/06 §Checks)", () => {
    it("passes a document with nothing wrong", () => {
        const { document } = build("image", { src: "https://example.com/a.png", alt: "A product" });
        expect(checkEmailDocument(document)).toEqual([]);
    });

    it("notes a missing preview text at the document level", () => {
        const issues = checkEmailDocument(createDocument(registry, "email-root"));
        expect(issues).toEqual([expect.objectContaining({ code: "missing-preview-text", severity: "info" })]);
        expect(issues[0].blockId).toBeUndefined();
    });

    it("flags an image without a source, and one without alt text", () => {
        const noSource = build("image", { src: "", alt: "" });
        expect(checkEmailDocument(noSource.document)).toEqual([
            expect.objectContaining({ code: "image-missing-src", blockId: noSource.id }),
        ]);
        const noAlt = build("image", { src: "https://example.com/a.png", alt: "  " });
        expect(checkEmailDocument(noAlt.document)).toEqual([expect.objectContaining({ code: "image-missing-alt", blockId: noAlt.id })]);
    });

    it("flags a button on its placeholder link, without one, or with a refused one", () => {
        // A new button starts on the placeholder
        const fresh = build("button", {});
        expect(checkEmailDocument(fresh.document).map((issue) => issue.code)).toEqual(["button-placeholder-link"]);
        expect(checkEmailDocument(build("button", { href: "" }).document).map((issue) => issue.code)).toEqual(["button-missing-link"]);
        expect(checkEmailDocument(build("button", { href: "javascript:alert(1)" }).document).map((issue) => issue.code)).toEqual([
            "button-missing-link",
        ]);
        // A merge-tag URL is a link
        expect(checkEmailDocument(build("button", { href: "{{cta_url}}" }).document)).toEqual([]);
    });
});

describe("email size", () => {
    it("counts bytes, not characters", () => {
        expect(emailHtmlBytes("abc")).toBe(3);
        expect(emailHtmlBytes("é€")).toBe(5);
    });

    it("grades a size against Gmail's clipping limit", () => {
        expect(emailSizeStatus(10_000)).toBe("ok");
        expect(emailSizeStatus(EMAIL_CLIP_BYTES * 0.9)).toBe("near");
        expect(emailSizeStatus(EMAIL_CLIP_BYTES + 1)).toBe("over");
    });
});

describe("divider options", () => {
    it("renders its style, and a fixed length that shrinks on narrow screens", async () => {
        const { document } = build("divider", {
            lineStyle: "dashed",
            size: { width: "fixed", widthPx: 120, widthPct: 50, height: "hug", heightPx: 100 },
        });
        const { html } = await renderEmail(document);
        expect(html).toMatch(/<hr[^>]*border-top:1px dashed #e4e4e7/);
        expect(html).toMatch(/<hr[^>]*width:120px/);
        expect(html).toMatch(/<hr[^>]*max-width:100%/);
        // Narrower than its container, so the container places it
        expect(html).toMatch(/<td align="left">\s*<!--\[if mso\]><table role="presentation" align="left" width="120"/);
    });

    it("stays a full-width solid rule for a document stored before the options", async () => {
        const built = build("divider", {});
        const id = built.id;
        const document = structuredClone(built.document);
        delete document.blocks[id].props.lineStyle;
        delete document.blocks[id].props.size;
        const { html } = await renderEmail(document);
        expect(html).toMatch(/<hr[^>]*width:100%/);
        expect(html).toMatch(/<hr[^>]*border-top:1px solid/);
    });
});
