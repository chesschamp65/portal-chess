/**
 * Self-check for the rules engine. Opened with #check, and run by `npm run check`.
 * Fills the page with one line per failure, so a broken rule set is obvious.
 */
import { pieceMoves, inCheck, legalMoves, portalMoves, applyMove, type Position } from './moves';
import { sqFromName as S, sqName as N } from './state';

const failures: string[] = [];
const check = (ok: boolean, label: string) => {
  if (!ok) failures.push(label);
};

export function buildPosition(pieces: Record<string, string>, portals: [string, string], color: 'w' | 'b' = 'w'): Position {
  const board = Array<string>(64).fill('.');
  for (const name of Object.keys(pieces)) board[S(name)] = pieces[name];
  return { chess: board.join(''), color, portals: portals[0] === '-' ? [-1, -1] : [S(portals[0]), S(portals[1])] };
}

export function runEngineChecks(): string[] {
  failures.length = 0;
  const names = (moves: { to: number }[]) => moves.map((m) => N(m.to));
  const pos = buildPosition;
  const movesFrom = (p: Position, sq: string) => pieceMoves(p, S(sq));

  // a plain rook keeps its ordinary moves when the portals sit off its lines
  check(movesFrom(pos({ d4: 'R' }, ['a1', 'h8']), 'd4').length === 14, 'rook reaches 14 squares on an open board');

  // a ray that enters a portal comes out of the other one and keeps going
  const ray = names(movesFrom(pos({ h8: 'R', h4: 'K', a8: 'k' }, ['h4', 'd5']), 'h8'));
  check(ray.includes('d5'), 'ray lands on the far portal square');
  check(ray.includes('d4'), 'ray continues past the far portal');
  check(!ray.includes('h4'), 'ray stops at the portal mouth');

  // a piece on the far portal blocks travel through it
  const blocked = names(movesFrom(pos({ h8: 'R', h4: 'K', a8: 'k', d5: 'P' }, ['h4', 'd5']), 'h8'));
  check(!blocked.includes('d4'), 'occupied far portal blocks the ray');

  // captures work through the portal
  const capture = names(movesFrom(pos({ h8: 'R', h4: 'K', a8: 'k', d4: 'p' }, ['h4', 'd5']), 'h8'));
  check(capture.includes('d4'), 'capture through the portal');

  // a pawn that stepped into a portal comes out of the far one, on the next square
  // (the pawn below uses a real bishop as a knight-free guard so the king is not attacked)
  const edge = movesFrom(pos({ d6: 'P', a1: 'K', h1: 'k', h8: 'B' }, ['h7', 'd7']), 'd6');
  check(names(edge).includes('h7'), 'pawn exits the far portal');

  // check passes through portals
  check(inCheck(pos({ e1: 'R', d7: 'k', h1: 'K' }, ['e4', 'd5']), 'b'), 'check through the portal');

  // portal moves bounce a piece through the far portal
  const portalState = pos({ d4: 'P', g6: 'n', h1: 'K', a1: 'k' }, ['d4', 'e5']);
  const bounce = portalMoves(portalState, 'w').find((m) => N(m.to) === 'g6');
  check(!!bounce, 'portal may target a square with a piece');
  const afterBounce = bounce ? applyMove(portalState, bounce) : null;
  check(!!afterBounce && afterBounce.chess[S('e5')] === 'n', 'bounced piece lands on the far portal square');

  // black hole clears the square and its neighbours
  const hole = applyMove(pos({ c3: 'p', d5: 'r', h1: 'K', a8: 'k' }, ['d4', 'e5'], 'b'), { from: S('e5'), to: S('d4'), isPortal: true });
  check(hole.hole === true, 'overlapping portals form a black hole');
  check(hole.cleared?.length === 9, 'black hole clears nine squares');

  // a king cannot walk into check
  const pinned = names(legalMoves(pos({ e1: 'K', e7: 'r', a1: 'K' }, ['-', '-']), 'w'));
  check(!pinned.includes('e2'), 'king cannot step onto the rook file');

  return failures.slice();
}
