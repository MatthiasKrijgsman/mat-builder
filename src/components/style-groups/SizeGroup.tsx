import type { ReactNode } from "react";
import { defaultSize, type SizeMode, type SizeValue } from "../../style-props/size.ts";
import type { BlockId } from "../../core/types.ts";
import * as Fields from "../fields/index.ts";
import { InspectorGroup } from "../inspector/InspectorGroup.tsx";
import { useLabels } from "../../react/hooks.ts";
import type { StyleGroupProps } from "./types.ts";

const WIDTH_MODES: SizeMode[] = ["fixed", "full", "percent", "hug"];

// Fixed or Hug only: a "full" or % height has no meaning in email flow — no
// client stretches a block to its parent's height, and both surfaces render
// a stored "full" as Hug (see style-props/size.ts)
const HEIGHT_MODES: SizeMode[] = ["fixed", "hug"];

export interface SizeGroupProps extends StyleGroupProps<SizeValue> {
    /** Which axes to show — defaults to both */
    fields?: ("width" | "height")[];
    /** Which width modes this block offers — defaults to all four */
    widthModes?: SizeMode[];
    /** Which height modes this block offers — defaults to fixed/hug */
    heightModes?: SizeMode[];
    /** Block the fields measure — defaults to the selection (see DimensionField) */
    blockId?: BlockId;
    /** Extra controls under the dimension fields (an image's fit mode) */
    children?: ReactNode;
}

const restrict = (offered: SizeMode[], modes?: SizeMode[]) =>
    modes ? offered.filter((mode) => modes.includes(mode)) : offered;

export function SizeGroup({
    value,
    onChange,
    label,
    defaultOpen,
    fields,
    widthModes,
    heightModes,
    blockId,
    children,
}: SizeGroupProps) {
    const s = useLabels().styleGroups.size;
    const v = value ?? defaultSize;
    const show = (field: "width" | "height") => !fields || fields.includes(field);
    const both = show("width") && show("height");
    return (
        <InspectorGroup label={label ?? s.heading} defaultOpen={defaultOpen}>
            {/* W and H side by side (Figma) — a lone axis takes the full row */}
            <div className={both ? "mat:grid mat:grid-cols-2 mat:gap-1.5" : undefined}>
                {show("width") && (
                    <Fields.DimensionField
                        axis="width"
                        value={v}
                        onChange={onChange}
                        modes={restrict(WIDTH_MODES, widthModes)}
                        blockId={blockId}
                    />
                )}
                {show("height") && (
                    <Fields.DimensionField
                        axis="height"
                        value={v}
                        onChange={onChange}
                        modes={restrict(HEIGHT_MODES, heightModes)}
                        blockId={blockId}
                    />
                )}
            </div>
            {children}
        </InspectorGroup>
    );
}
