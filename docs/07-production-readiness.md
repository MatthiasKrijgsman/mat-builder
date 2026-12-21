# 07 — Production readiness

What has to be true before `@matthiaskrijgsman/mat-builder` is installed by projects we don't control — two internal ones and two at other companies. Written 2026-08-17 against `main` (106 commits, 15.2k LOC, 252 tests green, build + lint clean, nothing published yet).

The brief is two-sided and both sides matter equally:

- **Easy to adopt** — a consuming team should get a working email builder in one afternoon: one install command, one component, one CSS import, no surprises in their app.
- **A lot of control** — and when they need to change something (their asset library, their brand fonts, their language, their layout, their own blocks), there is a documented seam for it rather than a fork.

The library is already architecturally right for both. What is missing is almost entirely *packaging, seams and proof* — not core engineering.

**Landed 2026-09-07** from a second clean-room audit, alongside the A3/A5/A6/B5/B7 work below:

- The pragmatic-drag-and-drop addons had moved to core `^3.1.0` while the library pinned `^2.0.1`, so a fresh install resolved **two core copies** and auto-scroll registered in the one the drags never touched. All five ranges are aligned on 3.x (A6).
- A stored document with one dangling id threw at mount, a missing `version` skipped migrations, new `defaultProps` were never backfilled, and a throwing consumer block unmounted the whole editor. `loadDocument` now repairs and reports (`onDocumentIssues`), blocks render inside per-block error boundaries (`onBlockError`), the shell has its own (`onRenderError`) — 03 §1/§3 (B6).
- The preview iframe was unsandboxed and hrefs, colours and font strings reached the output unchecked — 06 §Output safety (C4).

---

## The control ladder

Everything below is organized around this. It is the promise we make to consumers, and it is what the API reference should be structured by. Levels 0, 3 and 4 exist and work today; **level 1 is the gap.**

Level 2 was rated "works, undocumented" when this was written, which was too generous: registration worked, but a custom block was in no container's `accepts` list and had no seam for its output renderer, so it could be registered, shown in the palette, dropped nowhere, and — if forced into a document — vanish silently from the export. Both are fixed, composed blocks (`compose`) mean the common case needs no renderer at all, and the cookbook is written. See `08-composed-blocks.md` for the design and `guides/custom-blocks.md` for the consumer guide.

| Level | Consumer writes | Controls | Status |
|---|---|---|---|
| 0 | `<EmailBuilder defaultValue onSave />` | nothing — batteries included | ✅ ships |
| 1 | props on `<EmailBuilder>` | assets, fonts, labels/language, theme tokens, panels, top bar | ⚠️ partial (assets.pick, labels, theme, panels, top bar ✅) |
| 2 | `blocks={[…]}` + `defineBlock` | own block types, own inspector forms, replacing preset blocks | ✅ works (see below) |
| 3 | `<BuilderProvider>` + components | their own layout entirely | ✅ ships |
| 4 | `./email/render`, `core` exports | server rendering, validation, migration, own pipeline | ✅ ships |

---

## A. Blockers — cannot ship to an external consumer without these

### A1. Publishing & access (private package)

`npm view @matthiaskrijgsman/mat-builder` → 404: the name is free, nothing has been published. `@matthiaskrijgsman/mat-ui@0.0.66` is **public on npmjs**, and that constrains the choice below.

| Option | Verdict |
|---|---|
| **npm private package + granular read-only tokens** | ✅ **Recommended.** Requires a paid npm plan. Each consuming project gets a read-only token scoped to this package for its `.npmrc`/CI — external devs need no npm org seat. Same registry as mat-ui, so no scope routing problems. |
| GitHub Packages (`npm.pkg.github.com`) | ❌ **Trap.** A consumer's `.npmrc` routes by *scope*, so `@matthiaskrijgsman:registry=https://npm.pkg.github.com` also sends `mat-ui` there — where it isn't published. Only viable if mat-ui moves too. |
| Public npm + proprietary licence | Fallback if paid seats are annoying: same ops as mat-ui, `"license": "UNLICENSED"`, no token distribution at all. Code is readable by anyone. |

Tasks:

- [x] Pick the registry option; buy the plan if npm private. *(2026-09-07: the repo went public, so it is the third row — **public npm, MIT**, same as mat-ui. No tokens to distribute.)*
- [x] `publishConfig.access` → `"public"` on npmjs (the GitHub Packages registry was tried and dropped: a scoped `.npmrc` would route mat-ui there too).
- [x] Add the missing manifest fields — `license` (MIT, with a `LICENSE` file), `description`, `keywords`, `repository`, `bugs`, `author`, `homepage`, `engines` (node ≥ 20). README links are absolute so npmjs.com renders them.
- [ ] Write `INSTALL.md` (or a README section) with the exact `.npmrc` snippet a consumer pastes, using an env var for the token — never a literal.
- [ ] Decide token rotation: one token per consuming company, revocable independently.

### A2. The repo goes private — the demo breaks

`.github/workflows/deploy-site.yml` publishes `site/` to GitHub Pages, and the README's first line is that demo link. On the **Free plan Pages requires a public repo**; Pro/Team can publish *from* a private repo but the resulting site is still world-readable (private Pages is Enterprise Cloud only).

- [ ] Move the playground to **Vercel/Cloudflare Pages with access protection** (recommended — it is also the fastest thing to show a prospective consumer), or accept a public demo of a private library, or drop the hosted demo and rely on `pnpm site`.
- [ ] Fix the README link either way.

### A3. No CI gate on the code — DONE (except release)

The only workflow deployed the site. Tests, types and lint had never run in CI.

- [x] `.github/workflows/ci.yml`, two jobs in parallel. **check**: lint, test, `tsc --noEmit` over `tsconfig.json`, build, and a typecheck of the playground against `dist/` — which is what catches an API break the library's own build cannot see. **pack**: `pnpm test:pack`, the only job that sees packaging.
- [x] Fixed the five pre-existing type errors that would have made CI red from its first run. Two were test-file casts; the third was real — `ContainerDef.accepts` is now `readonly string[]`, so a consumer passing a shared list or an `as const` literal is no longer rejected.
- [ ] `release.yml` on tag: build → `npm publish`. Blocked on A1 (no registry chosen, nothing published).
- [ ] Branch protection on `main` once external consumers exist.

### A4. Uncommitted work in the tree

26 modified files + 6 new (merge tags, conditional visibility, `MergeTagValuesPanel`, `VisibilityGroup`, `ConditionalMarkers`) — a substantial feature sitting unversioned.

- [ ] Land it, with the doc updates it already carries.
- [x] Then cut **0.1.0** (not 0.0.3 — first real release, and it signals "0.x, breaking changes allowed" rather than "prototype"). *(2026-09-07)*
- [x] Start `CHANGELOG.md`. *(2026-09-07)* Manual `0.x` bumps are fine until two consumers are live; adopt changesets when three teams are waiting on releases.

### A5. Tailwind preflight leaks into the host app — FIXED

The single worst adoption hazard. `dist/style.css` (38 kB) ships Tailwind v4's **full preflight**:

```css
@layer base {
  *, :after, :before, ::backdrop { box-sizing: border-box; border: 0 solid; margin: 0; padding: 0 }
  html, :host { line-height: 1.5; font-family: … }
  h1, h2, h3, h4, h5, h6 { font-size: inherit; font-weight: inherit }
  a { color: inherit; text-decoration: inherit }
  …
}
```

A consumer importing `@matthiaskrijgsman/mat-builder/style` into an app that isn't already Tailwind v4 gets their headings, links, lists and buttons reset globally. For an external company on Bootstrap/MUI/their own design system, that is "this library broke our app" on day one.

- [x] Built without preflight — `theme.css` + `utilities.css` only. `src/styles/preflight.css` re-adds the needed resets scoped to the `.mat-builder-*` roots **and `[data-floating-ui-portal]`**: mat-ui renders menus, tooltips and the inline toolbar outside the shell, so a shell-only scope would have missed every one of them.
- [x] `site/public/preflight-check.html` is that test: a plain-CSS page that must render identically with and without our stylesheet. Verified — 13 computed properties, zero differences. Editor, portals and dark mode re-checked after the change.
- [x] A utility prefix so builder classes can never collide with a host's — `prefix(mat)` on both Tailwind imports, in both packages, since 0.2.0 / mat-ui 0.0.68 (C6).
- [x] Documented in `guides/theming.md` §6 and `guides/getting-started.md` §2.2.
- [x] **mat-ui had the same leak and is fixed the same way** (`fix/preflight-leak`, 0.0.67): theme + utilities only, plus a scoped reset over the 88 classes its components author, guarded by `pnpm check:css` in its build. Verified together — a non-Tailwind page importing BOTH stylesheets is untouched across 13 properties.
- [ ] **Needs mat-ui 0.0.67 published.** The peer range here is already `^0.0.67`; until it is on npm, `pnpm install` cannot resolve it.

### A6. The install is 15 packages, not one — FIXED (mostly)

`mat-builder` declares 11 peers; `mat-ui` declares 14 of its own and **zero dependencies**. A consumer therefore has to end up with react, react-dom, mat-ui, `@tabler/icons-react`, lexical + 5 `@lexical/*`, `@floating-ui/react`, `motion`, `react-dropzone`, `react-merge-refs`, and for email `react-email` + `@react-email/render`. `site/package.json` is the honest evidence — it lists all of them by hand.

Auto-install-peers hides this on default npm/pnpm setups and *fails loudly* on strict installs, Yarn PnP, and monorepos with `auto-install-peers=false`.

- [x] Split done here (`@tabler/icons-react` → `dependencies`) **and in mat-ui**, which was where the burden actually came from: it declared 14 peers and zero dependencies. It now keeps five internals as its own dependencies, so a consumer installs **12 packages instead of 17** — measured by the smoke test, not by reading manifests.
- [x] One command in `guides/getting-started.md` §2.1 — now twelve packages — grouped by why each is needed and verified by installing it into an empty project (zero unmet peers).
- [x] Lazy-imported in `EmailPreview`, so `./email` no longer statically pulls them and the flag is truthful: verified by walking the built chunk graph — only `./email/render` requires them now. A missing peer surfaces as a message naming the packages rather than a module-not-found.
- [x] `scripts/smoke-test.mjs` (`pnpm test:pack`): packs, checks the tarball carries every entry in `exports`, installs into an empty project with only the declared peers, renders an email from plain node, typechecks a consumer's custom block + pattern + theme against the published types, and asserts the optional peers really are skippable. Confirmed it fails on a typo'd `exports` path that all 333 unit tests and the build pass.
- [x] Wired into CI as the `pack` job.
- [x] The five `@atlaskit/pragmatic-drag-and-drop*` ranges on one core major (3.x) — the addons had moved ahead of the core pin, and a fresh install got two core copies.

---

## B. Control seams — the "lots of control" half

These are level-1 gaps: things a consumer will hit in week one and currently cannot solve without forking.

### B1. Image handling has no seam 🟡 (picker ✅, upload open)

`src/email/blocks/image/index.tsx` offers a bare **"Image URL" text field**. Every real consumer has a media library, an S3 bucket or a DAM. Right now their only route is replacing the whole `image` block (which `mergeBlockDefinitions` does support — but that means reimplementing size/border/spacing/effects inspectors to keep parity).

Proposed API, threaded through provider context so custom blocks can use it too:

```tsx
<EmailBuilder
  assets={{
    // Open the host's own picker; resolve with the chosen asset (or null)
    pick: async (ctx: { current?: string }) => ({ src, alt?, width?, height? }) | null,
    // Optional: accept drops/paste directly onto the canvas
    upload: async (file: File) => ({ src, width?, height? }),
  }}
/>
```

- [x] `assets.pick` + a "Choose image…" button in the image inspector, falling back to today's URL field when unset. *(Landed as `Fields.ImageField`, used by the image block **and** every Background group's image fill, so the picker sits next to the URL it sets. The first consumer (Mailcrate) had wrapped both inspectors with a button above the whole form, far from the Background URL field and shown for every fill type. `urlInput: false` hides the URL input for a library-only host. `pick` takes `{ purpose, current, blockId, blockType }` and resolves `{ src, alt? } | null`. `width`/`height` were dropped from the sketch: the image block sizes from its column, and nothing reads them yet.)*
- [x] Expose it as `useAssets()` so consumer blocks get the same picker — and `Fields.ImageField`, which most will want instead.
- [ ] Optional but high-value: drag-a-file-onto-the-canvas → `assets.upload` → new image block.

### B2. Link handling has no seam

Button `href`, image `href`, rich-text links: free text everywhere. Consumers want UTM builders, internal link pickers, and validation ("this URL is not on your domain").

- [ ] `links={{ pick?, validate? }}` following the same shape as `assets`.
- [ ] Sanitize `javascript:`/`data:` hrefs at render (see C4).

### B3. Everything is in English — ~230 hardcoded strings

Grepped across `src/components` and `src/email`: ~230 literal UI strings ("Duplicate block", "Font family", "No block selected", "Set an image URL in the inspector"…). Only save labels and the Edit/Preview toggle are configurable. Two of the four target consumers are other companies; Dutch UI is a near-certain ask.

- [x] One exported `labels` dictionary with the current English as `DEFAULT_LABELS`, merged from a `labels` prop on the provider/shell/`<EmailBuilder>` — `src/react/labels.ts`, read through `useLabels()` *(0.3.0: deep-merged rather than shallow, because the dictionary is grouped by surface)*.
- [x] Keep it a dictionary, not an i18n framework: consumers already have theirs.
- [x] Block labels/categories come from `defineBlock`, so they are overridden by type (`labels.blocks[type].label`, `.containers[name].placeholder`) and by category name (`labels.categories`) and resolved where they are displayed — palette, layer tree, inspector header, empty-container placeholders. The visibility operators are in the dictionary too and phrase the canvas badge's tooltip (`describeVisibility` takes the phrasing).

### B4. Fonts are a fixed email-safe list

`FontFamilyField` renders `EMAIL_FONT_STACKS` only. Brand typography is the first thing a marketing team asks for.

- [ ] `fonts={[{ name, stack, webfont?: { url, weights } }]}` merged into (or replacing) the built-in stacks.
- [ ] Emit `@font-face`/`<link>` into `<Head>` for web fonts, with the fallback stack intact for Outlook.

### B5. Theming is light-only — DONE

81 `--mat-builder-*` tokens, all defined once under `:root`, no dark variants — while `style.css` already declares a `dark` variant. Host apps with a dark backoffice will look broken.

- [x] Dark token set — chrome only; the content layer deliberately stays put.
- [x] Both, because they answer different questions: a stylesheet rule for a fixed look, the typed `theme` prop for per-instance values and values that come from data. Plus `colorScheme` for hosts not using the `.dark` convention.
- [x] Token list documented, grouped by layer rather than by surface — which layer a token is on is what decides whether it flips.

### B6. A consumer block that throws kills the canvas

No error boundary anywhere in the tree. A `editRender` that throws on a malformed prop takes down the whole editor, and the host has no hook to report it.

- [x] Error boundary per block on the canvas, rendering the existing missing-block fallback treatment plus the error. *(2026-09-07: `BlockErrorBoundary` around every block render — primitive or composed — and every inspector form, reset when the block's props change; `ShellErrorBoundary` around the shell.)*
- [x] `onError?: (error, info) => void` on the provider/shell so hosts can wire Sentry. *(2026-09-07: `onBlockError` on the provider, `onRenderError` on the shell; `onDocumentIssues` for documents that needed repair on load.)*

### B8. Top bar customization ✅ (2026-09-07)

A host could add controls in one spot (`actions`) or replace the whole bar — and a replaced bar lost saving, because the save controller lived inside the shell. Now: named slots (`topBarSlots`: `identity · leading · actions · undoRedo · save · trailing`, omit = default, `false` = hidden, node = replaced) on the shell and `<EmailBuilder>`, and `useShellSave()` so a custom Publish button or a replacement bar keeps the built-in save wiring. See 04 §Top bar.

### B7. Documentation is design rationale, not an integration guide — GUIDES DONE

`docs/01–06` explain *why* the library is shaped this way — excellent for us, wrong artifact for a consumer. The README's 10-line snippet is currently the entire integration documentation, and level 2 (custom blocks — arguably the biggest selling point) is undocumented outside the type comments.

- [x] **Getting started** — `guides/getting-started.md`. Every example typechecks against a tarball install in a clean scratch project, and the server-render, personalization and conditional-visibility claims were run there. It documents A5 (preflight) and A6 (peer list, the react-email optionality lie) as live hazards with workarounds — delete those callouts when the fixes land.
- [x] **API reference** — `guides/api-reference.md`, organized by the control ladder. `guides/api-reference.test.ts` asserts every runtime export is documented, so it cannot silently fall behind.
- [x] **Custom blocks cookbook** — `guides/custom-blocks.md`. Covers all three tiers (patterns, composed blocks, primitives), the field/style-group/style-props toolkit, containers and drop rules, extending preset blocks, and troubleshooting. Its examples typecheck against `dist` and run as `src/email/cookbook.test.tsx`; `site/app/custom/` is the executable block set.
- [x] **Theming guide** — `guides/theming.md`. The chrome/content split, dark mode, both override routes, the full token reference, and what `./style` touches.
- [x] **Server rendering guide** — `guides/server-rendering.md`. The three render modes were verified against a tarball install rather than described from the source.
- [ ] **Upgrade notes per 0.x** — breaking changes are allowed on 0.x, but only if they're written down.
- [ ] Publish these alongside the demo (same protected host), not just in-repo.

---

## C. Output quality & hardening — what "production email" means

### C1. No email-client verification

The renderer is well-tested at the *unit* level (27 render tests, 16 table tests, 23 rich-text tests), but nothing has been opened in Outlook. Word-engine Outlook, Gmail's 102 KB clipping threshold, iOS/Gmail dark-mode inversion and `max-width` handling are where email builders actually fail.

- [ ] Golden-HTML snapshot suite: every preset block + the two sample documents, snapshotted, so renderer changes surface as diffs.
- [ ] One real client matrix pass (Litmus/Email on Acid, or manual across Outlook 365 desktop, Outlook.com, Gmail web/iOS/Android, Apple Mail).
- [ ] Fix what it turns up, then re-run per release.
- [ ] Warn (or document) when output approaches Gmail's clipping size.

### C2. Dark mode in the *output*

Separate problem from B5: mail clients recolor emails on their own. Backgrounds set on the container survive; text colors often don't.

- [x] Three policies on the email root (06 §Dark mode): keep light (the default), leave it to the client, or ship custom dark colors and dark-mode images for the clients that take them. Gmail and classic Outlook stay out of reach, bar an experimental button fix. Nothing here has been verified on real clients.

### C3. Accessibility of the output and the editor

34 aria/role attributes across the editor — the layers tree and icon buttons are labelled; the canvas and palette are less so. Blocks moving is mouse-only (already logged as an open question in `docs/README.md`), which is an accessibility issue as much as a convenience one.

- [ ] Keyboard move (Move up/down/into) on top of `moveBlock` — cheap, and it closes the DnD accessibility hole.
- [ ] Alt-text nudge for images in the inspector (email a11y, and it costs one line).
- [ ] Pass over focus order and labels in Canvas/Palette.

### C4. Preview iframe is unsandboxed

`EmailPreview` renders `<iframe srcDoc={html}>` with no `sandbox`. srcDoc inherits the parent origin, so anything script-ish in a document — a `javascript:` href a user typed, or a template imported from elsewhere — runs with the host app's origin. Low likelihood today (react-email escapes text), unacceptable once a consumer imports templates they didn't author.

- [x] `sandbox="allow-same-origin"` (or no allow-list at all) on the preview iframe; verify the scrollbar injection still works. *(2026-09-07: `sandbox=""`; the scrollbar CSS travels inside the srcDoc, so it still works.)*
- [x] Sanitize `href` schemes in the button/image/rich-text renderers. *(2026-09-07: `safeUrl` at render, plus a post-substitution pass over every URL attribute, plus value guards on every style-prop converter — 06 §Output safety.)*

### C5. Features consumers will ask for in the first month

Already flagged as open questions in `docs/README.md`; worth pricing now so we can answer "yes, Q4" instead of "no".

| Ask | Effort | Note |
|---|---|---|
| Saved/reusable sections | M | Document model already supports serializing a subtree |
| ESP conditionals (`{{#if}}`/Liquid) | M | ✅ 0.3.0 — `renderEmail(doc, { conditionals: { wrap } })`, 06 §Conditional visibility |
| Template thumbnails/previews | S–M | For a template gallery in the host |
| Multi-select + copy/paste | M | Copy/cut/paste ✅ (04 §Keyboard); multi-select still deferred |
| Import an existing HTML email | L | Say no early and clearly — it is a different product |

---

### C6. First external integration — the Mailcrate feedback (2026-09-09)

A Next 16 / React 19 / **Tailwind 3** host embedding the editor and compiling with `/email/render` in a NestJS API, personalised afterwards with Liquid. The full document is the source of the items below; the ones checked shipped in **0.1.1**.

- [x] `features={{ visibility: false }}` — hide the conditional-visibility UI for a compile-once host (06 §Conditional visibility).
- [x] `renderEmail(doc, { pretty: false })` — the prettifier could break a line inside a merge-tag token.
- [x] `renderEmail(doc, { strict: true })` — throw on an unknown block type instead of rendering nothing.
- [x] `loadDocument` / `validateDocument` / `repairDocument` / `migrateDocument` / `DOCUMENT_VERSION` from `/email/render`, registry optional — validate on the server without the editor or a hand-rolled shape check.
- [x] `"./package.json"` in `exports`.
- [x] Tokens: `artboard-radius`, `font-family-eyebrow`, `palette-icon-fg` (one colour over the seven tints); the selected layer row is a wash rather than a filled bar; theming.md says which tokens are shell-level.
- [x] `minWidth` + `smallScreenNotice` on the shell (04 §Shell).
- [x] Docs: the email peers are optional only for a core-only consumer — a bundler resolves the preview's dynamic import at build time.
- [x] **CSS packaging for a non-Tailwind-4 host** (the largest item) — **0.2.0 / mat-ui 0.0.68.** Both packages build with `prefix(mat)` (`.mat\:flex`, `--mat-*`), so no utility can collide with the host's, and both ship a second entry `./style-flat`: the layered output flattened and every selector scoped (`:where(roots, roots *)`, zero extra specificity) to the builder's roots / mat-ui's `.mat-ui` marker plus `[data-floating-ui-portal]`. With layers intact a Tailwind 3 host's unlayered rules beat every vendor rule; flattened without a prefix, the vendor's utilities would leak into the host — hence both halves. `scripts/check-css.mjs` in each repo guards both promises at build time; getting-started §2.2 says which entry to import. `site/public/flat-check.html` is the live proof: an unlayered host whose `input { padding: 0 }` beats our utility on `?entry=layered` (0px) and loses to it on `?entry=flat` (40px), with the host's own `.flex`, `--font-sans` and body font identical to the baseline in both.
- [x] Responsive stacking in the output — **0.3.0**: `mb-stack` cells plus one `<style>` media query from the root, `stackOnMobile` per container (06 §Responsive output).
- [x] The ESP conditional-emission adapter — **0.3.0**: `renderEmail(doc, { conditionals: { wrap } })`, attribute-marked blocks wrapped after `pretty` (06 §Conditional visibility, C5).
- [x] Keyboard block moving — **0.3.0**: `Alt` + arrows through `moveTargetFor` (04 §Keyboard).
- [x] `labels` dictionary — **0.3.0** (B3).
- [ ] A real-client pass (C1) — still nobody's opened it in Outlook; needs a Litmus / Email on Acid account.
- [x] `--font-family-numeric` in mat-ui for number fields, with `font-variant-numeric: tabular-nums` — mat-ui 0.0.68.

---

## D. Confidence — the tests we don't have

252 tests, all of them pure-logic or renderer tests. There is **no component or interaction test in the repo** (no jsdom, no testing-library in devDependencies). Drop *resolution* is unit-tested (`dnd/resolve.test.ts`, 7 tests); the drag *behavior* is not tested at all — and `@atlaskit/pragmatic-drag-and-drop-unit-testing` is already installed and unused.

- [ ] jsdom + testing-library setup, then: select → inspect → edit → undo, palette insert, delete, keyboard shortcuts.
- [ ] DnD tests using the Atlassian unit-testing package: palette→canvas, reorder, reparent, blocked drop.
- [ ] The clean-room consumer test from A6.
- [ ] Optional, later: visual regression on the canvas (Playwright against `site/`).

---

## Sequencing

Each phase ends at something externally visible, so the work can stop between phases without leaving a half-migration.

### Phase 0 — Publishable (≈3–4 days)
A4 (land in-flight work) → A1 (registry + manifest) → A3 (CI) → **publish 0.1.0 privately** → install it in one internal project and delete that project's local copy of the code. Nothing else proves the packaging works.

### Phase 1 — Adoptable (≈1–1.5 weeks)
A5 (preflight — do this first, it may change CSS structure), A6 (peers + clean-room test), A2 (demo host), B7 (getting started + custom-block cookbook, written by porting a real block set). Ends with an external team able to install unaided.

### Phase 2 — Controllable (≈1.5–2 weeks)
B1 (assets), B3 (labels), B4 (fonts), B6 (error boundary), B2 (links), B5 (dark theme). Ends with the level-1 row of the control ladder complete and documented. Sequence within the phase by what the first two consumers actually ask for.

### Phase 3 — Trustworthy (≈1 week + external testing time)
C1 (golden snapshots + client matrix), C4 (sandbox + sanitize), C3 (keyboard move, a11y pass), D (interaction + DnD tests).

### Phase 4 — Supportable (ongoing, start at Phase 1)
Changelog discipline, upgrade notes per 0.x, an issue intake route for the two external teams, and a stated path to 1.0 (= the API stops breaking). Consider changesets once three teams consume releases.

---

## Deliberately not doing

- **Import/parse existing HTML emails.** Different product, unbounded scope.
- **Emitting ESP template conditionals by default.** Stays consumer-adapter territory per `06 §Conditional visibility` until someone actually needs it.
- **Framework-agnostic (Vue/Svelte) builds.** React-only is the design.
- **A hosted service.** It is a library.
