import { applyMove, inCheck, legalMoves, portalMoves, type Position } from './moves';
import type { Color, Move, Role } from './state';

const VALUE: Record<Role, number> = { p: 100, n: 300, b: 320, r: 500, q: 900, k: 0 };
const CENTER = [0, 1, 2, 3, 3, 2, 1, 0];

function evaluate(pos: Position, me: Color): number {
  let score = 0;
  for (let sq = 0; sq < 64; sq++) {
    const ch = pos.chess[sq];
    if (ch === '.') continue;
    const role = ch.toLowerCase() as Role;
    if (role === 'k') continue;
    const white = ch !== role;
    const f = sq & 7;
    const r = sq >> 3;
    let v = VALUE[role];
    // favour centre, and pushed pawns
    const centre = r > 1 && r < 6 ? CENTER[f] + CENTER[r] : 0;
    v += centre * 2;
    if (role === 'p') v += white ? (6 - r) * 4 : (r - 1) * 4;
    score += (white === (me === 'w') ? 1 : -1) * v;
  }
  return score;
}

function order(moves: Move[], pos: Position): Move[] {
  return moves
    .map((m) => {
      const victim = pos.chess[m.to];
      let score = victim === '.' ? 0 : VALUE[victim.toLowerCase() as Role];
      if (m.isPortal) score += m.teleported !== undefined ? 60 : 1;
      return { m, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((x) => x.m);
}

function search(pos: Position, depth: number, alpha: number, beta: number, me: Color): number {
  if (depth === 0) return evaluate(pos, me);
  const moves = [...legalMoves(pos, pos.color), ...portalMoves(pos, pos.color)];
  if (moves.length === 0) return inCheck(pos, pos.color) ? (pos.color === me ? -100000 : 100000) : 0;
  const ordered = order(moves, pos);
  if (pos.color === me) {
    let best = -Infinity;
    for (const m of ordered) {
      best = Math.max(best, search(applyMove(pos, m), depth - 1, alpha, beta, me));
      alpha = Math.max(alpha, best);
      if (beta <= alpha) break;
    }
    return best;
  }
  let best = Infinity;
  for (const m of ordered) {
    best = Math.min(best, search(applyMove(pos, m), depth - 1, alpha, beta, me));
    beta = Math.min(beta, best);
    if (beta <= alpha) break;
  }
  return best;
}

/** Best move for `me` by a shallow alpha-beta search. Returns null when no move exists. */
export function bestMove(pos: Position, me: Color, depth = 2): Move | null {
  const moves = [...legalMoves(pos, me), ...portalMoves(pos, me)];
  if (moves.length === 0) return null;
  let best: Move | null = null;
  let bestScore = -Infinity;
  for (const m of order(moves, pos)) {
    const score = search(applyMove(pos, m), depth - 1, -Infinity, Infinity, me);
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}
