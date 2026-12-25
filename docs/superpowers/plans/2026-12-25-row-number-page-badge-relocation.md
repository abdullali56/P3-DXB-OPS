# Row Number and Page Badge Relocation — Plan

Spec: `docs/superpowers/specs/2026-12-25-row-number-page-badge-relocation-design.md`
Size: small change. One file.

## Task 1: Move `#1` and `P1` under EK

File: `src/components/placard/forms/PlacardGridTableForm.tsx`

- [x] **Step 1: Shrink the handle box to the grip only.**
  Replace the `w-[52px]` handle block (around line 2585) with a `w-6 h-6 shrink-0 flex items-center justify-center` box. Keep the card-secondary background, border, rounded corners, grip cursor styles and the `Drag to rearrange flight order` title. Keep only `<GripVertical className="w-3 h-3" />` inside.

- [x] **Step 2: Add the `#` and page badge line under the flight number.**
  In the flight column, right after the `EK` + flight number row `</div>`, add:
  ```
  <div className="flex items-center gap-1 leading-none pl-0.5">
    <span className="text-xs font-mono font-bold text-[var(--theme-text)]">#{idx + 1}</span>
    <PageAssignmentBadge ... />
  </div>
  ```
  Copy the `PageAssignmentBadge` props and `onSelectPage` handler exactly from the old handle block. Keep the row error `<span>` after the new line.

## Task 2: Checks

- [x] **Step 3: Run typecheck, build and the guide test.**
  ```
  npx tsc --noEmit && npm run build && npx tsx src/tests/placardGuide.test.ts
  ```

- [x] **Step 4: Preview check.**
  Confirm the handle box shows only the grip. Confirm `#1` and `P1` sit under `EK` and the flight number with no overlap. Open the `P1` dropdown and check it still lists pages. Open the guide at step 10 and confirm the spotlight still covers the rows.
