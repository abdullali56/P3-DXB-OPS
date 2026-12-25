/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { DxbRawFlight } from '../types/flight';
import { matchesFlightNumberQuery, normalizeFlightNumber } from '../services/eccOperationsService';
import { type CountdownTier, getFlightCountdown } from './flightUtils';
import {
  resolveActionPlanLegDate,
  resolveSelectedFlightOperationalDate,
} from './flightActionPlanSelector';
import {
  type EnrichedActionPlanItem,
  matchesActionPlanSearchQuery,
} from './actionPlanArrivalEnrichment';

export type FlightSearchDirection = 'ARR' | 'DEP';

export interface ActionPlanFlightSearchResult {
  key: string;
  flightNumber: string;
  direction: FlightSearchDirection;
  origin: string;
  destination: string;
  liveStatus: string;
  countdownLabel: string;
  countdownTier: CountdownTier | null;
  gateDisplay: string;
  hasLiveMatch: boolean;
  inActionPlan: boolean;
  connections: number;
  connect: number;
  rush: number;
  misconnect: number;
  rushPax: number;
  classF: number;
  classJ: number;
  classW: number;
  classY: number;
  totalPax: number;
  planId: string | null;
  planDateIso: string | null;
  matchedLiveDateIso: string | null;
  isStaleDate: boolean;
}

export interface BuildActionPlanFlightSearchArgs {
  enrichedItems: EnrichedActionPlanItem[];
  liveFlights: DxbRawFlight[];
  query: string;
  nowMs?: number;
}

function cleanToken(value?: string | null): string {
  return (value || '').trim().toUpperCase();
}

function cleanGate(value?: string | null): string {
  const token = cleanToken(value);
  if (!token || token === 'UNASSIGNED' || token === '-' || token === '—') return '';
  return token;
}

function isArrivalFlight(flight: DxbRawFlight): boolean {
  return flight.arrivalDepartureFlag === 'A' || flight.aviation === 'arrival';
}

function getDxbDateString(nowMs: number): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dubai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(nowMs));
}

function addDaysToIsoDate(isoDate: string, deltaDays: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + deltaDays)).toISOString().slice(0, 10);
}

/**
 * Picks live flights for the current operational day: today first, then yesterday, then tomorrow.
 */
function selectLiveWindow(flights: DxbRawFlight[], nowMs: number): DxbRawFlight[] {
  if (flights.length === 0) return [];
  const today = getDxbDateString(nowMs);
  const yesterday = addDaysToIsoDate(today, -1);
  const tomorrow = addDaysToIsoDate(today, 1);
  const byDate = new Map<string, DxbRawFlight[]>();
  for (const flight of flights) {
    const dateKey = resolveSelectedFlightOperationalDate(flight).isoDate;
    const list = byDate.get(dateKey);
    if (list) {
      list.push(flight);
    } else {
      byDate.set(dateKey, [flight]);
    }
  }
  const todayList = byDate.get(today);
  if (todayList && todayList.length > 0) return todayList;
  const pastDates = Array.from(byDate.keys())
    .filter((key) => key >= yesterday && key < today)
    .sort()
    .reverse();
  if (pastDates.length > 0) return byDate.get(pastDates[0]) || [];
  const futureDates = Array.from(byDate.keys())
    .filter((key) => key > today && key <= tomorrow)
    .sort();
  if (futureDates.length > 0) return byDate.get(futureDates[0]) || [];
  return [];
}

function pickBestLiveFlight(candidates: DxbRawFlight[]): DxbRawFlight | null {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];
  return (
    candidates.find((flight) =>
      Boolean(cleanGate(flight.gateNumber) || cleanGate(flight.aircraftParkingPosition))
    ) || candidates[0]
  );
}

function formatLiveGate(flight: DxbRawFlight): string {
  const stand = cleanGate(flight.aircraftParkingPosition);
  const gate = cleanGate(flight.gateNumber);
  if (stand && gate && stand !== gate) return `${stand}/${gate}`;
  return stand || gate || '—';
}

function describeLiveFlight(flight: DxbRawFlight, nowMs: number) {
  const completed = Boolean(
    flight.actualLandingTime ||
      flight.actualOnBlockTime ||
      flight.actualOffBlockTime ||
      flight.actualTakeOffTime
  );
  const status =
    cleanToken(flight.flightStatus) ||
    (completed
      ? isArrivalFlight(flight)
        ? 'ARRIVED'
        : 'DEPARTED'
      : 'SCHEDULED');
  const countdown = getFlightCountdown(flight, nowMs);
  const countdownLabel =
    countdown.rawLabel && countdown.rawLabel !== '—' ? countdown.rawLabel : '';
  return {
    liveStatus: status,
    countdownLabel,
    countdownTier: countdownLabel ? countdown.tier : null,
    gateDisplay: formatLiveGate(flight),
  };
}

interface FlightGroup {
  key: string;
  direction: FlightSearchDirection;
  flightNumber: string;
  rows: EnrichedActionPlanItem[];
}

function flightTokenHit(rawFlight: string | undefined, token: string): boolean {
  if (!rawFlight) return false;
  return (
    matchesFlightNumberQuery(rawFlight, token) ||
    cleanToken(rawFlight).includes(token)
  );
}

/**
 * Builds per-flight search results for the Action Plan search dropdown.
 * Every query token must match the plan row. Action Plan results are grouped by
 * flight number and role (ARR / DEP). Live-only flights fill the remaining rows.
 */
export function buildActionPlanFlightSearchResults({
  enrichedItems,
  liveFlights,
  query,
  nowMs = Date.now(),
}: BuildActionPlanFlightSearchArgs): ActionPlanFlightSearchResult[] {
  const tokens = query.trim().toUpperCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];

  const liveGroups = new Map<string, DxbRawFlight[]>();
  for (const flight of liveFlights || []) {
    if (!flight) continue;
    const norm = normalizeFlightNumber(flight.flightNumber);
    if (!norm) continue;
    const direction: FlightSearchDirection = isArrivalFlight(flight) ? 'ARR' : 'DEP';
    const key = `${direction}|${norm}`;
    const list = liveGroups.get(key);
    if (list) {
      list.push(flight);
    } else {
      liveGroups.set(key, [flight]);
    }
  }

  const resolveLiveForKey = (key: string): DxbRawFlight | null => {
    const list = liveGroups.get(key);
    if (!list || list.length === 0) return null;
    return pickBestLiveFlight(selectLiveWindow(list, nowMs));
  };

  const groups = new Map<string, FlightGroup>();

  const addRow = (
    direction: FlightSearchDirection,
    rawFlight: string | undefined,
    item: EnrichedActionPlanItem
  ) => {
    const norm = normalizeFlightNumber(rawFlight);
    if (!norm) return;
    const key = `${direction}|${norm}`;
    const existing = groups.get(key);
    if (existing) {
      existing.rows.push(item);
    } else {
      groups.set(key, {
        key,
        direction,
        flightNumber: norm,
        rows: [item],
      });
    }
  };

  for (const item of enrichedItems || []) {
    if (!matchesActionPlanSearchQuery(item, query)) continue;
    const { plan } = item;
    const inboundHit = tokens.some((token) => flightTokenHit(plan.inboundFlight, token));
    const outboundHit = tokens.some((token) => flightTokenHit(plan.outboundFlight, token));
    const originHit = tokens.some((token) => cleanToken(plan.origin).includes(token));
    const destinationHit = tokens.some(
      (token) =>
        cleanToken(plan.destination).includes(token) ||
        cleanToken(plan.destinationName).includes(token)
    );

    const includeInbound =
      inboundHit ||
      (!outboundHit && originHit) ||
      (!inboundHit && !outboundHit && !originHit && !destinationHit);
    const includeOutbound = outboundHit || (!inboundHit && destinationHit);

    if (includeInbound) addRow('ARR', plan.inboundFlight, item);
    if (includeOutbound) addRow('DEP', plan.outboundFlight, item);
  }

  const results: ActionPlanFlightSearchResult[] = [];

  for (const group of groups.values()) {
    let connections = 0;
    let connect = 0;
    let rush = 0;
    let misconnect = 0;
    let rushPax = 0;
    let classF = 0;
    let classJ = 0;
    let classW = 0;
    let classY = 0;
    let totalPax = 0;

    for (const item of group.rows) {
      const plan = item.plan;
      connections++;
      const status = cleanToken(plan.statusText) || 'CONNECT';
      if (status === 'RUSH') {
        rush++;
      } else if (status.includes('MISCONNECT')) {
        misconnect++;
      } else if (status === 'CONNECT') {
        connect++;
      }
      rushPax += plan.rushPax || 0;
      classF += plan.classF || 0;
      classJ += plan.classJ || 0;
      classW += plan.classW || 0;
      classY += plan.classY || 0;
      totalPax +=
        plan.paxCount ||
        (plan.classF || 0) + (plan.classJ || 0) + (plan.classW || 0) + (plan.classY || 0);
    }

    const firstItem = group.rows[0];
    const firstPlan = firstItem.plan;
    const live = resolveLiveForKey(group.key);
    const liveInfo = live ? describeLiveFlight(live, nowMs) : null;
    const isArrival = group.direction === 'ARR';
    const origin = isArrival
      ? firstPlan.origin || live?.origin_iata || '—'
      : live?.origin_iata || 'DXB';
    const destination = isArrival
      ? live?.destination_iata || 'DXB'
      : firstPlan.destination || live?.destination_iata || '—';
    const planDateIso = isArrival
      ? firstItem.inboundOperationalDateIso ||
        resolveActionPlanLegDate(
          firstPlan.sta || firstPlan.etaAta,
          firstPlan.inboundDateDay,
          firstPlan.date,
          firstItem.inboundOperationalDateIso
        ).isoDate
      : resolveActionPlanLegDate(
          firstPlan.std || firstPlan.etdCtd,
          firstPlan.outboundDateDay,
          firstPlan.date,
          firstItem.inboundOperationalDateIso
        ).isoDate;
    const matchedLiveDateIso = live
      ? resolveSelectedFlightOperationalDate(live).isoDate
      : null;
    const isStaleDate = Boolean(
      planDateIso && matchedLiveDateIso && matchedLiveDateIso !== planDateIso
    );

    results.push({
      key: group.key,
      flightNumber: group.flightNumber,
      direction: group.direction,
      origin: cleanToken(origin) || '—',
      destination: cleanToken(destination) || '—',
      liveStatus: liveInfo?.liveStatus || 'NO LIVE MATCH',
      countdownLabel: liveInfo?.countdownLabel || '',
      countdownTier: liveInfo?.countdownTier ?? null,
      gateDisplay: liveInfo?.gateDisplay || '—',
      hasLiveMatch: Boolean(liveInfo),
      inActionPlan: true,
      connections,
      connect,
      rush,
      misconnect,
      rushPax,
      classF,
      classJ,
      classW,
      classY,
      totalPax,
      planId: firstPlan.id,
      planDateIso,
      matchedLiveDateIso,
      isStaleDate,
    });
  }

  for (const [key, list] of liveGroups.entries()) {
    if (groups.has(key)) continue;
    const live = pickBestLiveFlight(selectLiveWindow(list, nowMs));
    if (!live) continue;
    const matchesTokens = tokens.every(
      (token) =>
        matchesFlightNumberQuery(live.flightNumber, token) ||
        cleanToken(live.flightNumber).includes(token) ||
        [live.origin_iata, live.originName, live.destination_iata, live.destinationName]
          .filter((value): value is string => Boolean(value))
          .some((value) => value.toUpperCase().includes(token))
    );
    if (!matchesTokens) continue;

    const [directionRaw, flightNumber] = key.split('|');
    const direction: FlightSearchDirection = directionRaw === 'DEP' ? 'DEP' : 'ARR';
    const liveInfo = describeLiveFlight(live, nowMs);
    const isArrival = direction === 'ARR';
    results.push({
      key,
      flightNumber,
      direction,
      origin: cleanToken(
        isArrival ? live.origin_iata || '—' : live.origin_iata || 'DXB'
      ) || '—',
      destination: cleanToken(
        isArrival ? live.destination_iata || 'DXB' : live.destination_iata || '—'
      ) || '—',
      liveStatus: liveInfo.liveStatus,
      countdownLabel: liveInfo.countdownLabel,
      countdownTier: liveInfo.countdownTier,
      gateDisplay: liveInfo.gateDisplay,
      hasLiveMatch: true,
      inActionPlan: false,
      connections: 0,
      connect: 0,
      rush: 0,
      misconnect: 0,
      rushPax: 0,
      classF: 0,
      classJ: 0,
      classW: 0,
      classY: 0,
      totalPax: 0,
      planId: null,
      planDateIso: null,
      matchedLiveDateIso: resolveSelectedFlightOperationalDate(live).isoDate,
      isStaleDate: false,
    });
  }

  results.sort((a, b) => {
    if (a.inActionPlan !== b.inActionPlan) return a.inActionPlan ? -1 : 1;
    if (a.direction !== b.direction) return a.direction === 'ARR' ? -1 : 1;
    return a.flightNumber.localeCompare(b.flightNumber);
  });

  return results;
}

export function getLiveCountdownPillClass(tier: CountdownTier | null | undefined): string {
  switch (tier) {
    case 'GREEN':
      return 'bg-emerald-700 text-[var(--theme-on-accent)] border border-emerald-800 font-bold';
    case 'RED':
      return 'bg-rose-700 text-[var(--theme-on-accent)] border border-rose-800 font-bold';
    case 'ORANGE':
      return 'bg-orange-700 text-[var(--theme-on-accent)] border border-orange-800 font-bold';
    case 'YELLOW':
      return 'bg-amber-400 text-[var(--theme-on-warning)] border border-amber-500 font-bold';
    case 'WHITE':
      return 'bg-sky-700 text-[var(--theme-on-accent)] border border-sky-800 font-bold';
    default:
      return 'bg-[var(--theme-card-secondary)] text-[var(--theme-text)] border border-[var(--theme-border)] font-bold';
  }
}

export function getLiveCountdownDotClass(tier: CountdownTier | null | undefined): string {
  switch (tier) {
    case 'GREEN':
      return 'bg-emerald-200';
    case 'RED':
      return 'bg-rose-200';
    case 'ORANGE':
      return 'bg-orange-200';
    case 'YELLOW':
      return 'bg-slate-950';
    case 'WHITE':
      return 'bg-sky-200';
    default:
      return 'bg-sky-500';
  }
}
