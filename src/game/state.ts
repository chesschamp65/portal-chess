export type Color = 'w' | 'b';
export type Role = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface Move {
  from: number;
  to: number;
  promo?: Role;
  /** Portal relocation instead of a piece move. */
  isPortal?: boolean;
  /** Piece standing on `to` was bounced through the portal to this square. */
  teleported?: number;
  /** Black hole squares cleared by this move, including the hole itself. */
  hole?: number[];
}

/** Board squares use a1 = 0 style numbering (rank and file both 0-based). */
export const FILES = 'abcdefgh';

export const sqName = (sq: number): string => FILES[sq & 7] + ((sq >> 3) + 1);
export const sqFromName = (name: string): number =>
  FILES.indexOf(name[0]) + (Number.parseInt(name[1], 10) - 1) * 8;

const START_BACK = 'rnbqkbnr';

/** Board string in FEN order: rank 8 first, so a1 is near the start of the string. */
export function startChess(): string {
  const rows = Array<string>(8).fill('........');
  rows[0] = START_BACK;
  rows[1] = 'pppppppp';
  rows[6] = 'PPPPPPPP';
  rows[7] = START_BACK.toUpperCase();
  return rows.join('');
}

export function randomCode(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}
