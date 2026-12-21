import { Divider } from "@matthiaskrijgsman/mat-ui";
import { IconMoon, IconSun } from "@tabler/icons-react";
import { SegmentedField } from "../components/fields/SegmentedField.tsx";
import { useBuilderState, useLabels } from "../react/hooks.ts";

/*
 * PreviewSchemeToggle — light / dark for the preview (docs/06 §Dark mode).
 * Shows only for an email with "Custom dark colors": that is the one case
 * where the email itself carries a dark version to look at. What a client
 * does to an email on its own cannot be previewed, so there is nothing to
 * toggle otherwise.
 */

export interface PreviewSchemeToggleProps {
    value: "light" | "dark";
    onChange: (value: "light" | "dark") => void;
}

export function PreviewSchemeToggle({ value, onChange }: PreviewSchemeToggleProps) {
    const t = useLabels();
    const custom = useBuilderState(
        (s) => (s.document.blocks[s.document.rootId]?.props as { colorScheme?: string } | undefined)?.colorScheme === "custom",
    );
    if (!custom) return null;
    const p = t.email.previewScheme;
    return (
        <>
            <div className="mat:px-4 mat:py-3">
                <SegmentedField<"light" | "dark">
                    label={p.label}
                    value={value}
                    options={[
                        { label: p.light, value: "light", Icon: IconSun },
                        { label: p.dark, value: "dark", Icon: IconMoon },
                    ]}
                    onChange={onChange}
                />
            </div>
            <Divider />
        </>
    );
}
