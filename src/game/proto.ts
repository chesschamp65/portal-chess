import type { Move, Color } from './state';

export interface SyncState {
  /** Board string, a1 = 0 order. */
  chess: string;
  color: Color;
  portals: [number, number];
  hole: boolean;
}

export interface Protocol {
  kind: 'portal-chess';
  from: string;
  state: SyncState;
  last: { move: Move; san: string } | null;
  /** True when the message carries the full history, sent on connect and after undo. */
  full?: boolean;
}

export const sameState = (a: SyncState, b: SyncState) =>
  a.chess === b.chess &&
  a.color === b.color &&
  a.portals[0] === b.portals[0] &&
  a.portals[1] === b.portals[1] &&
  a.hole === b.hole;
