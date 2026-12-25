# Row Number and Page Badge Relocation — Design

Date: 2026-12-25
Status: Approved (Option A).

## Intent

The drag handle box at the start of each destination row is too small for its content. It holds the grip icon, the row number (`#1`) and the page dropdown (`P1`). The `P1` badge is wider than the box, so it spills over the border and covers the box edge. The row looks untidy.

The row number and page badge move under `EK` and the flight number. The handle box keeps only the grip.

## Goals

- The drag handle box shows only the grip icon. It is a 24×24 square, same colors and border as today.
- `#1` and the `P1` page dropdown sit together on a small line under the `EK` selector and flight number, inside the flight column.
- `#1` and `P1` no longer overlap the handle box or any other field.
- Row number still updates on reorder (`idx + 1`). Page selection and save behavior stay the same.
- Drag-and-drop, inputs, guide hooks and row card styling stay as they are.

## Non-goals

- No change to the destination code, destination name, gate, pax, ETD, arrange buttons or the header bar.
- No change to the Inbound Flight row.
- No change to the page assignment logic or storage.

## Constraints

- Theme tokens only (`var(--theme-*)`, existing classes). No `text-white`, `text-slate-*`, `bg-slate-*`, `bg-black` or `dark:`.
- Column width stays `colFlightWidth` (150px, or 135px custom). `#1` plus `P1` fits in that width.

## Approaches

- **A. Handle shows only the grip; `#1` and `P1` under `EK` (picked).** Matches the user's request. Row number and page badge stay together. The row gets about 22px taller.
- **B. `#1` and `P1` on line 2, far left.** No extra height, but they are not under `EK`. Not picked.

## Design (Option A)

File: `src/components/placard/forms/PlacardGridTableForm.tsx`.

1. **Handle box** (around line 2585): replace the 52px box with a `w-6 h-6` box. Keep `bg-[var(--theme-card-secondary)]`, border, rounded corners, cursor styles and title. Keep only `<GripVertical />` inside.
2. **Small line under the flight row**: inside the flight column (`style={{ width: colFlightWidth }}`), after the `EK` + flight number row, add a `flex items-center gap-1` line with:
   - `<span className="text-xs font-mono font-bold text-[var(--theme-text)]">#{idx + 1}</span>`
   - the same `<PageAssignmentBadge ... />` call (same props and `onSelectPage` handler).
3. **Column header**: no change. It still reads `Drag / #`.

## Calls

- Handle box shrinks to a 24×24 square (the user chose this over full height).
- `#1` and `P1` go on the line below the EK + flight number row, before any row error text.
- The row number keeps `text-xs font-mono font-bold` so it is easy to read.

## Verification

- `npx tsc --noEmit`, `npm run build`, `npx tsx src/tests/placardGuide.test.ts`.
- Preview: handle box shows only the grip; `#1` and `P1` sit under `EK` and the flight number; no overlap; page dropdown opens; Guide step 10 and row cards still work.
