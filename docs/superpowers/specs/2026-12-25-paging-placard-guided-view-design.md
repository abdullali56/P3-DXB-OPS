# Paging Placard Classic / Guided view and step-by-step guide

Date: 2026-12-25
Status: Approved (Approach A)

## Intent and why

The Paging Placard is organized, but a new user cannot find each area or know what it does. The tool has about 40 controls in 7 zones, and many labels are short codes (`FLT`, `DEST`, `P2`, `Form Left`, `Load Flt 1-4`).

Add a switch with two views:

- **Classic** - the current Paging Placard look. It stays as it is today.
- **Guided** - the same controls in the same places, plus a guide layer. A `Guide ON/OFF` button shows which part does what. `Next` and `Back` walk the user through all areas of the Paging Placard, one area at a time.

The user picked Approach A: a guide layer on the real controls. The layout does not change.

## Goals

1. A `Classic | Guided` switch is always visible in the Paging Placard tool, also in a normal (not maximized) window.
2. Classic keeps every existing control, state, save, print, and routing behavior. The only addition in Classic is the switch.
3. Guided shows the same controls. It adds:
   - a `Guide ON/OFF` button next to the switch
   - a role tag on each area when the guide is ON (`[3] FLT size`)
   - a tour card with a spotlight on one area at a time, with `What it does` text, a tip, `Back`, `Next`, and `Finish`
4. The tour covers all areas: the mode bar, the main toolbar groups, the destination list tools, the destination rows, the inbound flight row, the passenger form, and the live preview.
5. The tour follows the active placard mode:
   - Destination Placard: includes the list tools, rows, and inbound flight steps.
   - Passenger Name Placard: includes the passenger details step and leaves out the Destination Placard-only steps.
6. Switch and guide state are saved per user. Default is Classic with the guide OFF.
7. The guide works in maximized and normal windows. Steps whose area is not on screen show the card without a spotlight and say the area is not visible.

## Non-goals

- No new layout, no moved controls, no renamed existing buttons in Classic.
- No change to the placard preview, print output, saved arrangements, Action Plan import, or gate sync.
- No change to other floating tools.
- No auto-start tutorial on app load. The guide starts only when the user turns it on.
- No server API or shared data change. The switch is a local user preference.

## Anti-goals

- The guide must not block clicks on the highlighted area or on the rest of the tool.
- The guide must not break the tool window close key (Esc) when it is not open. When the guide is open, Esc closes the guide first.
- Classic must not shift or wrap differently because of hidden guide markup.

## Constraints

- Theme: use theme tokens only. `ThemeComplianceScanner` forbids `text-white`, `text-slate-*`, `bg-slate-*`, `bg-black`, `dark:`.
- `Esc` in `FloatingToolWindow.tsx` closes the tool window. The guide's Esc handler must run in the capture phase and stop propagation so the tool stays open.
- The top mode bar and main toolbar render only when `isWindowMaximized`. The list toolbar in `PlacardGridTableForm` also renders only when maximized.
- The tour overlay lives inside the placard root (`data-placard-root`), which is `position: relative; overflow: hidden`. Use `position: absolute` inside the root, not `position: fixed`, so the overlay clips to the tool window.
- Changes stay uncommitted and unpushed.
- `Main` tests that render placard components must keep passing: `placardTests`, `placardFontMaxDefaults`, `placardInboundAndManualDest`, `printCanvasSize`, `ek624PagingPlacardRegression`.

## Approaches

- **A (picked):** Guide layer on the real controls. Same layout plus role tags and a spotlight tour. Users learn on the real screen. Smallest risk to the 3,893-line grid form.
- **B (rejected):** Guided view with a new layout and numbered blocks. More work and high risk of breaking existing behavior and tests.
- **C (rejected):** Separate help screen with a drawing of the screen. Safe, but the user must map the drawing to the real screen alone.

## Decisions (my calls)

- **Where the switch lives:** inside the existing mode bar when the window is maximized (right side, next to Saved Arrangements, no new row). When the window is not maximized, a slim bar at the top of the tool shows only the switch. Classic stays otherwise unchanged.
- **Turning Guided on** turns the guide ON and opens the tour at step 1, so the user can click `Next`.
- **Turning Guided off** turns the guide OFF and closes the tour. Switching back to Classic changes nothing else.
- **Turning the guide ON** starts at step 1. **Finish**, the card close button, and Esc turn the guide OFF. `Guide ON` always starts the tour from step 1.
- **Step numbers** come from the mode-filtered step list, for example `Step 4 of 12`. Steps for another mode are not in the list.
- **Role tags** are normal inline elements inside each area. They take no space in Classic because they render `null` when the guide is off. This avoids overlay overlap.
- **Storage:** `UserPreferencesStore` per-user `workspacePreferences`:
  - `placardExperienceMode`: `'classic' | 'guided'`, default `'classic'`
  - `placardGuideEnabled`: boolean, default `false`
- **Keyboard:** ArrowRight/ArrowLeft move Next/Back while the tour is open. Esc turns the guide OFF and is consumed so the tool window does not close.
- **Missing area:** if the step's area is not on screen (for example Hide Preview hides the live preview, or the window is not maximized), the card appears in the center of the tool, without a spotlight, with the note `This area is not visible in the current window.`

## How it works

### 1. Step definitions (`src/utils/placardGuideSteps.ts`)

```ts
export interface PlacardGuideStep {
  id: string;
  area: string;        // matches data-placard-area in the DOM
  short: string;       // role tag text, e.g. 'FLT size'
  title: string;       // card heading
  what: string;        // one or two plain sentences
  tip: string;         // practical hint
  modes?: PlacardMode[]; // step shows only in these modes; undefined = all
}

export const PLACARD_GUIDE_STEPS: PlacardGuideStep[] = [...];
export function getPlacardGuideSteps(mode: PlacardMode): PlacardGuideStep[];
export function getPlacardGuideStepNumber(mode: PlacardMode, area: string): number | null;
```

Steps in order (area = `data-placard-area` value):

| # | area | tag | title | modes |
|---|------|-----|-------|-------|
| 1 | `mode-selector` | Mode | Placard mode | all |
| 2 | `panel-tabs` | Tabs | Flight Form and Settings | all |
| 3 | `flt-scale` | FLT size | Flight text size | all |
| 4 | `dest-scale` | DEST size | Destination text size | all |
| 5 | `layout-toggles` | Layout | Page layout | all |
| 6 | `toolbar-actions` | Actions | View and file actions | all |
| 7 | `align-controls` | Align | Text alignment | all |
| 8 | `print-button` | Print | Print | all |
| 9 | `list-toolbar` | List tools | Destination list actions | GRID_TABLE |
| 10 | `destination-table` | Rows | Destination rows | GRID_TABLE |
| 11 | `inbound-row` | I/B | Inbound flight (I/B) | GRID_TABLE |
| 12 | `passenger-form` | Passenger | Passenger details | PASSENGER_NAME |
| 13 | `live-preview` | Preview | Live preview | GRID_TABLE, PASSENGER_NAME |

`mode-selector` explains the two placard modes and Saved Arrangements. `live-preview` explains the page arrows and full-screen preview.

### 2. Per-user storage (`src/utils/userPreferencesStore.ts`)

Add `export type PlacardExperienceMode = 'classic' | 'guided';` and four methods on `UserPreferencesStore`:

- `getPlacardExperienceMode(userId?): PlacardExperienceMode`
- `setPlacardExperienceMode(mode, userId?): UserPreferences`
- `getPlacardGuideEnabled(userId?): boolean`
- `setPlacardGuideEnabled(enabled, userId?): UserPreferences`

Both are stored in `workspacePreferences`, like other per-user preferences. Unknown values read as `'classic'` and `false`.

### 3. Area attributes and role tags

Add `data-placard-area="<area>"` to:

- `PlacardModeSelector.tsx`: the `<nav>` -> `mode-selector`.
- `PagingPlacardTool.tsx`: panel tab group, FLT group, DEST group, layout group, action buttons group, align group, print button wrapper (moves `ml-auto` to the wrapper), preview section root.
- `PlacardGridTableForm.tsx`: sticky list toolbar, table scroll wrapper (tag rendered above it inside the card), inbound row.
- `PassengerNamePlacardForm.tsx`: root container.

Each of those places renders `<PlacardAreaTag areaId="..." mode={currentMode} guideEnabled={guideOn} active={activeGuideArea === area} />` as a first child (or first item in the row). `PlacardAreaTag` returns `null` unless the guide is ON and a step exists for the area in the active mode. Tag style: solid amber number circle plus the short label; active tag is solid amber.

`PlacardGridTableForm` and `PassengerNamePlacardForm` take two new optional props:

```ts
guideEnabled?: boolean;
activeGuideArea?: string | null;
```

### 4. Switch and guide toggle (`src/components/placard/PlacardExperienceSwitch.tsx`)

Props:

```ts
experienceMode: PlacardExperienceMode;
onExperienceModeChange: (mode: PlacardExperienceMode) => void;
guideEnabled: boolean;
onGuideEnabledChange: (enabled: boolean) => void;
```

- Segmented `Classic | Guided` group (`role="group"`, `aria-label="Paging Placard view"`), `aria-pressed` on each button, `data-placard-experience-option="classic|guided"`.
- In Guided only: `Guide ON/OFF` button, `aria-pressed`, `data-placard-guide-toggle="true"`.

### 5. Tour overlay (`src/components/placard/PlacardGuide.tsx`)

`PlacardGuideTour` props:

```ts
rootRef: React.RefObject<HTMLDivElement | null>;
mode: PlacardMode;
stepIndex: number;
onStepIndexChange: (index: number) => void;
onFinish: () => void;
```

Behavior:

1. Steps = `getPlacardGuideSteps(mode)`. Safe index clamps to `0..total-1`.
2. On step or mode change: find `[data-placard-area="<area>"]` inside the root, call `scrollIntoView({ block: 'nearest', inline: 'nearest' })`, then measure.
3. Measure with `getBoundingClientRect()` for the root and the target, relative to the root. A target counts as visible only when it has size and overlaps the root box. Also measure the card size with `offsetHeight`/`offsetWidth`.
4. Re-measure on window resize, on scroll (capture), and with a `ResizeObserver` on the root and the card.
5. Render one layer `absolute inset-0 z-[70] pointer-events-none` inside the root:
   - Four dim panels (`bg-[var(--theme-overlay)]`) around the target inside the root box.
   - A spotlight ring around the target: `ring-2 ring-amber-500` with a soft amber glow, `data-placard-guide-spotlight="<step.id>"`.
   - The card: width `min(320, rootWidth - 20)`, `data-placard-guide-card="true"`, `data-placard-guide-step="<step.id>"`:
     - `Step X of Y`, title, close button (`data-placard-guide-close`)
     - `what` text
     - if the target is missing: `This area is not visible in the current window.`
     - tip box (lightbulb icon + `tip`)
     - `Back` (disabled at step 1, `data-placard-guide-back`), `Next` (`data-placard-guide-next`) or `Finish` on the last step (`data-placard-guide-finish`)
   - Card placement: below the target if it fits inside the root; else above; else clamped inside the root near the target. Left edge aligned with the target and clamped inside the root. Without a target, center the card in the root.
6. Card has `pointer-events-auto`; all other layer parts are `pointer-events-none`.
7. Window keydown listener in the capture phase:
   - `Escape`: `preventDefault`, `stopPropagation`, call `onFinish()`.
   - `ArrowRight` / `ArrowLeft`: move Next / Back when possible.

### 6. Wiring in `PagingPlacardTool.tsx`

State:

```ts
experienceMode: PlacardExperienceMode  // from UserPreferencesStore
guideEnabled: boolean                  // from UserPreferencesStore
guideStepIndex: number                 // default 0
```

Derived:

```ts
isGuided = experienceMode === 'guided'
guideOn = isGuided && guideEnabled
guideSteps = getPlacardGuideSteps(currentMode)
safeGuideIdx = clamp(guideStepIndex, 0, guideSteps.length - 1)
activeGuideArea = guideOn ? guideSteps[safeGuideIdx]?.area ?? null : null
```

Handlers:

- `applyExperienceMode(next)`: persist mode, set guide ON and enabled when `next === 'guided'`, set guide OFF and disabled when `next === 'classic'`, reset step to 0.
- `handleGuideToggle(enabled)`: persist, reset step to 0 when turning ON.

Render:

- Max toolbar: pass `experienceControls` to `PlacardModeSelector`, which renders it in a right-side row next to Saved Arrangements.
- Not maximized: slim top bar `data-placard-experience-bar="true"` with `experienceControls`, right aligned.
- Pass `guideEnabled={guideOn}` and `activeGuideArea` to `PlacardModeSelector`, `PlacardGridTableForm`, `PassengerNamePlacardForm`.
- At the end of the root: `{guideOn && <PlacardGuideTour rootRef={containerRef} mode={currentMode} stepIndex={safeGuideIdx} onStepIndexChange={setGuideStepIndex} onFinish={() => handleGuideToggle(false)} />}`.

### 7. Files

Created:
- `src/utils/placardGuideSteps.ts`
- `src/components/placard/PlacardGuide.tsx`
- `src/components/placard/PlacardExperienceSwitch.tsx`
- `src/tests/placardGuide.test.ts`

Modified:
- `src/utils/userPreferencesStore.ts`
- `src/components/placard/PagingPlacardTool.tsx`
- `src/components/placard/PlacardModeSelector.tsx`
- `src/components/placard/forms/PlacardGridTableForm.tsx`
- `src/components/placard/forms/PassengerNamePlacardForm.tsx`

## Tests

`src/tests/placardGuide.test.ts` (run with `npx tsx src/tests/placardGuide.test.ts`):

1. Steps: 13 steps, unique ids, unique areas, non-empty `short`, `title`, `what`, `tip`.
2. Mode filter: GRID_TABLE includes `destination-table`, `inbound-row`, `list-toolbar` and excludes `passenger-form`; PASSENGER_NAME includes `passenger-form` and excludes those three; both include `mode-selector` and `live-preview`.
3. `getPlacardGuideStepNumber` matches list position and returns `null` for a step of another mode.
4. Storage with a localStorage mock: defaults are `classic` and `false`; set/get round trips; unknown value reads as `classic`; per-user isolation.
5. Source checks: every step `area` has a `data-placard-area="<area>"` in the placard components; `PlacardExperienceSwitch.tsx`, `PlacardGuide.tsx`, `PlacardGuideTour` exist.
6. Theme check: new and modified placard files pass `ThemeComplianceScanner` with 0 violations.

Browser check (preview tab, dev server at http://127.0.0.1:3001):

- Classic shows the switch; existing placard controls are in the same place.
- Guided ON shows role tags; `Next` moves through steps with spotlight and card; `Back` works; `Finish` ends the guide; `Esc` closes the guide and not the tool.
- Switching to Passenger Name Placard changes the step list and the passenger step appears.
- `Guide OFF` hides tags and the card.
- A normal (not maximized) window still shows the switch; guide steps for hidden areas show the "not visible" note.
- Switch stays after reload.

## Left to the builder

- Exact wording of step text must stay simple English, active voice, short sentences.
- Card placement fine-tuning inside small windows.
- Keep all existing tests passing.
