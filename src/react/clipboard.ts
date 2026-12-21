import { useMemo, type ClipboardEvent } from "react";
import { canDropAt, findLocation, specFromSubtree } from "../core/index.ts";
import { findInsertLocation } from "../core/commands.ts";
import type { BlockRegistry } from "../core/registry.ts";
import type { BlockId, BlockLocation, BuilderDocument, NewBlockSpec } from "../core/types.ts";
import { useBuilderContext } from "./context.ts";

/*
 * Copy, cut and paste of blocks — docs/04 §Keyboard.
 *
 * Returned as onCopy/onCut/onPaste handlers that the focusable builder
 * surfaces attach (Canvas and LayersPanel), next to the keyboard handler —
 * so the browser's own shortcuts and menu items drive it, and it is active
 * exactly when focus is inside the builder. Editable targets (inspector
 * inputs, an inline text session) are left alone: there the clipboard is the
 * field's own.
 *
 * The clipboard carries the selected block's subtree as a spec (ids dropped)
 * under a private MIME type, so a paste works across builders, tabs and
 * documents. What comes back from the clipboard is untrusted: it is parsed,
 * size-capped, checked against the registry, and inserted through the same
 * command a palette drop uses.
 */

export const CLIPBOARD_MIME = "application/x-mat-builder-block+json";

/** A pasted subtree larger than this is refused — nothing legitimate is. */
const MAX_PASTED_BLOCKS = 2000;

/* Some browsers refuse custom clipboard types (or the page lacks the
 * permission for them); the last copy is kept here as a same-page fallback. */
let lastCopied: string | null = null;

function isEditableTarget(target: EventTarget | null): boolean {
    return (
        target instanceof HTMLElement &&
        (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
    );
}

/** The clipboard payload for a block, or null for the root or a missing block. */
export function serializeBlock(document: BuilderDocument, id: BlockId): string | null {
    if (id === document.rootId) return null;
    const spec = specFromSubtree(document, id, { exact: true });
    return spec ? JSON.stringify({ kind: "mat-builder/block", version: 1, spec }) : null;
}

/** A spec from clipboard text, or null when it is not one this registry can create. */
export function parseClipboardBlock(text: string, registry: BlockRegistry): NewBlockSpec | null {
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        return null;
    }
    if (typeof parsed !== "object" || parsed === null) return null;
    const { kind, spec } = parsed as { kind?: unknown; spec?: unknown };
    if (kind !== "mat-builder/block") return null;
    let count = 0;
    const clean = (value: unknown, depth: number): NewBlockSpec | null => {
        if (typeof value !== "object" || value === null || depth > 64 || ++count > MAX_PASTED_BLOCKS) return null;
        const raw = value as Record<string, unknown>;
        if (typeof raw.type !== "string") return null;
        const definition = registry.getDefinition(raw.type);
        if (!definition) return null;
        const out: NewBlockSpec = { type: raw.type };
        if (typeof raw.props === "object" && raw.props !== null && !Array.isArray(raw.props)) {
            out.props = raw.props as Record<string, unknown>;
        }
        if (typeof raw.name === "string") out.name = raw.name;
        if (typeof raw.visibility === "object" && raw.visibility !== null) {
            out.visibility = raw.visibility as NewBlockSpec["visibility"];
        }
        if (typeof raw.children === "object" && raw.children !== null) {
            const known = new Set((definition.containers ?? []).map((container) => container.name));
            const children: Record<string, NewBlockSpec[]> = {};
            for (const [name, list] of Object.entries(raw.children as Record<string, unknown>)) {
                // A container the definition no longer has is dropped with its children
                if (!known.has(name) || !Array.isArray(list)) continue;
                const specs: NewBlockSpec[] = [];
                for (const child of list) {
                    const cleaned = clean(child, depth + 1);
                    if (!cleaned) return null;
                    specs.push(cleaned);
                }
                children[name] = specs;
            }
            out.children = children;
        }
        return out;
    };
    return clean(spec, 0);
}

/**
 * Where a paste of `type` lands: right after the selected block when its
 * parent takes it (Figma's rule), else the end of the nearest accepting
 * container walking up from the selection — the palette's click-to-add rule.
 */
export function findPasteLocation(
    document: BuilderDocument,
    registry: BlockRegistry,
    type: string,
    selectedId: BlockId | null,
): BlockLocation | null {
    const location = selectedId ? findLocation(document, selectedId) : null;
    if (location) {
        const after = { ...location, index: location.index + 1 };
        if (canDropAt(document, registry, type, after)) return after;
    }
    return findInsertLocation(document, registry, type, selectedId);
}

export interface BuilderClipboardHandlers {
    onCopy(event: ClipboardEvent): void;
    onCut(event: ClipboardEvent): void;
    onPaste(event: ClipboardEvent): void;
}

export function useBuilderClipboard(): BuilderClipboardHandlers {
    const { store, registry } = useBuilderContext();

    return useMemo(() => {
        const copy = (event: ClipboardEvent): BlockId | null => {
            if (isEditableTarget(event.target)) return null;
            // A text selection on the page (canvas copy the user swept) is theirs
            const selection = typeof window !== "undefined" ? window.getSelection() : null;
            if (selection && !selection.isCollapsed) return null;
            const { document, selectedId } = store.getState();
            const payload = selectedId ? serializeBlock(document, selectedId) : null;
            if (!selectedId || !payload) return null;
            event.preventDefault();
            lastCopied = payload;
            try {
                event.clipboardData.setData(CLIPBOARD_MIME, payload);
            } catch {
                // The in-memory copy still serves a paste on this page
            }
            return selectedId;
        };

        return {
            onCopy: (event) => {
                copy(event);
            },
            onCut: (event) => {
                const id = copy(event);
                if (id) store.getState().actions.removeBlock(id);
            },
            onPaste: (event) => {
                if (isEditableTarget(event.target)) return;
                let text = "";
                try {
                    text = event.clipboardData.getData(CLIPBOARD_MIME);
                } catch {
                    text = "";
                }
                const spec = parseClipboardBlock(text || lastCopied || "", registry);
                if (!spec) return;
                event.preventDefault();
                const { document, selectedId, actions } = store.getState();
                const at = findPasteLocation(document, registry, spec.type, selectedId);
                if (at) actions.insertBlock(spec, at);
            },
        };
    }, [store, registry]);
}
