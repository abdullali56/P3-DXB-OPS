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

const searchStart = source.indexOf('aria-label="Search gate change history by flight or gate"');
const inputStart = searchStart >= 0 ? source.lastIndexOf('<input', searchStart) : -1;
const inputEnd = searchStart >= 0 ? source.indexOf('/>', searchStart) : -1;
const searchInput = inputStart >= 0 && inputEnd >= 0 ? source.slice(inputStart, inputEnd + 2) : '';
const toolbarStart = source.lastIndexOf('{/* Filters and search */}', searchStart);
const toolbarBlock = toolbarStart >= 0 ? source.slice(toolbarStart, source.indexOf('{/* History list */}', toolbarStart)) : '';

assert(searchInput.length > 0, 'Gate Change Monitor search input exists');
assert(
  source.includes('htmlFor="gate-monitor-search"') && searchInput.includes('id="gate-monitor-search"'),
  'Search input has a visible associated label'
);
assert(
  searchInput.includes('w-full') && searchInput.includes('min-h-[44px]') && searchInput.includes('text-sm'),
  'Search input spans the full row and uses a 44px-tall, 14px text field'
);
assert(
  searchInput.includes('border-2') && !searchInput.includes('border border-'),
  'Search input uses a stronger 2px border so it reads as a primary control'
);
assert(
  !toolbarBlock.includes('lg:max-w-xs'),
  'Search input is no longer compressed into a narrow corner of the filter row'
);
assert(
  source.includes('aria-label="Clear gate change search"'),
  'Search clear button remains available'
);

if (process.exitCode) {
  throw new Error('Gate Change Monitor search visibility tests failed');
}
console.log('All Gate Change Monitor search visibility tests passed.');
