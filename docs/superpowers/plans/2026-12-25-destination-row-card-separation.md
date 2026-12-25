# Destination Row Card Separation — Plan

Spec: `docs/superpowers/specs/2026-12-25-destination-row-card-separation-design.md`
Size: small change. One file.

## Task 1: Card layout for destination entry rows

File: `src/components/placard/forms/PlacardGridTableForm.tsx`

- [x] **Step 1: Add the rows column wrapper.**
  In the destination section (around line 2496), inside `<div className="min-w-[400px] text-left">`, right after the amber header `</div>`, open:
  `<div className="flex flex-col gap-2 p-2 bg-[var(--theme-bg)]">`
  Close it right after the Inbound Flight row closes, before the `min-w-[400px]` div closes. Keep the `PlacardAreaTag` and the `data-placard-area="destination-table"` scroll wrapper as they are.

- [x] **Step 2: Turn each flight row into a card.**
  In the `state.flights.map` row `<div>`, change the `className` to:
  ```
  placard-card-container border border-[var(--theme-border)] rounded-lg shadow-sm transition-colors flex flex-col gap-1 px-2 py-1.5 ${isBeingDragged ? 'opacity-40 bg-amber-500/20' : 'bg-[var(--theme-card)] hover:bg-[var(--theme-hover)]'}
  ```
  Remove `border-b` and the old `px-1 py-1`. Keep `key`, `draggable`, drag handlers and all inner markup.

- [x] **Step 3: Turn the Inbound Flight row into a card.**
  Change its `className` from
  `flex items-center gap-1.5 bg-[var(--theme-card-secondary)] border-t-2 border-[#A8821B] px-1 py-1`
  to
  `placard-card-container flex items-center gap-1.5 rounded-lg border border-[#A8821B] border-t-2 bg-[var(--theme-card-secondary)] px-2 py-1.5 shadow-sm`
  Keep `data-placard-area="inbound-row"` and the `PlacardAreaTag`.

- [x] **Step 4: Check the guide source test still matches.**
  Confirm `src/tests/placardGuide.test.ts` area-hook checks still pass (no guide files change).

## Task 2: Checks

- [x] **Step 5: Run typecheck, build and the guide test.**
  ```
  npx tsc --noEmit && npm run build && npx tsx src/tests/placardGuide.test.ts
  ```

- [x] **Step 6: Preview check (Classic and Guided).**
  Confirm #1 and #2 show as separate cards with a gap and a visible shadow like Saved Arrangements. Confirm Guided step 10 spotlight still frames the rows. Confirm Inbound Flight reads as its own card.
