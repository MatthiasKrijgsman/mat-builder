import { ButtonIconSquare } from "@matthiaskrijgsman/mat-ui";
import { IconRotate } from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import * as Fields from "../components/fields/index.ts";
import { InspectorGroup } from "../components/inspector/InspectorGroup.tsx";
import { useBuilderContext } from "../react/context.ts";
import { useBuilderState, useLabels } from "../react/hooks.ts";
import { parseColorToHexOpacity } from "../style-props/color.ts";
import { colorKey, EMAIL_COLOR_KINDS, type EmailColorKind } from "./color-classes.ts";
import { darkColorFor, type EmailDarkColors } from "./dark-mode.ts";
import type { EmailRootProps } from "./blocks/email-root/styles.ts";
import type { EmailBlockOverride } from "./types.ts";

/*
 * DarkModeGroup — the root inspector's dark-mode settings (docs/06 §Dark
 * mode): what the email asks of a client in dark mode, and, for "Custom",
 * the dark palette — one row per color the email actually uses, each with
 * the dark color it becomes. A row starts on a suggested color
 * (`suggestDarkColor`); changing it stores an override on the root.
 *
 * The color list is read off a real render rather than guessed from props:
 * what gets a dark counterpart is exactly what the export pass will find.
 * The renderer is loaded on demand, like the preview's, so opening the
 * inspector never pulls the optional email peers in by itself.
 */

type Colors = Record<EmailColorKind, string[]>;

const EMPTY: Colors = { text: [], background: [], border: [] };

/** The colors the open document's export declares, re-read (debounced) as the document changes. */
function useDocumentColors(enabled: boolean): Colors {
    const { registry } = useBuilderContext();
    const document = useBuilderState((s) => s.document);
    const [colors, setColors] = useState<Colors>(EMPTY);

    // Composed definitions come off the registry, as in the preview (docs/08 §4)
    const blocks = useMemo<EmailBlockOverride[]>(
        () =>
            registry.definitions
                .filter((definition) => definition.compose)
                .map((definition) => ({ type: definition.type, defaultProps: definition.defaultProps, compose: definition.compose })),
        [registry],
    );

    useEffect(() => {
        if (!enabled) return;
        let cancelled = false;
        const timer = setTimeout(() => {
            import("./render.ts")
                .then((module) => module.collectDocumentColors(document, { blocks }))
                .then((found) => {
                    if (!cancelled) setColors(found);
                })
                .catch(() => {
                    // No renderer (the optional peers are missing) or a
                    // failing block: the palette stays as it was
                });
        }, 250);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [document, blocks, enabled]);

    return enabled ? colors : EMPTY;
}

/** A color the picker can show: hex, with any alpha dropped. */
const pickerValue = (color: string): string => parseColorToHexOpacity(color)?.hex ?? color;

export interface DarkModeGroupProps {
    props: EmailRootProps;
    update: (patch: Partial<EmailRootProps>) => void;
}

export function DarkModeGroup({ props, update }: DarkModeGroupProps) {
    const t = useLabels();
    const d = t.email.root.darkMode;
    const scheme = props.colorScheme === "auto" || props.colorScheme === "custom" ? props.colorScheme : "light";
    const colors = useDocumentColors(scheme === "custom");
    const overrides: EmailDarkColors = props.darkColors ?? {};

    const setDark = (kind: EmailColorKind, light: string, dark: string | undefined) => {
        const forKind = { ...overrides[kind] };
        if (dark === undefined) delete forKind[light];
        else forKind[light] = dark;
        update({ darkColors: { ...overrides, [kind]: forKind } });
    };

    const kindLabel: Record<EmailColorKind, string> = { background: d.backgrounds, text: d.text, border: d.borders };
    // Fills first: they set the page the other two are read against
    const order: EmailColorKind[] = ["background", "text", "border"];
    const total = EMAIL_COLOR_KINDS.reduce((sum, kind) => sum + colors[kind].length, 0);

    return (
        <InspectorGroup label={d.heading}>
            <Fields.SelectField
                value={scheme}
                options={[
                    { label: d.light, value: "light" },
                    { label: d.auto, value: "auto" },
                    { label: d.custom, value: "custom" },
                ]}
                description={scheme === "light" ? d.lightHint : scheme === "auto" ? d.autoHint : d.customHint}
                onChange={(colorScheme) => update({ colorScheme: colorScheme as EmailRootProps["colorScheme"] })}
            />

            {scheme === "custom" &&
                order.map((kind) =>
                    colors[kind].length === 0 ? null : (
                        <div key={kind} className="mat:flex mat:flex-col mat:gap-1.5">
                            <div className="mat:text-xs mat:font-medium" style={{ color: "var(--mat-builder-color-panel-muted-fg)" }}>
                                {kindLabel[kind]}
                            </div>
                            {colors[kind].map((light) => {
                                const key = colorKey(light);
                                const overridden = overrides[kind]?.[key] !== undefined;
                                return (
                                    <div key={key} className="mat:flex mat:flex-row mat:items-center mat:gap-2">
                                        {/* The light color, as the email has it */}
                                        <span
                                            className="mat:size-5 mat:shrink-0 mat:rounded mat:border"
                                            style={{ backgroundColor: light, borderColor: "var(--mat-builder-color-rule-border)" }}
                                            title={light}
                                            aria-label={light}
                                        />
                                        <span className="mat:w-3 mat:shrink-0 mat:text-center mat:text-xs" aria-hidden>
                                            →
                                        </span>
                                        <div className="mat:min-w-0 mat:flex-1">
                                            <Fields.ColorField
                                                value={pickerValue(darkColorFor(light, kind, overrides))}
                                                onChange={(dark) => setDark(kind, key, dark)}
                                            />
                                        </div>
                                        <ButtonIconSquare
                                            Icon={IconRotate}
                                            variant="transparent"
                                            size="sm"
                                            aria-label={d.reset}
                                            title={d.reset}
                                            disabled={!overridden}
                                            onClick={() => setDark(kind, key, undefined)}
                                        />
                                    </div>
                                );
                            })}
                        </div>
                    ),
                )}
            {scheme === "custom" && total === 0 && (
                <p className="mat:text-xs" style={{ color: "var(--mat-builder-color-panel-muted-fg)" }}>
                    {d.noColors}
                </p>
            )}

            <Fields.ToggleField
                label={d.gmailButtonFix}
                description={d.gmailButtonFixHint}
                value={props.gmailButtonFix ?? false}
                onChange={(gmailButtonFix) => update({ gmailButtonFix })}
            />
        </InspectorGroup>
    );
}
