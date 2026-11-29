import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Color, Key, Dests } from 'chessground/types';
import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.brown.css';
import 'chessground/assets/chessground.cburnett.css';
import type { Game } from '../game/rules';
import { sqName, sqFromName } from '../game/state';

const WHITE_PORTAL = new URL('../../assets/portal_white.png', import.meta.url).href;
const BLACK_PORTAL = new URL('../../assets/black_portal.png', import.meta.url).href;

const key = (sq: number): Key => sqName(sq) as Key;
const squareOf = (k: Key): number => sqFromName(k);
const cgColor = (c: 'w' | 'b'): Color => (c === 'w' ? 'white' : 'black');

/** Board-only FEN for chessground, rank 8 first. */
function fen(chess: string): string {
  const rows: string[] = [];
  for (let r = 7; r >= 0; r--) {
    let row = '';
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const ch = chess[r * 8 + f];
      if (ch === '.') empty++;
      else {
        if (empty) row += empty;
        empty = 0;
        row += ch;
      }
    }
    if (empty) row += empty;
    rows.push(row);
  }
  return rows.join('/');
}

export interface RenderView {
  orientation: 'w' | 'b';
  dests: Map<number, number[]>;
  selected?: number;
}

export interface BoardView {
  el: HTMLElement;
  orientation: 'w' | 'b';
  render(game: Game, view: RenderView): void;
  onMove(fn: (from: number, to: number) => void): void;
  onPlace(fn: (sq: number) => void): void;
  squareAt(event: { clientX: number; clientY: number }): number | undefined;
}

export function createBoard(container: HTMLElement): BoardView {
  let orientation: 'w' | 'b' = 'w';
  let placing = false;
  let moveHandler: (from: number, to: number) => void = () => {};
  let placeHandler: (sq: number) => void = () => {};
  let current: Game | null = null;

  const el = document.createElement('div');
  el.className = 'cg-wrap';
  container.append(el);
  const cg: Api = Chessground(el, {
    coordinates: true,
    animation: { enabled: true, duration: 160 },
    highlight: { lastMove: true, check: true },
    movable: {
      free: false,
      color: 'white',
      showDests: true,
      dests: new Map(),
      events: { after: (orig, dest) => moveHandler(squareOf(orig), squareOf(dest)) },
    },
  });
  // chessground only listens for window resize; the layout also shifts on other events
  new ResizeObserver(() => cg.redrawAll()).observe(container);

  const overlay = document.createElement('div');
  overlay.className = 'portal-layer';
  container.append(overlay);

  el.addEventListener(
    'pointerdown',
    (event) => {
      if (!placing) return;
      const sq = apiSquareAt(event);
      if (sq === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      placeHandler(sq);
    },
    true,
  );

  function apiSquareAt(event: { clientX: number; clientY: number }): number | undefined {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0) return undefined;
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const file = Math.floor((x / rect.width) * 8);
    const rank = Math.floor((y / rect.height) * 8);
    if (file < 0 || file > 7 || rank < 0 || rank > 7) return undefined;
    return orientation === 'w' ? (7 - rank) * 8 + file : rank * 8 + (7 - file);
  }

  /** Place a portal ring on the square, using percentage offsets so any board size works. */
  function renderPortals() {
    if (!current) return;
    const portals = current.portals;
    const hole = portals[0] >= 0 && portals[0] === portals[1];
    overlay.replaceChildren();
    for (const side of [0, 1] as const) {
      const sq = portals[side];
      if (sq < 0) continue;
      const file = sq & 7;
      const rank = sq >> 3;
      const x = orientation === 'w' ? file : 7 - file;
      const y = orientation === 'w' ? 7 - rank : rank;
      const img = document.createElement('img');
      img.src = side === 0 ? WHITE_PORTAL : BLACK_PORTAL;
      img.alt = side === 0 ? 'white portal' : 'black portal';
      img.className = hole ? 'portal hole' : 'portal';
      img.style.left = `${(x * 100) / 8}%`;
      img.style.top = `${(y * 100) / 8}%`;
      img.style.filter =
        side === 0 ? 'drop-shadow(0 0 1px #000) drop-shadow(0 0 1px #000)' : 'drop-shadow(0 0 1px #fff)';
      img.style.opacity = side === 0 ? '0.85' : '0.7';
      overlay.append(img);
    }
  }

  return {
    el: container,
    get orientation() {
      return orientation;
    },
    render(game, view) {
      current = game;
      orientation = view.orientation;
      placing = game.status === 'placing';
      const dests: Dests = new Map();
      for (const [from, tos] of view.dests) dests.set(key(from), tos.map(key));
      const last = game.lastMove;
      cg.set({
        fen: fen(game.pos.chess),
        orientation: cgColor(orientation),
        turnColor: cgColor(game.color),
        check: game.check ? cgColor(game.color) : false,
        selected: view.selected !== undefined ? key(view.selected) : undefined,
        lastMove: last ? (last.isPortal ? [key(last.from)] : [key(last.from), key(last.to)]) : [],
        movable: {
          color: view.dests.size > 0 ? cgColor(game.color) : undefined,
          free: false,
          dests,
        },
      });
      renderPortals();
    },
    onMove(fn) {
      moveHandler = fn;
    },
    onPlace(fn) {
      placeHandler = fn;
    },
    squareAt: apiSquareAt,
  };
}
