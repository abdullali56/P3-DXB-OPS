/**
 * DXB OPS — Strict TODAY-Only Shift Filtering & Global Flight Search Regression Suite
 * Uses controlled isolated synthetic records only (never mutates production datasets).
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  deduplicateFlights,
  filterByAirline,
  filterByShift,
  filterByTerminal,
  filterCompletedFlights,
  filterFlightsToTodayInDxb,
  getCurrentDxbShift,
  getDxbTodayWindow,
  getFlightAssignedShift,
  getFlightOutOfViewReasons,
  getLastShiftDiagnostics,
  getLastTerminalDiagnostics,
  getShiftWindow,
  parseDxbDateStringToTimestamp,
  parseDxbFlightDateTime,
  searchFlights,
} from '../utils/flightUtils';
import { DxbRawFlight } from '../types/flight';

function makeFlight(overrides: Partial<DxbRawFlight> & Record<string, any>): DxbRawFlight {
  return {
    aodbUniqueField: `SYN-${Math.random().toString(36).slice(2, 10)}`,
    flightNumber: 'EK 100',
    airlineCode_iata: 'EK',
    airlineCode_icao: 'UAE',
    airlineName: 'Emirates',
    arrivalDepartureFlag: 'A',
    aviation: 'arrival',
    aircraftTerminal: '3',
    origin_iata: 'LHR',
    originName: 'London Heathrow',
    destination_iata: 'DXB',
    destinationName: 'Dubai',
    flightStatus: 'Estimated',
    ...overrides,
  };
}

let passed = 0;
let failed = 0;

function check(condition: boolean, label: string, detail?: string) {
  if (condition) {
    passed++;
    console.log(`  ✓ [PASS] ${label}`);
  } else {
    failed++;
    console.error(`  ✗ [FAIL] ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

console.log('=== DXB OPS TODAY-ONLY SHIFT & GLOBAL SEARCH REGRESSION SUITE ===\n');

// ---------------------------------------------------------------------------
// 1. Operational Shift Schedule Detection (getShiftWindow unchanged)
// ---------------------------------------------------------------------------
console.log('[1] Shift Schedule Detection & Unchanged Operational Windows');
{
  const cases: Array<{ iso: string; expectedShift: 'MORNING' | 'NIGHT'; expectedStart: string; expectedEnd: string }> = [
    { iso: '2026-12-21T00:00:00+04:00', expectedShift: 'NIGHT', expectedStart: '2026-12-20T17:00:00+04:00', expectedEnd: '2026-12-21T05:00:00+04:00' },
    { iso: '2026-12-21T04:59:59+04:00', expectedShift: 'NIGHT', expectedStart: '2026-12-20T17:00:00+04:00', expectedEnd: '2026-12-21T05:00:00+04:00' },
    { iso: '2026-12-21T05:00:00+04:00', expectedShift: 'MORNING', expectedStart: '2026-12-21T05:00:00+04:00', expectedEnd: '2026-12-21T17:00:00+04:00' },
    { iso: '2026-12-21T16:59:59+04:00', expectedShift: 'MORNING', expectedStart: '2026-12-21T05:00:00+04:00', expectedEnd: '2026-12-21T17:00:00+04:00' },
    { iso: '2026-12-21T17:00:00+04:00', expectedShift: 'NIGHT', expectedStart: '2026-12-21T17:00:00+04:00', expectedEnd: '2026-12-22T05:00:00+04:00' },
    { iso: '2026-12-21T23:59:59+04:00', expectedShift: 'NIGHT', expectedStart: '2026-12-21T17:00:00+04:00', expectedEnd: '2026-12-22T05:00:00+04:00' },
  ];

  for (const c of cases) {
    const d = new Date(c.iso);
    const shift = getCurrentDxbShift(d);
    const win = getShiftWindow('CURRENT', d);
    check(
      shift === c.expectedShift && win.startIso === c.expectedStart && win.endIso === c.expectedEnd,
      `${c.iso} -> ${c.expectedShift} [${c.expectedStart} .. ${c.expectedEnd})`,
      `got ${shift} [${win.startIso} .. ${win.endIso})`
    );
  }
}

// ---------------------------------------------------------------------------
// 2. Timezone Parsing, Calendar Rollover & Invalid Dates
// ---------------------------------------------------------------------------
console.log('\n[2] Timezone Offset & Calendar Validation');
{
  const fisZ = parseDxbDateStringToTimestamp('2026-12-21T07:05:00Z');
  const gstExplicit = parseDxbDateStringToTimestamp('2026-12-21T07:05:00+04:00');
  const utcExplicit = parseDxbDateStringToTimestamp('2026-12-21T03:05:00+00:00');
  const istExplicit = parseDxbDateStringToTimestamp('2026-12-21T08:35:00+05:30');

  check(fisZ === gstExplicit, 'FIS literal Z matches explicit +04:00 wall-clock');
  check(utcExplicit === gstExplicit, 'Explicit +00:00 offset converts accurately to GST (+4h)');
  check(istExplicit === gstExplicit, 'Explicit +05:30 offset converts accurately to GST (-1h30m)');
  check(parseDxbFlightDateTime('2026-12-21T03:05:00+00:00')?.getTime() === gstExplicit, 'parseDxbFlightDateTime converts explicit +00:00');
  check(parseDxbFlightDateTime('2026-12-21T07:05:00Z')?.getTime() === gstExplicit, 'parseDxbFlightDateTime preserves FIS literal Z');
  check(parseDxbDateStringToTimestamp('2026-02-31T10:00:00+04:00') === null, 'Rejects invalid calendar date 2026-02-31');
  check(parseDxbDateStringToTimestamp('31 Apr 10:00') === null, 'Rejects invalid text date 31 Apr');
  check(parseDxbFlightDateTime('2026-02-30T12:00:00Z') === null, 'parseDxbFlightDateTime rejects 2026-02-30');
  check(parseDxbDateStringToTimestamp('05:05') === null, 'Rejects time-only string');
  check(parseDxbDateStringToTimestamp('INVALID') === null, 'Rejects non-date string');
}

// ---------------------------------------------------------------------------
// 3. Strict TODAY-Only Calendar Boundaries (No Yesterday, No Tomorrow, No 24h Rolling)
// ---------------------------------------------------------------------------
console.log('\n[3] Strict Dubai TODAY-Only Window (21 Dec 2026)');
{
  const todayWin = getDxbTodayWindow(Date.parse('2026-12-21T10:00:00+04:00'));
  check(
    todayWin.dateKey === '2026-12-21' &&
      todayWin.startIso === '2026-12-21T00:00:00+04:00' &&
      todayWin.endIso === '2026-12-22T00:00:00+04:00',
    'getDxbTodayWindow anchors strictly to [2026-12-21T00:00:00+04:00 .. 2026-12-22T00:00:00+04:00)'
  );

  const yest2359 = makeFlight({ aodbUniqueField: 'Y-2359', flightNumber: 'EK 500', scheduledOnblockTime: '2026-12-20T23:59:59+04:00' });
  const yest1800 = makeFlight({ aodbUniqueField: 'Y-1800', flightNumber: 'EK 500', scheduledOnblockTime: '2026-12-20T18:00:00+04:00' }); // < 24h ago from 10:00!
  const today0000 = makeFlight({ aodbUniqueField: 'T-0000', flightNumber: 'EK 500', scheduledOnblockTime: '2026-12-21T00:00:00+04:00' });
  const today0459 = makeFlight({ aodbUniqueField: 'T-0459', flightNumber: 'EK 500', scheduledOnblockTime: '2026-12-21T04:59:59+04:00' });
  const today0500 = makeFlight({ aodbUniqueField: 'T-0500', flightNumber: 'EK 500', scheduledOnblockTime: '2026-12-21T05:00:00+04:00' });
  const today1659 = makeFlight({ aodbUniqueField: 'T-1659', flightNumber: 'EK 500', scheduledOnblockTime: '2026-12-21T16:59:59+04:00' });
  const today1700 = makeFlight({ aodbUniqueField: 'T-1700', flightNumber: 'EK 500', scheduledOnblockTime: '2026-12-21T17:00:00+04:00' });
  const today2359 = makeFlight({ aodbUniqueField: 'T-2359', flightNumber: 'EK 500', scheduledOnblockTime: '2026-12-21T23:59:59+04:00' });
  const tmr0000 = makeFlight({ aodbUniqueField: 'TM-0000', flightNumber: 'EK 500', scheduledOnblockTime: '2026-12-22T00:00:00+04:00' }); // < 24h ahead from 10:00!
  const tmr0200 = makeFlight({ aodbUniqueField: 'TM-0200', flightNumber: 'EK 500', scheduledOnblockTime: '2026-12-22T02:00:00+04:00' }); // < 24h ahead from 10:00!
  const tmr0800 = makeFlight({ aodbUniqueField: 'TM-0800', flightNumber: 'EK 500', scheduledOnblockTime: '2026-12-22T08:00:00+04:00' }); // < 24h ahead from 10:00!
  const utcBoundaryIn = makeFlight({ aodbUniqueField: 'UTC-IN', flightNumber: 'EK 500', scheduledOnblockTime: '2026-12-20T20:00:00+00:00' }); // == 21 Dec 00:00 GST
  const utcBoundaryOut = makeFlight({ aodbUniqueField: 'UTC-OUT', flightNumber: 'EK 500', scheduledOnblockTime: '2026-12-21T20:00:00+00:00' }); // == 22 Dec 00:00 GST
  const fisZToday = makeFlight({ aodbUniqueField: 'FIS-IN', flightNumber: 'EK 500', scheduledOnblockTime: '2026-12-21T23:59:00Z' });
  const fisZTmr = makeFlight({ aodbUniqueField: 'FIS-TMR', flightNumber: 'EK 500', scheduledOnblockTime: '2026-12-22T00:00:00Z' });
  const invalidFlt = makeFlight({ aodbUniqueField: 'INV', flightNumber: 'EK 500', scheduledOnblockTime: '2026-02-31T10:00:00+04:00' });

  const pool = [
    yest2359, yest1800,
    today0000, today0459, today0500, today1659, today1700, today2359,
    tmr0000, tmr0200, tmr0800,
    utcBoundaryIn, utcBoundaryOut, fisZToday, fisZTmr, invalidFlt,
  ];

  // Test TODAY-only dataset gate at 10:00 GST on 21 Dec 2026
  const at1000Ms = Date.parse('2026-12-21T10:00:00+04:00');
  const todayIds = filterFlightsToTodayInDxb(pool, at1000Ms).map((f) => f.aodbUniqueField);
  check(
    todayIds.includes('T-0000') &&
      todayIds.includes('T-0459') &&
      todayIds.includes('T-0500') &&
      todayIds.includes('T-1659') &&
      todayIds.includes('T-1700') &&
      todayIds.includes('T-2359') &&
      todayIds.includes('UTC-IN') &&
      todayIds.includes('FIS-IN') &&
      !todayIds.includes('Y-2359') &&
      !todayIds.includes('Y-1800') &&
      !todayIds.includes('TM-0000') &&
      !todayIds.includes('TM-0200') &&
      !todayIds.includes('TM-0800') &&
      !todayIds.includes('UTC-OUT') &&
      !todayIds.includes('FIS-TMR') &&
      !todayIds.includes('INV'),
    'filterFlightsToTodayInDxb strictly keeps [21 Dec 00:00 .. 22 Dec 00:00) GST and excludes prev/next 24h & invalid dates',
    JSON.stringify(todayIds)
  );

  // Night shift post-midnight (02:00 GST on 21 Dec): ONLY 21 Dec [00:00, 05:00)
  const at0200 = filterByShift(pool, 'CURRENT', Date.parse('2026-12-21T02:00:00+04:00')).map((f) => f.aodbUniqueField);
  check(
    at0200.includes('T-0000') &&
      at0200.includes('T-0459') &&
      at0200.includes('UTC-IN') &&
      !at0200.includes('Y-1800') &&
      !at0200.includes('Y-2359') &&
      !at0200.includes('T-0500'),
    'At 02:00 GST (Night), live feed shows ONLY today 00:00–04:59 (excludes yesterday 18:00 & 23:59)',
    JSON.stringify(at0200)
  );

  // Morning shift exact boundaries (05:00, 16:59, 17:00)
  const at0500 = filterByShift(pool, 'CURRENT', Date.parse('2026-12-21T05:00:00+04:00')).map((f) => f.aodbUniqueField);
  const at1659 = filterByShift(pool, 'CURRENT', Date.parse('2026-12-21T16:59:59+04:00')).map((f) => f.aodbUniqueField);
  check(
    at0500.includes('T-0500') && at0500.includes('T-1659') && !at0500.includes('T-0459') && !at0500.includes('T-1700'),
    'At 05:00 GST auto-switches to Morning Shift [05:00, 17:00)'
  );
  check(
    at1659.includes('T-0500') && at1659.includes('T-1659') && !at1659.includes('T-1700'),
    'At 16:59:59 GST remains Morning Shift [05:00, 17:00)'
  );

  // Night shift evening (17:00, 19:00, 23:59): ONLY 21 Dec [17:00, 24:00)
  const at1700 = filterByShift(pool, 'CURRENT', Date.parse('2026-12-21T17:00:00+04:00')).map((f) => f.aodbUniqueField);
  const at2359 = filterByShift(pool, 'CURRENT', Date.parse('2026-12-21T23:59:59+04:00')).map((f) => f.aodbUniqueField);
  check(
    at1700.includes('T-1700') &&
      at1700.includes('T-2359') &&
      at1700.includes('FIS-IN') &&
      at1700.includes('TM-0000') &&
      at1700.includes('TM-0200') &&
      at1700.includes('UTC-OUT') &&
      at1700.includes('FIS-TMR') &&
      !at1700.includes('T-1659'),
    'At 17:00 GST auto-switches to Night Shift [17:00 today, 05:00 tomorrow) (includes early morning)',
    JSON.stringify(at1700)
  );
  check(
    at2359.includes('T-1700') && at2359.includes('T-2359') && at2359.includes('TM-0000') && at2359.includes('TM-0200'),
    'At 23:59:59 GST Night Shift includes tomorrow early morning'
  );

  // Midnight rollover (23:59:59 -> 00:00:00 on 22 Dec 2026)
  const atNewMidnightMs = Date.parse('2026-12-22T00:00:00+04:00');
  const newDaySearch = searchFlights(pool, 'EK500', atNewMidnightMs, { ignoreMaxWindow: true, todayOnly: true }).map((f) => f.aodbUniqueField);
  check(
    newDaySearch.includes('TM-0000') &&
      newDaySearch.includes('TM-0200') &&
      newDaySearch.includes('TM-0800') &&
      newDaySearch.includes('UTC-OUT') &&
      newDaySearch.includes('FIS-TMR') &&
      !newDaySearch.includes('T-2359') &&
      !newDaySearch.includes('T-1700') &&
      !newDaySearch.includes('Y-2359'),
    'At midnight GST (22 Dec 00:00:00), Global Search immediately drops 21 Dec records and switches to 22 Dec only',
    JSON.stringify(newDaySearch)
  );

  // ALL shift still enforces TODAY-only
  const allShiftToday = filterByShift(pool, 'ALL', at1000Ms).map((f) => f.aodbUniqueField);
  check(
    allShiftToday.includes('T-0000') && allShiftToday.includes('T-2359') && !allShiftToday.includes('Y-2359') && !allShiftToday.includes('TM-0000'),
    'ALL Shifts strictly enforces TODAY-only calendar day'
  );
}

// ---------------------------------------------------------------------------
// 4. Global Flight Search: TODAY-Only + Filter Bypass + Identity + Duplicates + Live Gate Update
// ---------------------------------------------------------------------------
console.log('\n[4] Global Flight Search Scenarios & Live Updates');
{
  const nowMs = Date.parse('2026-12-21T10:00:00+04:00'); // Morning Shift active on 21 Dec

  const ek500NightToday = makeFlight({
    aodbUniqueField: 'EK500-TODAY-NIGHT',
    flightNumber: 'EK 500',
    airlineCode_iata: 'EK',
    arrivalDepartureFlag: 'D',
    aviation: 'departure',
    aircraftTerminal: '3',
    gateNumber: 'B15',
    aircraftParkingPosition: 'B15',
    scheduledoffblockTime: '2026-12-21T19:30:00+04:00',
    destination_iata: 'COK',
    destinationName: 'Kochi',
    flightStatus: 'Scheduled',
  });
  const ek500NightTodayDup = { ...ek500NightToday }; // Exact duplicate record
  const ek500Yesterday = makeFlight({
    aodbUniqueField: 'EK500-YEST',
    flightNumber: 'EK 500',
    airlineCode_iata: 'EK',
    arrivalDepartureFlag: 'D',
    aviation: 'departure',
    aircraftTerminal: '3',
    scheduledoffblockTime: '2026-12-20T19:30:00+04:00',
    flightStatus: 'Departed',
    actualOffBlockTime: '2026-12-20T19:28:00+04:00',
  });
  const ek500Tomorrow = makeFlight({
    aodbUniqueField: 'EK500-TMR',
    flightNumber: 'EK 500',
    airlineCode_iata: 'EK',
    arrivalDepartureFlag: 'D',
    aviation: 'departure',
    aircraftTerminal: '3',
    scheduledoffblockTime: '2026-12-22T02:30:00+04:00', // < 24h away!
    flightStatus: 'Scheduled',
  });
  const ek338Night = makeFlight({
    aodbUniqueField: 'EK338-TODAY-NIGHT',
    flightNumber: 'EK 0338',
    airlineCode_iata: 'EK',
    arrivalDepartureFlag: 'A',
    aviation: 'arrival',
    aircraftTerminal: '3',
    aircraftParkingPosition: 'C06',
    scheduledOnblockTime: '2026-12-21T23:30:00+04:00', // > 720m away, still TODAY
  });
  const fz338Today = makeFlight({
    aodbUniqueField: 'FZ338-TODAY-T2',
    flightNumber: 'FZ 338',
    airlineCode_iata: 'FZ',
    airlineName: 'flydubai',
    arrivalDepartureFlag: 'D',
    aviation: 'departure',
    aircraftTerminal: '2',
    gateNumber: 'F10',
    scheduledoffblockTime: '2026-12-21T11:30:00+04:00',
    destination_iata: 'MCT',
  });
  const ba107Today = makeFlight({
    aodbUniqueField: 'BA107-TODAY-T1',
    flightNumber: 'BA 107',
    airlineCode_iata: 'BA',
    airlineName: 'British Airways',
    arrivalDepartureFlag: 'A',
    aviation: 'arrival',
    aircraftTerminal: '1',
    gateNumber: 'D08',
    scheduledOnblockTime: '2026-12-21T07:00:00+04:00',
    flightStatus: 'Arrived',
    actualOnBlockTime: '2026-12-21T06:55:00+04:00',
  });
  const depConcourseB = makeFlight({
    aodbUniqueField: 'EK512-CONCB',
    flightNumber: 'EK 512',
    airlineCode_iata: 'EK',
    arrivalDepartureFlag: 'D',
    aviation: 'departure',
    aircraftTerminal: '3',
    gateNumber: 'B14',
    aircraftParkingPosition: 'F10',
    scheduledoffblockTime: '2026-12-21T13:00:00+04:00',
    jointFlightNumber: 'QF 8512',
  });

  const rawPool = [ek500NightToday, ek500NightTodayDup, ek500Yesterday, ek500Tomorrow, ek338Night, fz338Today, ba107Today, depConcourseB];
  const dedupedToday = filterFlightsToTodayInDxb(deduplicateFlights(rawPool), nowMs);

  // Duplicate prevention
  check(
    dedupedToday.filter((f) => f.aodbUniqueField === 'EK500-TODAY-NIGHT').length === 1,
    'deduplicateFlights removes duplicate EK500 records'
  );

  // Example 1, 2, 3: EK500 finds ONLY today's Night flight (excludes yesterday & tomorrow)
  const resEk500 = searchFlights(dedupedToday, 'EK500', nowMs, { ignoreMaxWindow: true, todayOnly: true });
  check(
    resEk500.length === 1 && resEk500[0].aodbUniqueField === 'EK500-TODAY-NIGHT',
    'EK500 finds TODAY Night flight only, excluding yesterday (20 Dec) and tomorrow (22 Dec)'
  );

  // Morning Live Feed hides EK500 Night flight
  const normalMorning = filterByShift(filterByTerminal(filterByAirline(dedupedToday, 'EK_FZ'), '3'), 'CURRENT', nowMs);
  check(!normalMorning.some((f) => f.aodbUniqueField === 'EK500-TODAY-NIGHT'), 'EK500 remains hidden from Morning Live Feed');

  // Direct searchFlights with todayOnly=true rejects yesterday & tomorrow even without pre-filter
  check(
    searchFlights([ek500Yesterday, ek500Tomorrow], 'EK500', nowMs, { ignoreMaxWindow: true, todayOnly: true }).length === 0,
    'Yesterday and tomorrow EK500 return Flight Not Found (0 matches)'
  );

  // Legacy default searchFlights preserves 720m cap (Rule R-121 / VER-008)
  check(searchFlights([ek338Night], 'EK338', nowMs).length === 0, 'Default searchFlights preserves 720m cap (Rule R-121 / VER-008)');

  // Canonical airline identity isolation: EK338 != FZ338
  const ek338Res = searchFlights(dedupedToday, 'EK338', nowMs, { ignoreMaxWindow: true, todayOnly: true }).map((f) => f.aodbUniqueField);
  const fz338Res = searchFlights(dedupedToday, 'FZ338', nowMs, { ignoreMaxWindow: true, todayOnly: true }).map((f) => f.aodbUniqueField);
  check(ek338Res.length === 1 && ek338Res[0] === 'EK338-TODAY-NIGHT', 'EK338 matches EK 0338 and excludes FZ 338');
  check(fz338Res.length === 1 && fz338Res[0] === 'FZ338-TODAY-T2', 'FZ338 finds today T2 flight and excludes EK 0338');

  // Completed flight from another airline/terminal found via Global Search
  const baRes = searchFlights(dedupedToday, 'BA107', nowMs, { ignoreMaxWindow: true, todayOnly: true });
  check(baRes.length === 1 && baRes[0].flightStatus === 'Arrived', 'Global Search finds completed flight from another airline/terminal today');

  // Out-of-view reasons & explicit isOutsideCurrentShift flag without mutating diagnostics
  filterByShift(dedupedToday, 'CURRENT', nowMs);
  filterByTerminal(dedupedToday, '3');
  const diagShiftBefore = getLastShiftDiagnostics();
  const diagTermBefore = getLastTerminalDiagnostics();

  const ek500Reasons = getFlightOutOfViewReasons(ek500NightToday, {
    airlineFilter: 'EK_FZ',
    terminalFilter: '3',
    shiftFilter: 'CURRENT',
    hideCompleted: true,
    dxbNowMs: nowMs,
  });
  check(
    ek500Reasons.isOutsideCurrentShift && ek500Reasons.isOutsideView && ek500Reasons.reasons.includes('Night Shift'),
    'EK500 (19:30 today) flagged with isOutsideCurrentShift=true during Morning Shift'
  );

  const baReasons = getFlightOutOfViewReasons(ba107Today, {
    airlineFilter: 'EK_FZ',
    terminalFilter: '3',
    shiftFilter: 'CURRENT',
    hideCompleted: true,
    dxbNowMs: nowMs,
  });
  check(
    !baReasons.isOutsideCurrentShift &&
      baReasons.reasons.some((r) => r.startsWith('Airline: BA')) &&
      baReasons.reasons.some((r) => r.includes('Terminal: T1')) &&
      baReasons.reasons.some((r) => r.includes('Hidden: Completed Arrival')),
    'BA107 (07:00 today) flags Airline, Terminal, and Completed reasons without false shift flag',
    JSON.stringify(baReasons)
  );

  check(
    getLastShiftDiagnostics() === diagShiftBefore && getLastTerminalDiagnostics() === diagTermBefore,
    'getFlightOutOfViewReasons does NOT mutate diagnostics'
  );

  // WebSocket live gate update B15 -> B24 updates existing search result immediately
  const updatedPool = dedupedToday.map((f) =>
    f.aodbUniqueField === 'EK500-TODAY-NIGHT' ? { ...f, gateNumber: 'B24' } : f
  );
  const afterWs = searchFlights(updatedPool, 'EK500', nowMs, { ignoreMaxWindow: true, todayOnly: true });
  check(afterWs[0]?.gateNumber === 'B24', 'WebSocket live update changes EK500 gate B15 -> B24 in active search results');

  // Unavailable flight returns 0 matches
  check(searchFlights(dedupedToday, 'ZZ9999', nowMs, { ignoreMaxWindow: true, todayOnly: true }).length === 0, 'Unavailable flight returns Flight Not Found');

  // Clearing search restores exact original filtered view
  const normalFiltered = filterCompletedFlights(normalMorning, true, 10, nowMs);
  const restored = searchFlights(normalFiltered, '', nowMs, { ignoreMaxWindow: true, todayOnly: true });
  check(
    restored.length === normalFiltered.length && restored.every((f, i) => f.aodbUniqueField === normalFiltered[i].aodbUniqueField),
    'Clearing search restores original filtered view unchanged'
  );

  // Assigned shift operational date check
  const assigned = getFlightAssignedShift(ek500NightToday, nowMs);
  check(assigned.operationalDate === '21 Dec' && assigned.shift === 'NIGHT', 'Assigned shift reports 21 Dec · NIGHT');
}

// ---------------------------------------------------------------------------
// 5. Source-Level Architectural Guards
// ---------------------------------------------------------------------------
console.log('\n[5] Component Integration Guards');
{
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  const arrSrc = fs.readFileSync(path.resolve('src/components/ArrivalsPanel.tsx'), 'utf8');
  const depSrc = fs.readFileSync(path.resolve('src/components/DeparturesPanel.tsx'), 'utf8');

  check(appSrc.includes('nextMidnightMs = getDxbTodayWindow(now).endMs'), 'App.tsx schedules exact midnight GST rollover wake-up');
  check(appSrc.includes('filterFlightsToTodayInDxb(deduplicateFlights(allFlights), dxbNowMs)'), 'App.tsx deduplicates and gates all flights strictly to TODAY');
  check(appSrc.includes('todayOnly: false'), 'App.tsx uses operational search window for Global Search (todayOnly: false)');
  check(arrSrc.includes('OUTSIDE CURRENT SHIFT'), 'ArrivalsPanel displays explicit OUTSIDE CURRENT SHIFT indicator');
  check(depSrc.includes('OUTSIDE CURRENT SHIFT'), 'DeparturesPanel displays explicit OUTSIDE CURRENT SHIFT indicator');
}

console.log(`\n=======================================================`);
console.log(`TOTAL: ${passed + failed} | PASSED: ${passed} | FAILED: ${failed}`);
console.log(`=======================================================`);
process.exit(failed > 0 ? 1 : 0);
