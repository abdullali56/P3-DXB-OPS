import React from 'react';
import { AlertTriangle, BellRing, Check, RefreshCw } from 'lucide-react';
import { formatFlightNumber } from '../../utils/flightUtils';
import { parseGateScheduledMs } from '../../utils/gateChangeScopeFilter';
import {
  isFlightGateHistoryEventForFlight,
  isGateHistoryEventToday,
  normalizeGateHistoryFlightNumber,
  sortFlightGateHistoryEvents,
  toGateHistoryFlightQuery,
} from '../../utils/gateChangeFlightHistory';
import { resolveGateChangeDetails } from '../../utils/gateChangeGateDetails';

interface FlightGateAck {
  userId: string;
  userName?: string;
  acknowledgedAt: string;
}

interface FlightGateChangeEvent {
  eventId: string;
  flightNumber: string;
  operation: 'ARRIVAL' | 'DEPARTURE';
  operationalDate: string;
  origin: string;
  destination: string;
  previousGate: string;
  newGate: string;
  previousStand: string;
  newStand: string;
  terminal: string;
  detectedAt: string;
  scheduledTime?: string;
  flightStatus?: string;
  lifecycle?: 'ACTIVE' | 'ACKNOWLEDGED' | 'SUPERSEDED' | 'EXPIRED' | 'ARCHIVED';
  suppressedReason?: string;
  changeSequence: number;
  acknowledgements: FlightGateAck[];
}

interface FlightGateChangeHistoryTabProps {
  flightNumber?: string;
  userId: string;
  userName: string;
}

function formatGstDateTime(iso?: string): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  try {
    return (
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Dubai',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(ms)) + ' GST'
    );
  } catch {
    return iso;
  }
}

function formatScheduleClock(iso?: string): string {
  if (!iso) return '—';
  const scheduledMs = parseGateScheduledMs(iso);
  const ms = Number.isFinite(scheduledMs) ? scheduledMs : Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  try {
    return (
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Dubai',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(ms)) + ' GST'
    );
  } catch {
    return iso;
  }
}

function lifecycleBadgeClass(lifecycle?: FlightGateChangeEvent['lifecycle']): string {
  if (lifecycle === 'ACTIVE') return 'text-amber-500 border-amber-500/40 bg-amber-500/10';
  if (lifecycle === 'ACKNOWLEDGED') return 'text-emerald-500 border-emerald-500/40 bg-emerald-500/10';
  return 'text-[var(--theme-text-secondary)] border-[var(--theme-border)] bg-[var(--theme-badge-bg)]';
}

const FlightGateChangeCard: React.FC<{
  event: FlightGateChangeEvent;
  userId: string;
  acking: boolean;
  onAcknowledge: (eventId: string) => void;
}> = ({ event, userId, acking, onAcknowledge }) => {
  const isArrival = event.operation === 'ARRIVAL';
  const acked = event.acknowledgements.some((ack) => ack.userId === userId);
  const gateDetails = resolveGateChangeDetails(event);
  const previousStand = event.previousStand || 'Unassigned';
  const newStand = event.newStand || 'Unassigned';
  const showGate = !!(gateDetails.previousGate || gateDetails.newGate);
  const showStand = !!(event.previousStand || event.newStand);
  const routeLabel = isArrival ? `From ${event.origin || '—'}` : `To ${event.destination || '—'}`;
  const scheduleLabel = event.scheduledTime
    ? ` · ${isArrival ? 'STA' : 'STD'} ${formatScheduleClock(event.scheduledTime)}`
    : '';
  const canAcknowledge =
    !acked &&
    event.lifecycle !== 'ARCHIVED' &&
    event.lifecycle !== 'EXPIRED' &&
    event.lifecycle !== 'SUPERSEDED';

  return (
    <article className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-card)] p-3.5 font-mono">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
              isArrival
                ? 'text-emerald-500 border-emerald-500/40 bg-emerald-500/10'
                : 'text-sky-500 border-sky-500/40 bg-sky-500/10'
            }`}
          >
            {event.operation}
          </span>
          <span className="text-[11px] text-[var(--theme-text-secondary)]">
            Change #{event.changeSequence}
          </span>
          {event.lifecycle && (
            <span
              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${lifecycleBadgeClass(
                event.lifecycle
              )}`}
            >
              {event.lifecycle}
            </span>
          )}
          {event.flightStatus && (
            <span className="text-[10px] px-1.5 py-0.5 rounded border border-[var(--theme-border)] bg-[var(--theme-badge-bg)] text-[var(--theme-text-secondary)]">
              {event.flightStatus}
            </span>
          )}
        </div>
        <span className="text-[11px] text-[var(--theme-text-secondary)] shrink-0">
          {formatGstDateTime(event.detectedAt)}
        </span>
      </div>

      <div className="mt-1.5 text-xs text-[var(--theme-text-secondary)]">
        {routeLabel}
        {scheduleLabel}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
        {showGate && (
          <span className="px-2 py-1 rounded-md bg-[var(--theme-card-secondary)] border border-[var(--theme-border)]">
            Gate: <strong>{gateDetails.previousGate || 'Unassigned'}</strong>
            {' → '}
            <strong className="text-rose-500">{gateDetails.newGate || 'Unassigned'}</strong>
          </span>
        )}
        {showStand && (
          <span className="px-2 py-1 rounded-md bg-[var(--theme-card-secondary)] border border-[var(--theme-border)]">
            Stand: <strong>{previousStand}</strong>
            {' → '}
            <strong className="text-rose-500">{newStand}</strong>
          </span>
        )}
      </div>

      <div className="mt-3 pt-2 border-t border-[var(--theme-border)] flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px] text-[var(--theme-text-secondary)]">
          {event.lifecycle === 'ARCHIVED' ? (
            <span>ARCHIVED RECORD</span>
          ) : acked ? (
            <span className="text-emerald-500">
              ACKNOWLEDGED by{' '}
              {event.acknowledgements.find((ack) => ack.userId === userId)?.userName || 'Operator'} at{' '}
              {formatGstDateTime(
                event.acknowledgements.find((ack) => ack.userId === userId)?.acknowledgedAt
              )}
            </span>
          ) : event.suppressedReason ? (
            <span>NOTIFICATION STOPPED ({event.suppressedReason}) · Saved in history</span>
          ) : event.lifecycle === 'EXPIRED' ? (
            <span>NOTIFICATION CLOSED · Saved in history</span>
          ) : event.lifecycle === 'SUPERSEDED' ? (
            <span>SUPERSEDED · Saved in history</span>
          ) : (
            <span className="text-amber-500">AWAITING ACKNOWLEDGEMENT</span>
          )}
        </div>
        {canAcknowledge && (
          <button
            type="button"
            disabled={acking}
            onClick={() => onAcknowledge(event.eventId)}
            className="min-h-[34px] px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            {acking ? 'Saving…' : 'ACKNOWLEDGE'}
          </button>
        )}
      </div>
    </article>
  );
};

export const FlightGateChangeHistoryTab: React.FC<FlightGateChangeHistoryTabProps> = ({
  flightNumber,
  userId,
  userName,
}) => {
  const targetFlight = normalizeGateHistoryFlightNumber(flightNumber);
  const targetFlightQuery = toGateHistoryFlightQuery(flightNumber);
  const displayFlight = flightNumber ? formatFlightNumber(flightNumber) : 'this flight';
  const [events, setEvents] = React.useState<FlightGateChangeEvent[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [ackingId, setAckingId] = React.useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = React.useState(0);

  React.useEffect(() => {
    if (!targetFlight) {
      setEvents([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      setEvents([]);
      try {
        const res = await fetch(
          `/api/gate-monitor/events?flight=${encodeURIComponent(targetFlightQuery)}&limit=100`,
          { cache: 'no-store' }
        );
        if (!res.ok) throw new Error('Gate monitor API unavailable');
        const json = await res.json();
        const rawEvents = Array.isArray(json?.events) ? json.events : [];
        const matching = rawEvents.filter(
          (event: FlightGateChangeEvent) =>
            isFlightGateHistoryEventForFlight(event.flightNumber, flightNumber) &&
            isGateHistoryEventToday(event.detectedAt)
        );
        if (!cancelled) setEvents(sortFlightGateHistoryEvents(matching));
      } catch {
        if (!cancelled) {
          setEvents([]);
          setError('Could not load gate change history. Try again.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [targetFlight, targetFlightQuery, flightNumber, refreshNonce]);

  const handleAcknowledge = React.useCallback(
    async (eventId: string) => {
      setAckingId(eventId);
      setError(null);
      try {
        const res = await fetch('/api/gate-monitor/acknowledge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventId, userId, userName }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          throw new Error(json?.error || 'Acknowledgement failed');
        }
        setRefreshNonce((nonce) => nonce + 1);
      } catch (err: any) {
        setError(err?.message || 'Could not acknowledge gate change');
      } finally {
        setAckingId(null);
      }
    },
    [userId, userName]
  );

  return (
    <div className="p-4 sm:p-6 space-y-4 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <BellRing className="w-4 h-4 text-rose-500 shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[var(--theme-text)]">Gate change history</h3>
            <span className="text-[11px] font-mono text-[var(--theme-text-secondary)] tabular-nums">
              {events.length}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-[var(--theme-text-secondary)]">
            Gate and stand changes recorded today for {displayFlight}.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRefreshNonce((nonce) => nonce + 1)}
          aria-label="Refresh gate change history"
          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[var(--theme-card-secondary)] border border-[var(--theme-border)] hover:bg-[var(--theme-hover)] text-xs font-semibold text-[var(--theme-text)] flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-mono text-rose-500 flex flex-wrap items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">{error}</span>
          <button
            type="button"
            onClick={() => setRefreshNonce((nonce) => nonce + 1)}
            className="min-h-[30px] px-2 rounded-md border border-rose-500/40 hover:bg-rose-500/15 font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          >
            Try again
          </button>
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-card)] p-8 text-center text-sm text-[var(--theme-text-secondary)] flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
          Loading gate change history…
        </div>
      ) : events.length === 0 ? (
        !error && (
          <div className="rounded-xl border border-dashed border-[var(--theme-border)] p-8 text-center">
            <p className="text-sm font-medium text-[var(--theme-text)]">
              No gate or stand changes recorded today for this flight
            </p>
            <p className="mt-1 text-xs text-[var(--theme-text-secondary)]">
              When the monitor detects a change for {displayFlight} today, it will appear here.
            </p>
          </div>
        )
      ) : (
        <div className="space-y-2.5">
          {events.map((event) => (
            <FlightGateChangeCard
              key={event.eventId}
              event={event}
              userId={userId}
              acking={ackingId === event.eventId}
              onAcknowledge={handleAcknowledge}
            />
          ))}
        </div>
      )}
    </div>
  );
};
