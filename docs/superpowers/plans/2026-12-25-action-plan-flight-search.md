# Action Plan Live Countdown, Search Fix, and Flight Details Dropdown — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Active Action Plan rows show a live arrival countdown on the same row, completed outbound pills are easy to read, search finds `bah`, `ek838`, and `838`, and a flight details dropdown opens under the Action Plan search bar.

**Architecture:** Time is passed into Action Plan enrichment so countdown text updates every 30 s. Search uses shared token matching over all row fields with normalized flight numbers. A pure builder in a new util merges Action Plan rows and live flights into per-flight results; a new presentational component shows them under the search bar.

**Tech Stack:** React 19, TypeScript, Tailwind CSS v4, lucide-react, tsx test assertions.

**Spec:** `docs/superpowers/specs/2026-12-25-action-plan-flight-search-design.md`

## Global Constraints

- Changes stay uncommitted and unpushed.
- Live feed has no pax or cabin data. Show "Not in Action Plan" for live-only flights.
- Do not regress existing filter counts, lifecycle tabs, or historical-date matching tests.
- Work on desktop table, tablet, and phone cards. Pill badges must be readable in light and dark themes.
- Known pre-existing failure in `eccOperationsTests.ts` ("Current-shift live arrival takes precedence…") is out of scope.

## Review Focus

- A flight with no live match must show `No live match`, not an empty pill.
- Multi-word queries such as `ek838 bah` must need every token to match.
- Live-only results must not be clickable into the plan inspector.
- Countdown text must change when the 30 s clock ticks; the row memo must not block it.
- Departure-only searches must not show arrival stats for the wrong role.

---

### Task 1: Enrichment tick, countdown fields, and search matching

**Files:**
- Modify: `src/utils/actionPlanArrivalEnrichment.ts`
- Test: `src/tests/actionPlanArrivalAreaFilter.test.ts`

**Interfaces:**
- `EnrichedActionPlanItem` adds `liveCountdownLabel: string` and `liveCountdownTier: CountdownTier | null`.
- `enrichActionPlanRecords(plans, liveFlights, connectionRecordMap, options?: { feedUnavailable?: boolean; nowMs?: number })`.
- `matchesActionPlanSearchQuery(item: EnrichedActionPlanItem, query: string): boolean` (exported).

- [x] **Step 1: Add failing tests** for `bah` → EK0838 row, `ek838` → EK0838 row, `ek838 bah` → EK0838 row, and countdown label change with `nowMs` (`Arrives in …` then `Arrived … ago`).
- [x] **Step 2: Implement `nowMs`** default `Date.now()`, pass to `getFlightCountdown`, add countdown fields to both return branches.
- [x] **Step 3: Replace the inline search block** with `matchesActionPlanSearchQuery` using space-split tokens, origin, live origin/destination names, and `matchesFlightNumberQuery`.
- [x] **Step 4: Run `npm run test:action-plan-area`.** Expected: PASS.

### Task 2: Row pills and 30 s ticking

**Files:**
- Modify: `src/components/operations/OperationsFollowUpCenter.tsx`

**Interfaces:**
- Consumes `enriched.liveCountdownLabel`, `enriched.liveCountdownTier`, `getLiveCountdownPillClass`, `getLiveCountdownDotClass` from `src/utils/actionPlanFlightSearch.ts`.

- [x] **Step 1:** Pass `nowMs: gstNow.getTime()` to `enrichActionPlanRecords` and add it to the memo deps.
- [x] **Step 2:** In desktop row and phone card, show the countdown label in the inbound pill with tier classes; keep `No live match` when missing.
- [x] **Step 3:** Use solid indigo badge for departed outbound pills (desktop and phone); use theme-readable style for active outbound.
- [x] **Step 4:** Add countdown label and tier to the row memo comparator.

### Task 3: Flight search builder and pill helpers

**Files:**
- Create: `src/utils/actionPlanFlightSearch.ts`

**Interfaces:**
- `ActionPlanFlightSearchResult` (key, flightNumber, direction, origin, destination, liveStatus, countdownLabel, countdownTier, gateDisplay, hasLiveMatch, inActionPlan, connections, connect, rush, misconnect, rushPax, classF, classJ, classW, classY, totalPax, planId).
- `buildActionPlanFlightSearchResults({ enrichedItems, liveFlights, query, nowMs }): ActionPlanFlightSearchResult[]`.
- `getLiveCountdownPillClass(tier)`, `getLiveCountdownDotClass(tier)`.

- [x] **Step 1: Add failing tests** for EK0838 grouped as 5 connections with CONNECT/RUSH/MISCONNECT counts, rush pax, F/J/W/Y totals, total pax, and a live-only flight marked `inActionPlan: false`.
- [x] **Step 2: Implement the builder** with role grouping (origin → ARR, destination → DEP, flight number → its role, other fields → ARR fallback), live window fallback today → yesterday → tomorrow, and sorting (Action Plan results first, ARR before DEP, then flight number).
- [x] **Step 3: Run `npm run test:action-plan-area`.** Expected: PASS.

### Task 4: Dropdown component and wiring

**Files:**
- Create: `src/components/operations/ActionPlanFlightSearchDropdown.tsx`
- Modify: `src/components/operations/OperationsFollowUpCenter.tsx`

- [x] **Step 1:** Render the dropdown under the Action Plan search input when the trimmed query has 2+ characters and there are results.
- [x] **Step 2:** Show top 8 results with a count line; each result shows live pill, route, gate, connection counts, rush pax, F/J/W/Y and total pax or "Not in Action Plan".
- [x] **Step 3:** Keyboard: ArrowUp/ArrowDown/Enter/Escape; outside click closes; clear closes.
- [x] **Step 4:** Clicking a plan result opens the existing inspector; live-only results are not clickable.

### Task 5: Verification

- [x] Run `npx tsc --noEmit`, `npm run build`, `npm run test:action-plan-area`, `npm run test:action-plan-sync`, `npm run test:ti-action-plan`, `npm run test:flight-lookup`.
- [x] Run `npx tsx src/tests/flightDetailsActionPlan.test.ts`.
- [x] In the browser at 1440 px and 390 px: type `bah`, `ek838`, `838`; check dropdown details; check active arrival countdown ticks and completed outbound pill contrast in light and dark themes.
- [x] Revert runtime data files (`src/data/gate-change-monitor.json`, `src/data/gate-change-monitor-archive.jsonl`) if tests change them.
