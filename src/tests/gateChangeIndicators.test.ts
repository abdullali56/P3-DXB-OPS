import fs from 'fs';
import path from 'path';
import {
  buildGateChangeIndicatorLookup,
  buildGateChangeIndicators,
  getFlightGateChangeIndicator,
  type GateChangeIndicatorSource,
} from '../utils/gateChangeIndicators';

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`ASSERTION FAILED: ${message}`);
    process.exitCode = 1;
    return;
  }
  console.log(`PASS: ${message}`);
}

const events: GateChangeIndicatorSource[] = [
  {
    flightNumber: 'EK 512',
    operation: 'DEPARTURE',
    operationalDate: '2026-12-23',
    previousGate: 'A3',
    newGate: 'A1',
    previousStand: 'A03',
    newStand: 'A05',
    detectedAt: '2026-12-23T10:00:00Z',
    changeSequence: 2,
  },
  {
    flightNumber: 'EK 072',
    operation: 'ARRIVAL',
    operationalDate: '2026-12-23',
    previousGate: '',
    newGate: '',
    previousStand: 'A03',
    newStand: 'A05',
    terminal: '3',
    detectedAt: '2026-12-23T10:05:00Z',
    changeSequence: 1,
  },
  {
    flightNumber: 'SV 595',
    operation: 'DEPARTURE',
    operationalDate: '2026-12-23',
    previousGate: 'D10',
    newGate: 'D27',
    previousStand: 'C54L',
    newStand: 'C45',
    detectedAt: '2026-12-23T09:00:00Z',
    changeSequence: 1,
  },
  {
    flightNumber: 'SV 595',
    operation: 'DEPARTURE',
    operationalDate: '2026-12-23',
    previousGate: 'D27',
    newGate: 'D27',
    previousStand: 'C45',
    newStand: 'C44',
    detectedAt: '2026-12-23T10:10:00Z',
    changeSequence: 2,
  },
  {
    flightNumber: 'EK 999',
    operation: 'DEPARTURE',
    operationalDate: '2026-12-24',
    previousGate: 'A1',
    newGate: 'A5',
    detectedAt: '2026-12-23T10:15:00Z',
    changeSequence: 1,
  },
];

const indicators = buildGateChangeIndicators(events, '2026-12-23');
const byKey = new Map(
  indicators.map((indicator) => [
    `${indicator.flightNumber}|${indicator.operation}|${indicator.operationalDate}`,
    indicator,
  ])
);
assert(
  byKey.get('EK512|DEPARTURE|2026-12-23')?.previousGate === 'A3' &&
    byKey.get('EK512|DEPARTURE|2026-12-23')?.newGate === 'A1',
  'Gate change event creates a marker with both gates'
);
assert(
  byKey.get('EK72|ARRIVAL|2026-12-23')?.previousGate === 'A3' &&
    byKey.get('EK72|ARRIVAL|2026-12-23')?.newGate === 'A1',
  'Stand-only arrival change creates a marker when mapped gates differ'
);
assert(
  byKey.get('SV595|DEPARTURE|2026-12-23')?.previousGate === 'D10' &&
    byKey.get('SV595|DEPARTURE|2026-12-23')?.newGate === 'D27',
  'Newer stand-only change keeps the earlier real gate change marker'
);
assert(
  !byKey.has('EK999|DEPARTURE|2026-12-24'),
  'Date filter excludes another operational date'
);
assert(indicators.length === 3, 'One marker is created per flight, operation and date');

const lookup = buildGateChangeIndicatorLookup(indicators);
const arrivalMatch = getFlightGateChangeIndicator(lookup, {
  aodbUniqueField: 'test-arr',
  flightNumber: 'EK 072',
  airlineCode_iata: 'EK',
  airlineName: 'Emirates',
  arrivalDepartureFlag: 'A',
  scheduledOnblockTime: '2026-12-23T19:45:00Z',
});
assert(
  arrivalMatch?.previousGate === 'A3' && arrivalMatch?.newGate === 'A1',
  'Live arrival row matches by flight number, operation and scheduled date'
);
assert(
  getFlightGateChangeIndicator(lookup, {
    aodbUniqueField: 'test-arr-wrong-date',
    flightNumber: 'EK 072',
    airlineCode_iata: 'EK',
    airlineName: 'Emirates',
    arrivalDepartureFlag: 'A',
    scheduledOnblockTime: '2026-12-24T19:45:00Z',
  }) === undefined,
  'Live row does not match another date'
);
assert(
  getFlightGateChangeIndicator(lookup, {
    aodbUniqueField: 'test-dep-same-flight',
    flightNumber: 'EK 072',
    airlineCode_iata: 'EK',
    airlineName: 'Emirates',
    arrivalDepartureFlag: 'D',
    scheduledoffblockTime: '2026-12-23T19:45:00Z',
  }) === undefined,
  'Arrival marker does not mark a departure with the same flight number'
);

const sameGateEvents = buildGateChangeIndicators(
  [
    {
      flightNumber: 'SV 595',
      operation: 'DEPARTURE',
      operationalDate: '2026-12-23',
      previousGate: 'D27',
      newGate: 'D27',
      previousStand: 'C45',
      newStand: 'C44',
      terminal: '3',
      detectedAt: '2026-12-23T10:10:00Z',
      changeSequence: 1,
    },
  ],
  '2026-12-23'
);
assert(sameGateEvents.length === 0, 'Stand-only change with the same gate does not create a marker');

const root = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(root, relativePath), 'utf-8').replace(/\r\n/g, '\n');
const dotSrc = read('src/components/GateChangedDot.tsx');
const arrivalsSrc = read('src/components/ArrivalsPanel.tsx');
const departuresSrc = read('src/components/DeparturesPanel.tsx');
const appSrc = read('src/App.tsx');
const hookSrc = read('src/utils/useGateChangeIndicators.ts');
const serverSrc = read('server.ts');

assert(
  dotSrc.includes('role="img"') &&
    dotSrc.includes('aria-label={label}') &&
    dotSrc.includes('title={label}') &&
    dotSrc.includes('bg-rose-500'),
  'Gate change dot is red and has a tooltip and accessible label'
);
assert(
  (arrivalsSrc.match(/<GateChangedDot indicator=\{gateChange\} \/>/g) || []).length === 2 &&
    arrivalsSrc.includes('getFlightGateChangeIndicator(gateChangeIndicators, flight)'),
  'Arrivals feed shows the dot in desktop rows and mobile cards'
);
assert(
  (departuresSrc.match(/<GateChangedDot indicator=\{gateChange\} \/>/g) || []).length === 2 &&
    departuresSrc.includes('getFlightGateChangeIndicator(gateChangeIndicators, flight)'),
  'Departures feed shows the dot in desktop rows and mobile cards'
);
assert(
  (appSrc.match(/gateChangeIndicators=\{gateChangeIndicators\}/g) || []).length === 6,
  'All arrival and departure panel instances receive the indicator lookup'
);
assert(
  hookSrc.includes('/api/gate-monitor/indicators?date=') &&
    hookSrc.includes('dxb:gate-change-ws') &&
    hookSrc.includes('60000'),
  'Indicator hook refreshes on gate-change updates with a slow fallback'
);
assert(
  serverSrc.includes("app.get('/api/gate-monitor/indicators'") &&
    serverSrc.includes('buildGateChangeIndicators(events, date)'),
  'Server exposes a lightweight gate-change indicator endpoint'
);

if (process.exitCode) {
  throw new Error('Gate change indicator tests failed');
}
console.log('All gate change indicator tests passed.');
