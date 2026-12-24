# bong-doodle Phase 4: Calmer Editor and Handoff

Setup: bun install --frozen-lockfile
Tests: bun run test --reporter=junit --outputFile={report} {files}
Checks: bun run lint && bun run typecheck

## Goal

Make the editor calmer and easier to learn (docked panels by default, quieter top bar, recent canvases first on Home, grouped advanced pages, collapsible unused style sections, interactive drag handles for gap and padding) and add React & Tailwind code handoff export alongside Copy HTML.

## Sources

- docs/rules.md | current
- docs/context.md | current
- .context/DESIGN.md | current
- CLAUDE.md | current

## Readiness

```json
{
  "risk": "standard",
  "reason": "Client-side editor layout, inspector ergonomics, and React/Tailwind code export; no auth, DB migrations, billing, or container changes.",
  "checks": {
    "regression": {
      "command": "python3 scripts/bong-verify-phase4.py regression",
      "cases": {
        "panel_layout_default": ["AC-1", "AC-2"],
        "calmer_chrome": ["AC-3", "AC-4", "AC-5"],
        "collapsible_sections": ["AC-6", "AC-7"],
        "spacing_drag_handles": ["AC-8", "AC-9"],
        "code_export": ["AC-10", "AC-11", "AC-12"],
        "copy_react_tailwind": ["AC-13", "AC-14"]
      }
    }
  },
  "omit": {
    "integration": "All Phase 4 changes are client-side UI, layout defaults, and pure HTML-to-React/Tailwind transforms covered by regression suites; no server/DB changes.",
    "e2e": "No backend/auth journey changes; editor chrome, inspector sections, drag handles, and clipboard export actions are verified in regression component suites.",
    "security": "No auth, credential, header, or server trust-boundary changes; code export strips internal data-doop markers client-side.",
    "performance": "Lightweight UI/export helpers on user interaction only; canvas zoom/pan performance is scoped to Phase 5.",
    "release": "User chose branch/PR delivery after verification (omit bong-release pipeline)."
  }
}
```

## Architecture Review

- Reviewer: Gemini Neon (Low)
- Blocker: T1 changes getPanelLayout() default in src/lib/panelLayout.ts from 'floating' to 'docked', which breaks existing tests/panelLayout.test.ts (lines 12, 23, and 28 assert 'floating') | Decision: Add tests/panelLayout.test.ts to T1 Touches and update it directly (alongside tests/panelLayoutDefault.test.ts), and fold all 3 non-blocking concerns into T1, T3, and T6

## Tickets

### Ticket T1: Default docked panels, add 4-locale Phase 4 i18n keys, and add Phase 4 verifier
- Labels: ticket, ready-for-agent
- Blocked by: none
- Touches: literal:src/lib/panelLayout.ts, literal:src/lib/i18n/en/rail.ts, literal:src/lib/i18n/pt-BR/rail.ts, literal:src/lib/i18n/ru/rail.ts, literal:src/lib/i18n/zh-CN/rail.ts, literal:src/lib/i18n/en/inspector.ts, literal:src/lib/i18n/pt-BR/inspector.ts, literal:src/lib/i18n/ru/inspector.ts, literal:src/lib/i18n/zh-CN/inspector.ts, literal:src/lib/i18n/en/stage.ts, literal:src/lib/i18n/pt-BR/stage.ts, literal:src/lib/i18n/ru/stage.ts, literal:src/lib/i18n/zh-CN/stage.ts, literal:tests/panelLayout.test.ts, literal:tests/fitSelection.browser.test.ts, literal:scripts/bong-verify-phase4.py
- Method: tdd
- Verification: sh -c 'bun run test tests/panelLayout.test.ts tests/i18n.test.ts'
- Review depth: standard

**Scope**
- Change `getPanelLayout()` default in `src/lib/panelLayout.ts` from `'floating'` to `'docked'` while preserving `localStorage` overrides (`floating` / `docked`).
- Update `tests/panelLayout.test.ts` for the `'docked'` default, and update `tests/fitSelection.browser.test.ts` (line 22) to explicitly set `'floating'` before switching to `'docked'` so floating layout coverage is preserved.
- Add all Phase 4 i18n keys across `en`, `pt-BR`, `ru`, and `zh-CN` (`rail.ts` for Advanced menu, `inspector.ts` & `stage.ts` for Copy as React, Copy as Tailwind, spacing drag handles, and collapsible section actions).
- Add `scripts/bong-verify-phase4.py` (stdlib Python runner emitting exact `{"complete", "cases"}` JSON for all 6 Phase 4 regression cases, setting `BONG_VERIFY_INNER=1` and `DEVNULL`).

**Acceptance Criteria**
- [ ] AC-1: `getPanelLayout()` returns `'docked'` when no layout is saved in `localStorage` (and respects explicit `'floating'` or `'docked'`), with `tests/panelLayout.test.ts` updated and `tests/fitSelection.browser.test.ts` preserving floating coverage.
- [ ] AC-2: All 4 locale bundles (`en`, `pt-BR`, `ru`, `zh-CN`) pass `tests/i18n.test.ts` with the new Phase 4 keys, and `python3 scripts/bong-verify-phase4.py regression` emits exact `{"complete", "cases"}` JSON covering all 6 Phase 4 cases.

### Ticket T2: Quiet the top bar, group advanced pages in AppRail, and put recent canvases first on Home
- Labels: ticket, ready-for-agent
- Blocked by: T1
- Touches: literal:src/pages/CanvasPage.tsx, literal:src/components/AppRail.tsx, literal:src/pages/Home.tsx, literal:tests/calmerChrome.test.tsx
- Method: tdd
- Verification: bun run test tests/calmerChrome.test.tsx
- Review depth: standard

**Scope**
- In `src/pages/CanvasPage.tsx`, move the canvas ID copy action out of the persistent top bar into the canvas title/overflow menu, and shrink the `Connect AI` button to a compact icon/pill once an agent is connected.
- In `src/components/AppRail.tsx`, group `Community`, `Automations`, and `Integrations` behind a single `More` / `Advanced` menu/collapsible group.
- In `src/pages/Home.tsx`, render the recent canvases grid above `<HomeHero>` (AI prompt & suggestions).

**Acceptance Criteria**
- [ ] AC-3: `CanvasPage` keeps the canvas ID copy action inside a menu (not a standalone top-bar badge) and renders a compact `Connect AI` button when an agent is connected.
- [ ] AC-4: `AppRail` groups `Community`, `Automations`, and `Integrations` behind a single toggleable/dropdown menu rather than showing all 3 top-level rows at once.
- [ ] AC-5: `Home` renders the recent canvases section before `<HomeHero>` in DOM order.

### Ticket T3: Collapse unused style sections to one line with `+` and wire Phase 3 i18n keys
- Labels: ticket, ready-for-agent
- Blocked by: T1
- Touches: literal:src/components/ui/property-field.tsx, literal:src/components/ShadowControls.tsx, literal:src/components/EffectsControls.tsx, literal:src/components/SelectionColorsSection.tsx, literal:src/components/ElementPanel.tsx, literal:tests/collapsibleStyleSections.test.tsx
- Method: tdd
- Verification: sh -c 'bun run test tests/collapsibleStyleSections.test.tsx tests/shadowControls.test.tsx tests/effectsControls.test.tsx tests/selectionColors.test.tsx tests/phase3ElementPanel.test.tsx'
- Review depth: standard

**Scope**
- Support a compact collapsed state on `PropertySection` (or dedicated helper) where an unused `Stroke`, `Shadow`, or `Effects` section renders as a single header line with a `+` button that adds/expands it on click.
- Replace the remaining hardcoded English strings in `ShadowControls.tsx` and `SelectionColorsSection.tsx` with `useT()` keys from Phase 3, preserving existing English `aria-label`s (including `Add shadow` on the collapsed `+` button, `Layer blur`, and `Selection color #...`) so existing Phase 3 tests remain green.

**Acceptance Criteria**
- [ ] AC-6: Unused `Stroke`, `Shadow`, and `Effects` sections render as a single compact row with an accessible `+` action button, and clicking `+` reveals/applies the section's controls.
- [ ] AC-7: Used `Stroke`, `Shadow`, and `Effects` sections expand automatically to show their controls, and `ShadowControls` / `SelectionColorsSection` render localized labels via `useT()`.

### Ticket T4: Add interactive drag handles for gap and padding
- Labels: ticket, ready-for-agent
- Blocked by: T1
- Touches: literal:src/lib/spacingDrag.ts, literal:src/components/SpacingDragHandles.tsx, literal:src/components/FlexLayoutControls.tsx, literal:tests/spacingDragHandles.test.tsx
- Method: tdd
- Verification: bun run test tests/spacingDragHandles.test.tsx
- Review depth: standard

**Scope**
- Create pure `src/lib/spacingDrag.ts` computing non-negative px spacing values from pointer deltas (Shift snaps to 8px steps, Alt applies symmetric horizontal/vertical padding, Escape cancels back to initial value).
- Create `src/components/SpacingDragHandles.tsx` rendering interactive draggable handles for gap (`row-gap`/`column-gap`) and padding (`padding-top`/`right`/`bottom`/`left`) with live px feedback, mounted cleanly inside `src/components/FlexLayoutControls.tsx`.

**Acceptance Criteria**
- [ ] AC-8: `src/lib/spacingDrag.ts` computes clamped non-negative px deltas with 8px Shift-snapping, Alt symmetric pairing, and Escape cancellation.
- [ ] AC-9: `SpacingDragHandles` (mounted in `FlexLayoutControls`) dispatches live/committed `gap` and `padding` `StylePatch` updates on pointer drag without breaking existing numeric inputs.

### Ticket T5: Add pure HTML-to-React and HTML-to-Tailwind exporters
- Labels: ticket, ready-for-agent
- Blocked by: T1
- Touches: literal:src/lib/htmlToReact.ts, literal:src/lib/htmlToTailwind.ts, literal:tests/codeExport.test.ts
- Method: tdd
- Verification: bun run test tests/codeExport.test.ts
- Review depth: standard

**Scope**
- Create `src/lib/htmlToReact.ts` converting HTML markup to clean React JSX (`className`, `htmlFor`, camelCased inline `style={{ ... }}`, self-closing void tags, SVG camelCase attributes, stripping internal `data-doop*` attributes).
- Create `src/lib/htmlToTailwind.ts` building on `htmlToReact.ts` to translate inline CSS declarations into Tailwind utility classes (using arbitrary value syntax like `p-[13px]` / `text-[#1a2b3c]` or keeping residual inline `style` where no Tailwind class fits).

**Acceptance Criteria**
- [ ] AC-10: `htmlToReact()` converts element HTML into valid React JSX with camelCased `style={{ ... }}`, `className`, self-closing void tags, and no `data-doop*` attributes.
- [ ] AC-11: `htmlToTailwind()` maps standard layout, spacing, typography, color, radius, shadow, blur, and blend-mode styles to Tailwind classes (with exact arbitrary values where no built-in scale matches).
- [ ] AC-12: Both converters handle nested trees, text escaping (`{`/`}`), and SVG elements cleanly without throwing on malformed or empty HTML.

### Ticket T6: Wire Copy as React and Copy as Tailwind into Inspector and ElementContextMenu
- Labels: ticket, ready-for-agent
- Blocked by: T5
- Touches: literal:src/components/Inspector.tsx, literal:src/components/ElementContextMenu.tsx, literal:tests/copyReactTailwind.test.tsx
- Method: tdd
- Verification: sh -c 'bun run test tests/copyReactTailwind.test.tsx tests/elementContextMenu.test.tsx'
- Review depth: standard

**Scope**
- Add `Copy as React` and `Copy as Tailwind` actions alongside `Copy HTML` in `src/components/Inspector.tsx` and `src/components/ElementContextMenu.tsx`, using `htmlToReact()` and `htmlToTailwind()` and copying the output to the clipboard with feedback.
- Compute React/Tailwind export lazily on click in `ElementContextMenu.tsx` (never calling `DOMParser.prototype.parseFromString` while the menu is closed, preserving `tests/elementContextMenu.test.tsx`).

**Acceptance Criteria**
- [ ] AC-13: `Inspector` exposes `Copy as React` and `Copy as Tailwind` actions alongside `Copy HTML` and writes converted JSX / Tailwind JSX to the clipboard.
- [ ] AC-14: `ElementContextMenu` exposes `Copy as React` and `Copy as Tailwind` menu items for selected elements and writes converted output to the clipboard.
