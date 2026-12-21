import { IconSeparator } from "@tabler/icons-react";
import { Divider } from "@matthiaskrijgsman/mat-ui";
import { defineBlock } from "../../../core/define-block.ts";
import * as Fields from "../../../components/fields/index.ts";
import { SizeGroup, SpacingGroup } from "../../../components/style-groups/index.ts";
import { SIZE_BOX_CLASS, useLabels } from "../../../react/hooks.ts";
import { emailDividerDefaults, emailDividerStyles, type EmailDividerProps } from "./styles.ts";

export const dividerBlock = defineBlock<EmailDividerProps>({
    type: "divider",
    label: "Divider",
    icon: IconSeparator,
    category: "Content",
    keywords: ["line", "rule", "hr", "separator"],
    defaultProps: emailDividerDefaults,
    // SIZE_BOX_CLASS: the rule itself is what the width field measures
    editRender: ({ props }) => <hr className={SIZE_BOX_CLASS} style={emailDividerStyles(props)} />,
    inspector: function DividerInspector({ props, update }) {
        const t = useLabels();
        return (
        <>
            <div className="mat:flex mat:flex-col mat:gap-4 mat:px-3 mat:pb-4 mat:pt-2">
                <Fields.ColorField label={t.email.divider.color} value={props.color} onChange={(color) => update({ color })} />
                <Fields.NumberField
                    label={t.email.divider.thickness}
                    value={props.thickness}
                    min={1}
                    max={8}
                    onChange={(thickness) => update({ thickness })}
                />
                <Fields.SelectField
                    label={t.email.divider.style}
                    value={props.lineStyle ?? "solid"}
                    options={["solid", "dashed", "dotted"]}
                    onChange={(lineStyle) => update({ lineStyle: lineStyle as EmailDividerProps["lineStyle"] })}
                />
            </div>
            <Divider />
            {/* No Hug: a line has no content to hug. A shorter rule is placed
                by its container's horizontal alignment. */}
            <SizeGroup
                fields={["width"]}
                widthModes={["full", "fixed", "percent"]}
                value={props.size ?? emailDividerDefaults.size}
                onChange={(size) => update({ size })}
            />
            <Divider />
            <SpacingGroup fields={["margin"]} value={props.spacing} onChange={(spacing) => update({ spacing })} />
        </>
        );
    },
});
