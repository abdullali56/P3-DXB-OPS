/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { PlacardMode } from '../types/placard';

export interface PlacardGuideStep {
  id: string;
  /** Matches the data-placard-area value in the placard DOM. */
  area: string;
  /** Short role tag text, for example 'FLT size'. */
  short: string;
  /** Card heading. */
  title: string;
  /** Plain sentences that say what the area does. */
  what: string;
  /** Practical hint. */
  tip: string;
  /** Step shows only in these modes. Undefined = all modes. */
  modes?: PlacardMode[];
}

export const PLACARD_GUIDE_STEPS: PlacardGuideStep[] = [
  {
    id: 'mode-selector',
    area: 'mode-selector',
    short: 'Mode',
    title: 'Placard mode',
    what: 'Choose the placard you need. Destination Placard shows flight rows. Passenger Name Placard shows one passenger.',
    tip: 'Saved arrangements sit on the right. Click one to load its flights.',
  },
  {
    id: 'panel-tabs',
    area: 'panel-tabs',
    short: 'Tabs',
    title: 'Flight Form and Settings',
    what: 'Flight Form edits the flights. Settings opens the layout and style tools.',
    tip: 'These tabs sit on the left of the top toolbar.',
  },
  {
    id: 'flt-scale',
    area: 'flt-scale',
    short: 'FLT size',
    title: 'Flight text size',
    what: 'Set the size of the flight number and gate text. Use SM to MAX, or use minus and plus for small steps.',
    tip: 'The value shows the current scale in percent.',
  },
  {
    id: 'dest-scale',
    area: 'dest-scale',
    short: 'DEST size',
    title: 'Destination text size',
    what: 'Set the size of the destination name text. Use SM to MAX, or use minus and plus for small steps.',
    tip: 'Flight and destination sizes change on their own.',
  },
  {
    id: 'layout-toggles',
    area: 'layout-toggles',
    short: 'Layout',
    title: 'Page layout',
    what: 'Swap the form and preview sides, turn portrait to landscape, print notes on the back, and turn the page 180 degrees for the printer.',
    tip: 'Form Left moves the form to the right side of the preview.',
  },
  {
    id: 'toolbar-actions',
    area: 'toolbar-actions',
    short: 'Actions',
    title: 'View and file actions',
    what: 'Full Settings opens all style tools. Clear resets the form. Show or hide the preview, or enlarge it.',
    tip: 'Hide Preview gives the form more room.',
  },
  {
    id: 'align-controls',
    area: 'align-controls',
    short: 'Align',
    title: 'Text alignment',
    what: 'Align the flight and destination text to the left or to the center.',
    tip: 'Center is useful for a placard with one destination.',
  },
  {
    id: 'print-button',
    area: 'print-button',
    short: 'Print',
    title: 'Print',
    what: 'Print the placard. The button shows the number of pages.',
    tip: 'Check the live preview before you print.',
  },
  {
    id: 'list-toolbar',
    area: 'list-toolbar',
    short: 'List tools',
    title: 'Destination list actions',
    what: 'Add or paste flight rows, load connections from Action Plan, load Flt 1 to 4, refresh live gates, save the arrangement, or load a saved one.',
    tip: 'Action Plan loads all connections for one inbound flight.',
    modes: ['GRID_TABLE'],
  },
  {
    id: 'destination-table',
    area: 'destination-table',
    short: 'Rows',
    title: 'Destination rows',
    what: 'One row is one flight. Enter the flight, gate, pax count, and destination. P1 or P2 sets the page.',
    tip: 'Drag a row, or use Arrange to move, swap, or delete it.',
    modes: ['GRID_TABLE'],
  },
  {
    id: 'inbound-row',
    area: 'inbound-row',
    short: 'I/B',
    title: 'Inbound flight (I/B)',
    what: 'Type the inbound flight number here. The placard header and Action Plan connections use it.',
    tip: 'Connections Found shows how many rows and pax match this inbound flight.',
    modes: ['GRID_TABLE'],
  },
  {
    id: 'passenger-form',
    area: 'passenger-form',
    short: 'Passenger',
    title: 'Passenger details',
    what: 'Enter the passenger name and title, then the transfer flight, destination, and gate.',
    tip: 'Passenger names stay on this screen and are not saved.',
    modes: ['PASSENGER_NAME'],
  },
  {
    id: 'live-preview',
    area: 'live-preview',
    short: 'Preview',
    title: 'Live preview',
    what: 'See the page as it will print. Use the page arrows when the placard has more than one page.',
    tip: 'Click Live Preview to open the full-screen preview.',
    modes: ['GRID_TABLE', 'PASSENGER_NAME'],
  },
];

export function getPlacardGuideSteps(mode: PlacardMode): PlacardGuideStep[] {
  return PLACARD_GUIDE_STEPS.filter((step) => !step.modes || step.modes.includes(mode));
}
