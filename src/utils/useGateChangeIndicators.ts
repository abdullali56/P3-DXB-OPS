import { useEffect, useMemo, useState } from 'react';
import {
  buildGateChangeIndicatorLookup,
  type GateChangeIndicator,
  type GateChangeIndicatorLookup,
} from './gateChangeIndicators';

/**
 * Loads small gate-change markers for one operational date.
 * WebSocket events trigger an immediate refresh; a slow timer and tab focus are fallbacks.
 */
export function useGateChangeIndicators(dateKey: string): GateChangeIndicatorLookup {
  const [indicators, setIndicators] = useState<GateChangeIndicator[]>([]);

  useEffect(() => {
    if (!dateKey) {
      setIndicators([]);
      return;
    }

    let cancelled = false;
    let inFlight = false;

    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const res = await fetch(
          `/api/gate-monitor/indicators?date=${encodeURIComponent(dateKey)}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled && Array.isArray(json?.indicators)) {
          setIndicators(json.indicators);
        }
      } catch {
        // Keep the last known dots; the next sync cycle retries.
      } finally {
        inFlight = false;
      }
    };

    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 60000);
    const onGateChange = () => {
      void load();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void load();
    };

    window.addEventListener('dxb:gate-change-ws', onGateChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('dxb:gate-change-ws', onGateChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [dateKey]);

  return useMemo(() => buildGateChangeIndicatorLookup(indicators), [indicators]);
}
