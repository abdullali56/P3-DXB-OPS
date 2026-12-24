import fs from 'fs';
import path from 'path';
import {
  isFlightGateHistoryEventForFlight,
  isGateHistoryEventToday,
  normalizeGateHistoryFlightNumber,
  sortFlightGateHistoryEvents,
  toGateHistoryFlightQuery,
} from '../utils/gateChangeFlightHistory';
import { resolveGateChangeDetails } from '../utils/gateChangeGateDetails';

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`ASSERTION FAILED: ${message}`);
    process.exitCode = 1;
    return;
  }
  console.log(`PASS: ${message}`);
}

assert(normalizeGateHistoryFlightNumber('EK 625') === 'EK625', 'Normalizes spaced flight number EK 625 to EK625');
assert(normalizeGateHistoryFlightNumber('ek0625') === 'EK625', 'Normalizes padded lowercase flight number to EK625');
assert(
  toGateHistoryFlightQuery('EK 072') === 'EK072' && toGateHistoryFlightQuery('EK 625') === 'EK625',
  'Builds a server flight query that preserves leading zeros (EK072)'
);
assert(
  isFlightGateHistoryEventForFlight('EK625', 'EK 625') && !isFlightGateHistoryEventForFlight('EK6250', 'EK 625'),
  'Matches only the selected flight and not longer flight numbers'
);
const historyNow = Date.parse('2026-12-23T12:00:00Z');
assert(
  isGateHistoryEventToday('2026-12-23T10:13:00Z', historyNow) &&
    !isGateHistoryEventToday('2026-12-22T01:15:00Z', historyNow),
  'Keeps only gate history events detected today in Dubai time'
);
assert(
  isGateHistoryEventToday('2026-12-22T20:00:00Z', historyNow) &&
    !isGateHistoryEventToday('2026-12-23T20:00:00Z', historyNow),
  'Uses Dubai midnight boundaries for gate history dates'
);
assert(!isGateHistoryEventToday('not-a-date', historyNow), 'Rejects gate history events with invalid dates');
const arrivalStandChange = resolveGateChangeDetails({
  operation: 'ARRIVAL',
  previousGate: '',
  newGate: '',
  previousStand: 'A03',
  newStand: 'A05',
  terminal: '3',
});
assert(
  arrivalStandChange.previousGate === 'A3' && arrivalStandChange.newGate === 'A1',
  'Stand-only arrival change A03 to A05 resolves both gates A3 to A1'
);
const departureStandChange = resolveGateChangeDetails({
  operation: 'DEPARTURE',
  previousGate: '',
  newGate: '',
  previousStand: 'A03',
  newStand: 'A05',
  terminal: '3',
});
assert(
  departureStandChange.previousGate === 'A3' && departureStandChange.newGate === 'A1',
  'Stand-only departure change resolves both gates from stand mapping'
);
const explicitGateChange = resolveGateChangeDetails({
  operation: 'DEPARTURE',
  previousGate: 'C20',
  newGate: 'A3',
  previousStand: 'B11',
  newStand: 'A03',
  terminal: '3',
});
assert(
  explicitGateChange.previousGate === 'C20' && explicitGateChange.newGate === 'A3',
  'Explicit event gates stay first when both gates are present'
);
const mixedArrivalChange = resolveGateChangeDetails({
  operation: 'ARRIVAL',
  previousGate: 'A21',
  newGate: '',
  previousStand: 'A09',
  newStand: 'A03',
  terminal: '3',
});
assert(
  mixedArrivalChange.previousGate === 'A21' && mixedArrivalChange.newGate === 'A3',
  'Mixed arrival change keeps the explicit previous gate and resolves the new gate'
);
const terminal1StandChange = resolveGateChangeDetails({
  operation: 'ARRIVAL',
  previousStand: 'A03',
  newStand: 'A05',
  terminal: '1',
});
assert(
  terminal1StandChange.previousGate === '' && terminal1StandChange.newGate === '',
  'Terminal 1 arrival stand change does not invent a Terminal 3 gate'
);
const terminal2StandChange = resolveGateChangeDetails({
  operation: 'ARRIVAL',
  previousStand: 'A03',
  newStand: 'A05',
  terminal: '2',
});
assert(
  terminal2StandChange.previousGate === '' && terminal2StandChange.newGate === '',
  'Terminal 2 arrival stand change does not invent a Terminal 3 gate'
);
const terminal1ExplicitGates = resolveGateChangeDetails({
  operation: 'ARRIVAL',
  previousGate: 'D3',
  newGate: 'D4',
  previousStand: 'D03',
  newStand: 'D04',
  terminal: '1',
});
assert(
  terminal1ExplicitGates.previousGate === 'D3' && terminal1ExplicitGates.newGate === 'D4',
  'Terminal 1 explicit gates are preserved'
);
const unmappedStandChange = resolveGateChangeDetails({
  operation: 'DEPARTURE',
  previousStand: 'Z99',
  newStand: 'Z98',
  terminal: '3',
});
assert(
  unmappedStandChange.previousGate === '' && unmappedStandChange.newGate === '',
  'Unmapped stands return no gate instead of a fallback label'
);
const sorted = sortFlightGateHistoryEvents([
  { eventId: 'old', detectedAt: '2026-12-21T01:21:04.140Z', changeSequence: 1 },
  { eventId: 'new-low', detectedAt: '2026-12-23T10:13:35.466Z', changeSequence: 1 },
  { eventId: 'new-high', detectedAt: '2026-12-23T10:13:35.466Z', changeSequence: 2 },
]);
assert(
  sorted.map((e) => e.eventId).join(',') === 'new-high,new-low,old',
  'Sorts flight gate history newest first and by change sequence'
);

const root = process.cwd();
const modalSrc = fs.readFileSync(path.join(root, 'src/components/FlightDetailsModal.tsx'), 'utf-8').replace(/\r\n/g, '\n');
const tabSrc = fs
  .readFileSync(path.join(root, 'src/components/flight-details/FlightGateChangeHistoryTab.tsx'), 'utf-8')
  .replace(/\r\n/g, '\n');
const monitorSrc = fs.readFileSync(path.join(root, 'src/components/GateChangeMonitor.tsx'), 'utf-8').replace(/\r\n/g, '\n');

assert(
  modalSrc.includes('Gate Change History (') && modalSrc.includes('<FlightGateChangeHistoryTab'),
  'FlightDetailsModal uses Gate Change History tab and component'
);
assert(
  tabSrc.includes('/api/gate-monitor/events?flight=') &&
    tabSrc.includes('encodeURIComponent(targetFlightQuery)') &&
    tabSrc.includes('isFlightGateHistoryEventForFlight') &&
    tabSrc.includes('isGateHistoryEventToday(event.detectedAt)'),
  'Gate history tab shows today events for the selected flight only'
);
assert(
  tabSrc.includes('/api/gate-monitor/acknowledge') && tabSrc.includes('ACKNOWLEDGE'),
  'Gate history tab keeps acknowledgement for active flight gate changes'
);
assert(
  tabSrc.includes('resolveGateChangeDetails') &&
    tabSrc.includes('gateDetails.previousGate') &&
    tabSrc.includes('gateDetails.newGate') &&
    tabSrc.includes('Gate:'),
  'Gate history card shows gate details for both previous and new stand positions'
);
assert(
  monitorSrc.includes('resolveGateChangeDetails'),
  'Gate Change Monitor history also resolves gate details for stand-only changes'
);
assert(
  tabSrc.includes('Loading gate change history') &&
    tabSrc.includes('No gate or stand changes recorded today for this flight') &&
    tabSrc.includes('Could not load gate change history'),
  'Gate history tab shows loading, empty and error states'
);

if (process.exitCode) {
  throw new Error('Flight gate change history tests failed');
}
console.log('All flight gate change history tests passed.');
