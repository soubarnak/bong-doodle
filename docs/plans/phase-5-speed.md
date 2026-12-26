# bong-doodle Phase 5: Speed

Setup: bun install --frozen-lockfile
Tests: bun run test --reporter=junit --outputFile={report} {files}
Checks: bun run lint && bun run typecheck

## Goal

Improve large-canvas responsiveness (zoom, pan, initial load on 60–400 frames) via small, isolated, upstream-merge-friendly optimizations: a reproducible 400-frame headless performance harness, deferred `--zoom` chrome redraws during active zoom, single-layer GPU world compositing during zoom/pan, off-screen frame skipping (`content-visibility: auto` + viewport culling), and viewport-first frame loading priority.

### Execution Waves

- **Wave 1 (parallel, 6 disjoint tickets — no blockers):** `T1` (`canvasPerfBench.ts`), `T2` (`bong-verify-phase5.py`), `T3` (`zoomGesture.ts`), `T5` (`zoomLayer.ts`), `T7` (`viewportCulling.ts`), `T9` (`frameLoadPriority.ts`)
- **Wave 2 (parallel, 3 disjoint wiring tickets):** `T4` (`Stage.tsx` `--zoom`, after `T3`), `T8` (`use-parked-frames.ts`, after `T7`), `T10` (`useFrameDocument.ts`, after `T9`)
- **Wave 3 (final `Stage.tsx` wiring):** `T6` (`Stage.tsx` `zoomLayer`, after `T4`, `T5`)

## Sources

- docs/rules.md | current
- docs/context.md | current
- .context/DESIGN.md | current
- CLAUDE.md | current

## Readiness

```json
{
  "risk": "standard",
  "reason": "Client-side canvas rendering, zoom gesture scheduling, viewport culling, and frame load priority optimizations; no auth, DB, billing, or server changes.",
  "checks": {
    "regression": {
      "command": "python3 scripts/bong-verify-phase5.py regression",
      "cases": {
        "perf_harness": ["AC-1", "AC-2"],
        "zoom_gesture_redraw": ["AC-3", "AC-4"],
        "zoom_single_layer": ["AC-5", "AC-6"],
        "viewport_culling": ["AC-7", "AC-8"],
        "frame_load_priority": ["AC-9", "AC-10"]
      }
    }
  },
  "omit": {
    "integration": "All Phase 5 changes are client-side stage/frame rendering optimizations verified by regression suites; no backend/DB changes.",
    "e2e": "No backend/auth journey changes; stage zoom, culling, and frame loading are verified in Vitest/happy-dom suites (Chromium bench:canvas documented for browser hosts).",
    "security": "No auth, credential, header, or trust-boundary changes.",
    "performance": "Chromium bench:canvas is unavailable in this headless container without Chrome; quantitative 400-frame synthetic micro-benchmarks are enforced inside the regression suite (AC-1).",
    "release": "User chose branch/PR delivery after verification (omit bong-release pipeline)."
  }
}
```

## Architecture Review

- Reviewer: Gemini Neon (Low)
- Outcome: 0 blockers, 4 concerns, 2 alternatives (all incorporated in T4, T8, and T10 below).
- Summary: T4 keeps `--zoom` immediate on mount, discrete `setViewport` calls, and `FrameLabelLayer` so the size badge and `tests/browser.ts:302` stay accurate; T8 moves viewport culling into `src/hooks/use-parked-frames.ts` (single stage-level `useCamera.subscribe`, coordinating with `moveBefore` parking and pinned frame states) instead of adding 400 per-frame subscriptions in `FrameView.tsx`; T10 reads selection/camera state inside `useFrameDocument.ts` without changing `FrameDocumentOptions` / `FrameView.tsx`.

## Tickets

### Ticket T1: Add 400-frame synthetic benchmark harness

- Labels: ticket, ready-for-agent
- Blocked by: none
- Touches: literal:src/lib/canvasPerfBench.ts, literal:tests/phase5PerfHarness.test.ts
- Method: tdd
- Verification: bun run test tests/phase5PerfHarness.test.ts
- Review depth: standard

**Scope**

- Create `src/lib/canvasPerfBench.ts` generating deterministic 60-frame and 400-frame synthetic canvas layouts and timing helpers (reporting p50/p95 ms over repeated runs).

**Acceptance Criteria**

- [ ] AC-1: `src/lib/canvasPerfBench.ts` deterministically generates 60-frame and 400-frame layouts and computes valid p50/p95 timing summaries.

### Ticket T2: Add Phase 5 regression verifier script

- Labels: ticket, ready-for-agent
- Blocked by: none
- Touches: literal:scripts/bong-verify-phase5.py, literal:tests/phase5VerifyScript.test.ts
- Method: tdd
- Verification: bun run test tests/phase5VerifyScript.test.ts
- Review depth: standard

**Scope**

- Create `scripts/bong-verify-phase5.py` as a stdlib Python runner emitting exact `{"complete": bool, "cases": {...}}` JSON for the 5 cases:
  - `perf_harness` -> `tests/phase5PerfHarness.test.ts` + `tests/phase5VerifyScript.test.ts`
  - `zoom_gesture_redraw` -> `tests/zoomGesture.test.ts` + `tests/zoomGestureStage.test.tsx`
  - `zoom_single_layer` -> `tests/zoomLayer.test.ts` + `tests/zoomLayerStage.test.tsx`
  - `viewport_culling` -> `tests/viewportCulling.test.ts` + `tests/viewportCullingHook.test.tsx`
  - `frame_load_priority` -> `tests/frameLoadPriority.test.ts` + `tests/frameLoadPriorityHook.test.tsx`
- Set `BONG_VERIFY_INNER=1` and `DEVNULL` on child Vitest calls, exiting 0 iff `complete` is true (`complete = bool(cases) and all(v == "pass" for v in cases.values())`).
- `tests/phase5VerifyScript.test.ts` verifies the exact JSON schema and 5 case keys (accepting `"pass"` or `"fail"` for not-yet-implemented sibling suites) and guards against recursion when `BONG_VERIFY_INNER=1` is set.

**Acceptance Criteria**

- [ ] AC-2: `python3 scripts/bong-verify-phase5.py regression` emits exact `{"complete", "cases"}` JSON covering all 5 Phase 5 regression cases (`perf_harness`, `zoom_gesture_redraw`, `zoom_single_layer`, `viewport_culling`, `frame_load_priority`).

### Ticket T3: Add zoom-gesture burst scheduler and `--zoom` settle coalescer

- Labels: ticket, ready-for-agent
- Blocked by: none
- Touches: literal:src/lib/zoomGesture.ts, literal:tests/zoomGesture.test.ts
- Method: tdd
- Verification: bun run test tests/zoomGesture.test.ts
- Review depth: standard

**Scope**

- Create `src/lib/zoomGesture.ts` managing zoom-gesture activity (`beginZoom`, `isZooming`, settle timer cancellation, and deferred `--zoom` flush callback).

**Acceptance Criteria**

- [ ] AC-3: `src/lib/zoomGesture.ts` coalesces rapid zoom ticks so the deferred `--zoom` flush runs once on settle rather than once per wheel tick, and cancels pending timers cleanly on dispose.

### Ticket T4: Wire `zoomGesture` into `Stage.tsx` to defer `--zoom` redraws

- Labels: ticket, ready-for-agent
- Blocked by: T3
- Touches: literal:src/components/Stage.tsx, literal:tests/zoomGestureStage.test.tsx
- Method: tdd
- Verification: bun run test tests/zoomGestureStage.test.tsx
- Review depth: standard

**Scope**

- Wire `Stage.tsx` so rapid continuous wheel/pinch zoom bursts update `world.style.transform` immediately while deferring `stage.style.setProperty('--zoom', ...)` until the zoom gesture settles (or when zoom ends), preventing per-tick title and outline redraws across all frames.
- Keep initial mount and discrete programmatic `setViewport` calls applying `--zoom` promptly (preserving `tests/browser.ts:302`), and keep `FrameLabelLayer` accurate (applying `--zoom` immediately on the label overlay) so the selected frame's size badge does not drift.

**Acceptance Criteria**

- [ ] AC-4: `Stage.tsx` uses `zoomGesture` so `--zoom` is not rewritten on every intermediate tick during a continuous wheel/pinch burst, while still applying `--zoom` promptly on mount/discrete `setViewport`, keeping `FrameLabelLayer` accurate, and settling to the exact final zoom value when the gesture ends.

### Ticket T5: Add single-layer GPU world compositing helper

- Labels: ticket, ready-for-agent
- Blocked by: none
- Touches: literal:src/lib/zoomLayer.ts, literal:tests/zoomLayer.test.ts
- Method: tdd
- Verification: bun run test tests/zoomLayer.test.ts
- Review depth: standard

**Scope**

- Create `src/lib/zoomLayer.ts` toggling `will-change: transform` and `data-zooming="true"` on the stage world element during active zoom/pan gestures and clearing both on settle/cleanup (avoiding permanent GPU texture bloat at rest).

**Acceptance Criteria**

- [ ] AC-5: `src/lib/zoomLayer.ts` promotes the world element (`will-change: transform`, `data-zooming="true"`) on gesture start and clears both on settle/cleanup.

### Ticket T6: Wire `zoomLayer` into `Stage.tsx` for active zoom/pan compositing

- Labels: ticket, ready-for-agent
- Blocked by: T4, T5
- Touches: literal:src/components/Stage.tsx, literal:tests/zoomLayerStage.test.tsx
- Method: tdd
- Verification: bun run test tests/zoomLayerStage.test.tsx
- Review depth: standard

**Scope**

- Wire `zoomLayer` into `Stage.tsx` alongside the zoom gesture lifecycle so the world element is promoted during active zoom/pan and cleared on settle/unmount.

**Acceptance Criteria**

- [ ] AC-6: `Stage.tsx` promotes the world layer during active zoom/pan and clears `will-change` after settle.

### Ticket T7: Add pure viewport culling and pinned-frame classifier

- Labels: ticket, ready-for-agent
- Blocked by: none
- Touches: literal:src/lib/viewportCulling.ts, literal:tests/viewportCulling.test.ts
- Method: tdd
- Verification: bun run test tests/viewportCulling.test.ts
- Review depth: standard

**Scope**

- Create pure `src/lib/viewportCulling.ts` determining whether a frame (accounting for rotation bounds and configurable overscan margin in world coords matching `use-parked-frames.ts` reach/bleed) is near the current viewport, always returning visible for pinned states (`selected`, `editing`, `streaming`, `dragging`).

**Acceptance Criteria**

- [ ] AC-7: `src/lib/viewportCulling.ts` accurately classifies visible vs far off-screen frames on a 400-frame canvas (respecting rotation bounds, overscan margin matching `use-parked-frames.ts` reach/bleed, and always pinning selected/editing/streaming/dragging frames) in < 10ms.

### Ticket T8: Wire `viewportCulling` into `use-parked-frames.ts` for CSS culling

- Labels: ticket, ready-for-agent
- Blocked by: T7
- Touches: literal:src/hooks/use-parked-frames.ts, literal:tests/viewportCullingHook.test.tsx
- Method: tdd
- Verification: bun run test tests/viewportCullingHook.test.tsx
- Review depth: standard

**Scope**

- Wire the single stage-level `useCamera.subscribe` / `ResizeObserver` / `[data-frame-box]` loop in `src/hooks/use-parked-frames.ts` (avoiding 400 per-frame subscriptions or React re-renders in memoized `FrameView.tsx`) to apply `content-visibility: auto`, `contain-intrinsic-size: ${frame.width}px ${frame.height}px`, and `data-offscreen="true"` on far off-screen non-pinned frames as the CSS culling path.
- Coordinate cleanly with `box.style.display = 'none'` when `moveBefore` parking is active, and read pinned states (`selected`, `editing`, `streaming`, `dragging`) from `useStore.getState()` so pinned frames stay eager and never have skipped/intrinsic sizes during layout/measurement queries.

**Acceptance Criteria**

- [ ] AC-8: `useParkedFrames` applies `content-visibility: auto`, `contain-intrinsic-size`, and `data-offscreen="true"` for far off-screen non-pinned frames (coordinating with `moveBefore` parking) and removes them when visible or pinned.

### Ticket T9: Add viewport-first frame load priority queue

- Labels: ticket, ready-for-agent
- Blocked by: none
- Touches: literal:src/lib/frameLoadPriority.ts, literal:tests/frameLoadPriority.test.ts
- Method: tdd
- Verification: bun run test tests/frameLoadPriority.test.ts
- Review depth: standard

**Scope**

- Create `src/lib/frameLoadPriority.ts` implementing a priority-ordered frame load queue (on-screen frames first, then nearest to viewport center, with configurable concurrency cap and cancellation on unmount/canvas switch).

**Acceptance Criteria**

- [ ] AC-9: `src/lib/frameLoadPriority.ts` schedules intersecting viewport frames ahead of off-screen frames (ordered by distance to viewport center), respects concurrency limits, and cancels cleanly on unmount.

### Ticket T10: Wire `frameLoadPriority` into `useFrameDocument.ts`

- Labels: ticket, ready-for-agent
- Blocked by: T9
- Touches: literal:src/components/frame/useFrameDocument.ts, literal:tests/frameLoadPriorityHook.test.tsx
- Method: tdd
- Verification: bun run test tests/frameLoadPriorityHook.test.tsx
- Review depth: standard

**Scope**

- Wire `src/components/frame/useFrameDocument.ts` so frame document hydration/posting respects the load priority scheduler (never delaying currently visible, selected, streaming, or editing frames).
- Read `useStore.getState().selectedIds` and `useCamera.getState().viewport` (plus viewport dimensions) inside the effect rather than adding new required props to `FrameDocumentOptions` or touching `FrameView.tsx`.

**Acceptance Criteria**

- [ ] AC-10: `useFrameDocument` integrates the priority scheduler so on-screen/streaming/editing frames load immediately while far off-screen frames yield to visible frames first.
