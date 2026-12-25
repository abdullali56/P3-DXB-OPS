/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, ChevronLeft, ChevronRight, Check, Lightbulb } from 'lucide-react';
import { PlacardMode } from '../../types/placard';
import { getPlacardGuideSteps } from '../../utils/placardGuideSteps';

interface PlacardGuideRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface PlacardAreaTagProps {
  areaId: string;
  mode: PlacardMode;
  guideEnabled: boolean;
  active?: boolean;
  className?: string;
}

/**
 * Small numbered role tag shown next to a placard area while the guide is ON.
 * Returns null when the guide is OFF, so Classic layout never moves.
 */
export const PlacardAreaTag: React.FC<PlacardAreaTagProps> = ({
  areaId,
  mode,
  guideEnabled,
  active = false,
  className = '',
}) => {
  if (!guideEnabled) return null;
  const steps = getPlacardGuideSteps(mode);
  const index = steps.findIndex((step) => step.area === areaId);
  if (index < 0) return null;
  const step = steps[index];

  return (
    <span
      data-placard-guide-tag={step.id}
      aria-hidden="true"
      title={step.title}
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-bold leading-none whitespace-nowrap pointer-events-none select-none shrink-0 ${
        active
          ? 'bg-amber-500 text-[var(--theme-on-warning)] border-amber-600'
          : 'bg-[var(--theme-card)] text-[var(--theme-text)] border-amber-500/60'
      } ${className}`}
    >
      <span
        className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-[9px] font-black leading-none ${
          active
            ? 'bg-[var(--theme-on-warning)] text-amber-500'
            : 'bg-amber-500 text-[var(--theme-on-warning)]'
        }`}
      >
        {index + 1}
      </span>
      <span>{step.short}</span>
    </span>
  );
};

const CARD_WIDTH = 320;
const CARD_GAP = 10;
const CARD_FALLBACK_HEIGHT = 170;

interface PlacardGuideTourProps {
  rootRef: React.RefObject<HTMLDivElement | null>;
  mode: PlacardMode;
  stepIndex: number;
  onStepIndexChange: (index: number) => void;
  onFinish: () => void;
}

interface GuideBoxState {
  rootW: number;
  rootH: number;
  target: PlacardGuideRect | null;
  cardH: number;
}

/**
 * Step-by-step guide layer for the Paging Placard.
 * Renders inside the placard root and walks the user through each area.
 */
export const PlacardGuideTour: React.FC<PlacardGuideTourProps> = ({
  rootRef,
  mode,
  stepIndex,
  onStepIndexChange,
  onFinish,
}) => {
  const steps = getPlacardGuideSteps(mode);
  const total = steps.length;
  const safeIndex = Math.min(Math.max(0, stepIndex), Math.max(0, total - 1));
  const step = steps[safeIndex];
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState<GuideBoxState>({
    rootW: 0,
    rootH: 0,
    target: null,
    cardH: CARD_FALLBACK_HEIGHT,
  });

  const measure = useCallback(() => {
    const rootEl = rootRef.current;
    if (!rootEl || !step) return;
    const rootRect = rootEl.getBoundingClientRect();
    let target: PlacardGuideRect | null = null;
    const targetEl = rootEl.querySelector<HTMLElement>(`[data-placard-area="${step.area}"]`);
    if (targetEl) {
      const r = targetEl.getBoundingClientRect();
      const intersects =
        r.width > 0 &&
        r.height > 0 &&
        r.bottom > rootRect.top &&
        r.top < rootRect.bottom &&
        r.right > rootRect.left &&
        r.left < rootRect.right;
      if (intersects) {
        target = {
          left: Math.max(0, r.left - rootRect.left),
          top: Math.max(0, r.top - rootRect.top),
          right: Math.min(rootRect.width, r.right - rootRect.left),
          bottom: Math.min(rootRect.height, r.bottom - rootRect.top),
        };
      }
    }
    const cardEl = cardRef.current;
    const cardH = cardEl ? cardEl.offsetHeight : CARD_FALLBACK_HEIGHT;
    setBox({ rootW: rootRect.width, rootH: rootRect.height, target, cardH });
  }, [rootRef, step]);

  useEffect(() => {
    const rootEl = rootRef.current;
    if (!rootEl || !step) return;
    const targetEl = rootEl.querySelector<HTMLElement>(`[data-placard-area="${step.area}"]`);
    if (targetEl) {
      targetEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    measure();
    const rafId = requestAnimationFrame(measure);
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => measure()) : null;
    resizeObserver?.observe(rootEl);
    if (cardRef.current) resizeObserver?.observe(cardRef.current);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [measure, rootRef, step]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Close the guide first; do not let the tool window close handler see this key.
        e.preventDefault();
        e.stopPropagation();
        onFinish();
        return;
      }
      const activeEl = document.activeElement as HTMLElement | null;
      const tag = activeEl?.tagName;
      const isEditing =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(activeEl?.isContentEditable);
      if (isEditing) return;
      if (e.key === 'ArrowRight' && safeIndex < total - 1) {
        onStepIndexChange(safeIndex + 1);
      } else if (e.key === 'ArrowLeft' && safeIndex > 0) {
        onStepIndexChange(safeIndex - 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [safeIndex, total, onStepIndexChange, onFinish]);

  if (!step) return null;

  const rootW = box.rootW;
  const rootH = box.rootH;
  const target = box.target;
  const cardW = rootW > 0 ? Math.min(CARD_WIDTH, Math.max(240, rootW - CARD_GAP * 2)) : CARD_WIDTH;
  const cardH = box.cardH || CARD_FALLBACK_HEIGHT;

  let cardLeft = CARD_GAP;
  let cardTop = CARD_GAP;
  if (rootW > 0 && rootH > 0) {
    if (target) {
      const belowTop = target.bottom + CARD_GAP;
      const aboveTop = target.top - CARD_GAP - cardH;
      if (belowTop + cardH <= rootH - CARD_GAP) {
        cardTop = belowTop;
      } else if (aboveTop >= CARD_GAP) {
        cardTop = aboveTop;
      } else {
        cardTop = Math.max(CARD_GAP, Math.min(target.bottom - cardH - CARD_GAP, rootH - cardH - CARD_GAP));
      }
      cardLeft = Math.min(Math.max(target.left, CARD_GAP), Math.max(CARD_GAP, rootW - CARD_GAP - cardW));
    } else {
      cardLeft = Math.max(CARD_GAP, (rootW - cardW) / 2);
      cardTop = Math.max(CARD_GAP, (rootH - cardH) / 2);
    }
  }

  return (
    <div
      data-placard-guide-layer="true"
      className="absolute inset-0 z-[70] pointer-events-none overflow-hidden"
    >
      {target && (
        <>
          <div
            className="absolute bg-[var(--theme-overlay)]"
            style={{ left: 0, top: 0, width: rootW, height: target.top }}
          />
          <div
            className="absolute bg-[var(--theme-overlay)]"
            style={{ left: 0, top: target.bottom, width: rootW, height: Math.max(0, rootH - target.bottom) }}
          />
          <div
            className="absolute bg-[var(--theme-overlay)]"
            style={{ left: 0, top: target.top, width: target.left, height: target.bottom - target.top }}
          />
          <div
            className="absolute bg-[var(--theme-overlay)]"
            style={{
              left: target.right,
              top: target.top,
              width: Math.max(0, rootW - target.right),
              height: target.bottom - target.top,
            }}
          />
          <div
            data-placard-guide-spotlight={step.id}
            className="absolute rounded-lg ring-2 ring-amber-500 shadow-[0_0_0_4px_rgba(245,158,11,0.3)]"
            style={{
              left: target.left,
              top: target.top,
              width: target.right - target.left,
              height: target.bottom - target.top,
            }}
          />
        </>
      )}

      <div
        ref={cardRef}
        data-placard-guide-card="true"
        data-placard-guide-step={step.id}
        role="region"
        aria-label="Paging Placard guide"
        className="absolute z-[71] pointer-events-auto rounded-xl border-2 border-amber-500 bg-[var(--theme-modal)] text-[var(--theme-text)] shadow-2xl p-3 flex flex-col gap-2"
        style={{ left: cardLeft, top: cardTop, width: cardW }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p
              data-placard-guide-counter="true"
              className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-600"
            >
              Step {safeIndex + 1} of {total}
            </p>
            <h4 className="text-sm font-bold font-sans text-[var(--theme-text)] leading-tight">{step.title}</h4>
          </div>
          <button
            type="button"
            onClick={onFinish}
            data-placard-guide-close="true"
            aria-label="Close guide"
            title="Close guide"
            className="p-1 rounded-md text-[var(--theme-text-secondary)] hover:text-[var(--theme-text)] hover:bg-[var(--theme-hover)] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <p className="text-xs font-sans leading-relaxed text-[var(--theme-text)]">{step.what}</p>

        {!target && (
          <p className="text-[11px] font-sans italic text-[var(--theme-text-secondary)]">
            This area is not visible in the current window.
          </p>
        )}

        <div className="flex items-start gap-1.5 rounded-lg bg-[var(--theme-card-secondary)] border border-[var(--theme-border)] px-2 py-1.5">
          <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
          <p className="text-[11px] font-sans leading-snug text-[var(--theme-text-secondary)]">{step.tip}</p>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => onStepIndexChange(safeIndex - 1)}
            disabled={safeIndex <= 0}
            data-placard-guide-back="true"
            className="flex items-center gap-0.5 px-2.5 py-1.5 rounded-lg bg-[var(--theme-card-secondary)] hover:bg-[var(--theme-hover)] text-[var(--theme-text)] border border-[var(--theme-border)] font-mono font-bold text-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>

          {safeIndex < total - 1 ? (
            <button
              type="button"
              onClick={() => onStepIndexChange(safeIndex + 1)}
              data-placard-guide-next="true"
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-[var(--theme-on-warning)] font-mono font-black text-xs cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onFinish}
              data-placard-guide-finish="true"
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[var(--theme-on-accent)] font-mono font-black text-xs cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Finish</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
