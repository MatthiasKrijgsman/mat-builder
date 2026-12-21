import { IconMail } from "@tabler/icons-react";
import { defineBlock } from "../../../core/define-block.ts";
import { acceptsEmailContent } from "../../accepts.ts";
import * as Fields from "../../../components/fields/index.ts";
import { SpacingGroup, TypographyGroup } from "../../../components/style-groups/index.ts";
import { InspectorGroup } from "../../../components/inspector/InspectorGroup.tsx";
import { SIZE_BOX_CLASS, useLabels } from "../../../react/hooks.ts";
import { defaultBackground, defaultSize } from "../../../style-props/index.ts";
import { defaultEmailTextStyles, emailRootBodyStyles, emailRootContainerStyles, emailRootDefaults, type EmailRootProps } from "./styles.ts";
import { Divider } from '@matthiaskrijgsman/mat-ui';

export const emailRootBlock = defineBlock<EmailRootProps>({
  type: "email-root",
  label: "Email",
  icon: IconMail,
  hidden: true,
  canDrag: false,
  canDelete: false,
  defaultProps: emailRootDefaults,
  containers: [
    { name: "main", layout: "vertical", accepts: acceptsEmailContent, placeholder: "Add a container" },
  ],
  // New documents start with one white container — it owns the content
  // background (the root only paints the page behind it).
  onCreate: () => ({
    children: {
      main: [ { type: "container", props: { background: { ...defaultBackground, type: "solid", color: "#FFFFFF" } } } ],
    },
  }),
  // The artboard IS the email page, so the page colour belongs on the frame too
  // — the body div below stops at the content width and leaves the canvas
  // scrollbar's gutter on bare paper.
  getArtboardStyle: (props) => ({ backgroundColor: props.backgroundColor }),
  editRender: ({ props, containers }) => (
    <div style={ emailRootBodyStyles(props) }>
      <div className={ SIZE_BOX_CLASS } style={ { ...emailRootContainerStyles(props), margin: "0 auto", width: "100%" } }>
        { containers.main }
      </div>
    </div>
  ),
  inspector: function EmailRootInspector({ props, update }) {
    const t = useLabels();
    const textStyles = {
      link: { ...defaultEmailTextStyles.link, ...props.textStyles?.link },
      heading: { ...defaultEmailTextStyles.heading, ...props.textStyles?.heading },
    };
    return (
    <>
      <div className={'mat:flex mat:flex-col mat:gap-4 mat:px-3 mat:pb-4 mat:pt-2'}>
        <Fields.DimensionField
          axis="width"
          label={ t.email.root.contentWidth }
          value={ {
            ...defaultSize,
            width: props.contentWidthMode === "full" ? "full" : "fixed",
            widthPx: props.contentWidth,
          } }
          modes={ [ "fixed", "full" ] }
          onChange={ (size) =>
            update({
              contentWidthMode: size.width === "full" ? "full" : "fixed",
              contentWidth: size.widthPx,
            })
          }
        />
        <Fields.ColorField
          label={ t.email.root.pageBackground }
          value={ props.backgroundColor }
          onChange={ (backgroundColor) => update({ backgroundColor }) }
        />
        <Fields.ToggleField
          label={ t.email.root.keepLightColors }
          description={ t.email.root.keepLightColorsHint }
          value={ props.colorScheme !== "auto" }
          onChange={ (light) => update({ colorScheme: light ? "light" : "auto" }) }
        />
      </div>
      <Divider />
      <InspectorGroup label={ t.email.root.details }>
        <Fields.MergeTagTextField
          label={ t.email.root.previewText }
          description={ t.email.root.previewTextHint }
          value={ props.previewText }
          onChange={ (previewText) => update({ previewText }) }
        />
        <Fields.MergeTagTextField
          label={ t.email.root.title }
          description={ t.email.root.titleHint }
          value={ props.title }
          onChange={ (title) => update({ title }) }
        />
        <Fields.TextField
          label={ t.email.root.language }
          description={ t.email.root.languageHint }
          placeholder="en"
          value={ props.lang }
          onChange={ (lang) => update({ lang }) }
        />
      </InspectorGroup>
      <Divider />
      <TypographyGroup
        label={ t.email.root.typography }
        fields={ [ "fontFamily", "fontSize", "lineHeight", "letterSpacing", "color" ] }
        value={ props.typography }
        onChange={ (typography) => update({ typography }) }
      />
      <Divider />
      <InspectorGroup label={ t.email.root.textStyles } defaultOpen={ false }>
        <Fields.ColorField
          label={ t.email.root.linkColor }
          value={ textStyles.link.color }
          onChange={ (color) => update({ textStyles: { ...textStyles, link: { ...textStyles.link, color } } }) }
        />
        <Fields.ToggleField
          label={ t.email.root.linkUnderline }
          value={ textStyles.link.underline }
          onChange={ (underline) => update({ textStyles: { ...textStyles, link: { ...textStyles.link, underline } } }) }
        />
        <Fields.FontFamilyField
          label={ t.email.root.headingFont }
          value={ textStyles.heading.fontFamily }
          onChange={ (fontFamily) => update({ textStyles: { ...textStyles, heading: { ...textStyles.heading, fontFamily } } }) }
        />
        <Fields.SelectField
          label={ t.email.root.headingWeight }
          value={ String(textStyles.heading.fontWeight) }
          options={ [
            { label: t.typography.regular, value: "400" },
            { label: t.typography.medium, value: "500" },
            { label: t.typography.semibold, value: "600" },
            { label: t.typography.bold, value: "700" },
          ] }
          onChange={ (fontWeight) =>
            update({ textStyles: { ...textStyles, heading: { ...textStyles.heading, fontWeight: Number(fontWeight) } } })
          }
        />
      </InspectorGroup>
      <Divider />
      <SpacingGroup
        label={ t.email.root.pagePadding }
        fields={ [ "padding" ] }
        value={ props.spacing }
        onChange={ (spacing) => update({ spacing }) }
      />
    </>
    );
  },
});
