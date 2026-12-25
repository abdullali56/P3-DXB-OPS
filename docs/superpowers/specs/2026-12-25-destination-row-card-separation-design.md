# Destination Row Card Separation — Design

Date: 2026-12-25
Status: Approved approach (A), waiting for doc approval before code.

## Intent

Operators must tell destination entry rows (#1, #2, …) apart at a glance. Today every row sits in one flat block: only a 1px `border-b` line separates #1 from #2, with no gap and no shadow.

Other parts of the placard already show clear separation. Placard Title, Saved Arrangements and Notes sit in the form body (`flex flex-col gap-2 p-2`) and each uses `.placard-card-container`, which adds the card shadow (`--shadow-lg` in `src/index.css`). Each card floats on the page background with an 8px gap.

The user wants the entry rows to use the same gap and shadow as those cards.

## Goals

- Each flight entry row (#1, #2, …) looks like its own card: rounded corners, border, shadow like Saved Arrangements, and a gap between rows.
- The destination header (amber bar) stays one shared header above the rows.
- The Inbound Flight row becomes its own card too.
- Drag-and-drop, reorder buttons, page badges, inputs and hover behavior keep working the same.
- The Guided tour keeps working: `data-placard-area="destination-table"` stays on the scroll wrapper, `data-placard-area="inbound-row"` stays on the inbound row, and the step-10 spotlight still frames the rows area.

## Non-goals

- No change to flight data, lookup, gate sync, page assignment or saved arrangements.
- No change to Placard Title, Remarks, Saved Arrangements, Notes or the print preview. Printing uses `PlacardPreview`, not this form.
- No change to the Passenger Name Placard form. Its blocks are already cards.

## Constraints

- Theme tokens only: use `var(--theme-*)` classes. Do not add `text-white`, `text-slate-*`, `bg-slate-*`, `bg-black` or `dark:` (`ThemeComplianceScanner` forbids them).
- Narrow windows: keep `min-w-[400px]` so horizontal scroll behavior stays the same.
- Do not touch the guide step table or the switch.

## Approaches

- **A. Row as its own card (picked).** Put the rows in a padded column with `gap-2` on the page background (`var(--theme-bg)`). Each row is a `.placard-card-container` card with `bg-[var(--theme-card)] border border-[var(--theme-border)] rounded-lg shadow-sm`. Same gap and shadow as Placard Title and Saved Arrangements.
- **B. Gap only, no shadow.** Rounded rows with a gap, no shadow. More compact, but weaker separation than the example screenshots the user gave. Not picked.

## Design (Approach A)

File: `src/components/placard/forms/PlacardGridTableForm.tsx`.

1. **Destination section frame** (around line 2496): keep `placard-card-container bg-[var(--theme-card)] border border-[var(--theme-border)] rounded-lg overflow-hidden shadow-sm`. It holds the amber header and the scroll wrapper.
2. **Header**: unchanged.
3. **Rows column**: inside `min-w-[400px] text-left`, after the header, add one wrapper `<div className="flex flex-col gap-2 p-2 bg-[var(--theme-bg)]">` around the `state.flights.map(...)` rows and the Inbound Flight row. It closes right before the `min-w-[400px]` div ends.
4. **Flight row**: replace the flat row classes
   `border-b border-[var(--theme-border)] transition-colors flex flex-col gap-1 px-1 py-1` with a card:
   `placard-card-container border border-[var(--theme-border)] rounded-lg shadow-sm transition-colors flex flex-col gap-1 px-2 py-1.5`
   plus the same state colors: `isBeingDragged ? 'opacity-40 bg-amber-500/20' : 'bg-[var(--theme-card)] hover:bg-[var(--theme-hover)]'`.
   The row stays `key={idx}` and `draggable`, so drag-and-drop is unchanged.
5. **Inbound row**: becomes a card in the same column:
   `placard-card-container rounded-lg border border-[#A8821B] border-t-2 bg-[var(--theme-card-secondary)] px-2 py-1.5 shadow-sm`. Keep `data-placard-area="inbound-row"` and the inner `PlacardAreaTag`.

## Calls (made by the builder, can be corrected)

- Backdrop behind the rows is `var(--theme-bg)` (the page background). A shadow is hard to see on the white card color.
- Padding is `p-2` and gap is `gap-2`, the same 8px as the form body.
- Row corner radius is `rounded-lg`, the same as Placard Title and Saved Arrangements.
- Inbound Flight keeps its amber top accent and `var(--theme-card-secondary)` fill so it still reads as an input strip, not another flight row.

## Verification

- `npx tsc --noEmit`.
- `npm run build`.
- `npx tsx src/tests/placardGuide.test.ts` (area hooks and theme scan still pass).
- Preview check: Classic mode shows #1 and #2 as separate cards with a gap and visible shadow; Guided tour step 10 spotlight still covers the rows area.
