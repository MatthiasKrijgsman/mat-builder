/*
 * Who places a block horizontally — docs/06 §Alignment.
 *
 * Figma's rule: the PARENT aligns its children. A container's
 * `layout.horizontal` places every child narrower than it (a Fixed, Percent
 * or Hug child; a Fill child has nowhere to go). Two preset blocks draw
 * their own alignment wrapper — an image and a button — so they carry a
 * `layout.horizontal` of their own, and "auto" there means "wherever my
 * parent puts me". Any other value is the block overriding its parent.
 *
 * The parent resolves "auto" before the child renders, on both surfaces: the
 * canvas through `ContainerDef.getChildLayout`, the output through
 * `emailChildProps` (./width.ts). A child that reaches its render with
 * "auto" unresolved (a parent that does not place) reads it as start.
 *
 * Server-safe: types and plain objects only.
 */

type Props = Record<string, unknown>;

/** Where a parent puts a child: the three values every surface can honour. */
export type Placement = "start" | "center" | "end";

/** Preset blocks that render their own alignment wrapper, so the parent
 * resolves their "auto" rather than wrapping them. */
export const EMAIL_SELF_ALIGNED_TYPES: readonly string[] = ["image", "button"];

export const toPlacement = (value: unknown): Placement => (value === "center" || value === "end" ? value : "start");

/** The placement a parent of `parentType` gives its children. */
export function parentPlacement(parentType: string, parentProps: Props): Placement {
    if (parentType === "container") {
        return toPlacement((parentProps.layout as { horizontal?: unknown } | undefined)?.horizontal);
    }
    if (parentType === "table-cell") {
        return parentProps.align === "center" ? "center" : parentProps.align === "right" ? "end" : "start";
    }
    return "start";
}

/** The props a self-aligned child renders with: its "auto" replaced by the parent's placement. */
export function resolveSelfAlign(parentType: string, parentProps: Props, childProps: Props): Props {
    const layout = childProps.layout as { horizontal?: unknown } | undefined;
    if (!layout || layout.horizontal !== "auto") return childProps;
    return { ...childProps, layout: { ...layout, horizontal: parentPlacement(parentType, parentProps) } };
}
