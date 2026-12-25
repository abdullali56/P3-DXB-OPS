# Action Plan live countdown, search fix, and flight details dropdown

Date: 2026-12-25
Status: Proposed (waiting for approval)

## intente the Action Plan rows show a live arrival countdown and a clear departed badge. Make the Action Plan search find flights by origin and by short flight number (`ek838`, `838`). Add a flight details dropdown under the Action Plan search bar so one flight shows its live status, connection counts, cabin counts, and total pax.

Make the Action Plan rows show a live arrival countdown and a clear departed badge.
Make the Action Plan search find flights by origin and by short flight number (`ek838`, `838`).
Add a flight details dropdown under the Action Plan search bar so one flight shows its live status, connection counts, cabin counts, and total pax.

## Goals

1. Active rows show a live arrival countdown in the InboundFlt column. It counts to arrival (`Arrives in 45m`, `Lands now`, `+5m overdue`), then counts up after arrival (`Arrived 30m ago`). The pill stays on the same row.
2. Completed outbound rows show `Departed … ago` in a high-contrast pill in both themes.
3. Search matches origin. Flight queries are normalized, so `ek838`, `EK838`, `838`, and `ek838 bah` all find `EK0838`.
4. A details dropdown opens under the Action Plan search bar. Each result is one flight with:
   - flight number, role (ARR / DEP), origin → destination
   - live status and tier-colored countdown
   - live gate / stand
   - connection count split by status: CONNECT, RUSH, MISCONNECT
   - rush pax count
   - F, J, W, Y totals and total pax (from Action Plan)
5. Keep the current table filters, counts, tabs, and row inspector working.

## Non-goals

- No change to global search on other pages.
- No change to active outbound departure countdown (it stays as the current status text).
- No change to the live flight feed or server API.
- No full redesign of the flight inspector modal.
- No commit or push unless the user asks.

## Constraints

- Live flight records (`DxbRawFlight`) have no cabin or pax fields. F/J/W/Y, total pax, rush pax, and connection status exist only in Action Plan records.
- Row memoization must not hide countdown changes. The row comparator must compare the new countdown fields.
- Desktop table, tablet, and phone card layouts must all stay readable.
- The light and dark themes must both meet contrast on badges.
- Existing historical-date strictness in enrichment and selector tests must not regress.

## Approaches

- **Option A (picked):** reuse the Action Plan search bar. Typing filters the table as today, and shows a flight summary dropdown. The dropdown merges Action Plan matching flights with live feed flights. Live status always comes from the live feed. Pax and connection stats are shown for flights in Action Plan and marked "Not in Action Plan" for live-only flights.
- **Option B (rejected):** Action Plan flights only in the dropdown. Simpler, but a live flight with no plan row shows nothing.
- **Option C (rejected):** global header search on every page. Bigger scope; the request is for the Action Plan page.

## Decisions

- The dropdown is only in the Action Plan control bar. It opens when the trimmed query has at least 2 characters.
- Clicking an Action Plan result opens the existing flight detail inspector for the first matching plan row. A live-only result is not clickable, because there is no plan row to inspect.
- The table continues to filter by the same search text. Rows and dropdown use the same matching rules.
- Countdown updates every 30 seconds from the page clock. No seconds are shown.

## How it works

### 1. Matching (shared by table and dropdown)

Split the query on spaces into tokens. Every token must match at least one field. Matching is case-insensitive.

Fields: inbound flight, outbound flight, origin, destination, destinationName, inbound bay/gate, outbound bay/gate, resolved arrival area, assignee.

Flight number tokens use `matchesFlightNumberQuery` so `ek838` matches `EK0838` and `838` matches `EK0838`. A token that does not look like a flight number also matches flight fields by text, so a code such as `bah` matches origin or destination.

### 2. Live countdown

- `enrichActionPlanRecords` takes an optional `nowMs` (default `Date.now()`). It passes it to `getFlightCountdown`.
- `enrichedActionPlans` memo adds `gstNow` (30 s tick) to its dependencies.
- `EnrichedActionPlanItem` adds `liveCountdownLabel` and `liveCountdownTier`.
- InboundFlt pill text:
  - matched live arrival: the countdown label (`Arrives in 45m`, `Lands now`, `+5m overdue`, `Arrived 30m ago`)
  - no live match: `No live match` as today
- Arrival gate/stand stays after the pill with the `·` separator.
- The row comparator compares `liveCountdownLabel` and `liveCountdownTier`.

### 3. Pill contrast

Use solid badges with strong text contrast in both themes:

- Arrived: emerald solid, white text.
- Imminent or overdue: rose solid, white text.
- Arrives in 60m or less: amber solid, dark text.
- Standard future: sky/neutral solid with strong text.
- Departed (Completed rows): indigo solid, white text, border.

The exact color tokens are checked in the light theme and the dark theme in the browser.

### 4. Dropdown results

Build results from:

- Action Plan rows where the inbound flight matches the query (role ARR), grouped by normalized flight number. Stats are summed over those rows.
- Action Plan rows where the outbound flight matches the query (role DEP), grouped by normalized flight number. Stats are summed over those rows.
- Live feed flights that match the query (flight number, origin, or destination) and are not already shown. These show live info only.

For each result:

- `connections` = number of grouped plan rows.
- `connect`, `rush`, `misconnect` = counts by `statusText`.
- `rushPax` = sum of `rushPax`.
- `F/J/W/Y` = sums of `classF/classJ/classW/classY`.
- `totalPax` = sum of `paxCount`, or F+J+W+Y when `paxCount` is 0.
- Live status and countdown come from the matched live flight for that flight number and role in the current operational window.
- Limit to 8 visible results in a scrollable list. Show a short count line when more match.
- Keyboard: ArrowUp/ArrowDown moves the highlight, Enter opens the highlighted plan result, Escape closes. Roles: `combobox` on the input, `listbox` on the dropdown.

## Files

- `src/utils/actionPlanArrivalEnrichment.ts` — `nowMs`, countdown fields, token search with origin and normalized flight numbers.
- `src/components/operations/OperationsFollowUpCenter.tsx` — pass clock to enrichment, pill styles, dropdown mount in the control bar, row memo fields.
- `src/components/operations/ActionPlanFlightSearchDropdown.tsx` (new) — results list and stat rows.
- `src/tests/actionPlanArrivalAreaFilter.test.ts` — add search matcher tests (origin, `ek838`, `ek838 bah`).
- New test file for countdown ticking and dropdown aggregation, if the existing test files get too large.

## Verification

- `npx tsc --noEmit` and `npm run build`.
- Enrichment/search tests: `bah` finds EK0838 rows, `ek838` and `838` find EK0838, countdown label changes with `nowMs` from `Arrives in …` to `Arrived … ago`.
- Dropdown aggregation for EK0838: 5 connections, status split, rush pax, F/J/W/Y sums, total pax.
- Browser check at 1440 px and 390 px: dropdown opens for `bah`, `ek838`, `838`; active row countdown ticks; completed outbound pill contrast is clear in light and dark themes.
- Known pre-existing failure in `eccOperationsTests.ts` ("Current-shift live arrival takes precedence…") is out of scope.

## Calls made for the builder

- Dropdown is Action Plan only.
- Click opens the inspector for plan results; live-only results are not clickable.
- Results are grouped per flight number and role, not per connection row.
- Query needs 2 or more characters to open the dropdown.
