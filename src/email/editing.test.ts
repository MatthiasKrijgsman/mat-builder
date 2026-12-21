import { describe, expect, it } from "vitest";
import {
    duplicateBlock,
    findRowWrapper,
    findWrapperType,
    getUnwrapError,
    insertBlock,
    placeBeside,
    setName,
    unwrapBlock,
    wrapBlock,
} from "../core/commands.ts";
import { createDocument, loadDocument, validateDocument } from "../core/document.ts";
import { specFromSubtree } from "../core/patterns.ts";
import { createRegistry } from "../core/registry.ts";
import { findPasteLocation, parseClipboardBlock, serializeBlock } from "../react/clipboard.ts";
import { emailBlocks } from "./index.tsx";

/*
 * The editing commands against the real preset: wrap / unwrap, names, and the
 * clipboard round trip (docs/04 §Keyboard).
 */

const registry = createRegistry(emailBlocks);

function build() {
    const document = createDocument(registry, "email-root");
    const containerId = document.blocks[document.rootId].children.main[0];
    const text = insertBlock(document, { type: "text", at: { parentId: containerId, container: "content", index: 0 } }, registry);
    const button = insertBlock(text.document, { type: "button", at: { parentId: containerId, container: "content", index: 1 } }, registry);
    return { document: button.document, containerId, textId: text.blockId, buttonId: button.blockId };
}

describe("wrapBlock / unwrapBlock", () => {
    it("puts a new container in the block's place, with the block inside it", () => {
        const { document, containerId, textId, buttonId } = build();
        expect(findWrapperType(document, registry, textId)).toBe("container");
        const { document: next, blockId } = wrapBlock(document, { id: textId, type: "container" }, registry);
        expect(next.blocks[containerId].children.content).toEqual([blockId, buttonId]);
        expect(next.blocks[blockId].children.content).toEqual([textId]);
        expect(next.blocks[textId]).toBe(document.blocks[textId]); // the block itself is untouched
        expect(validateDocument(next, registry)).toEqual([]);
    });

    it("refuses the root, and a block no wrapper can stand in for", () => {
        const { document } = build();
        expect(findWrapperType(document, registry, document.rootId)).toBeNull();
        expect(() => wrapBlock(document, { id: document.rootId, type: "container" }, registry)).toThrow();
        // A table row lives in a table, which takes rows only
        const table = insertBlock(document, { type: "table", at: { parentId: document.rootId, container: "main", index: 1 } }, registry);
        const rowId = table.document.blocks[table.blockId].children.rows[0];
        expect(findWrapperType(table.document, registry, rowId)).toBeNull();
    });

    it("dissolves a container back into its children, in order", () => {
        const { document, containerId, textId, buttonId } = build();
        const next = unwrapBlock(document, { id: containerId }, registry);
        expect(next.blocks[document.rootId].children.main).toEqual([textId, buttonId]);
        expect(next.blocks[containerId]).toBeUndefined();
        expect(validateDocument(next, registry)).toEqual([]);
    });

    it("round-trips: wrap then unwrap is the original document", () => {
        const { document, textId } = build();
        const wrapped = wrapBlock(document, { id: textId, type: "container" }, registry);
        expect(unwrapBlock(wrapped.document, { id: wrapped.blockId }, registry)).toEqual(document);
    });

    it("says why something cannot be unwrapped", () => {
        const { document, textId } = build();
        expect(getUnwrapError(document, registry, document.rootId)).toMatch(/root/);
        expect(getUnwrapError(document, registry, textId)).toMatch(/single container/);
    });
});

describe("drop beside (docs/05 §Drop beside)", () => {
    it("wraps the target in a bare auto row and puts a new block on the chosen side", () => {
        const { document, containerId, textId, buttonId } = build();
        expect(findRowWrapper(document, registry, textId, "image")?.type).toBe("container");
        const placed = placeBeside(document, { targetId: textId, side: "left", block: { spec: { type: "image" } } }, registry);
        const row = placed.document.blocks[placed.wrapperId];
        expect(placed.document.blocks[containerId].children.content).toEqual([placed.wrapperId, buttonId]);
        expect(row.children.content).toEqual([placed.blockId, textId]);
        expect(row.props.direction).toBe("horizontal");
        expect(row.props.columns).toBe("auto");
        expect((row.props.spacing as { padding: { top: number } }).padding.top).toBe(0);
        expect(validateDocument(placed.document, registry)).toEqual([]);
    });

    it("moves an existing sibling next to the target", () => {
        const { document, containerId, textId, buttonId } = build();
        const placed = placeBeside(document, { targetId: textId, side: "right", block: { id: buttonId } }, registry);
        expect(placed.document.blocks[containerId].children.content).toEqual([placed.wrapperId]);
        expect(placed.document.blocks[placed.wrapperId].children.content).toEqual([textId, buttonId]);
        expect(validateDocument(placed.document, registry)).toEqual([]);
    });

    it("refuses a block beside itself, beside its own descendant, or where no row fits", () => {
        const { document, containerId, textId } = build();
        expect(() => placeBeside(document, { targetId: textId, side: "left", block: { id: textId } }, registry)).toThrow();
        expect(() => placeBeside(document, { targetId: textId, side: "left", block: { id: containerId } }, registry)).toThrow();
        // Rows of a table are not laid side by side
        const table = insertBlock(document, { type: "table", at: { parentId: containerId, container: "content", index: 0 } }, registry);
        const rowId = table.document.blocks[table.blockId].children.rows[0];
        expect(findRowWrapper(table.document, registry, rowId, "text")).toBeNull();
    });
});

describe("block names", () => {
    it("sets, trims and clears a name", () => {
        const { document, textId } = build();
        const named = setName(document, { id: textId, name: "  Hero   title " });
        expect(named.blocks[textId].name).toBe("Hero title");
        expect(setName(named, { id: textId, name: "   " }).blocks[textId].name).toBeUndefined();
    });

    it("survives loading, duplicating and a spec round trip", () => {
        const { document, textId } = build();
        const named = setName(document, { id: textId, name: "Intro" });
        expect(loadDocument(structuredClone(named), registry).document.blocks[textId].name).toBe("Intro");
        const copy = duplicateBlock(named, { id: textId }, registry);
        expect(copy.document.blocks[copy.blockId].name).toBe("Intro");
        expect(specFromSubtree(named, textId)?.name).toBe("Intro");
    });

    it("drops a name that is not a string on load", () => {
        const { document, textId } = build();
        const raw = structuredClone(document) as unknown as { blocks: Record<string, Record<string, unknown>> };
        raw.blocks[textId].name = { evil: true };
        expect(loadDocument(raw as never, registry).document.blocks[textId].name).toBeUndefined();
    });
});

describe("clipboard", () => {
    it("round-trips a subtree, emptied containers included", () => {
        const { document, containerId } = build();
        // A table cell seeds a text on creation; emptied, it must paste back empty
        const table = insertBlock(document, { type: "table", at: { parentId: containerId, container: "content", index: 0 } }, registry);
        const payload = serializeBlock(table.document, containerId)!;
        const spec = parseClipboardBlock(payload, registry)!;
        expect(spec.type).toBe("container");
        const at = findPasteLocation(table.document, registry, spec.type, containerId)!;
        expect(at).toEqual({ parentId: document.rootId, container: "main", index: 1 });
        const pasted = insertBlock(table.document, { ...spec, at }, registry);
        expect(validateDocument(pasted.document, registry)).toEqual([]);
        // Same shape, fresh ids
        expect(specFromSubtree(pasted.document, pasted.blockId, { exact: true })).toEqual(
            specFromSubtree(table.document, containerId, { exact: true }),
        );
    });

    it("never copies the root", () => {
        const { document } = build();
        expect(serializeBlock(document, document.rootId)).toBeNull();
    });

    it("refuses clipboard text that is not a block this registry can create", () => {
        expect(parseClipboardBlock("hello", registry)).toBeNull();
        expect(parseClipboardBlock("{}", registry)).toBeNull();
        expect(parseClipboardBlock(JSON.stringify({ kind: "mat-builder/block", spec: { type: "nope" } }), registry)).toBeNull();
        expect(
            parseClipboardBlock(
                JSON.stringify({ kind: "mat-builder/block", spec: { type: "container", children: { content: [{ type: "nope" }] } } }),
                registry,
            ),
        ).toBeNull();
    });

    it("pastes into the selection when it cannot go after it", () => {
        const { document, containerId } = build();
        // A table row cannot follow a container; nothing up the chain takes one either
        expect(findPasteLocation(document, registry, "table-row", containerId)).toBeNull();
        // With the root selected a container lands at the end of it
        expect(findPasteLocation(document, registry, "container", document.rootId)).toEqual({
            parentId: document.rootId,
            container: "main",
            index: 1,
        });
    });
});
