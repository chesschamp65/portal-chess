import { applyMove, inCheck, legalMoves, pieceMoves, portalMoves, type Position } from './moves';
import { FILES, startChess, type Color, type Move, type Role } from './state';

export type Status =
  | 'placing'
  | 'playing'
  | 'checkmate'
  | 'stalemate'
  | 'draw-material'
  | 'draw-fifty'
  | 'draw-repetition';

/** Coarse board copy for history; keeps the position cheap to rewind. */
export interface Snapshot {
  chess: string;
  color: Color;
  portals: [number, number];
  hole?: boolean;
}

export interface HistoryEntry {
  pos: Snapshot;
  move: Move | null;
  san: string;
}

export interface Game {
  pos: Position;
  /** [whitePortal, blackPortal]; -1 while unplaced. */
  portals: [number, number];
  color: Color;
  status: Status;
  winner: Color | null;
  history: HistoryEntry[];
  keys: Record<string, number>;
  halfmove: number;
  lastMove?: Move;
  check: boolean;
}

const snapshot = ({ chess, color, portals, hole }: Position): Snapshot => ({
  chess,
  color,
  portals: [portals[0], portals[1]],
  hole,
});

export const positionKey = (pos: Position) =>
  pos.chess + (pos.color === 'w' ? 'w' : 'b') + ':' + pos.portals.join(',');

export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

export function newGame(): Game {
  const pos: Position = { chess: startChess(), color: 'w', portals: [-1, -1] };
  return {
    pos,
    portals: [-1, -1],
    color: 'w',
    status: 'placing',
    winner: null,
    history: [],
    keys: {},
    halfmove: 0,
    check: false,
  };
}

/** Place the portal of `color` on its fourth rank; black placement starts the game. */
export function placePortal(game: Game, color: Color, sq: number): Game {
  const need = color === 'w' ? 2 : 5;
  if (game.status !== 'placing' || sq >> 3 !== need) return game;
  const portals: [number, number] = [game.portals[0], game.portals[1]];
  portals[color === 'w' ? 0 : 1] = sq;
  const next: Game = { ...game, portals, pos: { ...game.pos, portals } };
  return refresh(next);
}

/** Pieces that cannot possibly mate: K vs K, K+minor vs K, same-colour bishops only. */
function insufficient(chess: string): boolean {
  const rest = [...chess].filter((c) => c !== '.' && c.toLowerCase() !== 'k').map((c) => c.toLowerCase());
  if (rest.length === 0) return true;
  if (rest.length === 1 && (rest[0] === 'b' || rest[0] === 'n')) return true;
  if (rest.every((c) => c === 'b')) {
    const parity = new Set(
      [...chess]
        .map((c, i) => ({ c, i }))
        .filter((p) => p.c.toLowerCase() === 'b')
        .map((p) => ((p.i & 7) + (p.i >> 3)) % 2),
    );
    return parity.size <= 1;
  }
  return false;
}

/** Recompute move availability, check, mate and draws. */
export function refresh(game: Game): Game {
  const { pos } = game;
  const side = pos.color;
  const hasKing = (c: Color) => pos.chess.includes(c === 'w' ? 'K' : 'k');
  let status: Status = game.status === 'placing' ? 'placing' : 'playing';
  if (status === 'placing' && game.portals[0] >= 0 && game.portals[1] >= 0) status = 'playing';
  let winner: Color | null = null;
  let check = false;

  if (!hasKing('w') || !hasKing('b')) {
    status = 'checkmate';
    winner = hasKing('w') ? 'w' : 'b';
  } else if (status === 'playing') {
    check = inCheck(pos, side);
    const moves = [...legalMoves(pos, side), ...portalMoves(pos, side)];
    if (moves.length === 0) {
      if (check) {
        status = 'checkmate';
        winner = other(side);
      } else status = 'stalemate';
    } else if (game.halfmove >= 100) status = 'draw-fifty';
    else if (insufficient(pos.chess)) status = 'draw-material';
    else if ((game.keys[positionKey(pos)] ?? 0) >= 3) status = 'draw-repetition';
  }
  return { ...game, status, winner, check, color: pos.color };
}

/** Every legal action for the side to move: piece moves plus portal moves. */
export function allMoves(game: Game, color: Color = game.color): Move[] {
  if (game.status !== 'playing') return [];
  return [...legalMoves(game.pos, color), ...portalMoves(game.pos, color)];
}

/** Piece moves only, used by the UI when a piece is selected. */
export function movesFrom(game: Game, sq: number): Move[] {
  if (game.status !== 'playing') return [];
  const ch = game.pos.chess[sq];
  if (ch === '.' || (ch !== ch.toLowerCase()) !== (game.color === 'w')) return [];
  return pieceMoves(game.pos, sq).filter((m) => !inCheck(applyMove(game.pos, m), game.color));
}

export function play(game: Game, move: Move): Game {
  if (game.status !== 'playing') return game;
  const before = game.pos;
  const san = toSan(game, move);
  const pos = applyMove(before, move);
  const captured = before.chess[move.to] !== '.';
  const pawnMove = before.chess[move.from].toLowerCase() === 'p';
  const next: Game = {
    ...game,
    pos,
    history: [...game.history, { pos: snapshot(before), move, san }],
    halfmove: captured || pawnMove || move.isPortal ? 0 : game.halfmove + 1,
    lastMove: move,
    keys: { ...game.keys },
  };
  const key = positionKey(pos);
  next.keys[key] = (next.keys[key] ?? 0) + 1;
  return refresh(next);
}

/** Selected piece plus every move the player may make right now. */
export interface Selection {
  from: number;
  piece: string;
  moves: Move[];
}

export function selectAt(game: Game, sq: number): Selection | null {
  if (game.status !== 'playing') return null;
  const moves: Move[] = [];
  const ch = game.pos.chess[sq];
  if (ch !== '.' && (ch !== ch.toLowerCase()) === (game.color === 'w')) {
    moves.push(...movesFrom(game, sq));
  }
  const side = game.color === 'w' ? 0 : 1;
  if (sq === game.portals[side]) moves.push(...portalMoves(game.pos, game.color));
  if (moves.length === 0) return null;
  // Pawn promotions share from/to, so pick them through the picker instead of deduping.
  return { from: sq, piece: ch === '.' ? 'P' : ch, moves };
}

export function moveTo(game: Game, selected: Selection, to: number): Move | null {
  const found = selected.moves.filter((m) => m.to === to);
  if (found.length === 0) return null;
  if (found.length > 1 && !found[0].isPortal) return found.find((m) => m.promo) ?? found[0];
  return found[0];
}

export function pieceMovesFrom(game: Game, sq: number): Move[] {
  return moveListFrom(game, sq).filter((m) => !m.isPortal);
}

function moveListFrom(game: Game, sq: number): Move[] {
  const sel = selectAt(game, sq);
  return sel ? sel.moves : [];
}

export function undo(game: Game): Game {
  const last = game.history.at(-1);
  if (!last) return game;
  const keys = { ...game.keys };
  const key = positionKey(game.pos);
  if (keys[key]) keys[key]--;
  return refresh({
    ...game,
    pos: { ...last.pos, portals: [last.pos.portals[0], last.pos.portals[1]] },
    history: game.history.slice(0, -1),
    keys,
    halfmove: Math.max(0, game.halfmove - 1),
    lastMove: game.history.at(-2)?.move ?? undefined,
  });
}

const pieceLetter: Record<Role, string> = { p: '', n: 'N', b: 'B', r: 'R', q: 'Q', k: 'K' };

/** SAN with `→` marking a teleport or a bounced piece. */
export function toSan(game: Game, move: Move): string {
  const name = (sq: number) => FILES[sq & 7] + ((sq >> 3) + 1);
  if (move.isPortal) {
    const base = `${name(move.from)}→${name(move.to)}P`;
    return move.teleported !== undefined ? `${base}(${name(move.teleported)})` : base;
  }
  const piece = game.pos.chess[move.from];
  const role = piece.toLowerCase() as Role;
  const target = game.pos.chess[move.to];
  let san = '';
  if (role === 'p') {
    if (target !== '.') san += FILES[move.from & 7] + '×';
    san += name(move.to);
    if (move.promo) san += '=' + move.promo.toUpperCase();
  } else {
    san += pieceLetter[role];
    const rivals = [...game.pos.chess].some((c, sq) => {
      if (sq === move.from || c.toLowerCase() !== role) return false;
      if ((c !== c.toLowerCase()) !== (game.color === 'w')) return false;
      return pieceMoves(game.pos, sq).some((m) => m.to === move.to);
    });
    if (rivals) san += FILES[move.from & 7];
    if (target !== '.') san += '×';
    san += name(move.to);
  }
  const after = applyMove(game.pos, move);
  if (move.teleported !== undefined) san += `→${name(move.teleported)}`;
  const next = refresh({ ...game, pos: after });
  if (next.status === 'checkmate') san += '#';
  else if (next.check) san += '+';
  return san;
}
