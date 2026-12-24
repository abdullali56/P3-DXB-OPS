export interface FlightGateHistoryEventLike {
  detectedAt?: string;
  changeSequence?: number;
}

export function getGateHistoryDxbDateKey(iso?: string): string {
  const ms = Date.parse(iso || '');
  if (!Number.isFinite(ms)) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date(ms));
}

export function isGateHistoryEventToday(detectedAt?: string, nowMs: number = Date.now()): boolean {
  const dateKey = getGateHistoryDxbDateKey(detectedAt);
  if (!dateKey) return false;
  return dateKey === getGateHistoryDxbDateKey(new Date(nowMs).toISOString());
}

export function toGateHistoryFlightQuery(raw?: string): string {
  return String(raw || '').replace(/\s+/g, '').replace(/\s*Z$/i, '').trim().toUpperCase();
}

export function normalizeGateHistoryFlightNumber(raw?: string): string {
  const compact = toGateHistoryFlightQuery(raw);
  const match = compact.match(/^([A-Z0-9]{2})(\d+)$/);
  if (!match) return compact;
  return `${match[1]}${match[2].replace(/^0+(?=\d)/, '')}`;
}

export function isFlightGateHistoryEventForFlight(
  eventFlightNumber: string | undefined,
  targetFlightNumber: string | undefined
): boolean {
  const target = normalizeGateHistoryFlightNumber(targetFlightNumber);
  if (!target) return false;
  return normalizeGateHistoryFlightNumber(eventFlightNumber) === target;
}

export function sortFlightGateHistoryEvents<T extends FlightGateHistoryEventLike>(events: T[]): T[] {
  return [...events].sort((a, b) => {
    const timeDiff = (Date.parse(b.detectedAt || '') || 0) - (Date.parse(a.detectedAt || '') || 0);
    if (timeDiff !== 0) return timeDiff;
    return (b.changeSequence || 0) - (a.changeSequence || 0);
  });
}
