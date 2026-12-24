import React from 'react';
import type { GateChangeIndicator } from '../utils/gateChangeIndicators';

interface GateChangedDotProps {
  indicator?: GateChangeIndicator | null;
}

export const GateChangedDot: React.FC<GateChangedDotProps> = ({ indicator }) => {
  if (!indicator) return null;
  const from = indicator.previousGate || 'Unassigned';
  const to = indicator.newGate || 'Unassigned';
  const label = `Gate changed from ${from} to ${to}`;

  return (
    <span role="img" aria-label={label} title={label} className="inline-flex items-center shrink-0">
      <span
        aria-hidden="true"
        className="w-2 h-2 rounded-full bg-rose-500 ring-2 ring-rose-500/25"
      />
    </span>
  );
};
