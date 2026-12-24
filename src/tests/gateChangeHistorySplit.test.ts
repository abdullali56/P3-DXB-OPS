import fs from 'fs';
import path from 'path';

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`ASSERTION FAILED: ${message}`);
    process.exitCode = 1;
    return;
  }
  console.log(`PASS: ${message}`);
}

const source = fs
  .readFileSync(path.resolve(process.cwd(), 'src/components/GateChangeMonitor.tsx'), 'utf-8')
  .replace(/\r\n/g, '\n');

const historyStart = source.indexOf('{/* History list */}');
const historyBlock = historyStart >= 0 ? source.slice(historyStart) : '';

assert(
  source.includes("const arrivalHistoryEvents = visibleEvents.filter((e) => e.operation === 'ARRIVAL')") &&
    source.includes("const departureHistoryEvents = visibleEvents.filter((e) => e.operation === 'DEPARTURE')"),
  'Visible change history is split into arrival and departure lists'
);
assert(
  /ARIA|aria-labelledby="gate-change-history-arrivals"/.test(historyBlock) &&
    historyBlock.includes('aria-labelledby="gate-change-history-arrivals"') &&
    historyBlock.includes('aria-labelledby="gate-change-history-departures"'),
  'History has separate arrival and departure sections with accessible headings'
);
assert(
  historyBlock.includes('Arrivals change history') && historyBlock.includes('Departures change history'),
  'Both sides show a clear arrival or departure heading'
);
assert(
  historyBlock.includes('arrivalHistoryEvents.map') &&
    historyBlock.includes('departureHistoryEvents.map') &&
    !historyBlock.includes('visibleEvents.map'),
  'Each side renders only its own operation history'
);
assert(
  historyBlock.includes('lg:grid-cols-2'),
  'Arrival and departure history sit side by side on large screens'
);

if (process.exitCode) {
  throw new Error('Gate Change Monitor history split tests failed');
}
console.log('All Gate Change Monitor history split tests passed.');
