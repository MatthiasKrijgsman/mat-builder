import { describe, expect, it } from "vitest";
import { insertBlock, updateProps } from "../core/commands.ts";
import { createDocument } from "../core/document.ts";
import { createRegistry } from "../core/registry.ts";
import type { BuilderDocument } from "../core/types.ts";
import { collectColors, readColor } from "./color-classes.ts";
import { applyDarkColors, darkColorFor, forceColorScheme, isWhite, suggestDarkColor } from "./dark-mode.ts";
import { emailBlocks } from "./index.tsx";
import { collectDocumentColors, renderEmail } from "./render.ts";

/* "Custom dark colors", the dark-mode image and the Gmail button fix — docs/06 §Dark mode. */

const registry = createRegistry(emailBlocks);

function build(rootPatch: Record<string, unknown>, add: { type: string; props?: Record<string, unknown> }[] = []) {
    let document: BuilderDocument = createDocument(registry, "email-root");
    document = updateProps(document, { id: document.rootId, patch: rootPatch });
    const containerId = document.blocks[document.rootId].children.main[0];
    const ids: string[] = [];
    for (const [index, block] of add.entries()) {
        const inserted = insertBlock(document, { type: block.type, at: { parentId: containerId, container: "content", index } }, registry);
        document = block.props ? updateProps(inserted.document, { id: inserted.blockId, patch: block.props }) : inserted.document;
        ids.push(inserted.blockId);
    }
    return { document, containerId, ids };
}

describe("reading colors off the output", () => {
    it("reads text, background and border colors from an inline style", () => {
        const style = "color:#111;background-color:#FFFFFF;border:1px solid #e4e4e7";
        expect(readColor(style, "text")).toBe("#111");
        expect(readColor(style, "background")).toBe("#FFFFFF");
        expect(readColor(style, "border")).toBe("#e4e4e7");
        expect(readColor("border:none;border-top:2px dashed rgba(0, 0, 0, 0.5)", "border")).toBe("rgba(0, 0, 0, 0.5)");
        expect(readColor("color:inherit;background-color:transparent", "text")).toBeUndefined();
        expect(readColor("color:inherit;background-color:transparent", "background")).toBeUndefined();
    });

    it("lists each distinct color once, normalized", () => {
        const html = '<td style="color:#111"><p style="color:#111;background-color:#FFF"></p><a style="color: #222"></a></td>';
        expect(collectColors(html)).toEqual({ text: ["#111", "#222"], background: ["#fff"], border: [] });
    });

    it("collects a document's colors from a real render", async () => {
        const { document } = build({}, [{ type: "button" }]);
        const colors = await collectDocumentColors(document);
        // The page and the seeded container are white; the default button is near-black with a white label
        expect(colors.background).toEqual(expect.arrayContaining(["#ffffff", "#18181b"]));
        expect(colors.text).toEqual(expect.arrayContaining(["#3f3f46", "#ffffff"]));
    });
});

describe("suggested dark colors", () => {
    it("darkens light fills and lightens dark text", () => {
        expect(suggestDarkColor("#ffffff", "background")).toBe("#292929");
        expect(suggestDarkColor("#000000", "text")).toBe("#ededed");
    });

    it("leaves alone what already suits a dark page", () => {
        // A dark fill under a white label: inverting either would break the pair
        expect(suggestDarkColor("#18181b", "background")).toBe("#18181b");
        expect(suggestDarkColor("#ffffff", "text")).toBe("#ffffff");
        expect(suggestDarkColor("red", "text")).toBe("red"); // a keyword it cannot parse
    });

    it("keeps the order of two light fills, so a white card still lifts off a grey page", () => {
        const lightness = (hex: string) => Number.parseInt(hex.slice(1, 3), 16);
        expect(lightness(suggestDarkColor("#ffffff", "background"))).toBeGreaterThan(lightness(suggestDarkColor("#f4f4f5", "background")));
    });

    it("keeps a color's alpha", () => {
        expect(suggestDarkColor("rgba(0, 0, 0, 0.5)", "text")).toBe("rgba(237, 237, 237, 0.5)");
    });

    it("prefers the author's color, and ignores one that is not a color", () => {
        expect(darkColorFor("#FFFFFF", "background", { background: { "#ffffff": "#101820" } })).toBe("#101820");
        expect(darkColorFor("#FFFFFF", "background", { background: { "#ffffff": "red;x:url(y)" } })).toBe("#292929");
        // Keyed per kind: a white fill's dark color says nothing about white text
        expect(darkColorFor("#ffffff", "text", { background: { "#ffffff": "#101820" } })).toBe("#ffffff");
    });
});

describe("applyDarkColors", () => {
    const html = '<html><head></head><body style="background-color:#FFFFFF"><p style="color:#111;border:1px solid #e4e4e7">x</p><a style="color:#ffffff;background-color:#18181b">y</a></body></html>';

    it("declares both schemes and ships the dark values three ways", () => {
        const out = applyDarkColors(html);
        expect(out).toContain('<meta name="color-scheme" content="light dark" />');
        expect(out).toContain(":root { color-scheme: light dark; supported-color-schemes: light dark; }");
        expect(out).toContain('<body class="mb-db0" style="background-color:#FFFFFF">');
        expect(out).toMatch(/@media \(prefers-color-scheme: dark\) \{ \.mb-db0 \{ background-color: #292929 !important; \}/);
        expect(out).toContain("[data-ogsc] .mb-db0 { background-color: #292929 !important; }");
        expect(out).toContain("[data-ogsb] .mb-db0 { background-color: #292929 !important; }");
        expect(out).toMatch(/\.mb-dk\d+ \{ border-color: #[0-9a-f]{6} !important; \}/);
    });

    it("leaves a color that stays the same without a class or a rule", () => {
        const out = applyDarkColors(html);
        expect(out).toContain('<a style="color:#ffffff;background-color:#18181b">');
    });

    it("uses the author's palette", () => {
        const out = applyDarkColors(html, { background: { "#ffffff": "#0b1220", "#18181b": "#3b82f6" } });
        expect(out).toContain("background-color: #0b1220 !important;");
        expect(out).toContain("background-color: #3b82f6 !important;");
    });

    it("can be pinned to one scheme for a preview, and leaves other HTML alone", () => {
        const out = applyDarkColors(html);
        expect(forceColorScheme(out, "dark")).toContain("@media all { .mb-db0");
        expect(forceColorScheme(out, "light")).toContain("@media not all { .mb-db0");
        expect(forceColorScheme(out, "light")).not.toContain("prefers-color-scheme");
        expect(forceColorScheme(html, "dark")).toBe(html);
    });
});

describe("renderEmail with custom dark colors", () => {
    it("replaces the light-only pass", async () => {
        const { document } = build({ colorScheme: "custom" });
        const { html } = await renderEmail(document);
        expect(html).toContain('content="light dark"');
        expect(html).not.toContain("light only");
        expect(html).not.toMatch(/mb-l[cb]\d/);
        expect(html).toContain("@media (prefers-color-scheme: dark)");
    });

    it("keeps the Outlook VML's own colors", async () => {
        const { document } = build({ colorScheme: "custom" }, [{ type: "button" }]);
        const { html } = await renderEmail(document);
        expect(html).toMatch(/<v:roundrect[^>]*fillcolor="#18181b"/);
        expect(html).not.toMatch(/<v:roundrect[^>]*class=/);
    });
});

describe("dark-mode image", () => {
    const image = { type: "image", props: { src: "https://example.com/logo.png", darkSrc: "https://example.com/logo-dark.png", alt: "Logo" } };

    it("ships hidden beside the light picture, kept from Outlook, and is revealed by the dark rules", async () => {
        const { html } = await renderEmail(build({ colorScheme: "custom" }, [image]).document);
        const light = /<img[^>]*logo\.png[^>]*>/s.exec(html)?.[0] ?? "";
        expect(light).toContain('class="mb-light-img"');
        // The dark picture: inside a wrapper that is hidden inline and wrapped away from Outlook
        const wrapper = /<!--\[if !mso\]><!--><div[^>]*>\s*<img[^>]*logo-dark\.png/s.exec(html)?.[0] ?? "";
        expect(wrapper).toContain('class="mb-dark-img"');
        expect(wrapper).toContain("display:none;max-height:0;overflow:hidden;mso-hide:all");
        expect(html).toContain(".mb-dark-img { display: block !important;");
        expect(html).toContain(".mb-light-img { display: none !important; }");
        expect(html).toContain("[data-ogsb] .mb-light-img { display: none !important; }");
    });

    it("is not sent unless the email ships a dark version", async () => {
        for (const colorScheme of ["light", "auto"]) {
            const { html } = await renderEmail(build({ colorScheme }, [image]).document);
            expect(html).not.toContain("logo-dark.png");
            expect(html).not.toContain("mb-dark-img");
        }
    });

    it("refuses an unsafe dark source", async () => {
        const unsafe = { ...image, props: { ...image.props, darkSrc: "javascript:alert(1)" } };
        const { html } = await renderEmail(build({ colorScheme: "custom" }, [unsafe]).document);
        expect(html).not.toContain("mb-dark-img");
        expect(html).not.toContain("javascript:");
    });
});

describe("Gmail button fix", () => {
    it("is off by default", async () => {
        const { html } = await renderEmail(build({}, [{ type: "button" }]).document);
        expect(html).not.toContain("mix-blend-mode");
        expect(html).not.toContain("linear-gradient");
        expect(html).not.toContain("mb-body");
    });

    it("protects a white label on a solid fill", async () => {
        const { html } = await renderEmail(build({ gmailButtonFix: true }, [{ type: "button" }]).document);
        expect(html).toMatch(/<body[^>]*class="[^"]*mb-body/);
        expect(html).toContain("u + .mb-body .mb-gs { background: #000; mix-blend-mode: screen;");
        expect(html).toContain("u + .mb-body .mb-gd { background: #000; mix-blend-mode: difference;");
        expect(html).toMatch(/<a[^>]*class="[^"]*mb-gf[^"]*"[^>]*background-image:linear-gradient\(#18181b, #18181b\)/s);
        expect(html).toMatch(/<span class="mb-gs"\s*><span class="mb-gd"\s*>Click me<\/span\s*><\/span\s*>/);
    });

    it("leaves any other button alone: the blend only keeps white", async () => {
        const typography = { fontFamily: "", fontSize: 14, lineHeight: 1.5, letterSpacing: 0, color: "#fde68a", opacity: 100, align: "center" };
        const { html } = await renderEmail(build({ gmailButtonFix: true }, [{ type: "button", props: { typography } }]).document);
        expect(html).not.toContain("mb-gf");
        expect(html).not.toContain('class="mb-gs"');
    });

    it("drops the protective gradient where the email's own dark version applies", async () => {
        const { html } = await renderEmail(build({ gmailButtonFix: true, colorScheme: "custom" }, [{ type: "button" }]).document);
        expect(html).toContain(".mb-gf { background-image: none !important; }");
    });

    it("recognises white however it is written", () => {
        for (const white of ["#fff", "#FFFFFF", "white", "rgb(255, 255, 255)"]) expect(isWhite(white)).toBe(true);
        for (const other of ["#fffffe", "rgba(255, 255, 255, 0.9)", "", undefined]) expect(isWhite(other)).toBe(false);
    });
});
