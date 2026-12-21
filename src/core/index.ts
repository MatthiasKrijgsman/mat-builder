/*
 * Core barrel — pure and server-safe (no React DOM, no browser APIs).
 * The react layer builds on everything here; the package root (src/index.tsx)
 * re-exports the public subset per docs/03-architecture.md §4.
 */

export { defineBlock } from "./define-block.ts";
export { definePattern, specFromSubtree } from "./patterns.ts";
export { slot, isSlotRef, collectBindings, collectSlots } from "./compose.ts";
export { createRegistry, containerAccepts, mergeBlockDefinitions } from "./registry.ts";
export type { BlockRegistry, AnyBlockDefinition } from "./registry.ts";
export {
    createDocument,
    loadDocument,
    migrateDocument,
    repairDocument,
    validateDocument,
    DOCUMENT_VERSION,
} from "./document.ts";
export { safeUrl } from "./safe-url.ts";
export { walkDocument, findLocation, findAncestors, isDescendant } from "./traversal.ts";
export type { WalkContext, WalkVisitor } from "./traversal.ts";
export { descendGroup, groupSelectionTarget, isDragReachable } from "./selection.ts";
export type { GroupContext } from "./selection.ts";
export {
    canDropAt,
    getDropError,
    insertBlock,
    moveBlock,
    updateProps,
    setVisibility,
    setName,
    BLOCK_NAME_MAX,
    removeBlock,
    duplicateBlock,
    wrapBlock,
    unwrapBlock,
    findWrapperType,
    findRowWrapper,
    placeBeside,
    getUnwrapError,
    setDocument,
} from "./commands.ts";
export {
    defaultVisibility,
    describeVisibility,
    evaluateRule,
    hasVisibilityRules,
    isBlockVisible,
    isVisibilityRestricted,
    isVisible,
    OPERATOR_LABELS,
    VALUE_OPERATORS,
    visibilityDevices,
} from "./visibility.ts";
export type { BlockVisibility, MergeTagValues, VisibilityDevices, VisibilityOperator, VisibilityRule } from "./visibility.ts";
export type { InsertBlockPayload } from "./commands.ts";
export { createHistory, recordHistory, undo, redo, HISTORY_CAP, HISTORY_COALESCE_MS } from "./history.ts";
export type { RecordHistoryOptions } from "./history.ts";
export type * from "./types.ts";
