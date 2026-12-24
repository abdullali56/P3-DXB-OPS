import { AirlineFilter, TerminalFilter, ShiftType } from '../types/flight';
import { getShiftWindow, parseDxbFlightDateTime } from './flightUtils';

export interface GateMonitorScopedEvent {
  flightNumber: string;
  terminal?: string;
  origin?: string;
  destination?: string;
  operationalDate?: string;
  scheduledTime?: string;
}

export const MONITORING_LEAD_TIME_MS = 4 * 60 * 60 * 1000;
export const DELAYED_DEPARTURE_GRACE_MS = 60 * 60 * 1000;
export const DEFAULT_SOURCE_STALE_MS = 6 * 60 * 60 * 1000;
export const FEED_STALE_MS = 5 * 60 * 1000;

/**
 * Parse a flight schedule / operational timestamp using the Dubai Airports FIS convention
 * (literal trailing Z represents GST +04:00 wall-clock; explicit non-Z, non-+04:00 offsets
 * such as +00:00 are parsed as true instants).
 */
export function parseGateScheduledMs(raw?: string | null): number {
  const s = String(raw || '').trim();
  if (!s) return NaN;
  const parsed = parseDxbFlightDateTime(s);
  return parsed ? parsed.getTime() : NaN;
}

/**
 * Format any valid epoch millisecond instant into an unambiguous Dubai (+04:00) ISO string.
 */
export function formatDxbOffsetIso(ms: number): string {
  if (!Number.isFinite(ms)) return '';
  const shifted = new Date(ms + 4 * 60 * 60 * 1000);
  return shifted.toISOString().replace('Z', '+04:00').replace(/\.\d{3}(?=[+-])/, '');
}

export function normalizeAirlineFilter(filter: AirlineFilter | string | string[] | undefined | null): string {
  const raw = Array.isArray(filter) ? filter[0] : filter;
  const value = String(raw || 'ALL').trim().toUpperCase();
  return value || 'ALL';
}

export function normalizeTerminalFilter(filter: TerminalFilter | string | string[] | undefined | null): 'ALL' | '1' | '2' | '3' | 'DWC' {
  const raw = Array.isArray(filter) ? filter[0] : filter;
  const clean = String(raw || 'ALL').trim().toUpperCase().replace(/^(?:TERMINAL|T-?)\s*/i, '').trim();
  if (clean.includes('DWC') || clean.includes('OMDW') || clean.includes('MAKTOUM')) return 'DWC';
  if (clean === '1') return '1';
  if (clean === '2') return '2';
  if (clean === '3') return '3';
  return 'ALL';
}

export function eventAirlineCode(event: GateMonitorScopedEvent): string {
  const flight = String(event.flightNumber || '').toUpperCase().replace(/\s+/g, '');
  const match = flight.match(/^([A-Z]{2,3}|[A-Z]\d|\d[A-Z])/);
  return match ? match[1] : '';
}

export function eventMatchesAirlineScope(event: GateMonitorScopedEvent, airlineFilter: AirlineFilter | string | string[] | undefined | null): boolean {
  const filter = normalizeAirlineFilter(airlineFilter);
  if (filter === 'ALL') return true;
  const flight = String(event.flightNumber || '').toUpperCase().replace(/\s+/g, '');
  const code = eventAirlineCode(event);
  const isEK = code === 'EK' || flight.startsWith('EK');
  const isFZ = code === 'FZ' || flight.startsWith('FZ');
  if (filter === 'EK_FZ') return isEK || isFZ;
  if (filter === 'EK') return isEK;
  if (filter === 'FZ') return isFZ;
  if (filter === 'OTHERS') return !isEK && !isFZ;
  return true;
}

export function eventMatchesTerminalScope(event: GateMonitorScopedEvent, terminalFilter: TerminalFilter | string | string[] | undefined | null): boolean {
  const target = normalizeTerminalFilter(terminalFilter);
  if (target === 'ALL') return true;
  const rawTerminal = String(event.terminal || '').trim().toUpperCase().replace(/^(?:TERMINAL|T-?)\s*/i, '');
  const origin = String(event.origin || '').toUpperCase();
  const destination = String(event.destination || '').toUpperCase();
  const isDwc = rawTerminal === 'DWC' || origin.includes('DWC') || origin.includes('OMDW') || destination.includes('DWC') || destination.includes('OMDW');
  if (target === 'DWC') return isDwc;
  if (isDwc) return false;
  return rawTerminal === target;
}

const TERMINAL_FLIGHT_STATUS_PATTERNS: RegExp[] = [
  /departed/i,
  /airborne/i,
  /en[\s-]?route/i,
  /in[\s-]?flight/i,
  /landed/i,
  /\barrived\b/i,
  /cancel/i,
  /divert/i,
  /on[\s-]?block/i,
  /gate[\s-]?closed/i,
  /\b(?:ata|atd|atot|aobt)\b/i,
];

const TERMINAL_REMARKS_CODES = new Set([
  'DEP', 'ARR', 'LND', 'CNL', 'CXX', 'DIV', 'GCL', 'AIR', 'ONB', 'OFF',
]);

const SUPPRESSED_PRE_DEPARTURE_STATUS_PATTERNS: RegExp[] = [
  /gate[\s-]?open/i,
  /\bboarding\b/i,
  /now[\s-]?boarding/i,
  /final[\s-]?boarding/i,
  /final[\s-]?call/i,
  /last[\s-]?call/i,
  /go[\s-]?to[\s-]?gate/i,
  /closing[\s-]?soon/i,
];

const SUPPRESSED_REMARKS_CODES = new Set([
  'GTO', 'BOA', 'BRD', 'FNC', 'LCL', 'GTG',
]);

const UNAVAILABLE_STATUS_TOKENS = new Set([
  '', '-', '—', '–', 'N/A', 'NA', 'TBA', 'TBD', 'UNKNOWN', 'UNAVAILABLE', 'NONE', 'NULL', 'UNDEFINED',
]);

/** True when a flight status or remarks code means the flight already departed, arrived, closed gate, or was cancelled/diverted. */
export function isTerminalFlightStatus(status?: string | null, remarksCode?: string | null): boolean {
  const raw = String(status || '').trim();
  const remarks = String(remarksCode || '').trim().toUpperCase();
  if (remarks && TERMINAL_REMARKS_CODES.has(remarks)) return true;
  if (!raw) return false;
  return TERMINAL_FLIGHT_STATUS_PATTERNS.some((pattern) => pattern.test(raw));
}

/** True when active notifications must be stopped immediately (Gate Open, Boarding, Final Call, or any terminal status). */
export function isNotificationSuppressedStatus(status?: string | null, remarksCode?: string | null): boolean {
  if (isTerminalFlightStatus(status, remarksCode)) return true;
  const raw = String(status || '').trim();
  const remarks = String(remarksCode || '').trim().toUpperCase();
  if (remarks && SUPPRESSED_REMARKS_CODES.has(remarks)) return true;
  if (!raw) return false;
  return SUPPRESSED_PRE_DEPARTURE_STATUS_PATTERNS.some((pattern) => pattern.test(raw));
}

/** Human-readable reason for notification suppression, or empty string if eligible. */
export function getSuppressionReason(status?: string | null, remarksCode?: string | null, actualDepartureTime?: string | null): string {
  if (isValidActualTimestamp(actualDepartureTime)) return 'Departed (ATD recorded)';
  if (isTerminalFlightStatus(status, remarksCode)) {
    const clean = String(status || '').trim() || String(remarksCode || '').trim().toUpperCase();
    return clean || 'Terminal status';
  }
  if (isNotificationSuppressedStatus(status, remarksCode)) {
    const clean = String(status || '').trim() || String(remarksCode || '').trim().toUpperCase();
    return clean || 'Boarding / Gate Open';
  }
  return '';
}

function isValidActualTimestamp(raw?: string | null): boolean {
  const s = String(raw || '').trim();
  if (!s) return false;
  const upper = s.toUpperCase();
  if (UNAVAILABLE_STATUS_TOKENS.has(upper)) return false;
  return Number.isFinite(parseGateScheduledMs(s));
}

/**
 * True only when an actual departure timestamp (ATD / AOBT / ATOT) is recorded.
 * NEVER treats estimatedOffBlockTime / ETD alone as confirmation of departure.
 */
export function hasActualDepartureTime(record?: {
  actualDepartureTime?: string | null;
  actualOffBlockTime?: string | null;
  actualTakeOffTime?: string | null;
} | null): boolean {
  if (!record) return false;
  return (
    isValidActualTimestamp(record.actualDepartureTime) ||
    isValidActualTimestamp(record.actualOffBlockTime) ||
    isValidActualTimestamp(record.actualTakeOffTime)
  );
}

/**
 * Flag missing, unknown, or stale status information so the monitor asks operators
 * to verify rather than silently assuming the flight is eligible.
 */
export function checkStatusVerification(
  status?: string | null,
  sourceUpdatedAt?: string | null,
  nowMs: number = Date.now(),
  maxStaleMs: number = DEFAULT_SOURCE_STALE_MS
): { verificationRequired: boolean; verificationReason: string } {
  const raw = String(status || '').trim();
  if (UNAVAILABLE_STATUS_TOKENS.has(raw.toUpperCase())) {
    return { verificationRequired: true, verificationReason: 'Flight status unavailable — verify gate status' };
  }
  if (sourceUpdatedAt && maxStaleMs > 0) {
    const updMs = parseGateScheduledMs(sourceUpdatedAt);
    if (Number.isFinite(updMs) && nowMs - updMs > maxStaleMs) {
      return { verificationRequired: true, verificationReason: 'Flight status is stale — verify gate status' };
    }
  }
  return { verificationRequired: false, verificationReason: '' };
}

export function normalizeShiftFilterValue(shiftFilter: ShiftType | string | string[] | undefined | null): string {
  const raw = Array.isArray(shiftFilter) ? shiftFilter[0] : shiftFilter;
  const value = String(raw || 'CURRENT').trim().toUpperCase();
  if (value === 'MORNING' || value === 'NIGHT' || value === 'ALL') return value;
  return 'CURRENT';
}

/**
 * Match an event to the same DXB shift window used by the live flight feed.
 * CURRENT auto-detects the active shift (Morning 05:00-17:00, Night 17:00-05:00).
 */
export function eventMatchesShiftScope(
  event: GateMonitorScopedEvent,
  shiftFilter: ShiftType | string | string[] | undefined | null,
  referenceNowMs: number = Date.now()
): boolean {
  const shift = normalizeShiftFilterValue(shiftFilter);
  if (shift === 'ALL') return true;
  const scheduledMs = parseGateScheduledMs(event.scheduledTime);
  if (!Number.isFinite(scheduledMs)) return false;
  const window = getShiftWindow(shift as ShiftType, referenceNowMs);
  return scheduledMs >= window.startMs && scheduledMs < window.endMs;
}

export function describeShiftScope(shiftFilter: ShiftType | string | string[] | undefined | null, referenceNowMs: number = Date.now()): string {
  const shift = normalizeShiftFilterValue(shiftFilter);
  if (shift === 'ALL') return 'All Shifts';
  const window = getShiftWindow(shift as ShiftType, referenceNowMs);
  return `${window.type === 'MORNING' ? 'Morning Shift' : 'Night Shift'} (${window.label})`;
}

export interface GateMonitorAlertEvent extends GateMonitorScopedEvent {
  detectedAt: string;
  previousGate: string;
  newGate: string;
  flightStatus?: string;
  flightRemarksCode?: string;
  actualDepartureTime?: string;
  estimatedDepartureTime?: string;
  verificationRequired?: boolean;
}

/**
 * Check whether an event is inside the active monitoring window:
 * Begins 4 hours before scheduled departure (e.g., 02:00 GST for a 06:00 GST departure)
 * and continues for delayed flights that have not entered a suppressed/departed status.
 */
export function isWithinMonitoringWindow(event: {
  scheduledTime?: string;
  estimatedDepartureTime?: string;
  detectedAt: string;
}, nowMs: number = Date.now()): boolean {
  const scheduledMs = parseGateScheduledMs(event.scheduledTime);
  if (Number.isFinite(scheduledMs)) {
    const estimatedMs = parseGateScheduledMs(event.estimatedDepartureTime);
    const effectiveEndMs = Number.isFinite(estimatedMs) && estimatedMs > scheduledMs ? estimatedMs : scheduledMs;
    return scheduledMs <= nowMs + MONITORING_LEAD_TIME_MS && effectiveEndMs >= nowMs - DELAYED_DEPARTURE_GRACE_MS;
  }
  const detectedMs = Date.parse(event.detectedAt);
  return Number.isFinite(detectedMs) && detectedMs >= nowMs - MONITORING_LEAD_TIME_MS && detectedMs <= nowMs + MONITORING_LEAD_TIME_MS;
}

/**
 * Active alert rule:
 * - Genuine gate change (not stand-only)
 * - Not Gate Open, Boarding, Final Call, Gate Closed, Departed, Arrived, Landed, Cancelled, or Diverted
 * - No actual departure timestamp recorded (ETD alone does NOT suppress)
 * - Status information is available and verified (not flagged verificationRequired)
 * - Flight is inside the 4-hour monitoring window before scheduled departure
 */
export function isActiveGateChangeAlert(event: GateMonitorAlertEvent, nowMs: number = Date.now()): boolean {
  if ((event.previousGate || '') === (event.newGate || '')) return false;
  if (event.verificationRequired) return false;
  if (hasActualDepartureTime(event)) return false;
  if (isNotificationSuppressedStatus(event.flightStatus, event.flightRemarksCode)) return false;
  const statusCheck = checkStatusVerification(event.flightStatus, undefined, nowMs, 0);
  if (statusCheck.verificationRequired) return false;
  return isWithinMonitoringWindow(event, nowMs);
}

export interface GateAlertCandidate extends GateMonitorAlertEvent {
  eventId: string;
  identityKey?: string;
  flightNumber: string;
  operation: string;
  operationalDate: string;
  changeSequence?: number;
}

export interface ConsolidatedGateAlert<T extends GateAlertCandidate> {
  key: string;
  originalGate: string;
  latestGate: string;
  changeCount: number;
  firstDetectedAt: string;
  lastDetectedAt: string;
  events: T[];
  latestEvent: T;
}

/** Group active gate-change events for the same flight into one notification. */
export function consolidateActiveGateAlerts<T extends GateAlertCandidate>(
  events: T[],
  nowMs: number = Date.now()
): ConsolidatedGateAlert<T>[] {
  const groups = new Map<string, T[]>();
  for (const event of events) {
    if (!isActiveGateChangeAlert(event, nowMs)) continue;
    const key = event.identityKey || `${event.flightNumber}|${event.operationalDate}|${event.operation}`;
    const list = groups.get(key);
    if (list) list.push(event);
    else groups.set(key, [event]);
  }
  const result: ConsolidatedGateAlert<T>[] = [];
  for (const [key, list] of groups) {
    list.sort((a, b) => {
      const dt = (Date.parse(a.detectedAt) || 0) - (Date.parse(b.detectedAt) || 0);
      if (dt !== 0) return dt;
      return (a.changeSequence || 0) - (b.changeSequence || 0);
    });
    const first = list[0];
    const last = list[list.length - 1];
    result.push({
      key,
      originalGate: first.previousGate || 'Unassigned',
      latestGate: last.newGate || 'Unassigned',
      changeCount: list.length,
      firstDetectedAt: first.detectedAt,
      lastDetectedAt: last.detectedAt,
      events: list,
      latestEvent: last,
    });
  }
  return result.sort((a, b) => (Date.parse(b.lastDetectedAt) || 0) - (Date.parse(a.lastDetectedAt) || 0));
}

export function eventMatchesGateMonitorScope(
  event: GateMonitorScopedEvent,
  airlineFilter: AirlineFilter | string | string[] | undefined | null,
  terminalFilter: TerminalFilter | string | string[] | undefined | null,
  shiftFilter: ShiftType | string | string[] | undefined | null = 'ALL',
  referenceNowMs: number = Date.now()
): boolean {
  return (
    eventMatchesAirlineScope(event, airlineFilter) &&
    eventMatchesTerminalScope(event, terminalFilter) &&
    eventMatchesShiftScope(event, shiftFilter, referenceNowMs)
  );
}

export function describeGateMonitorScope(
  airlineFilter: AirlineFilter | string | string[] | undefined | null,
  terminalFilter: TerminalFilter | string | string[] | undefined | null
): string {
  const airline = normalizeAirlineFilter(airlineFilter);
  const terminal = normalizeTerminalFilter(terminalFilter);
  const airlineLabel = airline === 'EK_FZ' ? 'EK + FZ' : airline === 'EK' ? 'Emirates (EK)' : airline === 'FZ' ? 'flydubai (FZ)' : airline === 'OTHERS' ? 'Global Carriers' : 'All Airlines';
  const terminalLabel = terminal === 'ALL' ? 'All Terminals' : terminal === 'DWC' ? 'DWC Airport' : `Terminal ${terminal}`;
  return `${airlineLabel} · ${terminalLabel}`;
}
