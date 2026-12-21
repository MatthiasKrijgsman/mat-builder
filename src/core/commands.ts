import { produce } from "immer";
import { nanoid } from "nanoid";
import { loadDocument } from "./document.ts";
import { materializeBlock } from "./materialize.ts";
import { containerAccepts, type BlockRegistry } from "./registry.ts";
import { findAncestors, findLocation, isDescendant } from "./traversal.ts";
import type { BlockId, BlockLocation, BuilderDocument, NewBlockSpec } from "./types.ts";
import type { BlockVisibility } from "./visibility.ts";

/*
 * Command layer — see docs/03-architecture.md §3.
 *
 * The only code allowed to touch the document. Each command is a pure
 * function over the immutable document (immer gives structural sharing);
 * invalid payloads throw with a descriptive reason. `insertBlock` and
 * `duplicateBlock` additionally return the created block's id so callers
 * (store, DnD) can select it.
 */

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/**
 * Why placing a block of `childType` at `at` is rejected, or null when
 * allowed. Pass `movingId` for moves — adds root/canDrag/cycle checks and
 * excludes the block itself from `maxChildren` counting. Unknown parent
 * types are tolerated: only container keys already present on the node
 * are usable.
 */
export function getDropError(
    document: BuilderDocument,
    registry: BlockRegistry,
    childType: string,
    at: BlockLocation,
    movingId?: BlockId,
): string | null {
    const parent = document.blocks[at.parentId];
    if (!parent) return `parent block "${at.parentId}" does not exist`;

    const parentDef = registry.getDefinition(parent.type);
    if (parentDef) {
        const containerDef = parentDef.containers?.find((c) => c.name === at.container);
        if (!containerDef) {
            return `container "${at.container}" does not exist on type "${parent.type}"`;
        }
        const ctx = { document, parentId: at.parentId, container: at.container };
        if (!containerAccepts(containerDef, childType, ctx)) {
            return `container "${at.container}" of "${parent.type}" does not accept type "${childType}"`;
        }
        if (containerDef.maxChildren !== undefined) {
            const existing = parent.children[at.container] ?? [];
            const count =
                movingId !== undefined && existing.includes(movingId) ? existing.length - 1 : existing.length;
            if (count >= containerDef.maxChildren) {
                return `container "${at.container}" of "${parent.type}" is full (maxChildren: ${containerDef.maxChildren})`;
            }
        }
    } else if (!(at.container in parent.children)) {
        return `container "${at.container}" does not exist on block "${at.parentId}" (unknown type "${parent.type}")`;
    }

    if (movingId !== undefined) {
        if (movingId === document.rootId) return "cannot move the root block";
        const moving = document.blocks[movingId];
        if (!moving) return `block "${movingId}" does not exist`;
        if (registry.getDefinition(moving.type)?.canDrag === false) {
            return `block type "${moving.type}" cannot be moved`;
        }
        if (at.parentId === movingId || isDescendant(document, movingId, at.parentId)) {
            return "cannot move a block into its own subtree";
        }
    }
    return null;
}

/** Predicate form of `getDropError` — what the DnD layer uses to gate drop targets. */
export function canDropAt(
    document: BuilderDocument,
    registry: BlockRegistry,
    childType: string,
    at: BlockLocation,
    movingId?: BlockId,
): boolean {
    return getDropError(document, registry, childType, at, movingId) === null;
}

/**
 * Where a click-to-add insert of `type` should land: the end of the nearest
 * accepting container walking up from `fromId` (usually the selection) to the
 * root; null when nothing in the chain accepts it. Used by the Palette.
 */
export function findInsertLocation(
    document: BuilderDocument,
    registry: BlockRegistry,
    type: string,
    fromId?: BlockId | null,
): BlockLocation | null {
    const candidates =
        fromId && document.blocks[fromId] ? [fromId, ...findAncestors(document, fromId)] : [document.rootId];
    for (const parentId of candidates) {
        const node = document.blocks[parentId];
        const definition = node && registry.getDefinition(node.type);
        for (const container of definition?.containers ?? []) {
            const at = { parentId, container: container.name, index: (node.children[container.name] ?? []).length };
            if (canDropAt(document, registry, type, at)) return at;
        }
    }
    return null;
}

export interface InsertBlockPayload {
    type: string;
    at: BlockLocation;
    /** Overrides on top of the definition's defaultProps */
    props?: Record<string, unknown>;
    /**
     * Container name → child specs, materialized recursively with the block
     * itself. This is what lets a whole subtree be inserted in one command —
     * a pattern stamping out its tree (docs/08 §7). Beats the definition's own
     * `onCreate` children, same precedence rule as `materializeBlock`.
     */
    children?: Record<string, NewBlockSpec[]>;
    /** Conditional visibility for the new block */
    visibility?: BlockVisibility;
    /** Fixed id for the new block (tests, collaborative echo); defaults to a fresh nanoid */
    id?: BlockId;
}

export function insertBlock(
    document: BuilderDocument,
    payload: InsertBlockPayload,
    registry: BlockRegistry,
): { document: BuilderDocument; blockId: BlockId } {
    const error = getDropError(document, registry, payload.type, payload.at);
    if (error) throw new Error(`insertBlock: ${error}`);

    const spec: NewBlockSpec = {
        type: payload.type,
        props: payload.props,
        children: payload.children,
        visibility: payload.visibility,
    };
    const { rootId, nodes } = materializeBlock(document, registry, spec, payload.at, payload.id);

    const next = produce(document, (draft) => {
        for (const node of nodes) {
            draft.blocks[node.id] = node;
        }
        const parent = draft.blocks[payload.at.parentId];
        const list = (parent.children[payload.at.container] ??= []);
        list.splice(clamp(payload.at.index, 0, list.length), 0, rootId);
    });
    return { document: next, blockId: rootId };
}

/**
 * `to.index` is expressed in the pre-move list (matching what DnD hitboxes
 * compute while the block is still in place); moving forward within the
 * same container adjusts for the removal.
 */
export function moveBlock(
    document: BuilderDocument,
    payload: { id: BlockId; to: BlockLocation },
    registry: BlockRegistry,
): BuilderDocument {
    const node = document.blocks[payload.id];
    if (!node) throw new Error(`moveBlock: block "${payload.id}" does not exist`);
    const from = findLocation(document, payload.id);
    if (!from) throw new Error(`moveBlock: block "${payload.id}" has no parent`);
    const error = getDropError(document, registry, node.type, payload.to, payload.id);
    if (error) throw new Error(`moveBlock: ${error}`);

    return produce(document, (draft) => {
        draft.blocks[from.parentId].children[from.container].splice(from.index, 1);

        const target = draft.blocks[payload.to.parentId];
        const list = (target.children[payload.to.container] ??= []);
        const sameList = from.parentId === payload.to.parentId && from.container === payload.to.container;
        const index = sameList && from.index < payload.to.index ? payload.to.index - 1 : payload.to.index;
        list.splice(clamp(index, 0, list.length), 0, payload.id);
    });
}

/** Shallow merge only — history coalescing lives in history.ts, wired by the store. */
export function updateProps(
    document: BuilderDocument,
    payload: { id: BlockId; patch: Record<string, unknown> },
): BuilderDocument {
    if (!document.blocks[payload.id]) throw new Error(`updateProps: block "${payload.id}" does not exist`);
    return produce(document, (draft) => {
        Object.assign(draft.blocks[payload.id].props, payload.patch);
    });
}

/**
 * Replaces a block's conditional visibility (core/visibility.ts) — a node
 * field, not a prop, so it needs its own command. Pass `undefined` to clear
 * it, which is how a document stays free of the default.
 */
export function setVisibility(
    document: BuilderDocument,
    payload: { id: BlockId; visibility: BlockVisibility | undefined },
): BuilderDocument {
    if (!document.blocks[payload.id]) throw new Error(`setVisibility: block "${payload.id}" does not exist`);
    if (payload.id === document.rootId) throw new Error("setVisibility: the root block is always visible");
    return produce(document, (draft) => {
        if (payload.visibility) draft.blocks[payload.id].visibility = payload.visibility;
        else delete draft.blocks[payload.id].visibility;
    });
}

/** Longest name a block may carry — a label, not a description. */
export const BLOCK_NAME_MAX = 80;

/**
 * Sets the author's name for a block (`BlockNode.name`). Whitespace is
 * trimmed and collapsed; an empty name clears the field, so the block goes
 * back to its definition's label.
 */
export function setName(document: BuilderDocument, payload: { id: BlockId; name: string | undefined }): BuilderDocument {
    if (!document.blocks[payload.id]) throw new Error(`setName: block "${payload.id}" does not exist`);
    const name = (payload.name ?? "").replace(/\s+/g, " ").trim().slice(0, BLOCK_NAME_MAX);
    return produce(document, (draft) => {
        if (name) draft.blocks[payload.id].name = name;
        else delete draft.blocks[payload.id].name;
    });
}

/** Does `parentId`'s `container` take a `childType` child, by its accepts rule alone (no room check)? */
function containerTakes(
    document: BuilderDocument,
    registry: BlockRegistry,
    parentId: BlockId,
    container: string,
    childType: string,
): boolean {
    const parent = document.blocks[parentId];
    if (!parent) return false;
    const definition = registry.getDefinition(parent.type);
    // An unknown parent type is tolerated, as in getDropError: its existing
    // containers stay usable
    if (!definition) return container in parent.children;
    const containerDef = definition.containers?.find((candidate) => candidate.name === container);
    return containerDef ? containerAccepts(containerDef, childType, { document, parentId, container }) : false;
}

/** The first container of a NEW `wrapperType` block that would take a `childType` child. */
function wrapperContainerFor(
    document: BuilderDocument,
    registry: BlockRegistry,
    wrapperType: string,
    childType: string,
    parentId: BlockId,
): string | null {
    for (const container of registry.getDefinition(wrapperType)?.containers ?? []) {
        if (container.maxChildren !== undefined && container.maxChildren < 1) continue;
        // The wrapper does not exist yet, so its accepts rule is asked with
        // the place it is about to take as context
        if (containerAccepts(container, childType, { document, parentId, container: container.name })) return container.name;
    }
    return null;
}

/**
 * The wrapper type "Wrap in container" would use for `id`: the first
 * registered `wrapper` definition that may stand where the block stands and
 * whose container accepts the block. Null when nothing qualifies (the root,
 * a block no wrapper takes, a parent that takes no wrapper).
 */
export function findWrapperType(document: BuilderDocument, registry: BlockRegistry, id: BlockId): string | null {
    const node = document.blocks[id];
    const location = findLocation(document, id);
    if (!node || !location) return null;
    for (const definition of registry.definitions) {
        if (!definition.wrapper) continue;
        // In place of the block, so the parent's room is not in question
        if (!containerTakes(document, registry, location.parentId, location.container, definition.type)) continue;
        if (wrapperContainerFor(document, registry, definition.type, node.type, location.parentId)) return definition.type;
    }
    return null;
}

/**
 * Wraps a block: a new block of `type` takes its place, and the block moves
 * inside it — Figma's "frame selection". The block keeps its id, so the
 * selection and anything addressing it survive. The wrapper is created
 * EMPTY (its type's `onCreate` children are not added): it exists to hold
 * this block.
 */
export function wrapBlock(
    document: BuilderDocument,
    payload: { id: BlockId; type: string; props?: Record<string, unknown>; wrapperId?: BlockId },
    registry: BlockRegistry,
): { document: BuilderDocument; blockId: BlockId } {
    const node = document.blocks[payload.id];
    if (!node) throw new Error(`wrapBlock: block "${payload.id}" does not exist`);
    const location = findLocation(document, payload.id);
    if (!location) throw new Error("wrapBlock: the root block cannot be wrapped");
    const definition = registry.getDefinition(payload.type);
    if (!definition) throw new Error(`wrapBlock: unknown block type "${payload.type}"`);
    if (!containerTakes(document, registry, location.parentId, location.container, payload.type)) {
        throw new Error(`wrapBlock: the parent does not accept type "${payload.type}"`);
    }
    const container = wrapperContainerFor(document, registry, payload.type, node.type, location.parentId);
    if (!container) throw new Error(`wrapBlock: "${payload.type}" has no container that accepts "${node.type}"`);

    // Explicit empty child lists, so the type's own onCreate children stay out
    const children = Object.fromEntries((definition.containers ?? []).map((def) => [def.name, [] as NewBlockSpec[]]));
    const { rootId, nodes } = materializeBlock(
        document,
        registry,
        { type: payload.type, props: payload.props, children },
        location,
        payload.wrapperId,
    );

    const next = produce(document, (draft) => {
        for (const created of nodes) draft.blocks[created.id] = created;
        draft.blocks[location.parentId].children[location.container][location.index] = rootId;
        draft.blocks[rootId].children[container] = [payload.id];
    });
    return { document: next, blockId: rootId };
}

/**
 * The wrapper a "drop beside" would create around `targetId` so a block of
 * `draggedType` can sit next to it: the first registered wrapper that
 * declares `rowProps`, may stand where the target stands, and takes both
 * blocks. Null when there is none — the gesture is then not offered.
 */
export function findRowWrapper(
    document: BuilderDocument,
    registry: BlockRegistry,
    targetId: BlockId,
    draggedType: string,
): { type: string; props: Record<string, unknown> } | null {
    const target = document.blocks[targetId];
    const location = findLocation(document, targetId);
    if (!target || !location) return null;
    for (const definition of registry.definitions) {
        const rowProps = typeof definition.wrapper === "object" ? definition.wrapper.rowProps : undefined;
        if (!rowProps) continue;
        if (!containerTakes(document, registry, location.parentId, location.container, definition.type)) continue;
        const container = wrapperContainerFor(document, registry, definition.type, target.type, location.parentId);
        if (!container) continue;
        const containerDef = definition.containers?.find((candidate) => candidate.name === container);
        if (containerDef?.maxChildren !== undefined && containerDef.maxChildren < 2) continue;
        if (!containerDef || !containerAccepts(containerDef, draggedType, { document, parentId: location.parentId, container })) continue;
        return { type: definition.type, props: rowProps };
    }
    return null;
}

/**
 * Drop beside: wraps `targetId` in a new row and places the dragged block —
 * a new one from a spec, or an existing one moved — on its `side`. One
 * command, so it is one history entry. Returns the landed block's id.
 */
export function placeBeside(
    document: BuilderDocument,
    payload: {
        targetId: BlockId;
        side: "left" | "right";
        block: { spec: NewBlockSpec } | { id: BlockId };
        wrapperId?: BlockId;
    },
    registry: BlockRegistry,
): { document: BuilderDocument; blockId: BlockId; wrapperId: BlockId } {
    const moving = "id" in payload.block ? payload.block.id : undefined;
    const draggedType = moving !== undefined ? document.blocks[moving]?.type : (payload.block as { spec: NewBlockSpec }).spec.type;
    if (!draggedType) throw new Error("placeBeside: the dragged block does not exist");
    if (moving === payload.targetId) throw new Error("placeBeside: a block cannot be placed beside itself");
    if (moving !== undefined && isDescendant(document, moving, payload.targetId)) {
        throw new Error("placeBeside: cannot move a block beside one of its own descendants");
    }
    const wrapper = findRowWrapper(document, registry, payload.targetId, draggedType);
    if (!wrapper) throw new Error("placeBeside: no wrapper can hold these two blocks side by side");

    const wrapped = wrapBlock(document, { id: payload.targetId, type: wrapper.type, props: wrapper.props, wrapperId: payload.wrapperId }, registry);
    const container = Object.keys(wrapped.document.blocks[wrapped.blockId].children).find((name) =>
        wrapped.document.blocks[wrapped.blockId].children[name].includes(payload.targetId),
    )!;
    const at = { parentId: wrapped.blockId, container, index: payload.side === "left" ? 0 : 1 };
    if (moving !== undefined) {
        return { document: moveBlock(wrapped.document, { id: moving, to: at }, registry), blockId: moving, wrapperId: wrapped.blockId };
    }
    const { spec } = payload.block as { spec: NewBlockSpec };
    const inserted = insertBlock(wrapped.document, { ...spec, at }, registry);
    return { document: inserted.document, blockId: inserted.blockId, wrapperId: wrapped.blockId };
}

/** Why `id` cannot be unwrapped, or null when it can. */
export function getUnwrapError(document: BuilderDocument, registry: BlockRegistry, id: BlockId): string | null {
    const node = document.blocks[id];
    if (!node) return `block "${id}" does not exist`;
    const location = findLocation(document, id);
    if (!location) return "the root block cannot be unwrapped";
    const definition = registry.getDefinition(node.type);
    if (definition?.canDelete === false) return `block type "${node.type}" cannot be removed`;
    if (Object.keys(node.children).length !== 1) return "only a block with a single container can be unwrapped";
    const childIds = Object.values(node.children).flat();
    const parent = document.blocks[location.parentId];
    const containerDef = registry.getDefinition(parent.type)?.containers?.find((candidate) => candidate.name === location.container);
    const siblings = parent.children[location.container].length;
    if (containerDef?.maxChildren !== undefined && siblings - 1 + childIds.length > containerDef.maxChildren) {
        return "the parent container has no room for the children";
    }
    for (const childId of childIds) {
        const child = document.blocks[childId];
        if (child && !containerTakes(document, registry, location.parentId, location.container, child.type)) {
            return `the parent does not accept "${child.type}"`;
        }
    }
    return null;
}

/**
 * Dissolves a block into its children: they take its place, in order, and
 * the block itself is removed — Figma's "ungroup". Refused (throws) when the
 * block has more than one container, cannot be deleted, or its parent will
 * not take one of the children.
 */
export function unwrapBlock(document: BuilderDocument, payload: { id: BlockId }, registry: BlockRegistry): BuilderDocument {
    const error = getUnwrapError(document, registry, payload.id);
    if (error) throw new Error(`unwrapBlock: ${error}`);
    const node = document.blocks[payload.id];
    const location = findLocation(document, payload.id)!;
    const childIds = Object.values(node.children).flat();
    return produce(document, (draft) => {
        draft.blocks[location.parentId].children[location.container].splice(location.index, 1, ...childIds);
        delete draft.blocks[payload.id];
    });
}

export function removeBlock(
    document: BuilderDocument,
    payload: { id: BlockId },
    registry: BlockRegistry,
): BuilderDocument {
    const node = document.blocks[payload.id];
    if (!node) throw new Error(`removeBlock: block "${payload.id}" does not exist`);
    if (payload.id === document.rootId) throw new Error("removeBlock: cannot remove the root block");
    if (registry.getDefinition(node.type)?.canDelete === false) {
        throw new Error(`removeBlock: block type "${node.type}" cannot be deleted`);
    }

    const location = findLocation(document, payload.id);
    return produce(document, (draft) => {
        if (location) {
            draft.blocks[location.parentId].children[location.container].splice(location.index, 1);
        }
        for (const id of collectSubtreeIds(document, payload.id)) {
            delete draft.blocks[id];
        }
    });
}

export function duplicateBlock(
    document: BuilderDocument,
    payload: { id: BlockId },
    registry: BlockRegistry,
): { document: BuilderDocument; blockId: BlockId } {
    const node = document.blocks[payload.id];
    if (!node) throw new Error(`duplicateBlock: block "${payload.id}" does not exist`);
    const location = findLocation(document, payload.id);
    if (!location) throw new Error(`duplicateBlock: block "${payload.id}" has no parent`);

    const at = { ...location, index: location.index + 1 };
    const error = getDropError(document, registry, node.type, at);
    if (error) throw new Error(`duplicateBlock: ${error}`);

    // Deep-clone the subtree with fresh ids
    const idMap = new Map<BlockId, BlockId>();
    for (const id of collectSubtreeIds(document, payload.id)) {
        idMap.set(id, nanoid());
    }
    const cloneId = (id: BlockId) => idMap.get(id) as BlockId;

    const next = produce(document, (draft) => {
        for (const [sourceId, newId] of idMap) {
            const source = document.blocks[sourceId];
            draft.blocks[newId] = {
                id: newId,
                type: source.type,
                props: structuredClone(source.props),
                children: Object.fromEntries(
                    Object.entries(source.children).map(([name, ids]) => [
                        name,
                        ids.filter((id) => idMap.has(id)).map(cloneId),
                    ]),
                ),
                // Rebuilt field by field rather than spread, so every node
                // field has to be listed here — a copy keeps its conditions.
                ...(source.visibility ? { visibility: structuredClone(source.visibility) } : undefined),
                ...(source.name ? { name: source.name } : undefined),
            };
        }
        draft.blocks[at.parentId].children[at.container].splice(at.index, 0, cloneId(payload.id));
    });
    return { document: next, blockId: cloneId(payload.id) };
}

/** Load/replace: `loadDocument` (migrate + repair + validate) without the
 * issue report — for callers that only want the document. */
export function setDocument(next: BuilderDocument, registry: BlockRegistry): BuilderDocument {
    return loadDocument(next, registry).document;
}

function collectSubtreeIds(document: BuilderDocument, id: BlockId): BlockId[] {
    const ids: BlockId[] = [];
    const visit = (blockId: BlockId) => {
        const node = document.blocks[blockId];
        if (!node) return;
        ids.push(blockId);
        for (const childIds of Object.values(node.children)) {
            childIds.forEach(visit);
        }
    };
    visit(id);
    return ids;
}
