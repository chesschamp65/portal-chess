import type { Move, Color } from './state';

/** Board squares use a1 = 0 numbering. `chess` is stored in the same order. */
export interface Position {
  chess: string;
  color: Color;
  /** [whitePortal, blackPortal], -1 when not placed yet. */
  portals: [number, number];
  hole?: boolean;
  cleared?: number[];
  holeSquare?: number;
}

/** Square index is rank * 8 + file, both 0 based. */
const KNIGHT = [1, 2, 2, 1, 2, -1, 1, -2, -1, -2, -2, -1, -2, 1, -1, 2];
const KING = [0, 1, 1, 1, 1, 0, 1, -1, 0, -1, -1, -1, -1, 0, -1, 1];
const ROOK = [0, 1, 1, 0, 0, -1, -1, 0];
const BISHOP = [1, 1, 1, -1, -1, -1, -1, 1];
const QUEEN = [0, 1, 1, 0, 0, -1, -1, 0, 1, 1, 1, -1, -1, -1, -1, 1];

const isWhite = (ch: string) => ch !== ch.toLowerCase();
const isEnemyOf = (mine: string, other: string) => mine !== '.' && other !== '.' && isWhite(mine) !== isWhite(other);
const isFriendly = (mine: string, other: string) => mine !== '.' && other !== '.' && isWhite(mine) === isWhite(other);

function twinOf(p: Position, sq: number): number {
  const a = p.portals[0];
  const b = p.portals[1];
  if (a < 0 || b < 0 || a === b) return -1;
  if (sq === a) return b;
  if (sq === b) return a;
  return -1;
}

/**
 * Destination squares when the walk starts at `from`, takes steps of (df, dr)
 * and never leaves `limit` squares. Landing on a portal square continues from
 * the twin portal. Stops on the first occupied square it lands on.
 */
function walk(p: Position, from: number, df: number, dr: number, limit: number): number[] {
  const out: number[] = [];
  let file = from & 7;
  let rank = from >> 3;
  for (let steps = 0; steps < limit; steps++) {
    file += df;
    rank += dr;
    if (file < 0 || file > 7 || rank < 0 || rank > 7) break;
    let land = rank * 8 + file;
    const twin = twinOf(p, land);
    if (twin !== -1) {
      if (p.chess[twin] !== '.') break;
      out.push(twin);
      file = twin & 7;
      rank = twin >> 3;
      continue;
    }
    out.push(land);
    if (p.chess[land] !== '.') break;
  }
  return out;
}

export function pieceMoves(p: Position, sq: number): Move[] {
  const me = p.chess[sq];
  if (me === undefined || me === '.') return [];
  const role = me.toLowerCase();
  const out: Move[] = [];
  const add = (to: number) => {
    const last = isWhite(me) ? to >> 3 === 7 : to >> 3 === 0;
    if (role === 'p' && last) {
      out.push({ from: sq, to, promo: 'q' }, { from: sq, to, promo: 'r' }, { from: sq, to, promo: 'b' }, { from: sq, to, promo: 'n' });
    } else out.push({ from: sq, to });
  };

  if (role === 'n') {
    const f = sq & 7;
    const r = sq >> 3;
    for (let i = 0; i < KNIGHT.length; i += 2) {
      const nf = f + KNIGHT[i];
      const nr = r + KNIGHT[i + 1];
      if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
      const to = nr * 8 + nf;
      if (!isFriendly(me, p.chess[to])) out.push({ from: sq, to });
    }
    return out;
  }

  if (role === 'p') {
    const up = isWhite(me) ? 1 : -1;
    const startRank = isWhite(me) ? 1 : 6;
    for (const to of walk(p, sq, 0, up, sq >> 3 === startRank ? 2 : 1)) {
      if (p.chess[to] === '.') add(to);
    }
    for (const dx of [-1, 1]) {
      for (const to of walk(p, sq, dx, up, 1)) {
        if (isEnemyOf(me, p.chess[to])) add(to);
      }
    }
    return out;
  }

  const dirs = role === 'k' ? KING : role === 'r' ? ROOK : role === 'b' ? BISHOP : QUEEN;
  const limit = role === 'k' ? 1 : 7;
  for (let i = 0; i < dirs.length; i += 2) {
    for (const to of walk(p, sq, dirs[i], dirs[i + 1], limit)) {
      if (!isFriendly(me, p.chess[to])) out.push({ from: sq, to });
    }
  }
  return out;
}

/** Does the piece on `from` attack `target`? */
function attacks(p: Position, from: number, target: number): boolean {
  const me = p.chess[from];
  if (me === undefined || me === '.') return false;
  const role = me.toLowerCase();
  if (role === 'p') {
    for (const dx of [-1, 1]) {
      if (walk(p, from, dx, isWhite(me) ? 1 : -1, 1).includes(target)) return true;
    }
    return false;
  }
  if (role === 'n') {
    const f = from & 7;
    const r = from >> 3;
    for (let i = 0; i < KNIGHT.length; i += 2) {
      const nf = f + KNIGHT[i];
      const nr = r + KNIGHT[i + 1];
      if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && nr * 8 + nf === target) return true;
    }
    return false;
  }
  const dirs = role === 'k' ? KING : role === 'r' ? ROOK : role === 'b' ? BISHOP : QUEEN;
  const limit = role === 'k' ? 1 : 7;
  for (let i = 0; i < dirs.length; i += 2) {
    if (walk(p, from, dirs[i], dirs[i + 1], limit).includes(target)) return true;
  }
  return false;
}

export function inCheck(p: Position, color: Color): boolean {
  const king = color === 'w' ? 'K' : 'k';
  let ks = -1;
  for (let sq = 0; sq < 64; sq++) if (p.chess[sq] === king) ks = sq;
  if (ks < 0) return false;
  for (let sq = 0; sq < 64; sq++) {
    const ch = p.chess[sq];
    if (ch === '.') continue;
    if (isWhite(ch) === (color === 'w')) continue;
    if (attacks(p, sq, ks)) return true;
  }
  return false;
}

export function applyMove(p: Position, move: Move): Position {
  const chess = p.chess.split('');
  const portals: [number, number] = [p.portals[0], p.portals[1]];
  const color: Color = p.color === 'w' ? 'b' : 'w';

  if (move.isPortal) {
    const side = move.from === portals[0] ? 0 : 1;
    const mate = side === 0 ? 1 : 0;
    const sitting = chess[move.to];
    chess[move.to] = '.';
    if (sitting !== '.') chess[portals[mate]] = sitting;
    portals[side] = move.to;
    if (portals[0] === portals[1]) {
      const cleared: number[] = [];
      const hf = portals[0] & 7;
      const hr = portals[0] >> 3;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const f = hf + dx;
          const r = hr + dy;
          if (f < 0 || f > 7 || r < 0 || r > 7) continue;
          const sq = r * 8 + f;
          chess[sq] = '.';
          cleared.push(sq);
        }
      }
      return { chess: chess.join(''), color, portals, hole: true, cleared, holeSquare: portals[0] };
    }
    return { chess: chess.join(''), color, portals, hole: p.hole };
  }

  const piece = chess[move.from];
  chess[move.from] = '.';
  chess[move.to] = move.promo ? (isWhite(piece) ? move.promo.toUpperCase() : move.promo) : piece;
  return { chess: chess.join(''), color, portals, hole: p.hole };
}

export function generateMoves(p: Position, color: Color): Move[] {
  const out: Move[] = [];
  for (let sq = 0; sq < 64; sq++) {
    const ch = p.chess[sq];
    if (ch === '.') continue;
    if (isWhite(ch) !== (color === 'w')) continue;
    for (const move of pieceMoves(p, sq)) out.push(move);
  }
  return out;
}

export function legalMoves(p: Position, color: Color): Move[] {
  return generateMoves(p, color).filter((m) => !inCheck(applyMove(p, m), color));
}

/** The player's portal to any square without a portal. A piece there bounces when the far side is free. */
export function portalMoves(p: Position, color: Color): Move[] {
  const side = color === 'w' ? 0 : 1;
  const own = p.portals[side];
  const mate = p.portals[side === 0 ? 1 : 0];
  if (own < 0 || mate < 0 || p.hole) return [];
  const out: Move[] = [];
  for (let to = 0; to < 64; to++) {
    if (to === own || to === mate) continue;
    if (p.chess[to] !== '.' && p.chess[mate] !== '.') continue;
    const move: Move = { from: own, to, isPortal: true };
    if (p.chess[to] !== '.') move.teleported = mate;
    out.push(move);
  }
  return out;
}
