import { resolveArrivalMapping, resolveDepartureMapping } from './standGateMapping';

export interface GateChangeDetailsInput {
  operation: 'ARRIVAL' | 'DEPARTURE';
  previousGate?: string;
  newGate?: string;
  previousStand?: string;
  newStand?: string;
  terminal?: string;
}

export interface GateChangeGateDetails {
  previousGate: string;
  newGate: string;
}

function resolveSideGate(
  operation: 'ARRIVAL' | 'DEPARTURE',
  gate: string | undefined,
  stand: string | undefined,
  terminal: string | undefined
): string {
  const explicitGate = gate?.trim();
  if (explicitGate) return explicitGate;
  const cleanStand = stand?.trim();
  if (!cleanStand) return '';

  const mapping =
    operation === 'ARRIVAL'
      ? resolveArrivalMapping(cleanStand, undefined, terminal)
      : resolveDepartureMapping(undefined, cleanStand);
  return mapping.gate || '';
}

export function resolveGateChangeDetails(event: GateChangeDetailsInput): GateChangeGateDetails {
  return {
    previousGate: resolveSideGate(
      event.operation,
      event.previousGate,
      event.previousStand,
      event.terminal
    ),
    newGate: resolveSideGate(event.operation, event.newGate, event.newStand, event.terminal),
  };
}
