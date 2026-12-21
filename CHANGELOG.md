# Changelog

Breaking changes are allowed while on `0.x` and are listed here per release.

## 0.6.0 — 2026-12-21

An audit of the email builder against its goal — a Figma-like model whose output matches the canvas. Parent-owned alignment, image fit and clipping, mobile and dark-mode control, pre-send checks, and the editing commands a design tool is expected to have. Nothing here was verified in real Outlook, Gmail, Yahoo or Apple Mail: canvas and export were measured against each other in Chromium, and client support checked against caniemail data.

**Breaking:**
- **The output markup changes.** The export opens with `<!DOCTYPE html>` instead of XHTML 1.0 Transitional (which made small-text paragraphs a few px shorter per line in clients that honour it). Buttons are a plain padded anchor with a VML shape for Outlook — react-email's `<Button>` is gone — and are a few px taller: their height now follows their own line height, as on the canvas. A container's fixed height is the whole box (it grew by the padding). Row gaps sit on an element inside each column (`mb-stack-pad`) instead of on the column. Children narrower than their container sit in an alignment cell. The head always carries a viewport meta. Anything that parses or post-processes the HTML should be re-checked.
- **New images and buttons align to their container** (`layout.horizontal: "auto"`) instead of centring / starting on their own. Stored documents carry explicit values and render unchanged; a composed block's spec that relied on the image's centred default shifts to the start.
- **`rowChildLayout` and `rowChildProps` are renamed** `containerChildLayout(parent, childProps, childType)` and `containerChildProps`, and cover stacks and equal rows as well as auto rows.
- **Outlook.com dark-mode rules** are written as two separate rules per color (`[data-ogsc] .x {…} [data-ogsb] .x {…}`) instead of `[data-ogsb] .x, .x[data-ogsb]`, a selector form the webmail does not honour.
- "Stretch" alignment and "Fill" height are no longer offered, and the canvas no longer stretches a row's columns for a stored `"stretch"`: no email client could honour either.
- `HorizontalAlign` gains `"auto"`; `BuilderFeatures` resolves to `{ visibility, deviceVisibility }`; `specFromSubtree` carries `name`.

**Changes:**
- **Alignment (docs/06 §Alignment)**: a container's horizontal alignment places every child narrower than it — Fixed, Percent or Hug — in a stack and in an equal row's cells, on the canvas and in the output (a cell `align` plus an Outlook ghost table). Images and buttons follow it through `"auto"`; any other value overrides. `LayoutGroup` takes `self` for a block that aligns itself. Fixed-width containers shrink on narrow screens (`max-width: 100%`).
- **Images**: Crop / Fit / Stretch (`fit`) once the height is fixed. New images crop; stored ones keep their stretch. Outlook gets no height attribute for the first two, so it never distorts.
- **Containers**: "Clip content" (`clip`), so a flush picture follows rounded corners. Background images gain corner positions, and keep their ratio in Outlook for cover/contain.
- **Divider**: line style, and a fixed or percent width placed by its container.
- **Email root**: preview text, title and language (`previewText`, `title`, `lang`); shared text styles — link color and underline, heading font and weight (`textStyles`, `<RichText theme>`).
- **Mobile**: device visibility per block — all screens, desktop only or mobile only (`BlockVisibility.devices`, a "Show on" control; `features.deviceVisibility`, off in the core and on in `<EmailBuilder>`). Rows can stack last-first (`stackReverse`).
- **Dark mode (docs/06 §Dark mode)**: the root's `colorScheme` is one of three policies — `"light"` (still the default), `"auto"`, or `"custom"`, which ships a dark version of the email. Every inline text, background and border color gets a dark counterpart, the author's (`darkColors`) or a suggested partial inversion, under `prefers-color-scheme` and Outlook.com's markers; the inspector lists the colors the email actually uses. Images take a dark-mode picture (`darkSrc`). The preview can be pinned to either version (`<EmailPreview colorScheme>`, `<PreviewSchemeToggle>`). Reaches Apple Mail, Outlook.com and the Outlook apps; Gmail, classic Outlook, Yahoo and AOL show the light design their own way. Opt-in and experimental: `gmailButtonFix` keeps white-label buttons as designed in Gmail's dark mode — not verified on a device.
- **Checks (docs/06 §Checks)**: `checkEmailDocument` — images without a source or alt text, buttons without a link or still on the placeholder, a missing preview text — and the rendered size against Gmail's ~102 KB clipping limit, shown beside the preview (`<EmailChecksPanel>`, `<EmailPreview onRender>`).
- **Yahoo and AOL**: rows no longer depend on `box-sizing`, which both strip — columns with a gap wrapped there. A fixed-width button states its content width.
- **Editing**: copy, cut and paste of a block's subtree, across tabs and documents; wrap in a container and unwrap (`Cmd/Ctrl+G`, `Shift+Cmd/Ctrl+G`, inspector buttons; a definition opts in with `wrapper`); blocks can be named (`BlockNode.name`, double-click a layer); dropping on a block's left or right edge puts the two side by side in a new row (`wrapper: { rowProps }`). New `EditorActions`: `wrapBlock`, `unwrapBlock`, `placeBeside`, `setName`.
- A hug button's width is estimated from per-glyph widths instead of a flat 0.62em per character.

## 0.5.0 — 2026-10-16

A media library seam: the host's own image picker, offered by every image field. Additive — no breaking changes.

**Changes:**
- **Media library seam** (`assets`, docs/07 §B1): a new `assets={{ pick, urlInput? }}` prop on `<EmailBuilder>`, `<BuilderShell>` and `<BuilderProvider>`. `pick({ purpose, current, blockId, blockType })` opens the host's own picker and resolves `{ src, alt? }` or `null`. Every image field offers it: the image block (a picked `alt` fills an empty alt text) and the image fill of every Background group (container, button, table). `urlInput: false` drops the URL input for a library-only host. Without `assets` nothing changes.
- `Fields.ImageField` — the field behind that, for consumer blocks; `useAssets()` for anything else that needs the picker. New label keys `fields.chooseImage`, `fields.replaceImage`, `fields.removeImage`, `fields.imageUrlPlaceholder`.

## 0.4.0 — 2026-09-29

Email-client fidelity (Outlook for Windows, the Gmail apps, dark mode), Figma-style rows, and a client-support check. Requires the `@lexical/link` peer (`^0.45.0`), which mat-ui already required.

**Breaking:**
- A custom `EmailRenderer` receives `ctx: EmailBlockContext` (a superset of `BlockContext`: adds `availableWidth` and `childNodes`), and `ChildWidth`/`childWidth` take the siblings' nodes instead of a count.
- The output markup changes. Stacking rows are inline-block divs (hybrid columns) instead of table cells. Gaps are spacer tables instead of padded divs. Images carry `width` attributes and may sit in a wrapper table. Buttons, gradients and the content column gain Outlook-only conditional comments. And, by default, colours carry `mb-lc`/`mb-lb` classes with a `color-scheme: light only` head. Anything that parses or post-processes the HTML should be re-checked.
- Emails now keep light colours in dark mode by default, stored documents included. Set the root's `colorScheme: "auto"` (the inspector toggle) to let clients adapt as before.
- New containers are auto rows. Stored rows read as `"equal"` and render unchanged.

**Changes:**
- **Content width**: an Outlook-only fixed-width ghost table around the root's content column. Word ignores `max-width`, so the email used to stretch to the window.
- **Images**: every sized image carries a px `width` attribute derived from its column (`ctx.availableWidth`, `emailChildWidths`), and fixed widths are capped at the column. Images narrower than their column align through a cell `align` attribute instead of `margin: auto`.
- **Gaps**: vertical gaps are spacer-row tables instead of padded divs, which Outlook collapsed.
- **96 DPI**: the head gains the Office settings block, and `<html>` the VML/Office namespaces.
- **Hybrid columns**: stacking rows render inline-block columns with a px `max-width` that wrap on narrow screens without a media query, so they now stack in the Gmail apps with non-Gmail accounts too. Outlook gets a ghost table of fixed cells. Output markup of horizontal containers changes: cells are divs, not `td`s. `stackOnMobile: false` rows keep the table row.
- **Rounded/gradient buttons**: a VML `v:roundrect` for Outlook, with the anchor hidden from it.
- **Gradient/image container backgrounds**: a VML `v:rect` fill for Outlook, padding moved into its inset. Direction per the Maizzle convention (VML = CSS − 90); unverified in a real Outlook.
- **Auto rows (Figma-style)**: a horizontal container's new `columns: "auto" | "equal"` prop. In an auto row each child's width claims its column: Fill shares the rest, Fixed and Percent take their size, and Hug fits its content. The row's horizontal alignment places the group, on the canvas and in the output (including Outlook). New containers are created with `"auto"`. Stored containers without the prop read as `"equal"`, the old behaviour, so existing documents render unchanged. There is an inspector control ("Columns: Auto / Equal") for horizontal containers. The core gains `ContainerDef.getChildLayout`, and the output walk hands renderers `ctx.childNodes`.
- **Merge tags in text links**: the rich-text toolbar's link button opens a panel with a URL field and the merge-tag menu, prefilled with the current link so it can be edited in place (it replaces mat-ui's `window.prompt`). New peer dependency `@lexical/link` (`^0.45.0`), which mat-ui already required.
- **Image margins**: images take margins like other blocks, as the wrapper cell's padding in the output and the wrapper's padding on the canvas. They narrow the room the image's width and alignment resolve against.
- **Keep light colors in dark mode**, on by default: a root option (`colorScheme`, `"light"` unless set to `"auto"`, including for stored documents) that emits `color-scheme: light only` (Apple Mail honours it) and Outlook.com `[data-ogsc]`/`[data-ogsb]` rules restoring every text and background color. The Gmail apps and Outlook for Windows invert regardless. `applyLightOnly` is exported from `/email/render`.
- **Inspector select clipping**: in hosts using `./style-flat` (or with their own `select { padding }`), mat-ui's forms reset put vertical padding back on the inspector's selects and clipped their text. The panels now pin the select's padding and line box with real specificity.
- **Canvas fix**: horizontal containers laid their cells out at content width, packed left, instead of in equal columns like the email output. The slot's layout classes had lost their `mat:` prefix in 0.2.0, so they compiled to nothing, and flex only worked in hosts whose own Tailwind generated `flex`. A source scan (`src/styles/prefix.test.ts`) now catches unprefixed utilities, which the built-CSS check cannot see.
- `msoOnly`, `hideFromMso` and `vmlGradientAngle` are exported from `/email/render` for custom renderers.

## 0.3.0 — 2026-09-11

The feature half of the first external integration's feedback.

- **Responsive output** — horizontal containers stack on phones. Each cell carries `class="mb-stack"` (plus a gap class) and the root emits one `<style>` media query below 600px, derived from the document and omitted when nothing stacks. `stackOnMobile: false` per container opts out (inspector toggle on horizontal containers); older documents stack by default. Outlook on Windows ignores `<style>` and keeps the columns.
- **Conditional emission adapter** — `renderEmail(doc, { conditionals: { wrap(html, rule, block) } })` emits conditional blocks in the host's template syntax (Liquid, Handlebars, `*|IF:|*`…) instead of resolving them: every block renders, each one with rules reaches `wrap` as its complete markup, and the return value replaces it. Wrapping runs after `pretty` and before substitution; the plain-text variant is untouched. `applyConditionals` is exported for hosts rendering the tree themselves.
- **Keyboard block moving** — `Alt+↑/↓` swap with a sibling, `Alt+←` moves out after the parent, `Alt+→` moves into the previous sibling's first container; gated by the same `canDropAt` as drag and drop, on both surfaces.
- **Labels** — every English string in the editor chrome comes from one `labels` dictionary (`DEFAULT_LABELS`), overridable per key through the `labels` prop on the provider, shell and `<EmailBuilder>`; preset block labels and categories included.

## 0.2.0 — 2026-09-11

CSS packaging for hosts that are not on Tailwind v4. Requires `@matthiaskrijgsman/mat-ui@0.0.68`.

- **Breaking: every Tailwind utility in the editor is now prefixed.** `dist/style.css` ships `.mat\:flex` instead of `.flex` and `--mat-*` theme variables instead of Tailwind's defaults, so no class of ours can collide with a host's own Tailwind (v3 or v4). A host that targeted the editor's utility classes in its own CSS must update those selectors; tokens and the `.mat-builder-*` roots are unchanged. mat-ui 0.0.68 makes the same change with the same prefix.
- **New entry `./style-flat`** (and mat-ui's): the same rules with the cascade layers flattened and every selector scoped to the builder's roots plus Floating UI's portal, at zero extra specificity. For a Tailwind v3 or no-Tailwind host, whose unlayered CSS would otherwise beat every layered rule and whose PostCSS pipeline cannot import bare `@layer` blocks. The builder's roots carry mat-ui's `mat-ui` scope class, so a host wraps nothing.
- **Build** — `scripts/build-style-flat.mjs` derives the flat entry from the layered one; `scripts/check-css.mjs` fails the build on an unprefixed utility or an unscoped flat rule. `pnpm test:pack` asserts the new entry ships.

## 0.1.1 — 2026-09-11

From the first external integration (a Tailwind 3 host compiling once and personalising with Liquid). No breaking changes.

- **Output** — `renderEmail` takes `pretty: false` (the prettifier could break a line inside a merge-tag token) and `strict: true` (throw on an unknown block type instead of rendering it as nothing).
- **Server** — `loadDocument`, `validateDocument`, `repairDocument`, `migrateDocument` and `DOCUMENT_VERSION` are exported from `/email/render`. Their `registry` argument is now optional: without it, the structural invariants are checked and the definition-dependent ones skipped, so a backend validates without importing the editor.
- **Editor** — `features={{ visibility: false }}` (provider, shell, `<EmailBuilder>`) hides the conditional-visibility UI for a host whose pipeline cannot honour rules; `useBuilderFeatures()` reads it. `minWidth` (768 by default) and `smallScreenNotice` on the shell replace a squeezed layout with a notice.
- **Theming** — new tokens `artboard-radius`, `font-family-eyebrow` and `palette-icon-fg` (one colour over the seven category tints). The selected layer row is now a 12% wash of the selection colour with the panel text over it, rather than a filled bar; `color-layer-row-selected-fg` derives from `color-panel-fg` and no longer has dark/light values of its own. theming.md §4 lists which tokens the shell re-declares and how to override those from CSS.
- **Packaging** — `./package.json` is exported. The docs no longer call `react-email` and `@react-email/render` optional for anyone importing `/email`: a bundler resolves the preview's dynamic import at build time.

## 0.1.0 — 2026-09-07

First published release.

- **Editor** — `<EmailBuilder>` (email preset, preview mode) and `<BuilderShell>` (block-set agnostic), both assembled from individually exported parts: `BuilderProvider`, `Canvas`, `Palette`, `Inspector`, `LayersPanel`, `ShellTopBar`, `useDocumentSave`.
- **Blocks** — `defineBlock` primitives, composed blocks (`compose`), palette patterns (`definePattern`); the email preset ships root, container, text (rich text with merge tags), button, image, divider, spacer and table.
- **Documents** — flat id-keyed model, undo/redo with coalescing, migrations, conditional visibility. Stored documents are repaired on load (`loadDocument`, reported through `onDocumentIssues`) instead of refusing to open.
- **Output** — `./email/render` is server-safe; every href/src is scheme-checked and every stored style value guarded, the preview iframe is sandboxed.
- **Resilience** — a block that throws is contained to that block (`onBlockError`); the shell has its own boundary (`onRenderError`).
- **Top bar** — named slots (`topBarSlots`) and `useShellSave()` for hosts adding, replacing or hiding parts of the bar.
- **Theming** — `--mat-builder-*` tokens, a dark scheme, and per-instance `theme`/`colorScheme` props. `./style` ships no global preflight.
- **Packaging** — `react-email` and `@react-email/render` are optional peers, needed only by `./email/render` and the preview; a clean-room smoke test (`pnpm test:pack`) runs in CI.
