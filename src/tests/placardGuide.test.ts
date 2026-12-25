/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Paging Placard Classic / Guided view and step-by-step guide tests.
 */

import fs from 'node:fs';
import path from 'node:path';

const memoryStorage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memoryStorage.has(k) ? memoryStorage.get(k)! : null),
  setItem: (k: string, v: string) => {
    memoryStorage.set(k, String(v));
  },
  removeItem: (k: string) => {
    memoryStorage.delete(k);
  },
  clear: () => {
    memoryStorage.clear();
  },
};
(globalThis as any).window = globalThis;

let passed = 0;
let failed = 0;

function assert(desc: string, condition: boolean, details?: string) {
  if (condition) {
    console.log(`  ✓ PASS: ${desc}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${desc}${details ? ` (${details})` : ''}`);
    failed++;
  }
}

async function run() {
  const { PLACARD_GUIDE_STEPS, getPlacardGuideSteps } = await import('../utils/placardGuideSteps');
  const { UserPreferencesStore } = await import('../utils/userPreferencesStore');
  const { ThemeComplianceScanner } = await import('../utils/themeComplianceScanner');

  const ROOT = process.cwd();
  const read = (rel: string) => fs.readFileSync(path.resolve(ROOT, rel), 'utf-8');

  console.log('\n=== Paging Placard Guide Tests ===');

  // 1. Step definitions
  assert('Guide has 13 steps', PLACARD_GUIDE_STEPS.length === 13, `got ${PLACARD_GUIDE_STEPS.length}`);
  assert(
    'Step ids are unique',
    new Set(PLACARD_GUIDE_STEPS.map((s) => s.id)).size === PLACARD_GUIDE_STEPS.length
  );
  assert(
    'Step areas are unique',
    new Set(PLACARD_GUIDE_STEPS.map((s) => s.area)).size === PLACARD_GUIDE_STEPS.length
  );
  assert(
    'Every step has short, title, what and tip copy',
    PLACARD_GUIDE_STEPS.every(
      (s) => s.short.trim() && s.title.trim() && s.what.trim() && s.tip.trim()
    )
  );

  // 2. Mode filtering
  const gridSteps = getPlacardGuideSteps('GRID_TABLE');
  const paxSteps = getPlacardGuideSteps('PASSENGER_NAME');
  const gridAreas = gridSteps.map((s) => s.area);
  const paxAreas = paxSteps.map((s) => s.area);
  assert('Destination Placard has 12 steps', gridSteps.length === 12, `got ${gridSteps.length}`);
  assert('Passenger Name Placard has 10 steps', paxSteps.length === 10, `got ${paxSteps.length}`);
  assert(
    'Grid mode includes list-toolbar, destination-table and inbound-row',
    ['list-toolbar', 'destination-table', 'inbound-row'].every((a) => gridAreas.includes(a))
  );
  assert('Grid mode excludes passenger-form', !gridAreas.includes('passenger-form'));
  assert('Passenger mode includes passenger-form', paxAreas.includes('passenger-form'));
  assert(
    'Passenger mode excludes grid-only steps',
    !['list-toolbar', 'destination-table', 'inbound-row'].some((a) => paxAreas.includes(a))
  );
  assert(
    'Both modes include mode-selector and live-preview',
    ['mode-selector', 'live-preview'].every((a) => gridAreas.includes(a) && paxAreas.includes(a))
  );

  // 3. Per-user view and guide state
  UserPreferencesStore.clearAllForTesting();
  UserPreferencesStore.setActiveUser('guide-user-a');
  assert('Default view is Classic', UserPreferencesStore.getPlacardExperienceMode() === 'classic');
  assert('Default guide is OFF', UserPreferencesStore.getPlacardGuideEnabled() === false);

  UserPreferencesStore.setPlacardExperienceMode('guided');
  UserPreferencesStore.setPlacardGuideEnabled(true);
  assert('Guided view is saved', UserPreferencesStore.getPlacardExperienceMode() === 'guided');
  assert('Guide ON is saved', UserPreferencesStore.getPlacardGuideEnabled() === true);
  const storedA = UserPreferencesStore.getCurrentUserPreferences();
  assert(
    'View and guide live in workspacePreferences',
    storedA.workspacePreferences.placardExperienceMode === 'guided' &&
      storedA.workspacePreferences.placardGuideEnabled === true
  );

  UserPreferencesStore.setActiveUser('guide-user-b');
  assert('Another user keeps the Classic default', UserPreferencesStore.getPlacardExperienceMode() === 'classic');
  assert('Another user keeps guide OFF', UserPreferencesStore.getPlacardGuideEnabled() === false);

  UserPreferencesStore.updateUserPreferences(
    { workspacePreferences: { placardExperienceMode: 'unknown', placardGuideEnabled: 'yes' } },
    'guide-user-c'
  );
  assert(
    'Unknown view value reads as Classic',
    UserPreferencesStore.getPlacardExperienceMode('guide-user-c') === 'classic'
  );
  assert(
    'Non-true guide value reads as OFF',
    UserPreferencesStore.getPlacardGuideEnabled('guide-user-c') === false
  );

  UserPreferencesStore.setPlacardExperienceMode('classic', 'guide-user-a');
  UserPreferencesStore.setPlacardGuideEnabled(false, 'guide-user-a');
  assert(
    'Switching back to Classic is saved',
    UserPreferencesStore.getPlacardExperienceMode('guide-user-a') === 'classic' &&
      UserPreferencesStore.getPlacardGuideEnabled('guide-user-a') === false
  );

  // 5. Source wiring
  const wiringSource = [
    read('src/components/placard/PagingPlacardTool.tsx'),
    read('src/components/placard/PlacardModeSelector.tsx'),
    read('src/components/placard/forms/PlacardGridTableForm.tsx'),
    read('src/components/placard/forms/PassengerNamePlacardForm.tsx'),
  ].join('\n');

  PLACARD_GUIDE_STEPS.forEach((step) => {
    assert(
      `Area "${step.area}" has a data-placard-area hook`,
      wiringSource.includes(`data-placard-area="${step.area}"`)
    );
  });

  const guideSrc = read('src/components/placard/PlacardGuide.tsx');
  assert('Guide card has card hook', guideSrc.includes('data-placard-guide-card'));
  assert('Guide card has Next button', guideSrc.includes('data-placard-guide-next'));
  assert('Guide card has Back button', guideSrc.includes('data-placard-guide-back'));
  assert('Guide card has Finish button', guideSrc.includes('data-placard-guide-finish'));
  assert('Guide has spotlight hook', guideSrc.includes('data-placard-guide-spotlight'));
  assert('Guide Esc handler stops propagation', guideSrc.includes('stopPropagation'));
  assert('Guide shows hidden-area note', guideSrc.includes('This area is not visible in the current window.'));

  const switchSrc = read('src/components/placard/PlacardExperienceSwitch.tsx');
  assert('Switch has Classic and Guided options', switchSrc.includes("'classic', 'guided'") && switchSrc.includes('data-placard-experience-option'));
  assert('Switch has Guide ON/OFF button', switchSrc.includes('data-placard-guide-toggle'));

  const toolSrc = read('src/components/placard/PagingPlacardTool.tsx');
  assert('Tool renders the guide tour', toolSrc.includes('<PlacardGuideTour'));
  assert('Tool renders the view switch', toolSrc.includes('<PlacardExperienceSwitch'));
  assert('Tool has a switch bar for normal windows', toolSrc.includes('data-placard-experience-bar'));
  assert(
    'Tool passes experience controls to the mode bar',
    toolSrc.includes('experienceControls={experienceControls}')
  );

  // 6. Theme compliance on new UI files
  ['src/components/placard/PlacardGuide.tsx', 'src/components/placard/PlacardExperienceSwitch.tsx', 'src/components/placard/PlacardModeSelector.tsx'].forEach(
    (relPath) => {
      const scan = ThemeComplianceScanner.scanFileContent(relPath, read(relPath));
      assert(
        `${relPath} passes ThemeComplianceScanner with 0 violations`,
        scan.violations.length === 0,
        scan.violations.map((v) => `${v.lineNumber}:${v.hardcodedColor}`).join(', ')
      );
    }
  );

  console.log(`\nSUMMARY: ${passed} PASSED, ${failed} FAILED`);
  if (failed > 0) {
    throw new Error(`Placard guide tests failed with ${failed} failure(s).`);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
