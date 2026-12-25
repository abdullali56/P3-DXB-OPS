# Paging Placard Classic / Guided View and Guide — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `Classic | Guided` switch to the Paging Placard. Classic keeps today's look. Guided adds a `Guide ON/OFF` button, role tags on each area, and a step-by-step tour with `Back`, `Next`, and `Finish`.

**Architecture:** A pure step list in `src/utils/placardGuideSteps.ts` drives both the role tags and the tour. Per-user switch and guide state live in `UserPreferencesStore.workspacePreferences`. Areas get `data-placard-area` attributes and inline `PlacardAreaTag` labels. `PlacardGuideTour` renders an absolute overlay inside the placard root with a spotlight and a card. `PagingPlacardTool` wires state and passes `experienceControls` to the mode bar (maximized) or a slim top bar (normal window).

**Tech Stack:** React 19, TypeScript, Tailwind CSS v4 with theme CSS variables, lucide-react, tsx test assertions.

**Spec:** `docs/superpowers/specs/2026-12-25-paging-placard-guided-view-design.md`

## Global Constraints

- Changes stay uncommitted and unpushed.
- Classic keeps every existing control, state, save, print, and routing behavior. The only addition in Classic is the switch.
- Theme tokens only: no `text-white`, `text-slate-*`, `bg-slate-*`, `bg-black`, `dark:`.
- Guide overlay parts do not block clicks, except the card itself.
- Esc while the guide is open closes only the guide (capture phase, stop propagation).
- Default is Classic with guide OFF.
- Keep `placardTests`, `placardFontMaxDefaults`, `placardInboundAndManualDest`, `printCanvasSize`, `ek624PagingPlacardRegression` passing.

## Review Focus

- A tag must render `null` when the guide is OFF, so Classic layout does not move or wrap.
- A step whose area is hidden (preview hidden, window not maximized, settings tab open) must show the centered card with the `This area is not visible in the current window.` note and must not crash.
- Switching mode while the guide is ON must clamp the step index to the new step list.
- The tour must re-measure after inner scroll and window resize, so the spotlight does not stay in an old position.
- Stored switch and guide values must not leak between users, and corrupt values must read as `classic` and `false`.

---

### Task 1: Guide step definitions

**Files:**
- Create: `src/utils/placardGuideSteps.ts`
- Test: `src/tests/placardGuide.test.ts`

**Interfaces:**
- Produces: `PlacardGuideStep { id, area, short, title, what, tip, modes? }`, `PLACARD_GUIDE_STEPS`, `getPlacardGuideSteps(mode: PlacardMode): PlacardGuideStep[]`, `getPlacardGuideStepNumber(mode: PlacardMode, area: string): number | null`.

- [x] **Step 1: Write the failing tests** for the 13 steps with unique ids and areas, non-empty copy, GRID_TABLE vs PASSENGER_NAME filtering, and step number lookup (`null` for another mode's step).
- [x] **Step 2: Run `npx tsx src/tests/placardGuide.test.ts`.** Expected: FAIL (module missing).
- [x] **Step 3: Write `src/utils/placardGuideSteps.ts`** with the exact step table from the spec (areas: `mode-selector`, `panel-tabs`, `flt-scale`, `dest-scale`, `layout-toggles`, `toolbar-actions`, `align-controls`, `print-button`, `list-toolbar`, `destination-table`, `inbound-row`, `passenger-form`, `live-preview`).
- [x] **Step 4: Run `npx tsx src/tests/placardGuide.test.ts`.** Expected: PASS.

### Task 2: Per-user switch and guide storage

**Files:**
- Modify: `src/utils/userPreferencesStore.ts`
- Test: `src/tests/placardGuide.test.ts`

**Interfaces:**
- Produces: `PlacardExperienceMode = 'classic' | 'guided'`; `UserPreferencesStore.getPlacardExperienceMode(userId?)`, `setPlacardExperienceMode(mode, userId?)`, `getPlacardGuideEnabled(userId?)`, `setPlacardGuideEnabled(enabled, userId?)`.

- [x] **Step 1: Add failing tests** with a localStorage mock (`(globalThis as any).window = globalThis` before importing the store): defaults `classic` and `false`, set/get round trip, unknown value reads as `classic`, another user does not see the value.
- [x] **Step 2: Run the test.** Expected: FAIL (methods missing).
- [x] **Step 3: Add the methods** using `workspacePreferences.placardExperienceMode` and `workspacePreferences.placardGuideEnabled`.
- [x] **Step 4: Run the test.** Expected: PASS.

### Task 3: Area attributes, tags, and switch component

**Files:**
- Create: `src/components/placard/PlacardGuide.tsx` (`PlacardAreaTag`)
- Create: `src/components/placard/PlacardExperienceSwitch.tsx`
- Modify: `src/components/placard/PlacardModeSelector.tsx`
- Modify: `src/components/placard/forms/PlacardGridTableForm.tsx`
- Modify: `src/components/placard/forms/PassengerNamePlacardForm.tsx`

**Interfaces:**
- Consumes: `getPlacardGuideSteps(mode)`, `PlacardExperienceMode`.
- Produces: `PlacardAreaTag({ areaId, mode, guideEnabled, active?, className? })`; `PlacardExperienceSwitch({ experienceMode, onExperienceModeChange, guideEnabled, onGuideEnabledChange })`; `PlacardModeSelector` new optional props `experienceControls?: React.ReactNode`, `guideEnabled?: boolean`, `activeGuideArea?: string | null`; `PlacardGridTableForm` and `PassengerNamePlacardForm` new optional props `guideEnabled?: boolean`, `activeGuideArea?: string | null`.

- [x] **Step 1: Create `PlacardAreaTag`** returning `null` unless `guideEnabled` and the area has a step in the mode; render number circle + short label, `data-placard-guide-tag="<step.id>"`.
- [x] **Step 2: Create `PlacardExperienceSwitch`** with `Classic | Guided` segmented group (`data-placard-experience-option`) and Guided-only `Guide ON/OFF` button (`data-placard-guide-toggle`).
- [x] **Step 3: Add `data-placard-area` and tags** in `PlacardModeSelector` (`mode-selector` + right-side controls) and in `PlacardGridTableForm` (`list-toolbar`, `destination-table`, `inbound-row`) and `PassengerNamePlacardForm` (`passenger-form`).
- [x] **Step 4: Run `npx tsc --noEmit`.** Expected: PASS.

### Task 4: Tour overlay and tool wiring

**Files:**
- Modify: `src/components/placard/PlacardGuide.tsx` (add `PlacardGuideTour`)
- Modify: `src/components/placard/PagingPlacardTool.tsx`

**Interfaces:**
- Consumes: all Task 1–3 interfaces.
- Produces: `PlacardGuideTour({ rootRef, mode, stepIndex, onStepIndexChange, onFinish })`.

- [x] **Step 1: Implement `PlacardGuideTour`**: find area inside root, scroll into view, measure root/target/card relative to root, re-measure on resize/scroll/ResizeObserver, render dim panels + spotlight + card (`data-placard-guide-card`, `data-placard-guide-step`, `data-placard-guide-next`, `data-placard-guide-back`, `data-placard-guide-finish`, `data-placard-guide-close`), `Step X of Y`, missing-area note, Esc/Arrow handling in capture phase.
- [x] **Step 2: Wire `PagingPlacardTool`**: state from `UserPreferencesStore`, handlers `applyExperienceMode` and `handleGuideToggle`, add `data-placard-area` + tags on toolbar groups, align group, print wrapper (`ml-auto` moves to wrapper), preview section; pass `experienceControls` to `PlacardModeSelector`; slim top bar when not maximized; render tour when `guideOn`.
- [x] **Step 3: Add source and theme checks** to `src/tests/placardGuide.test.ts`: each step area appears as `data-placard-area` in the component sources; new and modified files pass `ThemeComplianceScanner` with 0 violations.
- [x] **Step 4: Run checks**: `npx tsc --noEmit`, `npx tsx src/tests/placardGuide.test.ts`, `npm run test:placard`, `npx tsx src/tests/placardFontMaxDefaults.test.ts`, `npx tsx src/tests/placardInboundAndManualDest.test.ts`, `npx tsx src/tests/ek624PagingPlacardRegression.test.ts`, `npm run build`. Expected: PASS.
- [x] **Step 5: Browser check** in the preview tab at http://127.0.0.1:3001: Classic unchanged; Guided ON shows tags; Next/Back/Finish; Esc; Guide OFF; Passenger Name mode step list; reload keeps switch; normal window shows switch.
