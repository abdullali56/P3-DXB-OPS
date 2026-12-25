/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState, useRef, Suspense } from 'react';
import { AirlineFilter, DayFilter, DxbRawFlight, LiveFeedResponse, ShiftType, TerminalFilter, ViewTab } from './types/flight';
import { lazyWithRetry, ScopedToolErrorBoundary } from './utils/lazyWithRetry';
import { FloatingWindowState } from './types/placard';
import { deduplicateFlights, deriveConnectionAlerts, filterByAirline, filterByDay, filterByShift, filterByTerminal, filterCompletedFlights, filterFlightsToTodayInDxb, getAuthoritativeDxbNow, getCurrentDxbShift, getDxbTodayWindow, getShiftWindow, isCompletedFlight, parseFlightScheduledDxb, searchFlights, sortFlightsByCountdown, sortFlightsByScheduledTime } from './utils/flightUtils';
import { useStandGateStore, StandGateStore } from './utils/standGateStore';
import { useChatSocket } from './utils/useChatSocket';
import { Header } from './components/Header';
import { FilterBar } from './components/FilterBar';
import { ArrivalsPanel } from './components/ArrivalsPanel';
import { DeparturesPanel } from './components/DeparturesPanel';
import { ConnectionAlertsPanel } from './components/ConnectionAlertsPanel';
import { FeedBroadcastBanner } from './components/FeedBroadcastBanner';
import { EmptyOrUnavailable } from './components/EmptyOrUnavailable';
import { Loader2, Maximize2, Minimize2, MessageSquare } from 'lucide-react';
import { FloatingWindowManager, useFloatingWorkspace } from './components/floating/FloatingWindowManager';
import {
  PAGING_PLACARD_TOOL_ID,
  ACTION_PLAN_TOOL_ID,
  DXB_OPS_DEVELOPER_TOOL_ID,
  OPERATIONS_FOLLOW_UP_TOOL_ID,
  DESIGN_MD_STUDIO_TOOL_ID,
  GOOGLE_EXCEL_TOOL_ID,
  NOTEBOOK_TEXT_TOOL_ID,
  ITT_BUS_TOOL_ID,
} from './components/floating/ToolRegistry';
import { FloatingToolsDock } from './components/floating/FloatingToolsMenu';
import { GateChangeMonitor } from './components/GateChangeMonitor';
import { setGlobalLiveFlights, getGlobalLiveFlights, useGlobalLiveFlights, setPlacardPrefillFlight, setConnectionStatus, triggerAutoRecovery, setDisplayedDepartureFlights } from './utils/liveFlightsStore';
import { useGateChangeIndicators } from './utils/useGateChangeIndicators';
import { flightFeedCache } from './utils/flightFeedCache';
import { GlobalPrintPortal } from './components/placard/GlobalPrintPortal';
import { useEffectiveTheme } from './utils/useTheme';
import { GlobalThemeRegistry } from './utils/themeSystem';
import { useUserPreferences } from './utils/userPreferencesStore';

import { DxbOpsDeveloperService } from './services/dxbOpsDeveloperService';
import { FlightRoutingService } from './services/FlightRoutingService';
import { ECCOperationsService, normalizeFlightNumber } from './services/eccOperationsService';

import { PagingPlacardTool } from './components/placard/PagingPlacardTool';

const ChatView = lazyWithRetry(() => import('./components/ChatView').then((m) => ({ default: m.ChatView })));
const ChatDrawer = lazyWithRetry(() => import('./components/ChatDrawer').then((m) => ({ default: m.ChatDrawer })));
const GoogleExcelTool = lazyWithRetry(() => import('./components/floating/GoogleExcelTool').then((m) => ({ default: m.GoogleExcelTool })));
const NotebookTextTool = lazyWithRetry(() => import('./components/floating/NotebookTextTool').then((m) => ({ default: m.NotebookTextTool })));
const SettingsPanel = lazyWithRetry(() => import('./components/SettingsPanel').then((m) => ({ default: m.SettingsPanel })));
const QuickMapModal = lazyWithRetry(() => import('./components/QuickMapModal').then((m) => ({ default: m.QuickMapModal })));
const FlightDetailsModal = lazyWithRetry(() => import('./components/FlightDetailsModal').then((m) => ({ default: m.FlightDetailsModal })));
const DxbOpsDeveloperCenter = lazyWithRetry(() => import('./components/diagnostics/DxbOpsDeveloperCenter').then((m) => ({ default: m.DxbOpsDeveloperCenter })));
const OperationsFollowUpCenter = lazyWithRetry(() => import('./components/operations/OperationsFollowUpCenter').then((m) => ({ default: m.OperationsFollowUpCenter })));
const DesignMdStudio = lazyWithRetry(() => import('./components/design/DesignMdStudio').then((m) => ({ default: m.DesignMdStudio })));
const IttBusOperationsScreen = lazyWithRetry(() => import('./components/ittbus/IttBusOperationsScreen').then((m) => ({ default: m.default })));

function AppWorkspaceContent() {
  const { openTool } = useFloatingWorkspace();
  const [allFlights, setAllFlights] = useState<DxbRawFlight[]>(() => getGlobalLiveFlights());
  const [isLoading, setIsLoading] = useState<boolean>(() => getGlobalLiveFlights().length === 0);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [lastFetchedAt, setLastFetchedAt] = useState<string>('');
  const [selectedFlight, setSelectedFlight] = useState<DxbRawFlight | null>(null);
  const [isChatDrawerOpen, setIsChatDrawerOpen] = useState<boolean>(false);
  const [isPipOpen, setIsPipOpen] = useState<boolean>(false);
  const [isPipMaximized, setIsPipMaximized] = useState<boolean>(false);
  const [pipTab, setPipTab] = useState<'arrivals' | 'departures' | 'alerts' | 'chat'>('arrivals');

  const handlePopoutDesktopWindow = () => {
    const width = 900;
    const height = 850;
    const left = window.screen.width - width - 40;
    const top = 40;
    const popup = window.open(
      window.location.href,
      'DXB_Live_View',
      `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
    );
    if (popup) {
      popup.focus();
    }
  };

  // Real-Time Chat & Presence Socket Hook
  const chat = useChatSocket();

  // Global Stand & Gate store state (reactive to any operator changes)
  const store = useStandGateStore();

  // Quick Map Modal State
  const [quickMapModal, setQuickMapModal] = useState<{
    isOpen: boolean;
    stand?: string;
    gate?: string;
    direction?: 'Arrival' | 'Departure';
    flightNumber?: string;
  }>({ isOpen: false });

  const handleOpenQuickMap = (
    stand?: string,
    gate?: string,
    direction: 'Arrival' | 'Departure' = 'Arrival',
    flightNumber?: string
  ) => {
    setQuickMapModal({
      isOpen: true,
      stand,
      gate,
      direction,
      flightNumber,
    });
  };

  const handleFlightAssigned = useCallback((flightNum: string, stand: string, gate: string) => {
    if (!flightNum) return;
    const cleanNum = flightNum.replace(/\s+/g, '').toUpperCase();
    setAllFlights((prev) =>
      prev.map((f) => {
        const fNum = (f.flightNumber || '').replace(/\s+/g, '').toUpperCase();
        if (fNum === cleanNum) {
          return {
            ...f,
            aircraftParkingPosition: stand || f.aircraftParkingPosition,
            gateNumber: gate || f.gateNumber,
          };
        }
        return f;
      })
    );
  }, []);

  // Flight Display Rules:
  // • Filter by Shift (Default from operational settings)
  // • Hide ARRIVED & DEPARTED flights by default
  // • Airline Filter (Default from operational settings)
  const [airlineFilter, setAirlineFilter] = useState<AirlineFilter>(store.operationalSettings.defaultAirline || 'EK_FZ');
  const [terminalFilter, setTerminalFilter] = useState<TerminalFilter>(store.operationalSettings.defaultTerminal || 'ALL');
  const [dayFilter, setDayFilter] = useState<DayFilter>('ALL');
  const [shiftFilter, setShiftFilter] = useState<ShiftType>(store.operationalSettings.defaultShift || 'CURRENT');
  const [hideCompleted, setHideCompleted] = useState<boolean>(store.operationalSettings.autoHideCompleted ?? true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeTab, setActiveTab] = useState<ViewTab>('all');

  // Detect QR Sync URL parameters on initial load
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('sync_operator') === '1' || (params.get('name') && params.get('role'))) {
        const syncProfile = {
          name: params.get('name') || '',
          role: params.get('role') || 'SUPERVISOR',
          station: params.get('station') || 'Terminal 3 Concourse A',
          status: (params.get('status') as any) || 'online',
          color: params.get('color') || '#10b981',
        };
        if (syncProfile.name.trim()) {
          chat.joinChat(syncProfile);
          // Clean URL search params without page reload
          const newUrl = window.location.pathname;
          window.history.replaceState({}, document.title, newUrl);
        }
      }
    } catch {
      // ignore
    }

    try {
      DxbOpsDeveloperService.initialize();
      FlightRoutingService.initialize();
      ECCOperationsService.initialize();
    } catch {
      // ignore
    }
    // Run strictly once on initial page load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Audio beep helper for incoming chat notifications
  const playNotificationSound = useCallback(() => {
    try {
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContext) return;
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } catch {
      // ignore
    }
  }, []);

  const prevUnreadRef = useRef(chat.unreadCount);
  useEffect(() => {
    if (chat.unreadCount > prevUnreadRef.current) {
      playNotificationSound();
    }
    prevUnreadRef.current = chat.unreadCount;
  }, [chat.unreadCount, playNotificationSound]);

  const allFlightsRef = useRef<DxbRawFlight[]>([]);
  allFlightsRef.current = allFlights;
  const lastAodbSyncCycleRef = useRef<string | number | null>(null);

  const sanitizeFlights = (rawFlights: DxbRawFlight[]): DxbRawFlight[] => {
    return rawFlights.map(f => {
      if (!f || !f.flightNumber) return f;
      const cleanNum = f.flightNumber.replace(/\s*Z$/i, '').trim();
      if (cleanNum === f.flightNumber) return f;
      return {
        ...f,
        flightNumber: cleanNum,
      };
    });
  };

  // Fetch live flight data strictly from Dubai Airports AODB feed
  const fetchLiveFlights = useCallback(async (isManualRefresh = false) => {
    // Skip redundant background REST polling only if fresh within 15s AND not manual refresh AND WebSocket is active
    if (!isManualRefresh && flightFeedCache.isFresh(15000) && allFlightsRef.current.length > 0 && chat.isConnected) {
      return;
    }
    setConnectionStatus('Syncing');
    if (isManualRefresh) {
      setIsFetching(true);
    }
    try {
      const res = await fetch(`/api/live-flights${isManualRefresh ? '?refresh=1' : ''}`);
      const data: LiveFeedResponse = await res.json();
      
      if (data?.success && Array.isArray(data?.flights) && data.flights.length > 0) {
        const sanitized = sanitizeFlights(data.flights);
        const { updated, flights: cachedFlights } = flightFeedCache.updateSnapshot(sanitized, 'REST_API');
        setAllFlights(cachedFlights);
        triggerAutoRecovery(cachedFlights);
        setLastFetchedAt(data.fetchedAt || new Date().toISOString());
        setFeedError(null);
        setConnectionStatus('Live');
        if ((data as any).aoccBroadcast) {
          StandGateStore.applyServerAoccBroadcast((data as any).aoccBroadcast);
        }
      } else {
        // If server response didn't contain flights, check if we already have flights in state
        if (allFlightsRef.current.length === 0) {
          setFeedError(data.error || 'Live Feed Unavailable');
          setConnectionStatus('Disconnected');
        } else {
          setFeedError(null);
          setConnectionStatus(flightFeedCache.isFeedStale(60) ? 'Stale Data' : 'Live');
        }
      }
    } catch (err: any) {
      if (allFlightsRef.current.length === 0) {
        setFeedError(err.message || 'Live Feed Unavailable');
        setConnectionStatus('Disconnected');
      } else {
        setFeedError(null);
        setConnectionStatus(flightFeedCache.isFeedStale(60) ? 'Stale Data' : 'Live');
      }
    } finally {
      setIsLoading(false);
      setIsFetching(false);
    }
  }, [chat.isConnected]);

  // Synchronize live flights directly from authoritative 60-second AODB stream pushed by server
  useEffect(() => {
    const syncToken = chat.aodbSyncCycle ? `cycle-${chat.aodbSyncCycle}` : `time-${chat.aodbStreamSyncedAt}`;
    if (
      chat.aodbStreamFlights &&
      Array.isArray(chat.aodbStreamFlights) &&
      chat.aodbStreamFlights.length > 0 &&
      lastAodbSyncCycleRef.current !== syncToken
    ) {
      lastAodbSyncCycleRef.current = syncToken;
      const sanitized = sanitizeFlights(chat.aodbStreamFlights);
      const { updated, flights: cachedFlights } = flightFeedCache.updateSnapshot(sanitized, 'WEBSOCKET_STREAM');
      setAllFlights(cachedFlights);
      triggerAutoRecovery(cachedFlights);
      setLastFetchedAt(new Date(chat.aodbStreamSyncedAt || Date.now()).toISOString());
      setFeedError(null);
      setIsLoading(false);
      setConnectionStatus('Live');
    }
  }, [chat.aodbStreamFlights, chat.aodbStreamSyncedAt, chat.aodbSyncCycle]);

  // Initial load and fast background polling fallback
  useEffect(() => {
    fetchLiveFlights(true);
    const intervalSec = store.operationalSettings.refreshIntervalSeconds || 30;
    const interval = setInterval(() => {
      fetchLiveFlights(false);
    }, intervalSec * 1000);
    return () => clearInterval(interval);
  }, [fetchLiveFlights, store.operationalSettings.refreshIntervalSeconds]);

  // Background Connection Monitoring, Staleness Detection & Auto Recovery
  useEffect(() => {
    const checkStatus = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setConnectionStatus('Disconnected');
        return;
      }
      if (isFetching) {
        setConnectionStatus('Syncing');
        return;
      }
      if (flightFeedCache.isFeedStale(60)) {
        setConnectionStatus('Stale Data');
        if (allFlightsRef.current.length > 0) {
          const sample = allFlightsRef.current[0];
          flightFeedCache.logStaleData(
            sample.flightNumber,
            sample.gateNumber || 'Unassigned',
            'Live Feed Staleness Monitor',
            Math.round((Date.now() - flightFeedCache.getLastSyncTimestamp()) / 1000)
          );
        }
        // Auto Recovery: Force live refresh to recover without user reload
        fetchLiveFlights(true);
      } else {
        setConnectionStatus('Live');
      }
    };

    const monitorInterval = setInterval(checkStatus, 5000);

    const handleOnline = () => {
      fetchLiveFlights(true);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchLiveFlights(true);
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(monitorInterval);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fetchLiveFlights, isFetching]);

  // Reactive DXB clock state: ticks every 30s and schedules an exact wake-up at 05:00 / 17:00 GST
  // so Live Shift (Auto) switches automatically without manual refresh.
  const [dxbNowMs, setDxbNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    let boundaryTimeout: ReturnType<typeof setTimeout> | null = null;

    const scheduleNextShiftBoundary = () => {
      if (boundaryTimeout) {
        clearTimeout(boundaryTimeout);
        boundaryTimeout = null;
      }
      const now = Date.now();
      const nextShiftEndMs = getShiftWindow('CURRENT', now).endMs;
      const nextMidnightMs = getDxbTodayWindow(now).endMs;
      const nextBoundaryMs = Math.min(nextShiftEndMs, nextMidnightMs);
      const delayMs = Math.max(250, nextBoundaryMs - now + 150);
      // Cap single timeout to avoid 32-bit timer overflow
      boundaryTimeout = setTimeout(() => {
        setDxbNowMs(Date.now());
        scheduleNextShiftBoundary();
      }, Math.min(delayMs, 24 * 60 * 60 * 1000));
    };

    const tickInterval = setInterval(() => {
      setDxbNowMs(Date.now());
    }, 30000);

    const handleVisibilityShiftSync = () => {
      if (document.visibilityState === 'visible') {
        setDxbNowMs(Date.now());
        scheduleNextShiftBoundary();
      }
    };

    scheduleNextShiftBoundary();
    document.addEventListener('visibilitychange', handleVisibilityShiftSync);

    return () => {
      clearInterval(tickInterval);
      if (boundaryTimeout) clearTimeout(boundaryTimeout);
      document.removeEventListener('visibilitychange', handleVisibilityShiftSync);
    };
  }, []);

  const isSearching = !!searchQuery.trim();
  const currentDxbShift = useMemo(() => getCurrentDxbShift(dxbNowMs), [dxbNowMs]);
  const todayWindow = useMemo(() => getDxbTodayWindow(dxbNowMs), [dxbNowMs]);
  const gateChangeIndicators = useGateChangeIndicators(todayWindow.dateKey);

  // Operational search window: during the night shift, extend into the next calendar day
  // (up to 05:00 GST) so early-morning departures (e.g. EK338 at 02:40) are searchable.
  const operationalSearchFlights = useMemo(() => {
    const todayWin = getDxbTodayWindow(dxbNowMs);
    const isNight = currentDxbShift === 'NIGHT';
    const endMs = isNight ? todayWin.startMs + 29 * 60 * 60 * 1000 : todayWin.endMs;
    const dxb = getAuthoritativeDxbNow(dxbNowMs);
    return (allFlights || []).filter((f) => {
      if (!f) return false;
      const scheduledMs = parseFlightScheduledDxb(f, { year: dxb.year, month: dxb.month });
      if (scheduledMs === null || isNaN(scheduledMs)) return false;
      return scheduledMs >= todayWin.startMs && scheduledMs < endMs;
    });
  }, [allFlights, dxbNowMs, currentDxbShift]);

  // Authorized Flight Dataset -> Deduplication -> Strict Dubai TODAY-only restriction [00:00, 24:00) GST.
  // Neither Normal Live Feed nor Global Search may bypass this calendar-day gate.
  const todayAuthorizedFlights = useMemo(
    () => filterFlightsToTodayInDxb(deduplicateFlights(allFlights), dxbNowMs),
    [allFlights, dxbNowMs]
  );

  // Action Plan flights (arrivals and departures) shown after the current shift boundary,
  // strictly clamped to TODAY's Dubai calendar day so tomorrow's flights never leak in.
  const afterShiftPlanFlights = useMemo(() => {
    const rawShiftFilter = String(
      Array.isArray(shiftFilter) ? shiftFilter[0] : shiftFilter || 'CURRENT'
    ).toUpperCase();
    if (rawShiftFilter === 'ALL') return [];
    const shiftWindow = getShiftWindow(shiftFilter, dxbNowMs);
    const nextWindow = getShiftWindow('CURRENT', shiftWindow.endMs + 60000);
    const maxEndMs = Math.min(nextWindow.endMs, todayWindow.endMs);
    if (shiftWindow.endMs >= maxEndMs) return [];
    const dxbNow = getAuthoritativeDxbNow(dxbNowMs);
    const inboundPlanFlights = new Set<string>();
    const outboundPlanFlights = new Set<string>();
    for (const plan of ECCOperationsService.getActionPlans()) {
      if (plan.inboundFlight) inboundPlanFlights.add(normalizeFlightNumber(plan.inboundFlight));
      if (plan.outboundFlight) outboundPlanFlights.add(normalizeFlightNumber(plan.outboundFlight));
    }
    const pre = filterByTerminal(filterByAirline(todayAuthorizedFlights, airlineFilter), terminalFilter);
    return pre.filter((f) => {
      const isDeparture = f.arrivalDepartureFlag === 'D' || f.aviation === 'departure';
      const planKeys = isDeparture ? outboundPlanFlights : inboundPlanFlights;
      if (!planKeys.has(normalizeFlightNumber(f.flightNumber))) return false;
      const scheduledMs = parseFlightScheduledDxb(f, { year: dxbNow.year, month: dxbNow.month });
      return (
        scheduledMs !== null &&
        scheduledMs >= shiftWindow.endMs &&
        scheduledMs < maxEndMs
      );
    });
  }, [todayAuthorizedFlights, airlineFilter, terminalFilter, shiftFilter, dxbNowMs, todayWindow.endMs]);

  // Path A — Normal Live Feed: TODAY -> Airline -> Terminal -> Selected Shift (+ same-day Action Plan after-shift flights)
  const normalBaseFilteredFlights = useMemo(() => {
    let result = operationalSearchFlights;
    result = filterByAirline(result, airlineFilter);
    result = filterByTerminal(result, terminalFilter);
    const shiftFiltered = filterByShift(result, shiftFilter, dxbNowMs);
    if (afterShiftPlanFlights.length > 0) {
      const inShiftIds = new Set(shiftFiltered.map((f) => f.aodbUniqueField));
      return [
        ...shiftFiltered,
        ...afterShiftPlanFlights.filter((f) => !inShiftIds.has(f.aodbUniqueField)),
      ];
    }
    return shiftFiltered;
  }, [operationalSearchFlights, airlineFilter, terminalFilter, shiftFilter, afterShiftPlanFlights, dxbNowMs]);

  // Path B — Global Flight Search: TODAY -> Independent Global Search (ignores shift, airline, terminal, area, concourse, completion filters)
  const globalSearchResults = useMemo(() => {
    if (!isSearching) return [];
    return searchFlights(allFlights, searchQuery, dxbNowMs, {
      ignoreMaxWindow: true,
      todayOnly: false,
    });
  }, [allFlights, searchQuery, isSearching, dxbNowMs]);

  // Shared active filter context passed to panels so Global Search can explain why a match is outside the current view
  const activeSearchContext = useMemo(
    () => ({
      airlineFilter,
      terminalFilter,
      shiftFilter,
      hideCompleted,
      autoHideThresholdMinutes: store.operationalSettings.autoHideThresholdMinutes ?? 10,
      dxbNowMs,
    }),
    [airlineFilter, terminalFilter, shiftFilter, hideCompleted, store.operationalSettings.autoHideThresholdMinutes, dxbNowMs]
  );

  // Count of completed (arrived + departed + overdue > threshold) flights matching active normal view filters
  const completedHiddenCount = useMemo(() => {
    const threshold = store.operationalSettings.autoHideThresholdMinutes ?? 10;
    return normalBaseFilteredFlights.filter((f) => isCompletedFlight(f, dxbNowMs, threshold)).length;
  }, [normalBaseFilteredFlights, dxbNowMs, store.operationalSettings.autoHideThresholdMinutes]);

  // Active dataset: Global Search bypasses all display filters; Normal View applies hideCompleted rule
  const filteredFlights = useMemo(() => {
    const threshold = store.operationalSettings.autoHideThresholdMinutes ?? 10;
    const activeOnly = isSearching
      ? globalSearchResults
      : filterCompletedFlights(normalBaseFilteredFlights, hideCompleted, threshold, dxbNowMs);
    return sortFlightsByCountdown(activeOnly, dxbNowMs);
  }, [isSearching, globalSearchResults, normalBaseFilteredFlights, hideCompleted, dxbNowMs, store.operationalSettings.autoHideThresholdMinutes]);

  // Module 1: Arrivals (reference-equality memoized)
  const arrivalFlights = useMemo(() => {
    return flightFeedCache.getMemoizedArrivals(filteredFlights);
  }, [filteredFlights, store.lastUpdated]);

  // Module 2: Departures (reference-equality memoized)
  const departureFlights = useMemo(() => {
    return flightFeedCache.getMemoizedDepartures(filteredFlights);
  }, [filteredFlights, store.lastUpdated]);

  useEffect(() => {
    setDisplayedDepartureFlights(departureFlights);
  }, [departureFlights]);

  // Module 3: Connection Alerts
  const connectionAlerts = useMemo(() => {
    return deriveConnectionAlerts(filteredFlights);
  }, [filteredFlights, store.lastUpdated]);

  // Summary counts for filter bar
  const counts = useMemo(() => {
    return {
      total: filteredFlights.length,
      arrivals: arrivalFlights.length,
      departures: departureFlights.length,
      alerts: connectionAlerts.length,
    };
  }, [filteredFlights.length, arrivalFlights.length, departureFlights.length, connectionAlerts.length]);

  const { effectiveTheme } = useEffectiveTheme();
  const userPrefs = useUserPreferences();
  const currentFontFamilyClass = `font-family-${userPrefs.layoutPreferences?.fontFamily || store.operationalSettings.fontFamily || 'jakarta'}`;
  const currentThemeClass = `theme-${effectiveTheme}`;
  const currentDensityClass = `density-${userPrefs.layoutPreferences?.density || store.operationalSettings.density || 'comfortable'}`;
  const currentAccentClass = `accent-${userPrefs.layoutPreferences?.accentColor || store.operationalSettings.accentColor || 'amber'}`;

  return (
    <div className={`min-h-screen w-full max-w-full overflow-x-hidden bg-[var(--theme-bg)] text-[var(--theme-text)] flex flex-col ${currentFontFamilyClass} ${currentThemeClass} ${currentDensityClass} ${currentAccentClass} selection:bg-amber-500/30 selection:text-amber-200`}>
      {/* Professional Top Bar with Settings access & Integrated Chat Bar */}
      <Header
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab === 'chat') {
            setIsChatDrawerOpen((prev) => !prev);
            chat.clearUnread();
          } else {
            setActiveTab(tab);
            // Auto close drawer on mobile when switching to flight feed tabs
            setIsChatDrawerOpen(false);
          }
        }}
        lastFetchedAt={lastFetchedAt}
        isFetching={isFetching}
        onRefresh={() => fetchLiveFlights(true)}
        feedError={feedError}
        totalFlightsCount={allFlights.length}
        syncIntervalSeconds={store.operationalSettings.refreshIntervalSeconds || 60}
        secondsUntilSyncOverride={chat.secondsUntilAodbSync}
        aodbSyncedAt={chat.aodbStreamSyncedAt}
        syncCycle={chat.aodbSyncCycle}
        unreadChatCount={chat.unreadCount}
        onlineUsersCount={chat.users.length}
        isChatDrawerOpen={isChatDrawerOpen}
        onToggleChatDrawer={() => {
          setIsChatDrawerOpen((prev) => !prev);
          chat.clearUnread();
        }}
        currentChannelName={chat.currentChannel}
        onTogglePip={() => setIsPipOpen((prev) => !prev)}
        isPipOpen={isPipOpen}
        onOpenPagingPlacard={() => openTool?.(PAGING_PLACARD_TOOL_ID)}
        onOpenQuickMap={() => setQuickMapModal({ isOpen: true })}
        onOpenDeveloperCenter={() => openTool(DXB_OPS_DEVELOPER_TOOL_ID)}
      />

      {/* Filter Bar with Shift, Airline, Day, Terminal, Hide Box, Search & Counters */}
      {activeTab !== 'settings' && activeTab !== 'chat' && activeTab !== 'action_plan' && (
        <FilterBar
          airlineFilter={airlineFilter}
          onAirlineChange={setAirlineFilter}
          terminalFilter={terminalFilter}
          onTerminalChange={setTerminalFilter}
          onOpenTerminalDebug={() => openTool(DXB_OPS_DEVELOPER_TOOL_ID)}
          dayFilter={dayFilter}
          onDayChange={setDayFilter}
          shiftFilter={shiftFilter}
          onShiftChange={setShiftFilter}
          currentDxbShift={currentDxbShift}
          hideCompleted={hideCompleted}
          onHideCompletedChange={setHideCompleted}
          completedHiddenCount={completedHiddenCount}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          suggestionFlights={allFlights}
          counts={counts}
          totalUnfilteredCount={allFlights.length}
          compact
        />
      )}

      {/* Main Operations Canvas */}
      <main className="flex-1 w-full max-w-full min-w-0 px-2.5 pt-2.5 pb-20 sm:px-6 sm:py-4 overflow-x-hidden">
        {/* Gate Change Monitor alerts (inline in the page flow, never over header controls) */}
        <div id="gate-monitor-alert-slot" className="w-full max-w-full min-w-0" />

        {/* Extra bottom space is added inside the alert area so banner buttons scroll clear of the fixed bottom navigation. */}

        {/* Live Operations Feed Broadcast Banner (Configurable in Control Settings & Synced every 60s) */}
        {store.operationalSettings.showFeedBanner !== false &&
          activeTab !== 'settings' &&
          activeTab !== 'chat' &&
          activeTab !== 'action_plan' && (
          <div className="mb-3">
            <FeedBroadcastBanner
              mode={chat.aoccBroadcast?.mode || store.operationalSettings.bannerMode || 'INFO'}
              text={chat.aoccBroadcast?.text || store.operationalSettings.bannerText}
              marquee={
                chat.aoccBroadcast !== null && chat.aoccBroadcast !== undefined
                  ? chat.aoccBroadcast.marquee
                  : store.operationalSettings.bannerMarquee
              }
              syncCycle={chat.aodbSyncCycle}
              syncedAt={chat.aodbStreamSyncedAt}
              secondsUntilNextSync={chat.secondsUntilAodbSync}
              updatedBy={chat.aoccBroadcast?.updatedBy}
              onTransmitBroadcast={chat.transmitAoccBroadcast}
              onOpenSettings={() => setActiveTab('settings')}
              compact={true}
            />
          </div>
        )}

        {activeTab === 'action_plan' ? (
          <div className="min-h-[720px] w-full max-w-full min-w-0">
            <ScopedToolErrorBoundary toolLabel="Action Plan">
              <Suspense fallback={<div className="p-6 text-xs font-mono text-[var(--theme-text-secondary)]">Loading Action Plan...</div>}>
                <OperationsFollowUpCenter
                  liveFlights={allFlights}
                  onOpenPagingPlacard={() => openTool?.(PAGING_PLACARD_TOOL_ID)}
                  initialSubTab="action_plan"
                  standaloneActionPlan
                />
              </Suspense>
            </ScopedToolErrorBoundary>
          </div>
        ) : isLoading ? (
          <div className="flex flex-col items-center justify-center min-h-[50vh] text-center">
            <Loader2 className="w-8 h-8 text-amber-500 animate-spin mb-3" />
            <h2 className="text-sm sm:text-base font-bold text-[var(--theme-text)] uppercase tracking-wider font-mono">
              Connecting to DXB Live AODB Feed
            </h2>
            <p className="text-xs text-[var(--theme-text-secondary)] mt-1 font-mono">
              Retrieving live flight records from Dubai International Airport...
            </p>
          </div>
        ) : feedError && allFlights.length === 0 ? (
          <EmptyOrUnavailable
            mode="unavailable"
            message={feedError}
            onRetry={() => fetchLiveFlights(true)}
          />
        ) : (
          <div className="space-y-4 w-full max-w-full min-w-0">
            {/* Compact Global Search notice (preserves active filters unchanged while searching) */}
            {isSearching && (
              <div
                role="status"
                aria-live="polite"
                className={`flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2 rounded-xl border text-xs font-mono ${
                  filteredFlights.length === 0
                    ? 'bg-rose-500/10 border-rose-500/40 text-rose-500'
                    : 'bg-sky-500/10 border-sky-500/40 text-sky-500'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="font-bold uppercase tracking-wider">
                    {filteredFlights.length === 0 ? 'Flight Not Found' : 'Global Search Active'}
                  </span>
                  <span className="text-[var(--theme-text)] font-sans truncate">
                    {filteredFlights.length === 0
                      ? `No authorized flights operating today (${todayWindow.displayDate} GST) match "${searchQuery.trim()}".`
                      : `Showing ${filteredFlights.length} match${filteredFlights.length === 1 ? '' : 'es'} for "${searchQuery.trim()}" operating today (${todayWindow.displayDate} GST; active filters preserved).`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-2.5 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-card)] text-[var(--theme-text)] hover:bg-[var(--theme-hover)] font-sans font-semibold text-xs cursor-pointer shrink-0"
                >
                  Clear Search
                </button>
              </div>
            )}

            {/* View Tab Router */}
            {activeTab === 'all' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 w-full max-w-full min-w-0">
                {/* Module 1: Arrivals Panel */}
                {store.operationalSettings.showArrivalsPanel !== false && (
                  <div className="min-h-[480px] w-full max-w-full min-w-0">
                    <ArrivalsPanel
                      flights={arrivalFlights}
                      allFlights={allFlights}
                      gateChangeIndicators={gateChangeIndicators}
                      feedUnavailable={!!feedError && allFlights.length === 0}
                      onRetry={() => fetchLiveFlights(true)}
                      hideArrived={hideCompleted}
                      onToggleHideArrived={() => setHideCompleted((prev) => !prev)}
                      onQuickMap={handleOpenQuickMap}
                      isAoccOverview={true}
                      shiftFilter={shiftFilter}
                      isSearching={isSearching}
                      searchQuery={searchQuery}
                      activeSearchContext={activeSearchContext}
                    />
                  </div>
                )}

                {/* Module 2: Departures Panel */}
                {store.operationalSettings.showDeparturesPanel !== false && (
                  <div className="min-h-[480px] w-full max-w-full min-w-0">
                    <DeparturesPanel
                      flights={departureFlights}
                      allFlights={allFlights}
                      gateChangeIndicators={gateChangeIndicators}
                      feedUnavailable={!!feedError && allFlights.length === 0}
                      onRetry={() => fetchLiveFlights(true)}
                      hideDeparted={hideCompleted}
                      onToggleHideDeparted={() => setHideCompleted((prev) => !prev)}
                      onQuickMap={handleOpenQuickMap}
                      isAoccOverview={true}
                      shiftFilter={shiftFilter}
                      isSearching={isSearching}
                      searchQuery={searchQuery}
                      activeSearchContext={activeSearchContext}
                    />
                  </div>
                )}

                {/* Connection Alerts: compact summary strip on Overview. Full table stays on Alerts tab. */}
                {store.operationalSettings.showConnectionAlertsModule !== false && (
                  <div className="lg:col-span-2 w-full max-w-full min-w-0">
                    <button
                      type="button"
                      onClick={() => setActiveTab('alerts')}
                      aria-label={`Connection alerts: ${connectionAlerts.length} total, ${connectionAlerts.filter((a) => a.severity === 'critical').length} critical. Open Alerts tab.`}
                      className="w-full min-h-[44px] flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-card)] text-left shadow-sm hover:shadow-md hover:bg-[var(--theme-hover)] transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 cursor-pointer"
                    >
                      <span className="text-xs sm:text-sm text-[var(--theme-text)]">
                        <span className="font-bold">Connection alerts:</span>{' '}
                        {connectionAlerts.length} total
                        {connectionAlerts.some((a) => a.severity === 'critical') && (
                          <>
                            {' · '}
                            <span className="font-bold text-rose-600">
                              {connectionAlerts.filter((a) => a.severity === 'critical').length} critical
                            </span>
                          </>
                        )}
                      </span>
                      <span className="text-xs font-semibold text-amber-600">View alerts →</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'arrivals' && (
              <div className="min-h-[680px] w-full max-w-full min-w-0">
                <ArrivalsPanel
                  flights={arrivalFlights}
                  allFlights={allFlights}
                  gateChangeIndicators={gateChangeIndicators}
                  feedUnavailable={!!feedError && allFlights.length === 0}
                  onRetry={() => fetchLiveFlights(true)}
                  hideArrived={hideCompleted}
                  onToggleHideArrived={() => setHideCompleted((prev) => !prev)}
                  onQuickMap={handleOpenQuickMap}
                  isAoccOverview={false}
                  shiftFilter={shiftFilter}
                  isSearching={isSearching}
                  searchQuery={searchQuery}
                  activeSearchContext={activeSearchContext}
                />
              </div>
            )}

            {activeTab === 'departures' && (
              <div className="min-h-[680px] w-full max-w-full min-w-0">
                <DeparturesPanel
                  flights={departureFlights}
                  allFlights={allFlights}
                  gateChangeIndicators={gateChangeIndicators}
                  feedUnavailable={!!feedError && allFlights.length === 0}
                  onRetry={() => fetchLiveFlights(true)}
                  hideDeparted={hideCompleted}
                  onToggleHideDeparted={() => setHideCompleted((prev) => !prev)}
                  onQuickMap={handleOpenQuickMap}
                  isAoccOverview={false}
                  shiftFilter={shiftFilter}
                  isSearching={isSearching}
                  searchQuery={searchQuery}
                  activeSearchContext={activeSearchContext}
                />
              </div>
            )}

            {activeTab === 'alerts' && (
              <div className="min-h-[680px] w-full max-w-full min-w-0">
                <ConnectionAlertsPanel
                  alerts={connectionAlerts}
                  feedUnavailable={!!feedError && allFlights.length === 0}
                  onRetry={() => fetchLiveFlights(true)}
                  onQuickMap={handleOpenQuickMap}
                  afterShiftFlights={afterShiftPlanFlights}
                  shiftFilter={shiftFilter}
                />
              </div>
            )}

            {/* Operations Follow-Up Center & ECC Universal Engine */}
            {activeTab === 'followup' && (
              <div className="min-h-[720px] w-full max-w-full min-w-0">
                <ScopedToolErrorBoundary toolLabel="Follow-Up & ECC Center">
                  <Suspense fallback={<div className="p-6 text-xs font-mono text-[var(--theme-text-secondary)]">Loading Follow-Up &amp; ECC Center...</div>}>
                    <OperationsFollowUpCenter
                      liveFlights={allFlights}
                      onOpenPagingPlacard={() => openTool?.(PAGING_PLACARD_TOOL_ID)}
                    />
                  </Suspense>
                </ScopedToolErrorBoundary>
              </div>
            )}

            {/* AOCC Live Communications Center */}
            {activeTab === 'chat' && (
              <ScopedToolErrorBoundary toolLabel="AOCC Chat">
                <Suspense fallback={<div className="p-6 text-xs font-mono text-[var(--theme-text-secondary)]">Loading AOCC Chat...</div>}>
                  <ChatView
                    users={chat.users}
                    messages={chat.messages}
                    allMessages={chat.allMessages}
                    pinnedMessages={chat.pinnedMessages}
                    currentChannel={chat.currentChannel}
                    onSelectChannel={chat.setCurrentChannel}
                    currentUser={chat.currentUser}
                    hasJoined={chat.hasJoined}
                    onJoin={chat.joinChat}
                    onLogout={chat.logout}
                    isConnected={chat.isConnected}
                    typingUsers={chat.typingUsers}
                    onSendMessage={chat.sendMessage}
                    onUpdateProfile={chat.updateProfile}
                    onStatusChange={chat.setStatus}
                    onSetTyping={chat.setTyping}
                    onPinMessage={chat.pinMessage}
                    liveFlights={allFlights}
                    onQuickMap={handleOpenQuickMap}
                    onSelectFlightModal={(flight) => setSelectedFlight(flight)}
                    startPrivateChat={chat.startPrivateChat}
                    closePrivateChat={chat.closePrivateChat}
                    activeDmUser={chat.activeDmUser}
                    directMessages={chat.directMessages}
                    onSendBuzz={chat.sendBuzz}
                  />
                </Suspense>
              </ScopedToolErrorBoundary>
            )}

            {/* Direct Operational Settings & Mapping Manager */}
            {activeTab === 'settings' && (
              <div className="min-h-[680px]">
                <ScopedToolErrorBoundary toolLabel="Control Settings">
                  <Suspense fallback={<div className="p-6 text-xs font-mono text-[var(--theme-text-secondary)]">Loading Control Settings...</div>}>
                    <SettingsPanel
                      currentUser={chat.currentUser}
                      hasJoined={chat.hasJoined}
                      onJoin={chat.joinChat}
                      onUpdateProfile={chat.updateProfile}
                      onLogout={chat.logout}
                      onStatusChange={chat.setStatus}
                      users={chat.users}
                      onOpenPlacardTool={() => openTool(PAGING_PLACARD_TOOL_ID)}
                      onOpenDeveloperTool={() => openTool(DXB_OPS_DEVELOPER_TOOL_ID)}
                    />
                  </Suspense>
                </ScopedToolErrorBoundary>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Floating Collapsible AOCC Chat Drawer */}
      {activeTab !== 'chat' && isChatDrawerOpen && (
        <ScopedToolErrorBoundary toolLabel="Chat Drawer">
          <Suspense fallback={null}>
            <ChatDrawer
              isOpen={isChatDrawerOpen}
              onToggle={() => setIsChatDrawerOpen((prev) => !prev)}
              onOpenFullTab={() => {
                setIsChatDrawerOpen(false);
                setActiveTab('chat');
                chat.clearUnread();
              }}
              users={chat.users}
              messages={chat.messages}
              currentChannel={chat.currentChannel}
              onSelectChannel={chat.setCurrentChannel}
              currentUser={chat.currentUser}
              hasJoined={chat.hasJoined}
              onJoin={chat.joinChat}
              onLogout={chat.logout}
              unreadCount={chat.unreadCount}
              onClearUnread={chat.clearUnread}
              onSendMessage={chat.sendMessage}
              onStatusChange={chat.setStatus}
              startPrivateChat={chat.startPrivateChat}
              closePrivateChat={chat.closePrivateChat}
              activeDmUser={chat.activeDmUser}
              directMessages={chat.directMessages}
              onSendBuzz={chat.sendBuzz}
            />
          </Suspense>
        </ScopedToolErrorBoundary>
      )}

      {/* High-Priority Buzz Attention Alert Banner */}
      {chat.buzzAlert && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[100000] bg-rose-600 border-2 border-amber-400 text-[var(--theme-text)] px-4 sm:px-6 py-2.5 sm:py-3 rounded-2xl shadow-2xl flex items-center gap-3 animate-bounce font-mono text-xs sm:text-sm max-w-[calc(100vw-2rem)] w-fit">
          <span className="text-xl">⚡</span>
          <div>
            <strong>ATTENTION BUZZ:</strong> {chat.buzzAlert.senderName} is buzzing you for immediate operational attention!
          </div>
        </div>
      )}

      {/* Picture-in-Picture (PiP) Always on Top / Full App Screen Window */}
      {isPipOpen && (
        <div
          className={
            isPipMaximized
              ? 'fixed inset-0 z-[99999] w-full max-w-full h-full max-h-full bg-[var(--theme-bg)] flex flex-col animate-in fade-in duration-200'
              : 'fixed bottom-4 sm:bottom-6 left-4 sm:left-6 right-4 sm:right-auto z-[99999] w-auto sm:w-[540px] max-w-[calc(100vw-2rem)] h-[560px] sm:h-[620px] max-h-[calc(100vh-2rem)] bg-[var(--theme-bg)] border-2 border-amber-500 rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200'
          }
        >
          <div className="bg-[var(--theme-card)] border-b border-[var(--theme-border)] px-4 py-2.5 flex items-center justify-between shrink-0 gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <h3 className="text-xs font-bold text-[var(--theme-text)] font-mono flex items-center gap-1.5">
                <span>DXB Live View</span>
              </h3>
            </div>

            {/* PiP Tabs: Arrivals / Departures / Alerts / Chat */}
            <div className="hidden sm:flex items-center gap-1 bg-[var(--theme-bg)] p-1 rounded-lg border border-[var(--theme-border)] text-xs">
              <button
                onClick={() => setPipTab('arrivals')}
                className={`px-2.5 py-0.5 rounded font-mono font-semibold transition-colors ${
                  pipTab === 'arrivals' ? 'bg-emerald-500 text-[var(--theme-on-warning)]' : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text)]'
                }`}
              >
                Arrivals
              </button>
              <button
                onClick={() => setPipTab('departures')}
                className={`px-2.5 py-0.5 rounded font-mono font-semibold transition-colors ${
                  pipTab === 'departures' ? 'bg-sky-500 text-[var(--theme-on-warning)]' : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text)]'
                }`}
              >
                Departures
              </button>
              <button
                onClick={() => setPipTab('alerts')}
                className={`px-2.5 py-0.5 rounded font-mono font-semibold transition-colors ${
                  pipTab === 'alerts' ? 'bg-amber-500 text-[var(--theme-on-warning)]' : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text)]'
                }`}
              >
                Alerts
              </button>
              <button
                onClick={() => setPipTab('chat')}
                className={`px-2.5 py-0.5 rounded font-mono font-semibold transition-colors flex items-center gap-1 ${
                  pipTab === 'chat' ? 'bg-purple-500 text-[var(--theme-on-warning)]' : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text)]'
                }`}
              >
                <span>💬</span> Chat
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handlePopoutDesktopWindow}
                className="hidden lg:flex items-center gap-1 text-[10px] font-mono px-2 py-1 rounded bg-amber-500 hover:bg-amber-400 text-[var(--theme-on-warning)] font-bold transition-colors cursor-pointer"
                title="Open into separate Desktop Window"
              >
                <span>🖥️</span> Desktop Window
              </button>
              <button
                onClick={() => setIsPipMaximized((prev) => !prev)}
                className="w-7 h-7 rounded bg-[var(--theme-card-secondary)] hover:bg-[var(--theme-hover)] text-[var(--theme-text)] flex items-center justify-center font-bold text-xs transition-colors cursor-pointer"
                title={isPipMaximized ? 'Restore PiP Window Size' : 'Full App Screen Mode'}
              >
                {isPipMaximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
              <button
                onClick={() => {
                  setIsPipOpen(false);
                  setIsPipMaximized(false);
                }}
                className="w-7 h-7 rounded bg-[var(--theme-card-secondary)] hover:bg-rose-600 text-[var(--theme-text-secondary)] hover:text-[var(--theme-on-accent)] flex items-center justify-center font-bold text-xs transition-colors cursor-pointer"
                title="Close PiP Window"
              >
                ×
              </button>
            </div>
          </div>

          {/* Mobile PiP Tabs */}
          <div className="flex sm:hidden items-center justify-around bg-[var(--theme-card)]/80 p-1.5 border-b border-[var(--theme-border)] text-xs">
            <button
              onClick={() => setPipTab('arrivals')}
              className={`px-2 py-1 rounded font-mono font-semibold ${pipTab === 'arrivals' ? 'bg-emerald-500 text-[var(--theme-on-warning)]' : 'text-[var(--theme-text-secondary)]'}`}
            >
              Arrivals
            </button>
            <button
              onClick={() => setPipTab('departures')}
              className={`px-2 py-1 rounded font-mono font-semibold ${pipTab === 'departures' ? 'bg-sky-500 text-[var(--theme-on-warning)]' : 'text-[var(--theme-text-secondary)]'}`}
            >
              Departures
            </button>
            <button
              onClick={() => setPipTab('alerts')}
              className={`px-2 py-1 rounded font-mono font-semibold ${pipTab === 'alerts' ? 'bg-amber-500 text-[var(--theme-on-warning)]' : 'text-[var(--theme-text-secondary)]'}`}
            >
              Alerts
            </button>
            <button
              onClick={() => setPipTab('chat')}
              className={`px-2 py-1 rounded font-mono font-semibold ${pipTab === 'chat' ? 'bg-purple-500 text-[var(--theme-on-warning)]' : 'text-[var(--theme-text-secondary)]'}`}
            >
              Chat
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 scrollbar-thin bg-[var(--theme-bg)]">
            {pipTab === 'arrivals' && (
              <ArrivalsPanel
                flights={allFlights.filter((f) => f.arrivalDepartureFlag === 'A')}
                allFlights={allFlights}
                gateChangeIndicators={gateChangeIndicators}
                onQuickMap={handleOpenQuickMap}
              />
            )}
            {pipTab === 'departures' && (
              <DeparturesPanel
                flights={allFlights.filter((f) => f.arrivalDepartureFlag === 'D')}
                allFlights={allFlights}
                gateChangeIndicators={gateChangeIndicators}
                onQuickMap={handleOpenQuickMap}
              />
            )}
            {pipTab === 'alerts' && (
              <ConnectionAlertsPanel
                alerts={connectionAlerts}
                onQuickMap={handleOpenQuickMap}
              />
            )}
            {pipTab === 'chat' && (
              <ScopedToolErrorBoundary toolLabel="PiP Chat">
                <Suspense fallback={<div className="p-4 text-xs font-mono text-[var(--theme-text-secondary)]">Loading Chat...</div>}>
                  <ChatView
                    users={chat.users}
                    messages={chat.messages}
                    allMessages={chat.allMessages}
                    pinnedMessages={chat.pinnedMessages}
                    currentChannel={chat.currentChannel}
                    onSelectChannel={chat.setCurrentChannel}
                    currentUser={chat.currentUser}
                    hasJoined={chat.hasJoined}
                    onJoin={chat.joinChat}
                    onLogout={chat.logout}
                    isConnected={chat.isConnected}
                    typingUsers={chat.typingUsers}
                    onSendMessage={chat.sendMessage}
                    onUpdateProfile={chat.updateProfile}
                    onStatusChange={chat.setStatus}
                    onSetTyping={chat.setTyping}
                    onPinMessage={chat.pinMessage}
                    liveFlights={allFlights}
                    onQuickMap={(stand, gate, direction, flightNum) => handleOpenQuickMap(stand, gate, direction, flightNum)}
                    onSelectFlightModal={(flight) => setSelectedFlight(flight)}
                    startPrivateChat={chat.startPrivateChat}
                    closePrivateChat={chat.closePrivateChat}
                    activeDmUser={chat.activeDmUser}
                    directMessages={chat.directMessages}
                    onSendBuzz={chat.sendBuzz}
                    editMessage={chat.editMessage}
                    deleteMessage={chat.deleteMessage}
                  />
                </Suspense>
              </ScopedToolErrorBoundary>
            )}
          </div>
        </div>
      )}

      {/* Flight Details Inspector Modal */}
      {selectedFlight && (
        <ScopedToolErrorBoundary toolLabel="Flight Details">
          <Suspense fallback={null}>
            <FlightDetailsModal
              flight={selectedFlight}
              allFlights={allFlights}
              isOpen={!!selectedFlight}
              onClose={() => setSelectedFlight(null)}
              onQuickMap={handleOpenQuickMap}
            />
          </Suspense>
        </ScopedToolErrorBoundary>
      )}

      {/* Global Quick Map Modal */}
      {quickMapModal.isOpen && (
        <ScopedToolErrorBoundary toolLabel="Quick Map">
          <Suspense fallback={null}>
            <QuickMapModal
              isOpen={quickMapModal.isOpen}
              onClose={() => setQuickMapModal({ isOpen: false })}
              initialStand={quickMapModal.stand}
              initialGate={quickMapModal.gate}
              initialDirection={quickMapModal.direction}
              flightNumber={quickMapModal.flightNumber}
              onFlightAssigned={handleFlightAssigned}
            />
          </Suspense>
        </ScopedToolErrorBoundary>
      )}

      {/* Animated New Message Notification Toast */}
      {chat.latestIncomingMessage && (
        <div
          onClick={() => {
            if (chat.latestIncomingMessage?.channel) {
              chat.setCurrentChannel(chat.latestIncomingMessage.channel as any);
              setIsChatDrawerOpen(true);
            }
          }}
          className="fixed top-20 right-3 sm:right-6 left-3 sm:left-auto z-[100] animate-bounce bg-[var(--theme-card)] border-2 border-amber-400 text-[var(--theme-text)] px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-3 cursor-pointer max-w-sm backdrop-blur-md"
        >
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400 flex items-center justify-center text-amber-400 shrink-0">
            <MessageSquare className="w-5 h-5 animate-pulse" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-amber-300 font-mono flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>New Message From</span>
              <span className="text-[var(--theme-text)] underline">{chat.latestIncomingMessage.senderName}</span>
            </div>
            <div className="text-xs text-[var(--theme-text)] truncate font-sans mt-0.5">
              {chat.latestIncomingMessage.text}
            </div>
          </div>
        </div>
      )}

      {/* Floating Tools Action Dock -> DXB OPS Workspace Hub */}
      <FloatingToolsDock
        onOpenQuickMap={() => setQuickMapModal({ isOpen: true })}
        onTogglePip={() => setIsPipOpen((prev) => !prev)}
        isPipOpen={isPipOpen}
        activeTab={activeTab}
        onNavigateTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'chat') {
            setIsChatDrawerOpen(false);
            chat.clearUnread();
          }
        }}
      />

      <GateChangeMonitor
        currentUser={chat.currentUser}
        airlineFilter={airlineFilter}
        terminalFilter={terminalFilter}
        shiftFilter={shiftFilter}
        compactInline={activeTab === 'all' || activeTab === 'arrivals' || activeTab === 'departures' || activeTab === 'action_plan'}
      />
    </div>
  );
}

function FloatingPlacardToolWrapper({
  windowId,
  windowState,
  onClose,
  registerUnsavedChecker,
  unregisterUnsavedChecker,
}: {
  windowId: string;
  windowState?: FloatingWindowState;
  onClose: () => void;
  registerUnsavedChecker?: (windowId: string, checker: () => boolean) => void;
  unregisterUnsavedChecker?: (windowId: string) => void;
}) {
  const liveFlights = useGlobalLiveFlights();
  return (
    <PagingPlacardTool
      windowId={windowId}
      windowState={windowState}
      onClose={onClose}
      liveFlights={liveFlights}
      registerUnsavedChecker={registerUnsavedChecker}
      unregisterUnsavedChecker={unregisterUnsavedChecker}
    />
  );
}

function FloatingOperationsFollowUpWrapper({
  onClose,
  onOpenPagingPlacard,
  initialSubTab = 'dashboard',
  initialIttFilter = false,
}: {
  onClose?: () => void;
  onOpenPagingPlacard: () => void;
  initialSubTab?: 'dashboard' | 'action_plan' | 'ti_data' | 'validation_reports' | 'logs' | 'ai_assistant';
  initialIttFilter?: boolean;
}) {
  const liveFlights = useGlobalLiveFlights();
  return (
    <OperationsFollowUpCenter
      liveFlights={liveFlights}
      onClose={onClose}
      onOpenPagingPlacard={onOpenPagingPlacard}
      isFloatingWindow={true}
      initialSubTab={initialSubTab}
      initialIttFilter={initialIttFilter}
    />
  );
}

const LazyToolFallback = (
  <div className="flex items-center justify-center h-full min-h-[200px] text-xs font-mono text-[var(--theme-text-secondary)]">
    Loading workspace tool...
  </div>
);

export default function App() {
  return (
    <GlobalThemeRegistry>
      <FloatingWindowManager
        renderToolContent={(toolId, windowId, onClose, registerUnsavedChecker, unregisterUnsavedChecker, openTool, windowState) => {
          const wrapSuspense = (node: React.ReactNode, label?: string) => (
            <ScopedToolErrorBoundary toolLabel={label}>
              <Suspense fallback={LazyToolFallback}>{node}</Suspense>
            </ScopedToolErrorBoundary>
          );
          if (toolId === PAGING_PLACARD_TOOL_ID) {
            return (
              <ScopedToolErrorBoundary toolLabel="Paging Placard">
                <FloatingPlacardToolWrapper
                  windowId={windowId}
                  windowState={windowState}
                  onClose={onClose}
                  registerUnsavedChecker={registerUnsavedChecker}
                  unregisterUnsavedChecker={unregisterUnsavedChecker}
                />
              </ScopedToolErrorBoundary>
            );
          }
          if (toolId === DXB_OPS_DEVELOPER_TOOL_ID) {
            return wrapSuspense(
              <DxbOpsDeveloperCenter
                onClose={onClose}
                isFloatingWindow={true}
              />
            );
          }
          if (toolId === OPERATIONS_FOLLOW_UP_TOOL_ID) {
            return wrapSuspense(
              <FloatingOperationsFollowUpWrapper
                onClose={onClose}
                onOpenPagingPlacard={() => openTool?.(PAGING_PLACARD_TOOL_ID)}
              />
            );
          }
          if (toolId === ACTION_PLAN_TOOL_ID) {
            return wrapSuspense(
              <FloatingOperationsFollowUpWrapper
                onClose={onClose}
                onOpenPagingPlacard={() => openTool?.(PAGING_PLACARD_TOOL_ID)}
                initialSubTab="action_plan"
              />
            );
          }
          if (toolId === DESIGN_MD_STUDIO_TOOL_ID) {
            return wrapSuspense(
              <DesignMdStudio
                onClose={onClose}
                isFloatingWindow={true}
              />
            );
          }
          if (toolId === GOOGLE_EXCEL_TOOL_ID) {
            return wrapSuspense(
              <GoogleExcelTool
                onClose={onClose}
                isFloatingWindow={true}
                windowId={windowId}
                registerUnsavedChecker={registerUnsavedChecker}
                unregisterUnsavedChecker={unregisterUnsavedChecker}
              />
            );
          }
          if (toolId === NOTEBOOK_TEXT_TOOL_ID) {
            return wrapSuspense(
              <NotebookTextTool
                onClose={onClose}
                isFloatingWindow={true}
                windowId={windowId}
                registerUnsavedChecker={registerUnsavedChecker}
                unregisterUnsavedChecker={unregisterUnsavedChecker}
              />
            );
          }
          if (toolId === ITT_BUS_TOOL_ID) {
            return wrapSuspense(
              <IttBusOperationsScreen />
            );
          }
          return null;
        }}
      >
        <AppWorkspaceContent />
        <GlobalPrintPortal />
      </FloatingWindowManager>
    </GlobalThemeRegistry>
  );
}
