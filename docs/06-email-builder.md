# 06 — Email Builder (first application)

The email builder is `@matthiaskrijgsman/mat-builder/email`: a set of block definitions + an output renderer built on **react-email**, plus a preset handed to `<BuilderProvider>`.

## react-email status (verified July 2026)

- Current version: **`react-email` 6.x** — v6 unified the components into the single `react-email` package (`@react-email/components` is legacy). **Correction (verified against 6.6.6 while implementing):** the root package exports only the components — `render`/`pretty` still come from **`@react-email/render`**. Both stay **optional peers**: `./email/render` needs them, and the preview loads the pipeline on demand (`renderOnDemand` in `preview.tsx`) so `./email` never imports them statically — `scripts/smoke-test.mjs` asserts a core-only consumer can skip them. The granular `@react-email/*` component packages are deprecated upstream, so `react-email` (CLI included) is the only maintained source; bundlers tree-shake the CLI away.
- `render()` is **async**, returns the HTML string; `{ plainText: true }` produces the text variant. Runs in Next.js server code (route handlers, server actions).
- Layout is table-based: `Container` (centered, classic 600 px wrapper) → `Section` → `Row` → `Column` (`<td>`). This survives Outlook's Word rendering engine.
- The `Tailwind` component compiles `className` utilities into **inline styles at render time**; use `pixelBasedPreset` (rem → px). Media-query utilities need `<Head>`; complex selectors don't inline.
- Constraints the builder must respect: no flexbox/grid in output, ~600 px content width, inline styles only, Gmail clips emails over ~102 KB.

## Block set (v1)

Style props are the shared **style groups** (03 §Style props): `size`, `background`, `border`, `spacing`, `effects`, `layout`, `typography` — one object-valued prop each, listed by key below. Bespoke props stay per block.

| Block | Containers | Output mapping (react-email) | Style groups | Bespoke props |
|---|---|---|---|---|
| `email-root` (hidden) | `main` (vertical; `onCreate` seeds one white container, so new documents never start empty) | `Html > Head > Body > Container` | spacing (padding → Body; keeps page bg visible on narrow screens), typography (base, no align) | previewText, title, lang ([Head and inbox metadata](#head-and-inbox-metadata)), textStyles ([Text styles](#text-styles)), colorScheme, darkColors, gmailButtonFix ([Dark mode](#dark-mode)), backgroundColor (page — content backgrounds belong to containers, so there is no separate "content background"), contentWidthMode + contentWidth (the page's own width field: fixed px or full bleed — the two modes an email page has; no percent/hug, since the page has nothing to be a fraction of and nothing outside it to hug) |
| `container` | `content` (direction-driven: vertical stacks, horizontal lays children out as equal-width columns — Figma-style; replaced the earlier `section`/`columns` pair) | vertical: `Section` (a fixed height or off-top vertical align adds a single `Row > Column` cell so `height`/`vertical-align` land on a td); horizontal: `Section > Row > Column` per direct child, equal-split widths | size (width + height), background, border, spacing, effects, layout (horizontal + vertical + gap) | direction (`"vertical"` \| `"horizontal"`, TabButtons toggle in the inspector), columns, stackOnMobile, stackReverse, clip (Figma's "Clip content": `overflow: hidden`, repeated with the corner radius on the content cell) |
| `text` | — | `Markdown` (both renders — parity for free) | layout (vertical self-align), spacing, effects | text as **markdown** (headings/bold/italic/links/lists via the inspector's Lexical editor — there is no separate heading block) |
| `button` | — | a padded `<a>` (+ a VML `v:roundrect` for Outlook) | size (width), background, border, typography, spacing (padding = inner, margin = outer), layout (horizontal + vertical self-align), effects | label, href |
| `image` | — | `Img` (+ optional `Link` wrapper) | size (width + height), border, spacing (padding only), effects, layout (horizontal: `"auto"` follows the container, else a self-alignment via auto margins; + vertical self-align) | src, alt, href, darkSrc (the picture shown in dark mode, under custom dark colors), fit (`"cover"` \| `"contain"` \| `"fill"` once the height is fixed: `object-fit`) |
| `divider` | — | `Hr` | size (width: full, fixed or percent — a shorter rule is placed by its container), spacing (margin only) | color, thickness, lineStyle (solid/dashed/dotted) |
| `spacer` | — | fixed-height `Section` | — | height |
| `table` + `table-row` + `table-cell` (rows/cells hidden) | `table.rows` (`slotAs: "tbody"`, accepts `table-row`), `table-row.cells` (`slotAs: "none"`, `emptyAs: "td"`, accepts `table-cell`), `table-cell.content` (accepts the leaves + `container` + `table`) | raw `<table><tbody><tr><td>` — the canvas emits the same tree; separate borders + zero spacing (collapse would disable border-radius), every cell draws right+bottom, first row/column adds top/left, corner cells carry the radii so fills clip inside the frame | table: background (none/solid), border, spacing, effects | table: tableLayout, borderMode, cellPadding, stripe; row: variant (body/header/footer), background, minHeight; cell: background, padding, align, verticalAlign, width, colSpan, rowSpan |

**Email caveats (best-effort by design):** gradients and background images emit `background-image` plus a solid `background-color` fallback (Outlook desktop ignores the image — VML wrappers are out of scope); the button restricts its BackgroundGroup to `modes={["none","solid","gradient"]}` and no block offers a "full" height or a "stretch" alignment any more (neither has an email equivalent; a stored one still loads and renders as hug/start on both surfaces); `box-shadow` and `opacity` are ignored by Outlook; margins on tables are unreliable — the button emits its outer margin as wrapper-`Section` padding instead; a section narrower than its parent is placed by the parent's alignment ([Alignment](#alignment)), and a fixed width carries `max-width: 100%` so it shrinks on a phone; percentage widths emit as style only — the image keeps its width/height ATTRIBUTES px-only (fixed modes only), so Outlook desktop degrades percent-width images to intrinsic size capped at 100%; an image with both sides fixed crops or letterboxes through `fit` (`object-fit`; unsupported in Yahoo and in the Gmail apps on non-Gmail accounts, where it stretches as `"fill"` does, and in Outlook on Windows, which gets no `height` attribute and so draws the picture undistorted at its own ratio) — documents stored before the option have no `fit` and keep their stretch (the default is deliberately not in `defaultProps`, which are merged under stored props; new images get `"cover"` from `onCreate`); `layout.gap` renders as table-safe `paddingBottom` wrapper divs (`withVerticalGap` in `src/email/gap.ts`), matching the canvas's flex-gap; per-block vertical self-alignment (`layout.vertical` on text/button/image) emits a best-effort `vertical-align` that only takes effect where the block participates in a table-cell context — border widths are per-side (`BorderValue.width` is a `SideValues`; legacy single-number documents are normalized on read).

### Table

`table` is three blocks — `table`/`table-row`/`table-cell` — with real blocks inside each cell.

It was not always. The original `table` was ONE block: rows × columns of rich-text cells, every style prop applied uniformly, so you could not fill a single cell, tint one row, size a column, or put an image in a cell. The decomposition shipped as a spike alongside it, and the two lived in the preset together until the decomposed one won and the monolith was deleted (it was the only block type in any saved document, the sample email, which was rewritten with it). The spike's ledger is kept below because it is what the core API around tables — `wrapperAs`, `slotAs`, `emptyAs`, `BlockContext`, `selectsAsGroup` — was built for, and what it costs.

What it took, and what it bought:

| | Result |
|---|---|
| **Canvas DOM** | Works, but only with new core API: `wrapperAs` (`tr`/`td`), `slotAs` (`tbody`, `"none"`), `emptyAs` (03 §Canvas element overrides). Verified in Chrome: no stray divs, nothing hoisted out of the table, no `validateDOMNesting` warnings. |
| **DnD** | Works unchanged. `<tr>`/`<td>` return real rects, so closest-edge hitboxes and `dropTargetForElements` behave. Rows reorder by drag; palette blocks drop into cells. |
| **Chrome overlay** | Works unchanged — it measures `[data-block-id]` rects, and table elements have them. Selection ring, handles and pill land correctly on a row and on a cell. |
| **Drop indicators** | Degraded. Row-group tags take no flow content, so the edge line and the container ring become inset `box-shadow`s (requires `border-collapse: separate`, which the border model already needed). A `slotAs: "none"` slot has **no** "into me" target at all — no drop-in-the-padding, no parent-container highlight. |
| **Context styling** | Needed a new core concept. A cell's borders, stripe and corner radii live on the table two blocks up, so `getWrapperProps` and `EmailRenderer` both take a `BlockContext` and the cell walks up to its row and table. Cost: a `findLocation` scan per cell, and an unsubscribed store read in BlockView (see 03). The monolithic `table` had all of this in one props object. |
| **`onCreate` semantics** | Had to change: an explicit spec now beats a child type's own `onCreate` children, or the table's seeded cells got replaced by each cell's default. |
| **Canvas selection** | Broke, then fixed. Rows and cells cover the table's whole area, so the innermost-wins click left the table selectable only in the layers tree — and undraggable, since the cell's draggable captured the gesture. Solved by `selectsAsGroup` (04 §Selection): one click selects the table, a second reaches inside, and dragging follows the same rule. |
| **Layers panel** | The cost lands here. A 3×3 table is **22 nodes** (table + 3 rows + 9 cells + 9 texts) in a tree where the monolithic table was one "Table" row. |
| **Cascading props** | Cell fill and cell padding inherit (cell → row → table), so "unset here" has to stay expressible — a color input and a number input have no empty state to express it with. `InheritableField` makes the override explicit: a toggle owns it, the control appears only once it is on, and switching it on seeds from the inherited value so nothing jumps. Turning it back off restores inheritance. |
| **Payoff** | Real: per-cell and per-row fills, per-cell padding, per-column widths, colspan/rowspan, and arbitrary blocks inside a cell — an Image or Button in a table cell now works. |

Verdict (settled): the canvas, DnD, chrome and selection objections were the cheap ones — they're solved, and the payoff is worth more than a monolithic table's convenience. Two costs stayed unpaid and are the open work: **the layers tree becomes unreadable at realistic table sizes** (wants collapsing for composite blocks), and **there is no column management** — the table stores no column count, `table-cell` is `hidden` so it can't be dragged in, and duplicating a cell widens one row only. Adding a row is square (`table-row.onCreate` seeds cells to match the table's widest row), but adding or removing a *column* wants canvas row/column handles, which is what the old block's `Rows`/`Columns` number fields were quietly doing for free.

The hierarchy is expressed entirely through container `accepts` rules — the generic builder enforces it; no email-specific code in the core. `email-root.main` accepts `["container"]`; `container.content` accepts the leaves **plus `container`**, so containers nest freely (padded/background groupings, rows inside stacks, stacks inside row cells). The container's canvas layout follows its `direction` prop via the core's `ContainerDef.getLayout`/`getSlotStyle` hooks (added for this block): the slot switches vertical/horizontal per instance and mirrors the email output's cells: `*:flex-1` for equal rows, or each child's own claim through `getChildLayout` for auto rows ([Rows](#rows)), plus a `layout.vertical`-derived `align-items`.

## Two renders per block (D2), organized for parity

Each block is a folder with the two renders side by side, sharing one style-mapping module so visual props can't drift:

```
blocks/button/
  index.ts        // defineBlock({ …, editRender, inspector })   → editor bundle (client)
  email.tsx       // (props, children) => <Button …>             → renderer bundle (server-safe)
  styles.ts       // buttonStyles(props): CSSProperties          → imported by BOTH renders
```

```tsx
// styles.ts — single source of truth for the visual mapping
export const buttonStyles = (p: ButtonProps): CSSProperties => ({
  backgroundColor: p.bg, color: p.color, borderRadius: p.radius,
  padding: `${p.py}px ${p.px}px`, fontSize: p.size, fontWeight: 600,
});

// index.ts (editor)
editRender: ({ props }) => (
  <div style={{ textAlign: props.align }}>
    <span style={buttonStyles(props)} className="inline-block">{props.label}</span>
  </div>
),

// email.tsx (output)
export const buttonEmail: EmailRenderer<ButtonProps> = (props) => (
  <Section style={{ textAlign: props.align }}>
    <Button href={props.href} style={buttonStyles(props)}>{props.label}</Button>
  </Section>
);
```

Why the split matters for bundling: `editRender`/`inspector` are client components (hooks, editor context); the output renderer must be importable from server code without dragging the editor along. Hence two aggregation points:

```ts
// @matthiaskrijgsman/mat-builder/email          (editor preset — client)
export const emailBlocks: BlockDefinition[] = [rootBlock, containerBlock, …];

// @matthiaskrijgsman/mat-builder/email/render   (server-safe — no editor imports)
export const emailRenderers: Record<string, EmailRenderer> = { button: buttonEmail, … };
export { renderEmailHtml };
```

**Drift guard:** because both renders consume the same `styles.ts` and the same props, drift is limited to structure, not styling. Add a visual regression test per block (Playwright screenshot of `editRender` vs the rendered email HTML in an iframe) if parity ever becomes a problem in practice.

## Export pipeline

Pure function over the document — walks the flat map, builds the react-email element tree, renders:

```tsx
type EmailRenderer<P = any> = (props: P, children: Record<string, ReactElement[]>) => ReactElement;

function buildTree(doc: BuilderDocument, id: BlockId): ReactElement {
  const node = doc.blocks[id];
  const children = Object.fromEntries(
    Object.entries(node.children).map(([container, ids]) =>
      [container, ids.map((cid) => <Fragment key={cid}>{buildTree(doc, cid)}</Fragment>)]),
  );
  return emailRenderers[node.type](node.props, children);
}

export async function renderEmail(doc: BuilderDocument) {
  const tree = buildTree(doc, doc.rootId);   // email-root renderer emits Html/Head/Preview/Body/Container
  return {
    html: await pretty(await render(tree)),
    text: await render(tree, { plainText: true }),
  };
}
```

Used from a Next.js route handler / server action: load document JSON → `renderEmail` → hand to the ESP (Resend/SES/…). By default merge tags reach the output as literal token text and substitution is the ESP's problem — `renderEmail(document)` with no options renders every block and touches no token, which is the template-for-the-ESP case.

`renderEmail(document, options)` opts into resolving that data instead, for hosts that render per recipient:

| Option | Effect |
|---|---|
| `values: MergeTagValues` | Merge-tag values keyed by literal token. Conditional blocks are resolved against them (§Conditional visibility) and omitted when their rules don't hold. |
| `substituteTokens: boolean` | Also replaces each token in `values` with its value, so the copy is personalized rather than tokenized. Off by default. |

The two are independent: `values` alone resolves conditions while still handing tokens to the ESP; both together produce a finished, recipient-specific email. `buildEmailTree` takes the same options as its fourth argument.

## Rows

A horizontal container is a row, and `columns` decides how it sizes its columns:

- **`"auto"`**, Figma's auto layout, is what new containers get (the block's `onCreate`). Each child's own width claims its column: **Fill** children share what is left, **Fixed** takes its px (scaled down with the rest if the claims overflow the row), **Percent** takes that share of the row (the block then fills its column, instead of taking the percentage again: `containerChildProps`), and **Hug** fits its content. When nothing fills, the row's **horizontal alignment** places the group: start, centre or end. A block without a size prop (text, divider, spacer) fills.
- **`"equal"`** splits the row into equal columns whatever the children say, and the row's horizontal alignment places each block narrower than its column inside it ([Alignment](#alignment)). A container stored without the prop reads as `"equal"`, which is how every row worked before, so existing documents render unchanged. The inspector's Columns control switches a row either way.

Both surfaces run the same rules (`container/styles.ts`). On the canvas, the container's `getChildLayout` gives each child's wrapper its flex item style (`containerChildLayout`), and the slot gets `justify-content` from the alignment. In the output, `autoRowWidths` (`width.ts`) turns the claims into px at the design width: Fill, Fixed and Percent columns get `width: Npx; max-width: 100%`, and Hug columns get no width and shrink to their content. The wrapper's `text-align` and the Outlook ghost table's `align` place the group, and the ghost table carries no width when a column hugs. With a Fill sibling, a Hug column needs a px budget: a button's is estimated from its label (`estimateButtonWidth`, per-glyph widths of a bold sans — a little generous for narrower system fonts, so the column errs wide rather than wrapping the label), and any other Hug shares like a Fill. On phones, sized columns stack full width like equal ones. Hug columns keep their size and simply wrap. A row that does not stack renders as a table row with the same widths, placed by the table's `align`.

## Alignment

Figma's rule: **the parent aligns its children**. A container's `layout.horizontal` (start / centre / end) places every child narrower than it — a Fixed, Percent or Hug child; a Fill child has nowhere to go. It applies in a stack and inside an equal row's cells; an auto row sizes each column to its child, so there the same value places the group ([Rows](#rows)). `src/email/align.ts` holds the rule.

Two preset blocks draw their own alignment wrapper — `image` and `button` — so they carry a `layout.horizontal` of their own. **`"auto"`, the default for new ones, means "wherever my container puts me"**; any other value is the block overriding its container (the inspector's LayoutGroup shows this with `self`). A table cell's `align` plays the container's part for the blocks inside it. Documents stored before `"auto"` existed carry explicit values and render unchanged.

Both surfaces resolve it the same way, parent first:

- **`"auto"` is substituted before the child renders** — on the canvas through `ContainerDef.getChildLayout` (`containerChildLayout`), in the output through `emailChildProps` (`containerChildProps`). A child that reaches its render with `"auto"` unresolved (a parent that does not place) reads it as start.
- **A narrower child that does not align itself** (a nested container, a short divider, a consumer block with a `size`) is placed by the parent. Canvas: the child's wrapper becomes a flex column whose `align-items` does the placing, which also lets a Hug child shrink to its content, as a table does. Output: `placeChildren` (container/email.tsx) puts the child in a full-width cell whose `align` places it — the one placement every client honours for a nested table — plus an Outlook ghost table carrying the same `align` and the child's width in px, because Word ignores `max-width` and reads a table's own alignment before its cell's.

Verified in Chromium against the canvas (a fixed, a Hug and a Percent child at start/centre/end, auto and explicit images and buttons, equal-row cells): positions agree to the pixel. Outlook on Windows is by construction, not by test.

## Responsive output

Email has no flexbox, and a three-column row stays three columns on a 320px phone unless something says otherwise. Roughly half of opens are mobile, so stacking is on by default. A stacking horizontal container renders **hybrid columns**: inline-block divs sized in px ([Rows](#rows): an equal row gives each `width: 100%` and a `max-width` of its share), inside a `font-size: 0` wrapper (each column restores the root's base size), which kills the whitespace the prettifier puts between them. A column's width is its whole box: the row's half-gaps are side padding on an element *inside* it (`mb-stack-pad`, zeroed once stacked), not on the sized column — that would need `box-sizing: border-box`, which Yahoo and AOL strip, and the columns would no longer fit the row and wrap (reproduced by stripping the property in Chromium). For the same reason a fixed-width button states its content width with an explicit `content-box`. On a screen narrower than the row, the columns wrap under each other by themselves, even in clients that drop `<style>`. There they keep their desktop width, centred. Where a media query runs, it also makes them full width. Each column carries `class="mb-stack"` (plus `mb-stack-gap-<n>` on every column but the last, when the row has a gap), and the root renderer emits one `<style>` in the head (`responsiveStackingCss`), derived from the document so it names exactly the gap values in use, and omitted entirely when nothing stacks:

```css
@media only screen and (max-width: 600px) {
  .mb-stack { display: block !important; width: 100% !important; max-width: 100% !important; padding-left: 0 !important; padding-right: 0 !important; }
  .mb-stack-gap-12 { padding-bottom: 12px !important; }
}
```

`stackOnMobile: false` on a container keeps its columns (the inspector shows the toggle for horizontal containers only), and such a row stays a plain table row of equal cells. Documents written before the prop existed read as `true`. The breakpoint is `MOBILE_BREAKPOINT` (600px), the phone/desktop line most email CSS uses. Outlook on Windows gets a ghost table and keeps the columns ([Outlook on Windows](#outlook-on-windows)). A container that exists only inside a composed block's spec stacks without its gap, because the scan sees stored nodes, not specs. Mobile *editing* is deliberately absent: the canvas is the desktop truth, the output is what stacks.

**Reverse stacking.** `stackReverse` on a stacking row puts the LAST column on top (an image-right row that should lead with the image on a phone). The desktop order is untouched: the columns are written last-first and the row laid out right-to-left (`dir="rtl"` on the wrapper and the Outlook ghost table, `dir="ltr"` back on each column and ghost cell), so the visual order is the same and the stack follows the markup. The stacked gap goes on every column but the one that ends up at the bottom.

**The viewport.** The head always carries `<meta name="viewport" content="width=device-width, initial-scale=1">`. Without it a phone lays the email out at desktop width and scales it down, and the media query never fires.

### Device visibility

Any block (bar the root and the parts of a table) can show on every screen, on desktop only or on mobile only: `BlockVisibility.devices` (`"all"` — never stored — `"desktop"`, `"mobile"`), the "Show on" control at the top of the inspector's Visibility group. Unlike the rules it is not decided at render time: the output carries both variants and the media query picks, so it needs no merge-tag values (`src/email/devices.ts`).

- **Desktop only** renders normally inside `<div class="mb-hide-mobile">`, which the query hides. Where `<style>` is dropped (the Gmail apps on non-Gmail accounts) it simply stays visible on phones too.
- **Mobile only** ships hidden *inline* (`display: none; max-height: 0; overflow: hidden; mso-hide: all`) inside `<div class="mb-show-mobile">` and is revealed by the query — so a client without the query never shows it, the safe direction, since the desktop layout is the one designed to stand alone. Outlook on Windows ignores `display: none` on anything holding a table, so the wrapper is also inside an `[if !mso]` comment and Outlook never receives the block.

The rules are emitted by the root only when a block uses them (`deviceVisibilityCss`). The canvas always shows the block, with the same badge as a conditional one ("Desktop only" / "Mobile only"); Preview at a narrow width is where it comes and goes. The wrapper goes outside the conditional marker, so an ESP adapter wraps the block's own markup. A hidden column in a row still claims its column — use it on whole rows or on stack children. The plain-text variant contains both variants.

It is a `BuilderFeatures` switch, `deviceVisibility`, **off in the core and on in `<EmailBuilder>`**: honouring it is the output renderer's job, and a host with its own renderer opts in once that renderer reads the field.

## Outlook on Windows

Classic Outlook for Windows renders with Word's HTML engine, the client where builder and inbox disagree most. The output's Outlook-only markup lives in conditional comments (`<!--[if mso]>`). React cannot emit comments, so renderers emit markers (`src/email/mso.ts`: `msoOnly(html)` is an empty span carrying the encoded markup, and `hideFromMso(element)` marks an element Outlook must not see). `renderEmail` turns them into comments after the prettifier and before merge-tag substitution and URL sanitizing, so tokens and hrefs inside Outlook markup are handled like the rest. The following were found with the client-support check (`pnpm email:check`, [Playground host](#playground-host)) on the two samples:

- **Content width.** Word ignores `max-width`, so the 600px column stretched to the window. The root puts a fixed-width "ghost table" only Outlook sees around it. Full-bleed roots get none.
- **96 DPI.** The head gains the `o:OfficeDocumentSettings` block (`PixelsPerInch` 96, plus the `xmlns:v`/`xmlns:o` namespaces on `<html>`). Without it, on a 120-DPI Windows display Outlook scales attribute widths and CSS widths differently.
- **Available width.** The walk threads an available width in px down the tree (`ctx.availableWidth`, `src/email/width.ts`): the root's content width, minus each container's margin, padding and border, split across horizontal cells less their half-gaps, and through tables to cells. These are design-width numbers that only land where Outlook reads them; CSS clients keep their fluid percentages.
- **Image widths.** Word ignores CSS widths on `<img>` and draws the file at its pixel size (a 1104px photo in a 600px email). Every sized image carries a `width` attribute from its available width, and fixed widths are capped at the column. Hug images keep none.
- **Image alignment.** Word ignores `margin: auto`, so an image narrower than its column is wrapped in a full-width table whose cell carries `align`.
- **Vertical gaps.** Word only honours padding on table cells, so gaps (`withVerticalGap`) were padded divs that collapsed to nothing. They are now spacer-row tables with a pinned height (`height` attribute, matching `line-height`, 1px font, `mso-line-height-rule: exactly`).
- **Columns.** Stacking rows use hybrid columns ([Responsive output](#responsive-output)), which Outlook cannot read, so it gets a ghost table of fixed-width cells (`width`, `valign`, the half-gaps as cell padding) around the same divs.
- **Buttons.** Every button ships a VML `v:roundrect` (the buttons.cm pattern, `arcsize` 0 for a square one) and the regular anchor is hidden from Outlook: Word honours neither padding on an anchor nor a radius or a gradient. The anchor itself is plain — its box is one line of the label (font size × the button's own line height) plus padding and border, exactly what the canvas draws. (react-email's `<Button>` is not used: it sets the label in a 120% line-height span, which made every button a few px shorter than the canvas and ignored the Line height control.) VML needs a size: the height is font size × line height + vertical padding. Full, fixed and percent widths come from the available width. A hug button's width is estimated from its label (0.62 em per character plus letter spacing and padding), because nothing measures text server-side.
- **Fixed heights.** A container's fixed height is the whole box, as on the canvas (a border-box): the table carries it, and the content cell gets the height less the vertical padding and border (`containerContentHeight`) — handing the cell the full height grew the box by the padding.
- **Gradient and image backgrounds.** A container with either also ships a VML `v:rect` (a gradient fill, or a `frame`/`tile` image fill; `aspect="atleast"` for cover and `"atmost"` for contain keep the picture's ratio — unverified in a real Outlook, and harmless if ignored) behind its content, with `mso-fit-shape-to-text` so it grows with the content. The container's padding moves into the shape's inset (`mso-padding-alt: 0` on the cell), so the paint reaches the edges. A CSS angle maps to VML as angle − 90 (`vmlGradientAngle`): Outlook reads VML 0 as left to right, turning clockwise. That is the convention Maizzle ships; Microsoft's VML reference documents a different default that Outlook does not follow. **Confirm the direction in a real Outlook before relying on it.**

Known degradations, which can't be fixed reliably:
- **Rounded containers and images.** Word cannot clip an image to a radius at all. A container would need a VML roundrect of unknown height, and `arcsize` is a share of the shorter side, so the corners would distort with the content. Both render square in Outlook. Rounded buttons and gradient boxes are handled above.
- **Font weight.** Word has two weights: numeric weights under 600 render normal, 600 and up bold. There is no medium to fall back to.
- **Phone layout in Gmail with non-Gmail accounts.** That client drops `<style>`: hybrid columns still stack there, but at their desktop width (centred) rather than full width.

The rest of the report is react-email's standard markup (`role="presentation"`, `target`, the `<body>` swap, image resets such as `outline:none`), which is harmless.

## Head and inbox metadata

Three root props an email needs and a block cannot supply (the inspector's "Inbox & accessibility" group):

- **`previewText`** — the preheader: the line an inbox shows after the subject. Emitted as hidden text at the top of the body, padded with invisible characters so the client does not fill the rest of the line with the email's first words (react-email's `<Preview>`, with its own `<title>` switched off). May hold merge tags.
- **`title`** — the document `<title>`: what a screen reader announces and a browser tab shows for the web version. May hold merge tags.
- **The doctype** is `<!DOCTYPE html>`, replacing react-email's XHTML 1.0 Transitional (`standardsDoctype`, render.ts). The transitional doctype puts a client that honours it (Apple Mail, a browser opening the file) in limited-quirks mode, where a line whose text all sits in styled runs ignores its block's line height — so small-text paragraphs came out a few px shorter per line than in webmail (which drops the doctype) and on the canvas. Measured on the Aura One sample as a standalone file: every section within 0.1px of the canvas with the standards doctype, up to 19px off without. (The preview never showed the difference: an `srcdoc` document is always standards mode.)
- **`lang`** — a BCP 47 tag for `<html lang>` and `<body lang>`; it picks the screen reader's voice. Anything malformed reads as `"en"` (`emailRootLang`). `dir` stays `ltr`: a right-to-left layout needs more than an attribute and is not built.

## Text styles

The root's `textStyles` are the document-wide styles every text block follows — the nearest an email has to Figma's shared styles: `link: { color, underline }` and `heading: { fontFamily, fontWeight }` (`""` = the base font). `emailRootTextTheme` turns them into a `RichTextTheme`, which `<RichText theme>` merges over the element defaults; a run's own formatting (a coloured word) still wins. The output's text renderer reads the root off `ctx.document`; the canvas's text block reads it from the store and hands the same theme to `InlineRichText`, which applies it to the idle view and — as CSS custom properties (`richTextThemeVars`, read by the `.mat-builder-rt-*` classes) — to the editing surface, so entering edit mode never changes a colour. Documents stored without the prop read as the defaults, which are what they rendered with. Heading sizes are not part of it.

## Checks

The preview's side panel leads with pre-send checks (`<EmailChecksPanel>`, above the data sheet); clicking one goes back to editing with its block selected. Both halves are pure functions on `/email/render`, so a backend can run them before a send:

- **`checkEmailDocument(document)`** → `EmailCheckIssue[]` (`{ code, severity, blockId?, message }`): an image without a source or without alt text, a button without a link, still on the placeholder `https://example.com`, or without a label, and a missing preview text (info). Preset blocks only; unknown types are left alone.
- **Size.** Gmail clips a message whose HTML is over ~102 KB behind "View entire message", hiding the footer and breaking open tracking. `<EmailPreview onRender>` reports the exported HTML's size in bytes (`emailHtmlBytes`), and the panel grades it (`emailSizeStatus`: ok under 80% of `EMAIL_CLIP_BYTES`, near, over). The size is of the default, prettified export, which is about two and a half times the size of `renderEmail(doc, { pretty: false })` (Aura One: 57 KB against 22 KB) — a host close to the limit should send the unprettified form.

## Merge tags

Consumer-provided personalization tokens, insertable anywhere in rich text, in the Button label, and in the Button link. The tag list varies per host/ESP, so it enters through the provider — `<BuilderProvider mergeTags={[{ token: "{{first_name}}", label: "First name" }]}>` (`useMergeTags()` reads it back). Each tag carries its **literal token string**: the library assumes no delimiter syntax, so `{{x}}`, `*|FNAME|*` and `%x%` all work unmodified. With no `mergeTags` configured, every bit of merge-tag UI hides — but stored documents containing tags still load and export (node registration and walker support are unconditional).

A tag may also declare `values: string[]` when the host knows the set it can take (a plan name, a locale, a status). Visibility rules and the preview data sheet then offer a dropdown instead of a free-text field; open-ended tags like a first name omit it and stay free text everywhere. It is display-only — nothing validates a stored value against the list, so shrinking the list never breaks a document.

Three insertion surfaces, one dropdown menu (`MergeTagItems.tsx`; list body in `MergeTagList.tsx`). The menu is searchable — it filters on label and token, and the query resets each open. Tags may carry an optional `group` name: grouped tags render under a labeled section (mat-ui `DropdownButtonGroup`), with sections and ungrouped tags keeping first-appearance order from the provider's list.

- **Rich text**: a menu in the floating toolbar's first row inserts a `MergeTagNode` (`src/components/inline/MergeTagNode.tsx`) — an inline Lexical `DecoratorNode` that renders the *label* as an atomic chip (`.mat-builder-rt-merge-tag`, deletes/selects as one unit) while `getTextContent()` projects the *token* (plain-text copy stays correct). The node snapshots token **and** label at insert time, so documents keep rendering chips when the host's tag list changes. Serialized shape: `{ type: "merge-tag", token, label, style? }` — mirrored as `RichMergeTagNode` in `rich-text/types.ts`. `style` (text-node inline-CSS syntax) makes the chip scale with per-selection typography, which `$patchStyleText` alone can't do — it only styles TextNodes: the insert snapshots the caret's `font-size`, and the toolbar's font-size control patches chips inside the selection via `$patchSelectedMergeTags`. Both renders put the style on the chip's wrapper span (whitelisted through `parseTextStyle`), so the chip's `0.85em` resolves against the surrounding text size, and the output path emits the token inside the same styled span — a tag stands in for text inside its run, so it must read like that run rather than like the block's base typography. A tag with no snapshot emits as bare text (no wrapper), and then inherits the block, *not* the run around it: programmatically authored documents should pass the run's style, since the editor only snapshots on insert.
- **Button label** (`InlineText`, a plain string prop): the same menu splices the raw token text at the caret — no chips in single-line labels.
- **Button link**: the inspector uses `Fields.MergeTagTextField`, a TextField with the tag menu in its button tray, splicing at the caret. (The Image block's link/src could adopt it the same way when needed.)
- **Text links**: the rich-text toolbar's link button (`LinkItem.tsx`, in place of mat-ui's `window.prompt` one) opens a panel with the same `MergeTagTextField`, prefilled with the link under the caret, so a link's URL can be a token (`{{ticket_url}}`) or contain one (`https://…?ref={{user_id}}`), and can be edited without removing the link first. The URL is stored as typed. While editing, Lexical's own `sanitizeUrl` shows a token URL as `https://{{…}}` on the live editing DOM only; stored data, the idle canvas and the output keep it raw, and the output passes it through `safeUrl` like every href (a token has no scheme, so it passes as relative). `@lexical/link` is a peer dependency for this (mat-ui already required it).

Output: the walker's `merge-tag` case emits the literal token as escaped text, wrapped in the snapshot's styled span when it has one; `richTextToPlain` and the plain-text render include it too. **Deliberate canvas/preview deviation** — the canvas shows the chip ("First name", via `RichText`'s editor-only `renderMergeTag` hook, keeping idle/edit pixel parity), while Preview mode and the export show the truth (`{{first_name}}`). Two caveats: tokens containing `&`/`<` get HTML-entity-escaped inside `href` attributes, which ESPs handle inconsistently (avoid such delimiters); and consumers running an **older** `./email/render` will render merge-tag nodes as nothing — upgrade the render side before letting editors insert tags.

## Dark mode

Mail clients recolor emails in dark mode on their own terms, and no email can switch that off everywhere. What each does, and what an email can do about it (Litmus's February 2025 chart and caniemail; none of it re-tested here on real clients):

| Client | In dark mode | Reachable through |
|---|---|---|
| Apple Mail (macOS, iOS) | leaves a designed email alone | `color-scheme`, `@media (prefers-color-scheme)` — fully |
| Outlook.com, Outlook iOS/Android | recolors low-contrast elements, marking each with `data-ogsc` (text) / `data-ogsb` (background) | rules under those markers (image swaps only for linked images) |
| Outlook for Mac | partial recolor | the media query, partly |
| Gmail web, Yahoo, AOL | no change (Yahoo and AOL strip the media query) | — |
| Gmail Android / iOS | partial / near-full inversion | nothing, bar the button fix below |
| Classic Outlook for Windows | full inversion | nothing |

The root's `colorScheme` picks one of three policies (the inspector's **Dark mode** group, `DarkModeGroup`):

- **`"light"` — Keep light colors**, the default, and what a document stored without the prop reads as. `renderEmail` runs `applyLightOnly` (`src/email/light-only.ts`): the `color-scheme` / `supported-color-schemes` meta tags and a `:root` rule say `light only`, which Apple Mail honours; and every inline `color` and `background-color` gets a class naming its value (`mb-lc<n>`, `mb-lb<n>`) with an `!important` rule restoring it under Outlook.com's markers.
- **`"auto"` — Let the mail client decide.** Nothing is added.
- **`"custom"` — Custom dark colors.** The email ships a dark version of itself (`applyDarkColors`, `src/email/dark-mode.ts`), below.

Both passes run on the prettified HTML before the Outlook conditional comments are expanded, so VML markup keeps its own colors. They are string passes over React's output, which always double-quotes `style`; the color scan they share is `src/email/color-classes.ts`.

**Outlook.com's selectors.** It only honours an attribute selector standing alone or on an element type — `.class[data-ogsb]` never matches. So every rule is written as "under any element Outlook touched", once per marker and as *separate* rules (`outlookDarkRules`): one selector the webmail rejects must not take the other with it. (The light-only pass used to emit `[data-ogsb] .x, .x[data-ogsb]` as one selector list.)

### Custom dark colors

Every distinct inline color in the output — text, background and border (`readColor`: the builder writes each border as width, style, color) — gets a dark counterpart and a class (`mb-dc<n>`, `mb-db<n>`, `mb-dk<n>`). The dark values ship under `@media (prefers-color-scheme: dark)`, with `color-scheme: light dark` declared, and again under Outlook.com's markers. A color whose counterpart is itself gets no class and no rule. Gmail, classic Outlook, Yahoo and AOL never see any of it and treat the light design as they treat any email.

- **The palette** is the root's `darkColors`: per kind, the light color as the output writes it (`colorKey`: lowercase, no whitespace) → the author's dark color. Per kind, because one color does two jobs: a white fill and a white label want different counterparts.
- **Suggested colors** fill every gap (`suggestDarkColor`): a *partial* inversion that stays readable without knowing what sits on what. Light fills darken — keeping their order, so a white card still lifts off a grey page — dark text lightens, light strokes dim, each keeping its hue and alpha; anything already suited to a dark page (a dark or brand fill, a white label) is left alone. A full inversion would turn a dark button light under its still-white label.
- **The limit**: the palette maps a *color*, not a place. The same white used as a label on two differently treated fills cannot get two counterparts. Gradient and image backgrounds are not mapped.
- **The inspector** lists the colors the email actually uses, read off a real render (`collectDocumentColors`, loaded on demand like the preview's renderer), each with its dark color and a reset back to the suggestion.

**Images.** An image's `darkSrc` is the picture shown in dark mode — a light logo for a dark page. Only under `"custom"`: it ships next to the light one, hidden *inline* (`display: none; max-height: 0; overflow: hidden; mso-hide: all`) and inside an `[if !mso]` comment, and the same dark rules reveal it and hide the light picture (`mb-dark-img`, `mb-light-img`). A client that reads neither rule only ever shows the light picture. For pictures that cannot be swapped, the design-side answers still apply: a light outline or glow on a transparent logo, or a solid shape behind it.

**Preview.** `<EmailPreview colorScheme>` pins the dark rules off (`"light"`, the default) or on (`forceColorScheme` rewrites the media query), whatever the viewer's own system is set to, and `<PreviewSchemeToggle>` — above the checks, shown only for an email with custom dark colors — flips it without a re-render. It shows the email's *own* dark version; what a client does to an email by itself cannot be previewed.

### The Gmail button fix (experimental)

The one thing known to survive Gmail's recoloring is white text on a solid fill (Rémi Parmentier's blend-mode technique, 2021). The root's `gmailButtonFix`, off unless set, applies it to every button with a white, opaque label on a solid fill:

- the fill is repeated as a one-color `linear-gradient`, which Gmail does not treat as a background color and leaves alone;
- the label sits in two wrappers, each black with a blend mode (`screen` outside, `difference` inside), which turn whatever Gmail made of the white text back into white. The rules are scoped `u + .mb-body`: Gmail replaces the doctype with a `<u>` element, so they match nowhere else.

White only — any other color shifts under the blend. It needs `<style>`, so the Gmail apps on a non-Google account get neither half and recolor as they always did. Under `"custom"` the dark rules drop the protective gradient (`mb-gf`), which would otherwise paint over a dark fill. **Not verified on a device**: it rests on undocumented behaviour, and if Gmail changes how it recolors, a label could end up dark on its preserved fill. It is limited to buttons for that reason — a container's text is not reliably all white, and protecting a fill whose text still inverts makes it unreadable.

## Conditional visibility

Any block but the root can carry rules that decide whether it renders, tested against merge-tag values. The Inspector mounts the control for **every** block (04 §Inspector) — it is not something a block definition opts into, so a consumer's own blocks get it by existing.

### The model

Rules live on the **node**, not in props (03 §1): `BlockNode.visibility`.

```ts
interface BlockVisibility {
  mode: "always" | "rules";   // "always" KEEPS the rules — toggling back and forth loses nothing
  match: "all" | "any";       // AND / OR
  rules: VisibilityRule[];
}
interface VisibilityRule {
  token: string;              // the literal merge-tag token, exactly as elsewhere
  operator: "exists" | "notExists" | "eq" | "neq" | "contains" | "notContains";
  value?: string;             // ignored by the presence-only operators
}
```

- **Absent = always visible**, so documents only carry the field where the author set something, and every document written before the feature loads unchanged (no migration).
- Rules address tags by **token**, never by an index into the provider's list — a rule stays meaningful when the host reorders or renames its tags, and a token the provider dropped still shows (labelled by its own token) instead of silently re-pointing at another tag.
- Comparisons are **trimmed and case-insensitive**: merge-tag values come from whatever system owns the contact record, so `Pro` / `pro` is not a distinction the person writing the rule meant to make. `exists` means "non-empty after trimming".

### When rules resolve

`renderEmail(document, { values })` evaluates them and drops the blocks that fail (`isVisible`/`isBlockVisible` in `src/core/visibility.ts`, re-exported from `./email/render` so a backend never imports the client entry). Two deliberate semantics:

- **No `values` at all ⇒ everything renders.** There is no data to decide with, so `renderEmail(document)` exports the whole template. An empty object is different: it is a complete set of values that happens to be empty, and rules evaluate against it (which is what makes the preview's untouched data sheet hide `exists` blocks).
- **Hidden blocks are removed from their parent's child list**, not nulled out in their own render, so the survivors keep correct `index`/`siblingCount`: a horizontal container splits its width across the columns that actually render (three columns minus one conditional = 50/50, not two thirds), and a table cell picks its corner radii from where it ended up.

The export stays free of ESP template syntax — no `{{#if}}`/Liquid/`*|IF:|*` wrappers. That is the model for a host that renders per recipient from its own backend. Emitting conditionals for the ESP to evaluate is the other half of the problem and is **not built**: it needs a consumer-supplied syntax adapter (the library assumes no delimiter syntax for tokens, so it cannot assume one for conditionals either), and React escapes `"`/`&`/`<` in text children, so a wrapper like `{{#if plan == "pro"}}` would have to be emitted as a sentinel and string-replaced after `render()`. The rule model is the same either way, so it can be added without reworking documents.

**The adapter (0.3.0).** `renderEmail(document, { conditionals: { wrap } })` is that adapter. With it, `values` hides nothing — every block renders — and each block carrying rules reaches `wrap(html, rule, { id, type })` as its complete rendered markup, outer tag included; the return value replaces it verbatim, so a Liquid host returns `` `{% if … %}${html}{% endif %}` `` and translates `rule.match` / `rule.rules[].operator` itself (the library assumes no syntax for conditionals, as for tokens). Three implementation facts worth knowing: the block is found by an attribute on its own outermost element rather than a sentinel wrapper, because `pretty`'s HTML parser foster-parents anything but a `<td>` out of a `<tr>`; wrapping runs last — after prettifying (the host's syntax is not HTML), after substitution and URL sanitizing (neither may rewrite the host's syntax: a rule names its tokens, `{% if {{plan}} … %}`, and those stay literal even under `substituteTokens`); and the plain-text variant is untouched — there is no attribute to find in text, so `text` always contains every block. Column widths are static under the adapter: a hidden column is the ESP's decision, made after the split was computed. A host without an adapter and without `values` at compile time still has a feature it cannot honour, so the switch below stays.

`features={{ visibility: false }}` on the provider/shell/`<EmailBuilder>` hides the authoring UI — the inspector group, the canvas badges, the layer-tree marker — while stored rules keep loading and exporting, so nothing is stripped from documents and the switch can be flipped back once an adapter is wired. It is a `BuilderFeatures` switch (04 §Shell), not a document setting: the document does not know how it will be sent.

### The editing surface

`VisibilityGroup` (`src/components/inspector/VisibilityGroup.tsx`) renders the group under whatever the block's own inspector shows, with `InspectorGroup`'s `meta` slot carrying the rule count so it survives collapsing:

- An `Always` / `If rules match` segmented toggle. ("If", not the longer "When", because the label wraps inside a half-width tab at the 300px panel.) Switching to rules mode with nothing there seeds the first rule, so the mode is never an empty box.
- One card per rule — tag picker (grouped and ordered exactly like the insert menus), operator, and a value control that is a dropdown when the tag declared `values` and a text input otherwise. Presence-only operators (`is provided` / `is empty`) drop the value control and take the full row, so the rule reads as one finished phrase.
- Between cards, an `AND`/`OR` chip that toggles `match` for the whole group.
- The group hides itself when the provider configured no tags and the block has no rules — the same disappearing act as every other merge-tag surface.

A conditional block **renders identically on the canvas** and stays fully editable — you have to be able to edit what only some recipients see — so the mark is chrome, not a change to the block: `ConditionalMarkers` puts a small badge in the block's top-right corner, and the layers tree repeats it on the row (04 §BlockFrame, §LayersPanel). Preview mode is where blocks actually come and go.

The badge is **persistent**, not selection-driven: its job is letting you scan a template and see which parts are conditional without clicking through every block. It carries the rules as a tooltip (`describeVisibility` — "Shown when Plan is “Pro” and Invoice URL is provided", the same operator phrasing the inspector's dropdown uses) and selects its block when clicked, like a layers row.

## Preview data

Preview mode shows the real exported email, where tokens are still literal and conditional blocks have nothing to resolve against. `MergeTagValuesPanel` replaces the inspector there (`<EmailBuilder>` passes it as the shell's `inspector`, since preview clears the selection and a block inspector would sit empty) and lists every tag the open template actually uses, with a field per tag. The preview renders with those values: copy reads as it will for a recipient, and visibility rules fire.

- **The values are per-session editor state** (`previewValues` in the store, `useMergeTagValues()`), like `artboardSize` — never in the document, never in history, never in a save payload. Emptying a field deletes the entry rather than storing `""`, so it reads as absent to `exists` rules.
- **Which tags to list** comes from `collectMergeTagUsage(document, tags)` (`useMergeTagUsage()`). It scans every string in every block's props for each configured token, which catches rich text for free (a `MergeTagNode` serializes its token into `props.content`'s JSON) as well as plain-string props like a button's label or href — and works unchanged for a consumer's own blocks, since it assumes no prop shape. Tokens named only by a visibility rule are included too, flagged so the panel can mark them (they never appear in the copy, so an unchanged preview would otherwise look like a broken tag). Tags a document snapshot still carries but the provider no longer lists are recovered from the rich-text nodes themselves and labelled from their snapshot.
- **Substitution is a post-render string pass** over the HTML and the plain-text variant, not a hook in the walk: tokens live in arbitrary string props, and one pass catches them identically. It replaces both the raw token and its HTML-escaped spelling (React escapes `&`/`<`/`"` in text and attributes alike), escapes the value it splices into HTML, and matches longest-token-first in a single pass so a value that happens to look like another token is never substituted twice. A tag left empty is not in the value set at all, so it stays visible as its literal token — which is the honest thing to show.

## Preview mode

The canvas shows `editRender`; preview shows the truth. Shipped as `EmailPreview` in the `./email` entry; `<EmailBuilder>` (below) owns the mode state and the Edit/Preview tabs, and hosts composing their own layout swap `<Canvas/>` for `<EmailPreview/>` themselves:

- Debounced call to `renderEmail(doc)` (client-side is fine — `render` works in the browser) → `<iframe srcDoc={html} />`.
- The iframe isolates the email from the app's Tailwind preflight/global CSS — rendering the output HTML inline in the app DOM would be contaminated by it, which is why preview uses an iframe even though the editing canvas doesn't.
- The iframe sits in the same freely resizable `Artboard` frame as the editing canvas (drag the edge bars to any width/height — this replaces fixed device-width presets; drag to ~375 px for a mobile check).
- The inspector slot becomes the preview data sheet (§Preview data), and the render is fed the values it collects.
- The left column slides out to the left and the preview takes its width (`collapseLeftPanel`, 04 §Shell): preview has nothing to drag in and no tree to walk. It slides rather than unmounts, so tree expansion, scroll position and palette search survive the round trip.
- Plain-text tab shows the `plainText` render.
- Browser preview ≠ Outlook: for real client coverage, pipe the exported HTML to Litmus/Email on Acid manually or in CI. Also surface a size warning in the toolbar when the HTML approaches ~100 KB (Gmail clipping).

## `<EmailBuilder>` — the one-component entry point

The whole email builder as a single component: `<BuilderShell>` (04 §Shell) + the preset + the mode toggle + the preview surface. This is what a host app mounts; the playground page is now only the host around it — a template library, the controls that manage it, and the sample documents a new template starts from (§Playground host below).

```tsx
<EmailBuilder
  className="h-screen"                     // the shell fills its container
  defaultValue={template}                  // omit entirely to start a blank email
  onSave={(document) => api.save(document)}
  blocks={[productGridBlock]}              // optional; merged into the preset by type
  mergeTags={mergeTags}
  documentName="Aura One launch"
/>
```

- Everything `<BuilderShell>` accepts passes through (saving, panels, `actions`, `topBar`, labels), plus `mode`/`defaultMode`/`onModeChange`, `showModeToggle` and `previewDebounceMs`. Title and icon default to "Email builder" + `IconMail`.
- With no `value`/`defaultValue` it seeds a blank document from `email-root`, whose `onCreate` already supplies the white container — so the zero-config form opens on an empty-but-usable email.
- `onSave` receives the **document**, never HTML: rendering belongs to `./email/render`, on whichever side the host persists from. An autosaving editor must not pay a react-email render per keystroke burst.
- Preview mode is per-instance UI state, not document state — it stays out of the store (like `mode` did in the playground), so it never enters history or a save payload. The component owns both the shell's `canvas` and its `inspector` for that reason: the mode toggle swaps the two surfaces without the store ever learning about the mode.

## Playground host

`site/app/page.tsx` is the reference host: what a consuming app has to bring around `<EmailBuilder>`, kept small enough to read in one sitting. Its backend is **localStorage** (`site/app/templates/`), so the deployed static demo persists real work instead of saving into a `setTimeout`.

- **The library is the documents.** `site/app/templates/storage.ts` stores `{ id, name, mergeTags, document }` under one versioned key. A first visit seeds it with copies of the built-in samples (`site/app/samples/` — an Aura One product launch and a Northbound '26 conference invite), so the samples are starting points rather than a separate read-only mode, and every open document exercises the save/load path. Both samples use every block in the preset, so whichever is open doubles as a visual smoke test; between them they also cover the two things one template had no use for, a gradient background and a conditional block. "Reset to samples" re-seeds; deleting every template lands on an empty state rather than silently re-seeding.
- **Stored documents are untrusted.** The read path runs `migrateDocument` then `validateDocument` and drops any entry with an *error* issue (warnings are tolerated by design — an unknown block type renders as a missing block rather than losing the document). A document that has sat in a browser across releases is in exactly the position of one coming back from an API, so the playground demonstrates the load contract rather than skipping it.
- **New templates** are either a blank document — `createDocument(registry, EMAIL_ROOT_TYPE)`, whose `onCreate` supplies the white container — or a `structuredClone` of a sample. Duplicate/rename/delete round out the menu; all of it is mat-ui in the shell's `actions` slot, next to the Edit/Preview tabs.
- **Switching remounts the builder** (the page keys it on the template id), which is what a host does when it loads another document — history and save state start clean. Because the outgoing instance takes its pending autosave with it, the page mirrors the last `onChange` document and flushes it before switching or duplicating.
- **Saving is `autoSaveMs` + the manual button/⌘S.** `onSave` writes synchronously to localStorage and lets a `QuotaExceededError` through, so a full store surfaces as the shell's "Save failed" state with the edits still pending — which is the whole point of `onSave` being allowed to reject.

- **Client support check** (`/email-check`, also under the template menu's "Check client support"): renders a stored template (or pasted HTML, such as a real send's source) through the export pipeline and runs it through `doiuse-email`, which checks it against caniemail.com's support data. Findings are grouped per feature and client, and clicking one outlines the elements that use it in the preview. The report code (`site/app/email-check/report.ts`) is shared with the CLI, `pnpm email:check <file.html|file.json>`, which renders documents with the built `dist/` and so needs a build first. Limits: doiuse-email bundles a caniemail snapshot (2023-10-10), and the check covers documented support only, not what a client actually draws. Treat it as a regression net and triage aid; real-client screenshots (Litmus, Email on Acid, testi.at) remain the final word. The site's `next.config.ts` stubs `fs`/`path` in the browser bundle for doiuse-email's Node-only dependencies.

## Editor-canvas styling notes

- The canvas artboard mimics the email frame: the root block stretches to fill the whole artboard (generic BlockView behavior), so the root's background/padding/content-width paint the full frame and `editRender` context matches output geometry — keeping WYSIWYG honest despite D2.
- `editRender` uses flex/grid freely (it never ships in the email); only `styles.ts` values must stay email-safe. Keep the shared style objects to email-safe CSS (no flex properties in them) as a lint-able convention.
- **Anything unstyled diverges**: the canvas renders under the app's Tailwind preflight, the preview iframe under browser defaults — any element relying on either (`p` margins, `ul` bullets) looks different in the two. Rule: every element the shared renders emit must carry explicit inline styles (`src/email/rich-text/styles.ts` owns the p/ul/ol/li/link values and gives each heading level a px size with its own **unitless** line-height of 1.2 — tighter than the inherited body 1.5, and unitless so resized runs inside a heading still scale their line).
- **Text editing is inline on canvas**: the Text block stores **serialized Lexical JSON** in `props.content` — markdown was dropped because typography applies *per selection* (color one word), which markdown cannot express. Double-click opens a `LexicalInline` surface (mat-ui) in place with the caret placed at the click point (not the document end — a long text must not scroll away) and the floating toolbar anchored to the live selection's line — vertically it rides the cursor, horizontally it stays centered on the field (`anchorToSelection`): the default format buttons plus the full typography set (font/size/line-height/letter-spacing/color+opacity as `$patchStyleText` inline styles, alignment as element format). When the selection carries no inline style, the controls show the values computed at the caret's DOM element — so a caret inside a heading reads the heading's px size, weight and 1.2 line-height, not the email-root base. The Text inspector keeps only Spacing/Effects; there is no block-level typography prop — unstyled text inherits the email-root base typography. The Button label uses the plain `InlineText` sibling with block-level typography controls in its toolbar (a button is uniform).
- **The stored format** (`src/email/rich-text/types.ts`): Lexical's serialized tree — text nodes carry a `format` bitmask (bold 1, italic 2, strikethrough 4, underline 8, code 16) and a `style` CSS string (whitelisted to font-family/size/letter-spacing/color); element `format` is the alignment. Paragraph/heading **line-height rides in NodeState** (the `"$"` key: `$.lineHeight`, a multiplier, emitted **unitless** — it inherits as a raw multiplier so per-selection font sizes get proportionally taller lines; a `%` or px form would compute once at the block and inherit fixed) because Lexical does not serialize element `style` — and `LineHeightPlugin` paints it onto the live DOM via mutation listeners while editing, because Lexical's reconciler never applies ElementNode styles at all (only text-align/indent). Documents tolerate unknown node types (children still render) and malformed JSON (renders nothing).
- **One serializer, three surfaces**: the pure `RichText` component (`src/email/rich-text/render.tsx` — walks plain JSON, zero lexical/mat-ui/react-email imports, so `./email/render` stays server-safe) renders the idle canvas view, the preview iframe and the exported email identically. The editing surface uses CSS classes in `src/style.css` (`.mat-builder-rt-*`) that must stay value-identical to `rich-text/styles.ts` so entering/leaving edit mode never shifts layout.
- Peer deps: `lexical`/`@lexical/react`/`@lexical/rich-text`/`@lexical/utils` (mat-ui's root entry already required lexical in the consumer's graph); `@lexical/markdown` left with the markdown model.

## Form builder (sanity check, not designed here)

The same core handles it without changes: root `form`, containers `fieldset`/`grid` blocks, leaves `text-input`/`select`/`checkbox`; the "output renderer" is a live React form component instead of an HTML string; inspector forms configure name/validation/options. Nothing in core knows about email — that's the test it passes.

## Output safety

Rendered on 2026-09-07 against the audit in [07](07-production-readiness.md#c4-preview-iframe-is-unsandboxed). A document is not a trusted source, so the output pipeline treats every stored string as data:

- **URLs** — every `href`/`src` the preset emits (button, image + its link, rich-text links) goes through `safeUrl` (`src/core/safe-url.ts`): no scheme, or `http(s)`/`mailto`/`tel`/`sms`, else the attribute is dropped (an image with a refused `src` renders nothing). Custom renderers get the same function from `./email/render`. Because merge-tag substitution runs *after* React escaped the tree, `renderEmail` re-checks every URL-bearing attribute of the final HTML (`sanitizeUrlAttributes`) — a value like `{"{{link}}": "javascript:…"}` ends as `href=""`.
- **Styles** — the output serializes style objects into `style="…"` strings, so a color of `#fff;background-image:url(…)` would smuggle a second declaration. Every converter in `src/style-props/` runs stored strings through `sanitize.ts` (`cssColor`, `cssFontFamily`, `cssUrl`, `cssLength`, `cssNumber`, `cssKeyword`); the rich-text style whitelist applies the same guards per property. A refused value emits nothing for that property.
- **Preview** — `<EmailPreview>`'s iframe is fully sandboxed (`sandbox=""`): a `srcDoc` document otherwise inherits the host's origin. Render errors are shown by React, never spliced into the srcDoc.
