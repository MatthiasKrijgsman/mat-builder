import { IconPhoto } from "@tabler/icons-react";
import { Divider } from "@matthiaskrijgsman/mat-ui";
import { defineBlock } from "../../../core/define-block.ts";
import * as Fields from "../../../components/fields/index.ts";
import { SIZE_BOX_CLASS, useLabels } from "../../../react/hooks.ts";
import {
    BorderGroup,
    EffectsGroup,
    LayoutGroup,
    SizeGroup,
    SpacingGroup,
} from "../../../components/style-groups/index.ts";
import { emailImageDefaults, emailImageFit, emailImageMarginPadding, emailImageStyles, type EmailImageProps } from "./styles.ts";

export const imageBlock = defineBlock<EmailImageProps>({
    type: "image",
    label: "Image",
    icon: IconPhoto,
    category: "Content",
    keywords: ["picture", "photo", "logo"],
    defaultProps: emailImageDefaults,
    // New images crop to their box (Figma's default fill); stored ones without
    // the prop keep the stretch they were built with (EmailImageProps.fit).
    onCreate: () => ({ props: { fit: "cover" } }),
    getDisplayName: (props) => props.alt || undefined,
    editRender: function ImageEdit({ props }) {
        const t = useLabels();
        // Margins are the wrapper's padding, as in the email output (styles.ts)
        const margin = emailImageMarginPadding(props);
        const content = props.src ? (
            // draggable=false: browsers natively drag <img> elements, which
            // hijacks the block's Pragmatic draggable — the block must lift, not
            // a ghost of the picture
            // SIZE_BOX_CLASS: the inspector's dimension fields measure the picture
            // itself, not the full-width block wrapper around it
            <img
                src={props.src}
                alt={props.alt}
                draggable={false}
                className={SIZE_BOX_CLASS}
                style={emailImageStyles(props)}
            />
        ) : (
            <div
                className={`${SIZE_BOX_CLASS} mat:flex mat:min-h-24 mat:items-center mat:justify-center mat:rounded mat:border mat:border-dashed mat:text-xs`}
                style={{
                    borderColor: "var(--mat-builder-color-placeholder-border)",
                    color: "var(--mat-builder-color-placeholder-fg)",
                }}
            >
                {t.email.image.placeholder}
            </div>
        );
        return margin ? <div style={{ padding: margin }}>{content}</div> : content;
    },
    inspector: function ImageInspector({ props, update }) {
        const t = useLabels();
        return (
        <>
            <div className="mat:flex mat:flex-col mat:gap-4 mat:px-2 mat:pb-4 mat:pt-2">
                <Fields.ImageField
                    label={t.email.image.imageUrl}
                    value={props.src}
                    onChange={(src) => update({ src })}
                    // A library asset's name beats an empty alt — but never
                    // overwrite one the author wrote
                    onPick={(asset) => update(props.alt || !asset.alt ? { src: asset.src } : { src: asset.src, alt: asset.alt })}
                />
                <Fields.TextField label={t.email.image.altText} value={props.alt} onChange={(alt) => update({ alt })} />
                <Fields.TextField label={t.email.image.link} value={props.href} onChange={(href) => update({ href })} />
                <Fields.ImageField
                    label={t.email.image.darkImage}
                    description={t.email.image.darkImageHint}
                    value={props.darkSrc}
                    onChange={(darkSrc) => update({ darkSrc })}
                />
            </div>
            <Divider />
            {/* No "full" height — for an <img> it degrades to auto, i.e. the same as hug */}
            <SizeGroup
                fields={["width", "height"]}
                heightModes={["fixed", "hug"]}
                value={props.size}
                onChange={(size) => update({ size })}
            >
                {/* Only a box with both sides set can crop or letterbox */}
                {props.size?.height === "fixed" && (
                    <Fields.SegmentedField
                        label={t.email.image.fit}
                        value={emailImageFit(props)}
                        options={[
                            { label: t.email.image.fitCover, value: "cover" },
                            { label: t.email.image.fitContain, value: "contain" },
                            { label: t.email.image.fitFill, value: "fill" },
                        ]}
                        onChange={(fit) => update({ fit })}
                    />
                )}
            </SizeGroup>
            <Divider />
            <LayoutGroup
                label={t.email.image.alignment}
                fields={["horizontal", "vertical"]}
                self
                value={props.layout}
                onChange={(layout) => update({ layout })}
            />
            <Divider />
            <BorderGroup value={props.border} onChange={(border) => update({ border })} />
            <Divider />
            <SpacingGroup value={props.spacing} onChange={(spacing) => update({ spacing })} />
            <Divider />
            <EffectsGroup value={props.effects} onChange={(effects) => update({ effects })} />
        </>
        );
    },
});
