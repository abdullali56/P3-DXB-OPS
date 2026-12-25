/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { GraduationCap } from 'lucide-react';
import type { PlacardExperienceMode } from '../../utils/userPreferencesStore';

interface PlacardExperienceSwitchProps {
  experienceMode: PlacardExperienceMode;
  onExperienceModeChange: (mode: PlacardExperienceMode) => void;
  guideEnabled: boolean;
  onGuideEnabledChange: (enabled: boolean) => void;
}

/**
 * Classic / Guided view switch for the Paging Placard, plus the Guide ON/OFF button.
 */
export const PlacardExperienceSwitch: React.FC<PlacardExperienceSwitchProps> = ({
  experienceMode,
  onExperienceModeChange,
  guideEnabled,
  onGuideEnabledChange,
}) => {
  return (
    <div data-placard-experience-switch="true" className="flex items-center gap-1.5">
      <div
        role="group"
        aria-label="Paging Placard view"
        className="flex items-center gap-0.5 rounded-lg bg-[var(--theme-card-secondary)] border border-[var(--theme-border)] p-0.5"
      >
        {(['classic', 'guided'] as const).map((mode) => {
          const active = experienceMode === mode;
          return (
            <button
              key={mode}
              type="button"
              onClick={() => onExperienceModeChange(mode)}
              aria-pressed={active}
              data-placard-experience-option={mode}
              title={
                mode === 'classic'
                  ? 'Keep the current Paging Placard look'
                  : 'Show the Paging Placard with the guide'
              }
              className={`px-2 py-1 rounded-md text-[10px] font-mono font-bold uppercase tracking-wide transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-amber-500 text-[var(--theme-on-warning)] font-black shadow-sm'
                  : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text)] hover:bg-[var(--theme-hover)]'
              }`}
            >
              {mode === 'classic' ? 'Classic' : 'Guided'}
            </button>
          );
        })}
      </div>

      {experienceMode === 'guided' && (
        <button
          type="button"
          onClick={() => onGuideEnabledChange(!guideEnabled)}
          aria-pressed={guideEnabled}
          data-placard-guide-toggle="true"
          title={guideEnabled ? 'Turn the guide off' : 'Turn the guide on and start the tour'}
          className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-mono font-bold uppercase tracking-wide transition-colors cursor-pointer whitespace-nowrap ${
            guideEnabled
              ? 'bg-cyan-600 text-[var(--theme-on-accent)] border-cyan-400/60 shadow-sm'
              : 'bg-[var(--theme-card)] text-[var(--theme-text-secondary)] border-[var(--theme-border)] hover:text-[var(--theme-text)] hover:bg-[var(--theme-hover)]'
          }`}
        >
          <GraduationCap className="w-3 h-3" />
          <span>Guide {guideEnabled ? 'ON' : 'OFF'}</span>
        </button>
      )}
    </div>
  );
};
