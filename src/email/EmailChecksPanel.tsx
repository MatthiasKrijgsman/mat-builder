import { IconAlertTriangle, IconCircleCheck, IconInfoCircle } from "@tabler/icons-react";
import { useMemo } from "react";
import { useBuilderState, useLabels } from "../react/hooks.ts";
import { formatLabel } from "../react/labels.ts";
import type { BlockId } from "../core/types.ts";
import { checkEmailDocument, EMAIL_CLIP_BYTES, emailSizeStatus, type EmailCheckIssue } from "./check.ts";

/*
 * EmailChecksPanel — the preview's pre-send checks (docs/06 §Checks): the
 * rendered size against Gmail's clipping limit, and the content mistakes
 * `checkEmailDocument` finds. Sits above the preview data sheet. Clicking an
 * issue selects its block and asks the host to go back to editing.
 */

export interface EmailChecksPanelProps {
    className?: string;
    /** Size of the rendered HTML in bytes, once the preview has rendered */
    bytes?: number;
    /** Called with the block an issue names (or null for a document-level one: the root) */
    onNavigate?: (blockId: BlockId | null) => void;
}

const kb = (bytes: number): string => `${Math.max(1, Math.round(bytes / 1024))} KB`;

export function EmailChecksPanel({ className, bytes, onNavigate }: EmailChecksPanelProps) {
    const t = useLabels();
    const document = useBuilderState((s) => s.document);
    const actions = useBuilderState((s) => s.actions);
    const issues = useMemo(() => checkEmailDocument(document), [document]);
    const status = bytes === undefined ? "ok" : emailSizeStatus(bytes);
    const c = t.email.checks;

    const go = (issue: EmailCheckIssue) => {
        const target = issue.blockId ?? document.rootId;
        actions.select(target);
        onNavigate?.(issue.blockId ?? null);
    };

    const muted = "var(--mat-builder-color-panel-muted-fg)";
    const warn = "var(--mat-builder-color-missing-fg)";

    return (
        <section className={`mat:flex mat:flex-col mat:gap-2 mat:px-4 mat:py-3 ${className ?? ""}`}>
            <div className="mat:flex mat:flex-row mat:items-center mat:justify-between mat:text-sm mat:font-semibold">
                <span>{c.heading}</span>
                {bytes !== undefined && (
                    <span className="mat:text-xs mat:font-medium" style={{ color: status === "ok" ? muted : warn }}>
                        {formatLabel(c.size, { size: kb(bytes), limit: kb(EMAIL_CLIP_BYTES) })}
                    </span>
                )}
            </div>
            {status !== "ok" && (
                <p className="mat:flex mat:flex-row mat:gap-1.5 mat:text-xs" style={{ color: warn }}>
                    <IconAlertTriangle className="mat:mt-px mat:size-3.5 mat:shrink-0" aria-hidden />
                    <span>{status === "over" ? c.sizeOver : c.sizeNear}</span>
                </p>
            )}
            {issues.length === 0 ? (
                <p className="mat:flex mat:flex-row mat:items-center mat:gap-1.5 mat:text-xs" style={{ color: muted }}>
                    <IconCircleCheck className="mat:size-3.5 mat:shrink-0" aria-hidden />
                    {c.none}
                </p>
            ) : (
                <ul className="mat:m-0 mat:flex mat:list-none mat:flex-col mat:gap-1 mat:p-0">
                    {issues.map((issue, index) => {
                        const Icon = issue.severity === "warning" ? IconAlertTriangle : IconInfoCircle;
                        return (
                            <li key={`${issue.code}-${issue.blockId ?? index}`}>
                                <button
                                    type="button"
                                    onClick={() => go(issue)}
                                    className={
                                        "mat:flex mat:w-full mat:cursor-pointer mat:flex-row mat:gap-1.5 mat:rounded-md mat:border-none mat:bg-transparent " +
                                        "mat:p-0 mat:text-left mat:text-xs mat:font-(family-name:--font-family-base) mat:hover:underline"
                                    }
                                    style={{ color: issue.severity === "warning" ? warn : muted }}
                                >
                                    <Icon className="mat:mt-px mat:size-3.5 mat:shrink-0" aria-hidden />
                                    <span>{c.issues[issue.code] ?? issue.message}</span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}
