import type { DxbRawFlight } from '../types/flight';
import { normalizeGateHistoryFlightNumber } from './gateChangeFlightHistory';
import { resolveGateChangeDetails } from './gateChangeGateDetails';

export type GateChangeOperation = 'ARRIVAL' | 'DEPARTURE';

export interface GateChangeIndicatorSource {
  flightNumber?: string;
  operation?: GateChangeOperation | string;
  operationalDate?: string;
  previousGate?: string;
  newGate?: string;
  previousStand?: string;
  newStand?: string;
  terminal?: string;
  detectedAt?: string;
  changeSequence?: number;
}

export interface GateChangeIndicator {
  flightNumber: string;
  operation: GateChangeOperation;
  operationalDate: string;
  previousGate: string;
  newGate: string;
  previousStand: string;
  newStand: string;
}

export type GateChangeIndicatorLookup = Map<string, GateChangeIndicator>;

export function gateChangeIndicatorKey(
  flightNumber: string | undefined,
  operation: GateChangeOperation,
  operationalDate: string
): string {
  const normalizedFlight = normalizeGateHistoryFlightNumber(flightNumber);
  if (!normalizedFlight || !operationalDate) return '';
  return `${normalizedFlight}|${operation}|${operationalDate}`;
}

/**
 * Build one latest gate-change marker per flight, operation and operational date.
 * Events without an effective gate change are skipped, including stand-only events
 * whose stand mapping keeps the same gate.
 */
export function buildGateChangeIndicators(
  events: GateChangeIndicatorSource[],
  date?: string
): GateChangeIndicator[] {
  const sorted = [...events].sort((a, b) => {
    const timeDiff = (Date.parse(b.detectedAt || '') || 0) - (Date.parse(a.detectedAt || '') || 0);
    if (timeDiff !== 0) return timeDiff;
    return (b.changeSequence || 0) - (a.changeSequence || 0);
  });

  const indicators = new Map<string, GateChangeIndicator>();
  for (const event of sorted) {
    const operation =
      event.operation === 'ARRIVAL' || event.operation === 'DEPARTURE' ? event.operation : null;
    if (!operation) continue;

    const flightNumber = normalizeGateHistoryFlightNumber(event.flightNumber);
    const operationalDate = String(event.operationalDate || '').trim();
    if (!flightNumber || !operationalDate || (date && operationalDate !== date)) continue;

    const key = gateChangeIndicatorKey(flightNumber, operation, operationalDate);
    if (!key || indicators.has(key)) continue;

    const gates = resolveGateChangeDetails({
      operation,
      previousGate: event.previousGate,
      newGate: event.newGate,
      previousStand: event.previousStand,
      newStand: event.newStand,
      terminal: event.terminal,
    });
    if (gates.previousGate === gates.newGate) continue;

    indicators.set(key, {
      flightNumber,
      operation,
      operationalDate,
      previousGate: gates.previousGate,
      newGate: gates.newGate,
      previousStand: event.previousStand || '',
      newStand: event.newStand || '',
    });
  }

  return Array.from(indicators.values());
}

export function buildGateChangeIndicatorLookup(
  indicators: GateChangeIndicator[]
): GateChangeIndicatorLookup {
  const lookup: GateChangeIndicatorLookup = new Map();
  for (const indicator of indicators) {
    const key = gateChangeIndicatorKey(
      indicator.flightNumber,
      indicator.operation,
      indicator.operationalDate
    );
    if (key) lookup.set(key, indicator);
  }
  return lookup;
}

export function getFlightGateChangeIndicator(
  lookup: GateChangeIndicatorLookup | undefined,
  flight: DxbRawFlight
): GateChangeIndicator | undefined {
  if (!lookup) return undefined;
  const isArrival = flight.arrivalDepartureFlag === 'A' || flight.aviation === 'arrival';
  const operation: GateChangeOperation = isArrival ? 'ARRIVAL' : 'DEPARTURE';
  const scheduled = isArrival
    ? flight.scheduledOnblockTime || flight.scheduledoffblockTime
    : flight.scheduledoffblockTime || flight.scheduledOnblockTime;
  const dateMatch = String(scheduled || '').match(/^(\d{4}-\d{2}-\d{2})/);
  if (!dateMatch) return undefined;
  return lookup.get(gateChangeIndicatorKey(flight.flightNumber, operation, dateMatch[1]));
}
