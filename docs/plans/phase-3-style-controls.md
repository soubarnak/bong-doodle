# bong-doodle Phase 3: Style Controls

Setup: bun install --frozen-lockfile
Tests: bun run test --reporter=junit --outputFile={report} {files}
Checks: bun run lint && bun run typecheck

## Goal

Add the four high-value style panel controls in dedicated, upstream-merge-friendly modules so designers can style shadows, typography spacing (`line-height`, `letter-spacing`), layer/backdrop blur & blend mode, and selection-wide colors without editing raw HTML.

## Sources

- docs/rules.md | current
- docs/context.md | current
- .context/DESIGN.md | current
- CLAUDE.md | current

## Readiness

```json
{
  "risk": "standard",
  "reason": "Adds editor UI style controls and frame-runtime style inspection; no auth, database migrations, billing, or container privilege changes.",
  "checks": {
    "regression": {
      "command": "python3 scripts/bong-verify-phase3.py regression",
      "cases": {
        "inspect_style_props": ["AC-1", "AC-2"],
        "shadow_controls": ["AC-3", "AC-4", "AC-5"],
        "typography_spacing": ["AC-6", "AC-7"],
        "effects_controls": ["AC-8", "AC-9", "AC-10"],
        "selection_colors": ["AC-11", "AC-12"],
        "panel_integration": ["AC-13", "AC-14", "AC-15"]
      }
    }
  },
  "omit": {
    "integration": "Editor style controls are client-side UI + frame-runtime inspection covered by regression component and i18n suites; no backend/DB integration changes.",
    "e2e": "No backend or auth journey changes; full panel mount and style patch dispatch are verified in regression happy-dom/Vitest suites.",
    "security": "No auth, credential, header, or server trust-boundary changes; CSS values are validated/serialized client-side.",
    "performance": "Lightweight inspector controls on active selection only; canvas zoom/pan performance is scoped to Phase 5.",
    "release": "User chose branch/PR delivery after verification (omit bong-release pipeline)."
  }
}
```

## Architecture Review

- Reviewer: Gemini Neon (Low)
- Blocker: T1 instructs src/frame-runtime/inspect.ts to read lineHeight and letterSpacing from textValues, but TextStyleKey in src/frame-runtime/text.ts only has fontFamily | fontSize | fontWeight | color | Decision: Read cs.lineHeight and cs.letterSpacing directly in src/frame-runtime/inspect.ts (no change to text.ts; matches cs.textAlign/cs.direction)
- Blocker: T2–T5 create UI components before T6 adds new keys to src/lib/i18n/{en,pt-BR,ru,zh-CN}/inspector.ts, breaking strict useT() typing during typecheck | Decision: Move the 4-locale inspector.ts i18n key additions into T1 so T2–T5 call useT() directly with strict typing

## Tickets

### Ticket T1: Extend frame-runtime inspection, add 4-locale Phase 3 i18n keys, and add verifier

- Labels: ticket, ready-for-agent
- Blocked by: none
- Touches: literal:src/lib/frameBridge.ts, literal:src/frame-runtime/inspect.ts, literal:src/lib/i18n/en/inspector.ts, literal:src/lib/i18n/pt-BR/inspector.ts, literal:src/lib/i18n/ru/inspector.ts, literal:src/lib/i18n/zh-CN/inspector.ts, literal:tests/inspectStyleProps.test.ts, literal:scripts/bong-verify-phase3.py
- Method: tdd
- Verification: sh -c 'bun run test tests/inspectStyleProps.test.ts tests/i18n.test.ts'
- Review depth: standard

**Scope**

- Add optional computed fields `boxShadow?: string`, `filter?: string`, `backdropFilter?: string`, `mixBlendMode?: string`, `lineHeight?: string`, and `letterSpacing?: string` to `ElementInfo` in `src/lib/frameBridge.ts` and populate them in `src/frame-runtime/inspect.ts` (reading `cs.lineHeight` and `cs.letterSpacing` directly like `cs.textAlign`/`cs.direction`, and including `box-shadow` in inline shorthand extraction).
- Add all Phase 3 inspector message keys to `src/lib/i18n/{en,pt-BR,ru,zh-CN}/inspector.ts` (shadow, typography spacing, layer/backdrop blur, blend mode, and selection colors) so T2–T5 can call strictly typed `useT()` directly.
- Add `scripts/bong-verify-phase3.py` (stdlib Python runner emitting exact `{"complete", "cases"}` JSON for the `regression` suite).

**Acceptance Criteria**

- [ ] AC-1: `inspect()` returns computed `boxShadow`, `filter`, `backdropFilter`, `mixBlendMode`, `lineHeight`, and `letterSpacing` on optional `ElementInfo` fields (reading `cs.lineHeight`/`cs.letterSpacing` directly and including inline `box-shadow` when set).
- [ ] AC-2: `python3 scripts/bong-verify-phase3.py regression` emits exact `{"complete", "cases"}` JSON covering all 6 Phase 3 regression cases.

### Ticket T2: Add CSS box-shadow parser/serializer and ShadowControls component

- Labels: ticket, ready-for-agent
- Blocked by: T1
- Touches: literal:src/lib/shadowCss.ts, literal:src/components/ShadowControls.tsx, literal:tests/shadowControls.test.tsx
- Method: tdd
- Verification: bun run test tests/shadowControls.test.tsx
- Review depth: standard

**Scope**

- Create `src/lib/shadowCss.ts` to parse and serialize CSS `box-shadow` lists (supporting multiple shadows, `inset`, x/y offsets, blur, spread, hex/rgb/rgba colors, and `none`).
- Create `src/components/ShadowControls.tsx` using existing `src/components/ui/property-field.tsx` primitives and `.context/DESIGN.md` tokens to add, edit, toggle `inset`, and remove shadows via `apply({ 'box-shadow': ... })`.

**Acceptance Criteria**

- [ ] AC-3: `src/lib/shadowCss.ts` accurately parses and serializes single, multi-layer, `inset`, `rgba(...)`, and `none` `box-shadow` values.
- [ ] AC-4: `ShadowControls` lets users add a default drop shadow, edit x/y/blur/spread/color/inset, and remove shadows, dispatching `apply({ 'box-shadow': ... })`.
- [ ] AC-5: `ShadowControls` handles mixed multi-selection gracefully without clobbering existing shadows until edited.

### Ticket T3: Add typography spacing helpers and TypographySpacingControls component

- Labels: ticket, ready-for-agent
- Blocked by: T1
- Touches: literal:src/lib/typographyCss.ts, literal:src/components/TypographySpacingControls.tsx, literal:tests/typographySpacingControls.test.tsx
- Method: tdd
- Verification: bun run test tests/typographySpacingControls.test.tsx
- Review depth: standard

**Scope**

- Create `src/lib/typographyCss.ts` to parse/format `line-height` (unitless ratio relative to `fontSize`, `px`, or `normal`) and `letter-spacing` (`px`/`em` or `normal`).
- Create `src/components/TypographySpacingControls.tsx` using `PropertyRow` and `NumberField` (supporting optional token chips/menus) to edit `line-height` and `letter-spacing`.

**Acceptance Criteria**

- [ ] AC-6: `src/lib/typographyCss.ts` parses computed/authored `line-height` and `letter-spacing` values (including `normal`, `px`, `em`, and unitless ratios) and serializes clean CSS values.
- [ ] AC-7: `TypographySpacingControls` renders line height and letter spacing controls that dispatch `apply({ 'line-height': ... })` and `apply({ 'letter-spacing': ... })` and handle mixed multi-selection.

### Ticket T4: Add blur and blend-mode helpers and EffectsControls component

- Labels: ticket, ready-for-agent
- Blocked by: T1
- Touches: literal:src/lib/effectsCss.ts, literal:src/components/EffectsControls.tsx, literal:tests/effectsControls.test.tsx
- Method: tdd
- Verification: bun run test tests/effectsControls.test.tsx
- Review depth: standard

**Scope**

- Create `src/lib/effectsCss.ts` to extract/update `blur(Npx)` inside `filter` and `backdrop-filter` while preserving any other CSS filter functions, plus the standard CSS `mix-blend-mode` options (`normal`, `multiply`, `screen`, `overlay`, `darken`, `lighten`, `color-dodge`, `color-burn`, `hard-light`, `soft-light`, `difference`, `exclusion`, `hue`, `saturation`, `color`, `luminosity`).
- Create `src/components/EffectsControls.tsx` using `PropertySection`, `PropertyRow`, `NumberField`, and `SelectField`.

**Acceptance Criteria**

- [ ] AC-8: `src/lib/effectsCss.ts` reads and updates `blur(...)` in `filter` and `backdrop-filter` without dropping unrelated filter functions (e.g., `brightness(1.1)`), and clears cleanly to `none` when no functions remain.
- [ ] AC-9: `EffectsControls` edits layer blur (`filter`) and background blur (`backdrop-filter`) in px via `apply(...)`.
- [ ] AC-10: `EffectsControls` edits `mix-blend-mode` across all supported CSS blend modes and handles mixed multi-selection.

### Ticket T5: Add selection color extractor/replacer and SelectionColorsSection component

- Labels: ticket, ready-for-agent
- Blocked by: T1
- Touches: literal:src/lib/selectionColors.ts, literal:src/components/SelectionColorsSection.tsx, literal:tests/selectionColors.test.tsx
- Method: tdd
- Verification: bun run test tests/selectionColors.test.tsx
- Review depth: standard

**Scope**

- Create `src/lib/selectionColors.ts` to extract every distinct visible color used across the selected element(s) and their descendants in frame HTML (reusing `readDocument`/`findLayer` from `src/lib/layers.ts` where appropriate, inspecting inline styles & SVG paint attributes for `color`, `background-color`, `border-color`, `fill`, `stroke`), returning normalized hex colors with occurrence counts, and a pure `replaceSelectionColor(html, selectors, fromColor, toColor)` transformer that updates every matching occurrence inside the selected subtree(s) without touching elements outside the selection.
- Create `src/components/SelectionColorsSection.tsx` using `PropertySection` and `ColorField`, accepting an `onReplace(fromColor, toColor)` callback (and disabled/read-only state for locked layers or linked component instances).

**Acceptance Criteria**

- [ ] AC-11: `src/lib/selectionColors.ts` lists every distinct non-transparent color across a selection (and its descendants) with accurate counts and deduplication across hex/rgb formats.
- [ ] AC-12: `SelectionColorsSection` replaces a chosen color everywhere in the selection at once while leaving elements outside the selection untouched.

### Ticket T6: Mount Phase 3 style controls in ElementPanel

- Labels: ticket, ready-for-agent
- Blocked by: T2, T3, T4, T5
- Touches: literal:src/components/ElementPanel.tsx, literal:tests/phase3ElementPanel.test.tsx
- Method: tdd
- Verification: sh -c 'bun run test tests/phase3ElementPanel.test.tsx tests/i18n.test.ts'
- Review depth: standard

**Scope**

- Mount `<ShadowControls>`, `<EffectsControls>`, `<TypographySpacingControls>`, and `<SelectionColorsSection>` in `src/components/ElementPanel.tsx` with minimal diff (keeping all control logic in the dedicated files).
- Wire `SelectionColorsSection`'s `onReplace` handler through the existing frame HTML edit/history path (guarding read-only/locked layers and linked component instances).

**Acceptance Criteria**

- [ ] AC-13: `ElementPanel` renders Shadow, Effects (layer blur, backdrop blur, blend mode), Line height / Letter spacing (in Text section), and Selection colors controls for selected elements, persisting selection-color replacements via the existing frame HTML edit path with read-only/locked guards.
- [ ] AC-14: All 4 locale bundles (`en`, `pt-BR`, `ru`, `zh-CN`) added in T1 remain in sync and `tests/i18n.test.ts` passes with the mounted controls.
- [ ] AC-15: New controls remain isolated in their own modules so `src/components/ElementPanel.tsx` only contains minimal mount/wiring lines.
