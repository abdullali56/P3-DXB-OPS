/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AlertTriangle, ArrowRight, PlaneLanding, PlaneTakeoff } from 'lucide-react';
import {
  type ActionPlanFlightSearchResult,
  getLiveCountdownDotClass,
  getLiveCountdownPillClass,
} from '../../utils/actionPlanFlightSearch';
import { formatActionPlanDateLabel } from '../../utils/actionPlanArrivalEnrichment';

export interface ActionPlanFlightSearchDropdownProps {
  id: string;
  results: ActionPlanFlightSearchResult[];
  totalCount: number;
  activeIndex: number;
  onHover: (index: number) => void;
  onSelect: (result: ActionPlanFlightSearchResult) => void;
}

export const ActionPlanFlightSearchDropdown: React.FC<ActionPlanFlightSearchDropdownProps> = ({
  id,
  results,
  totalCount,
  activeIndex,
  onHover,
  onSelect,
}) => {
  if (results.length === 0) return null;
  const hiddenCount = Math.max(0, totalCount - results.length);

  return (
    <div
      id={id}
      role="listbox"
      aria-label="Flight search results"
      data-action-plan-flight-dropdown="true"
      className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-[420px] overflow-y-auto rounded-xl border border-[var(--theme-border)] bg-[var(--theme-card)] p-1.5 shadow-2xl"
    >
      <div className="px-2 py-1 text-[9px] font-mono font-bold uppercase tracking-wider text-[var(--theme-text-secondary)]">
        {totalCount} flight{totalCount === 1 ? '' : 's'} matched
        {hiddenCount > 0 ? ` · showing top ${results.length}` : ''}
      </div>
      {results.map((result, index) => {
        const active = index === activeIndex;
        const isArrival = result.direction === 'ARR';
        const interactive = Boolean(result.planId);
        const livePillClass = result.hasLiveMatch
          ? getLiveCountdownPillClass(result.countdownTier)
          : 'border border-[var(--theme-border)] bg-[var(--theme-card-secondary)] text-[var(--theme-text)] font-bold';
        const liveDotClass = result.hasLiveMatch
          ? getLiveCountdownDotClass(result.countdownTier)
          : 'bg-rose-500';

        return (
          <button
            key={result.key}
            id={`${id}-option-${index}`}
            type="button"
            role="option"
            aria-selected={active}
            aria-disabled={!interactive}
            onMouseEnter={() => onHover(index)}
            onClick={() => {
              if (interactive) onSelect(result);
            }}
            title={
              interactive
                ? 'Open flight details'
                : 'Live feed only. This flight is not in the Action Plan.'
            }
            className={`mb-1 w-full rounded-lg border px-2.5 py-2 text-left transition-colors ${
              active
                ? 'border-sky-500/70 bg-[var(--theme-hover)]'
                : 'border-transparent hover:bg-[var(--theme-hover)]'
            } ${interactive ? 'cursor-pointer' : 'cursor-default'}`}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-mono font-black uppercase leading-none ${
                  isArrival
                    ? 'bg-emerald-700 text-[var(--theme-on-accent)]'
                    : 'bg-sky-700 text-[var(--theme-on-accent)]'
                }`}
              >
                {isArrival ? (
                  <PlaneLanding className="h-3 w-3" />
                ) : (
                  <PlaneTakeoff className="h-3 w-3" />
                )}
                {result.direction}
              </span>
              <span className="font-mono text-[13px] font-black text-[var(--theme-text)]">
                {result.flightNumber}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[var(--theme-text)]">
                <span>{result.origin}</span>
                <ArrowRight className="h-3 w-3 text-[var(--theme-text-secondary)]" />
                <span>{result.destination}</span>
              </span>
              <span
                className={`ml-auto inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[9px] leading-none ${livePillClass}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${liveDotClass}`} />
                {result.hasLiveMatch
                  ? result.countdownLabel || result.liveStatus
                  : 'No live match'}
              </span>
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[9px]">
              {result.planDateIso && (
                <span className="rounded border border-[var(--theme-border)] bg-[var(--theme-card-secondary)] px-1.5 py-0.5 text-[var(--theme-text)]">
                  Plan date <strong>{formatActionPlanDateLabel(result.planDateIso)}</strong>
                </span>
              )}
              {result.matchedLiveDateIso && (
                <span className="rounded border border-[var(--theme-border)] bg-[var(--theme-card-secondary)] px-1.5 py-0.5 text-[var(--theme-text)]">
                  Live <strong>{formatActionPlanDateLabel(result.matchedLiveDateIso)}</strong>
                </span>
              )}
              {result.isStaleDate && (
                <span className="inline-flex items-center gap-1 rounded bg-amber-400 px-1.5 py-0.5 font-black text-[var(--theme-on-warning)]">
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  Different day · check before acting
                </span>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
              {result.hasLiveMatch && (
                <span className="rounded border border-[var(--theme-border)] bg-[var(--theme-card-secondary)] px-1.5 py-0.5 text-[var(--theme-text)]">
                  {result.liveStatus} · {result.gateDisplay}
                </span>
              )}
              {result.inActionPlan ? (
                <>
                  <span className="rounded border border-[var(--theme-border)] bg-[var(--theme-card-secondary)] px-1.5 py-0.5 font-bold text-[var(--theme-text)]">
                    {result.connections} conn{result.connections === 1 ? '' : 's'}
                  </span>
                  {result.misconnect > 0 && (
                    <span className="rounded bg-rose-700 px-1.5 py-0.5 font-bold text-[var(--theme-on-accent)]">
                      {result.misconnect} misconnect
                    </span>
                  )}
                  {result.rush > 0 && (
                    <span className="rounded bg-amber-400 px-1.5 py-0.5 font-bold text-[var(--theme-on-warning)]">
                      {result.rush} rush
                    </span>
                  )}
                  {result.connect > 0 && (
                    <span className="rounded bg-emerald-700 px-1.5 py-0.5 font-bold text-[var(--theme-on-accent)]">
                      {result.connect} connect
                    </span>
                  )}
                  {result.rushPax > 0 && (
                    <span className="font-bold text-[var(--theme-text)]">
                      Rush {result.rushPax} PAX
                    </span>
                  )}
                </>
              ) : (
                <span className="rounded border border-amber-500/50 bg-amber-500/10 px-1.5 py-0.5 font-bold text-[var(--theme-text)]">
                  Not in Action Plan · live feed only
                </span>
              )}
            </div>

            {result.inActionPlan && (
              <div className="mt-1 flex flex-wrap items-center gap-1 font-mono text-[10px] text-[var(--theme-text)]">
                <span className="rounded border border-[var(--theme-border)] bg-[var(--theme-card-secondary)] px-1.5 py-0.5">
                  F {result.classF}
                </span>
                <span className="rounded border border-[var(--theme-border)] bg-[var(--theme-card-secondary)] px-1.5 py-0.5">
                  J {result.classJ}
                </span>
                <span className="rounded border border-[var(--theme-border)] bg-[var(--theme-card-secondary)] px-1.5 py-0.5">
                  W {result.classW}
                </span>
                <span className="rounded border border-[var(--theme-border)] bg-[var(--theme-card-secondary)] px-1.5 py-0.5">
                  Y {result.classY}
                </span>
                <span className="ml-auto font-black">
                  Total PAX {result.totalPax}
                </span>
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
};
