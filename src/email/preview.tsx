import { useEffect, useMemo, useRef, useState } from "react";
import { Artboard } from "../components/canvas/Artboard.tsx";
import { useBuilderContext } from "../react/context.ts";
import { useBuilderState, useLabels } from "../react/hooks.ts";
import type { EmailBlockOverride } from "./types.ts";
import { emailHtmlBytes } from "./check.ts";
import { darkColorFor, forceColorScheme, type EmailDarkColors } from "./dark-mode.ts";

/*
 * EmailPreview — see docs/06 §Preview mode. Shows the truth: the real
 * react-email output, debounce-rendered client-side into an <iframe srcDoc>.
 * The iframe isolates the email from the app's Tailwind preflight/global CSS,
 * and sits in the same resizable Artboard frame as the editing canvas.
 * Read-only; render inside <BuilderProvider> (usually swapped with <Canvas>).
 */

/*
 * The iframe is a separate document, so the builder's slim-scrollbar CSS
 * (style.css) can't reach it — without this the preview shows the fat
 * platform-default scrollbar while the editing canvas shows the thin one.
 * Inject the same treatment into the preview document, resolving the thumb
 * token from the host page (tokens live on :root). Preview-only chrome —
 * the export pipeline's HTML is untouched.
 */
function withPreviewScrollbar(html: string): string {
    const thumb =
        getComputedStyle(document.documentElement)
            .getPropertyValue("--mat-builder-color-scrollbar-thumb")
            .trim() || "rgb(0 0 0 / 0.2)";
    const style = `<style>html{scrollbar-width:thin;scrollbar-color:${thumb} transparent}</style>`;
    return html.includes("</head>") ? html.replace("</head>", `${style}</head>`) : style + html;
}

/**
 * Imports the output pipeline lazily, turning the module-not-found a missing
 * optional peer would otherwise produce into something that says what to do.
 */
async function renderOnDemand(): Promise<typeof import("./render.ts")["renderEmail"]> {
    try {
        return (await import("./render.ts")).renderEmail;
    } catch (cause) {
        throw new Error(
            "mat-builder: the email preview needs `react-email` and `@react-email/render`. " +
                "They are optional peer dependencies — required by `/email` and `/email/render`, " +
                "skippable only if you use the core editor alone. Install them to enable the preview.",
            { cause },
        );
    }
}

export interface EmailPreviewProps {
    className?: string;
    /** Initial artboard width in px, or "fill" to size to 80% of the surface
     * until the user drags a size */
    initialWidth?: number | "fill";
    /** Initial artboard height in px, or "fill" */
    initialHeight?: number | "fill";
    debounceMs?: number;
    /**
     * Output renderers for custom PRIMITIVE blocks (docs/08 §8) — the preview
     * has no other way to reach them, since a primitive's email render lives
     * outside its definition.
     *
     * Composed blocks need nothing here: their `compose` is on the definition,
     * so the preview reads them straight off the registry and stays in step
     * with the export automatically.
     */
    blocks?: readonly EmailBlockOverride[];
    /**
     * Called after each render with the exported HTML, the plain-text variant
     * and the HTML's size in bytes — what a size warning or a "copy HTML"
     * action needs (docs/06 §Checks). The HTML is the export itself, without
     * the preview's own scrollbar styling.
     */
    onRender?: (rendered: { html: string; text: string; bytes: number }) => void;
    /**
     * Which version of an email with "Custom dark colors" the preview shows
     * (docs/06 §Dark mode): its dark rules pinned off ("light", the default)
     * or on ("dark"), whatever the viewer's own system is set to. No effect
     * on an email without a dark version — the preview cannot imitate a mail
     * client's own recoloring.
     */
    colorScheme?: "light" | "dark";
}

export function EmailPreview({
    className,
    initialWidth = 600,
    initialHeight = 720,
    debounceMs = 300,
    blocks,
    onRender,
    colorScheme = "light",
}: EmailPreviewProps) {
    // Latest callback without re-running the render effect when a host passes
    // a fresh function each render
    const onRenderRef = useRef(onRender);
    useEffect(() => {
        onRenderRef.current = onRender;
    }, [onRender]);
    const { store, registry } = useBuilderContext();
    const document = useBuilderState((s) => s.document);
    const actions = useBuilderState((s) => s.actions);
    const t = useLabels();
    // Stand-in merge-tag data (docs/06 §Preview data): substituted into the
    // copy and evaluated by conditional blocks, so the preview shows what a
    // recipient with this data would get. Always passed — even empty, which
    // is what makes "is provided" rules resolve to false here.
    const values = useBuilderState((s) => s.previewValues);
    const rootNode = document.blocks[document.rootId];
    const rootProps = rootNode?.props as { colorScheme?: string; backgroundColor?: unknown; darkColors?: EmailDarkColors } | undefined;

    // Composed definitions come off the registry, so a host that registered a
    // composed block gets a faithful preview without wiring anything — the
    // preview and the export walk the identical specs (docs/08 §4).
    const renderBlocks = useMemo<EmailBlockOverride[]>(() => {
        const composed = registry.definitions
            .filter((definition) => definition.compose)
            .map((definition) => ({
                type: definition.type,
                defaultProps: definition.defaultProps,
                compose: definition.compose,
            }));
        return [...composed, ...(blocks ?? [])];
    }, [registry, blocks]);
    // The export as rendered; the scheme pin is applied on top (below), so
    // flipping light/dark never costs a render
    const [html, setHtml] = useState<string>("");
    // A render failure is shown by React, never spliced into the srcDoc — the
    // message carries document strings (a root type name, say).
    const [error, setError] = useState<string | null>(null);
    // Mount-time read — a size the user dragged on the Canvas carries over
    const [persistedSize] = useState(() => store.getState().artboardSize);

    // Preview shows output truth — entering it ends the editing session.
    // Without this, a selection made in edit mode lingers in the store while
    // no canvas exists to draw its frame: switching back showed the inspector
    // bound to a block with no visible selection chrome.
    useEffect(() => {
        store.getState().actions.select(null);
    }, [store]);

    useEffect(() => {
        let cancelled = false;
        const timer = setTimeout(() => {
            // Loaded on demand, so `react-email` and `@react-email/render` —
            // optional peers — are only needed once someone opens the preview.
            // Without this, importing `./email` at all would pull them in and
            // the "optional" flag would be a lie for every consumer.
            renderOnDemand()
                .then((renderEmail) => renderEmail(document, { values, substituteTokens: true, blocks: renderBlocks }))
                .then((result) => {
                    if (cancelled) return;
                    setHtml(result.html);
                    setError(null);
                    onRenderRef.current?.({ html: result.html, text: result.text, bytes: emailHtmlBytes(result.html) });
                })
                .catch((reason: unknown) => {
                    if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason));
                });
        }, debounceMs);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [document, values, debounceMs, renderBlocks]);

    const shown = useMemo(() => (html ? withPreviewScrollbar(forceColorScheme(html, colorScheme)) : ""), [html, colorScheme]);
    // In the dark version the frame's paper is the email's dark page color,
    // not the light one the root block reports
    const darkPage =
        colorScheme === "dark" && rootProps?.colorScheme === "custom" && typeof rootProps.backgroundColor === "string"
            ? { backgroundColor: darkColorFor(rootProps.backgroundColor, "background", rootProps.darkColors) }
            : undefined;

    return (
        <Artboard
            className={`mat-builder-email-preview ${className ?? ""}`}
            initialWidth={initialWidth}
            initialHeight={initialHeight}
            size={persistedSize}
            onSizeChange={(size) => actions.setArtboardSize(size)}
            // Same reason as the Canvas (docs/03 §getArtboardStyle): the email's
            // page background stops at the iframe's content width, so without
            // this the frame's own paper shows in the scrollbar's gutter.
            frameStyle={darkPage ?? (rootNode && registry.getDefinition(rootNode.type)?.getArtboardStyle?.(rootNode.props))}
        >
            {error ? (
                <pre
                    className="mat:h-full mat:w-full mat:overflow-auto mat:whitespace-pre-wrap mat:p-4 mat:text-xs"
                    style={{ color: "var(--mat-builder-color-missing-fg)" }}
                >
                    {error}
                </pre>
            ) : (
                // Fully sandboxed: a srcDoc document inherits the HOST's origin
                // unless sandboxed, so anything script-shaped that reaches the
                // HTML would run as the app. The empty allow-list blocks
                // scripts, forms and top navigation; the preview needs none of
                // them (the scrollbar styling above travels inside the srcDoc).
                <iframe title={t.email.previewTitle} srcDoc={shown} sandbox="" className="mat:h-full mat:w-full mat:border-0" />
            )}
        </Artboard>
    );
}
