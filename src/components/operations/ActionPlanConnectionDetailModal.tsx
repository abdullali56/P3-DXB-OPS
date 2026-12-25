/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Layers, X } from 'lucide-react';
import { ActionPlanRecord } from '../../types/eccOperations';
import { DxbRawFlight } from '../../types/flight';
import {
  MatchedActionPlanConnection,
  buildPlacardArrangementFromActionPlan,
  selectActionPlanConnectionDetail,
} from '../../utils/flightActionPlanSelector';
import { setPlacardPrefillArrangement } from '../../utils/liveFlightsStore';
import { formatActionPlanDateLabel } from '../../utils/actionPlanArrivalEnrichment';
import { useDXBTheme } from '../../utils/themeSystem';
import { ActionPlanConnectionDetailView } from '../flight-details/ActionPlanConnectionDetailView';

export interface ActionPlanConnectionDetailModalProps {
  selectedPlan: ActionPlanRecord | null;
  liveFlights: DxbRawFlight[];
  onClose: () => void;
  onOpenPagingPlacard?: () => void;
}

export const ActionPlanConnectionDetailModal: React.FC<ActionPlanConnectionDetailModalProps> = ({
  selectedPlan,
  liveFlights,
  onClose,
  onOpenPagingPlacard,
}) => {
  useDXBTheme();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!selectedPlan) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15000);
    return () => window.clearInterval(id);
  }, [selectedPlan]);

  useEffect(() => {
    if (!selectedPlan) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPlan, onClose]);

  const detail = useMemo(
    () => selectActionPlanConnectionDetail(selectedPlan, liveFlights, nowMs),
    [selectedPlan, liveFlights, nowMs]
  );

  const [activeConnectionId, setActiveConnectionId] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!detail.selectedConnection) {
      setActiveConnectionId('');
      setSelectedIds(new Set());
      return;
    }
    setActiveConnectionId(detail.selectedConnection.id);
    setSelectedIds(new Set([detail.selectedConnection.id]));
  }, [detail.selectedConnection?.id, selectedPlan?.id]);

  if (!selectedPlan || detail.allInboundConnections.length === 0) return null;

  const activeConnection =
    detail.allInboundConnections.find((c) => c.id === activeConnectionId) ||
    detail.selectedConnection ||
    detail.allInboundConnections[0];

  const handleToggleCheck = (connectionId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(connectionId)) next.delete(connectionId);
      else next.add(connectionId);
      return next;
    });
  };

  const handleSelectAll = () => {
    setSelectedIds(new Set(detail.allInboundConnections.map((c) => c.id)));
  };

  const handleDeselectAll = () => {
    setSelectedIds(new Set());
  };

  const handleOpenPlacard = (records: MatchedActionPlanConnection[]) => {
    const arrangement = buildPlacardArrangementFromActionPlan(records);
    if (!arrangement) return;
    setPlacardPrefillArrangement(arrangement);
    onOpenPagingPlacard?.();
  };

  const planDateLabel = formatActionPlanDateLabel(detail.planDateIso);
  const matchedLiveDateLabel = detail.matchedLiveDateIso
    ? formatActionPlanDateLabel(detail.matchedLiveDateIso)
    : 'No live match';

  return (
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center bg-[var(--theme-overlay)] backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`Action Plan Connection Detail ${activeConnection.inbound.displayFlight}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] bg-[var(--theme-modal)] border border-[var(--theme-border)] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-6 py-3.5 border-b border-[var(--theme-border)] bg-[var(--theme-toolbar)] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-500 shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-mono font-bold uppercase tracking-wider text-[var(--theme-text)] truncate">
                Action Plan Connection Detail · {activeConnection.inbound.displayFlight} →{' '}
                {activeConnection.outbound.displayFlight}
              </h3>
              <p className="text-[11px] font-mono text-[var(--theme-text-secondary)] truncate">
                Plan date {planDateLabel} · Live match {matchedLiveDateLabel} ·{' '}
                {detail.totalConnections}{' '}
                {detail.totalConnections === 1 ? 'Outbound Connection' : 'Outbound Connections'} ({detail.totalPassengers} PAX)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Connection Detail"
            className="p-1.5 rounded-lg text-[var(--theme-text-secondary)] hover:text-[var(--theme-text)] hover:bg-[var(--theme-hover)] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto flex-1">
          {detail.isStalePlanDate && (
            <div
              data-action-plan-stale-date-alert="true"
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border-2 border-amber-600 bg-amber-400 px-3.5 py-2.5 text-[var(--theme-on-warning)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 font-mono">
                <div className="text-[11px] font-black uppercase tracking-wide">
                  Stale plan date · different live day
                </div>
                <p className="mt-0.5 text-[11px] font-semibold leading-snug">
                  This Action Plan record is dated {planDateLabel}. The matched live flight is for{' '}
                  {matchedLiveDateLabel}. Check the flight day before you act on this connection.
                </p>
              </div>
            </div>
          )}
          <ActionPlanConnectionDetailView
            connections={detail.allInboundConnections}
            activeConnectionId={activeConnection.id}
            onSelectActiveConnection={setActiveConnectionId}
            selectedIds={selectedIds}
            onToggleCheck={handleToggleCheck}
            onSelectAll={handleSelectAll}
            onDeselectAll={handleDeselectAll}
            onOpenPagingPlacard={onOpenPagingPlacard ? handleOpenPlacard : undefined}
          />
        </div>
      </div>
    </div>
  );
};
