import { allMoves, movesFrom, newGame, placePortal, play, refresh, undo, type Game } from './game/rules';
import { think } from './game/engine';
import { runEngineChecks } from './game/check';
import type { SyncState } from './game/proto';
import type { Move } from './game/state';
import { createBoard } from './ui/board';
import { Net } from './net/peer';

type Mode = 'hotseat' | 'ai' | 'friend';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const statusEl = $('status');
const bannerEl = $('banner');
const movesEl = $<HTMLOListElement>('moves');
const netStatusEl = $('net-status');
const shareEl = $('share');
const shareLinkEl = $<HTMLInputElement>('share-link');
const joinInput = $<HTMLInputElement>('join-code');
const depthEl = $<HTMLSelectElement>('depth');
const friendEl = $('friend');
const aiLevelEl = $('ai-level');
const promoEl = $<HTMLDialogElement>('promo');

let game: Game = newGame();
let mode: Mode = 'hotseat';
let selected: number | undefined;
let thinking = false;
let currentOrientation: 'w' | 'b' = 'w';
const view = createBoard($('board'));
const board = view.el;

const sync = (): SyncState => ({
  chess: game.pos.chess,
  color: game.color,
  portals: [game.portals[0], game.portals[1]],
  hole: !!game.pos.hole,
});

const net = new Net({
  onState(state) {
    if (mode !== 'friend') return;
    game = refresh({
      ...game,
      pos: { chess: state.chess, color: state.color, portals: [state.portals[0], state.portals[1]], hole: state.hole },
    });
    selected = undefined;
    render();
  },
  onStatus(text, ok) {
    netStatusEl.textContent = text;
    netStatusEl.className = 'net-status' + (ok === undefined ? '' : ok ? ' ok' : ' bad');
  },
});

const myColor = (): 'w' | 'b' => (net.role === 'guest' ? 'b' : 'w');
const orientation = (): 'w' | 'b' => (mode === 'friend' ? myColor() : currentOrientation);

function myTurn(): boolean {
  if (mode === 'ai') return game.color === 'w';
  if (mode === 'friend' && net.connected) return game.color === myColor();
  return true;
}

function destsFor(): Map<number, number[]> {
  const map = new Map<number, number[]>();
  if (game.status !== 'playing' || !myTurn()) return map;
  for (const move of allMoves(game)) {
    const list = map.get(move.from) ?? [];
    list.push(move.to);
    map.set(move.from, list);
  }
  return map;
}

function render() {
  view.render(game, { orientation: orientation(), dests: destsFor(), selected });
  renderStatus();
  renderMoves();
  updateBanner();
}

function renderStatus() {
  statusEl.className = 'status';
  const side = game.color === 'w' ? 'White' : 'Black';
  if (game.status === 'placing') {
    statusEl.textContent =
      game.portals[0] < 0 ? 'White: place your portal on rank 4.' : 'Black: place your portal on rank 5.';
    return;
  }
  if (game.status === 'playing') {
    statusEl.textContent = `${side} to move${game.check ? ', in check' : ''}${myTurn() ? '' : ' (waiting)'}`;
    return;
  }
  statusEl.classList.add('win');
  const winner = game.winner === 'w' ? 'White' : 'Black';
  if (game.status === 'checkmate') {
    const enemyKing = game.winner === 'w' ? 'k' : 'K';
    statusEl.textContent = game.pos.chess.includes(enemyKing)
      ? `Checkmate. ${winner} wins.`
      : `Black hole destroys the ${game.winner === 'w' ? 'black' : 'white'} king. ${winner} wins.`;
  }
  else if (game.status === 'stalemate') statusEl.textContent = 'Stalemate. Draw.';
  else if (game.status === 'draw-fifty') statusEl.textContent = 'Draw by fifty moves.';
  else if (game.status === 'draw-repetition') statusEl.textContent = 'Draw by repetition.';
  else statusEl.textContent = 'Draw by insufficient material.';
}

function renderMoves() {
  movesEl.replaceChildren();
  if (game.history.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No moves yet.';
    movesEl.append(li);
    return;
  }
  let index = 0;
  for (const entry of game.history) {
    const li = document.createElement('li');
    if (index % 2 === 0) li.textContent = `${index / 2 + 1}. ${entry.san}`;
    else li.textContent = `… ${entry.san}`;
    movesEl.append(li);
    index++;
  }
  movesEl.scrollTop = movesEl.scrollHeight;
}

function updateBanner() {
  const text =
    game.status === 'placing'
      ? `Click a square on row ${game.portals[0] < 0 ? '4' : '5'} to place the ${game.portals[0] < 0 ? 'white' : 'black'} portal.`
      : game.pos.hole
        ? 'Black hole formed. Both portals are locked for the rest of the game.'
        : thinking
          ? 'Engine thinking...'
          : '';
  bannerEl.textContent = text;
  bannerEl.classList.toggle('show', !!text);
}

function choosePromotion(moves: Move[]) {
  promoEl.showModal();
  const onClick = (event: Event) => {
    const btn = (event.target as HTMLElement).closest('button');
    if (!btn) return;
    promoEl.removeEventListener('click', onClick);
    const move = moves.find((m) => m.promo === btn.getAttribute('value'));
    if (move) commit(move);
  };
  promoEl.addEventListener('click', onClick);
}

function commit(move: Move) {
  game = play(game, move);
  selected = undefined;
  if (mode === 'friend' && net.connected) net.send(sync(), false, { move, san: game.history.at(-1)?.san ?? '' });
  render();
  if (mode === 'ai' && game.status === 'playing' && game.color === 'b' && !thinking) engineMove();
}

async function engineMove() {
  thinking = true;
  updateBanner();
  const move = await think(game.pos, 'b', Number(depthEl.value));
  thinking = false;
  if (!move || game.status !== 'playing' || game.color !== 'b') {
    updateBanner();
    return;
  }
  game = play(game, move);
  render();
}

view.onMove((from, to) => {
  const matches = movesFrom(game, from).filter((m) => m.to === to);
  if (matches.length === 0) return;
  if (matches.length > 1 && matches.every((m) => m.promo)) {
    choosePromotion(matches);
    return;
  }
  commit(matches.find((m) => !m.promo) ?? matches[0]);
});

view.onPlace((sq) => {
  if (game.status !== 'placing' || !myTurn()) return;
  const next = placePortal(game, game.color, sq);
  if (next === game) return;
  game = next;
  if (mode === 'friend' && net.connected) net.send(sync(), true);
  render();
});

board.addEventListener('click', (event) => {
  if (game.status !== 'playing' || !myTurn()) return;
  if (!(event.target as HTMLElement).closest('cg-board')) return;
  const sq = view.squareAt(event);
  if (sq === undefined) return;
  selected = selected === sq ? undefined : sq;
  render();
});

$('undo').addEventListener('click', () => {
  game = mode === 'ai' && game.color === 'w' && game.history.length >= 2 ? undo(undo(game)) : undo(game);
  selected = undefined;
  render();
  if (mode === 'friend' && net.connected) net.send(sync(), true);
});

$('flip').addEventListener('click', () => {
  currentOrientation = currentOrientation === 'w' ? 'b' : 'w';
  render();
});

$('new').addEventListener('click', () => {
  game = newGame();
  selected = undefined;
  render();
  if (mode === 'friend' && net.connected) net.send(sync(), true);
});

for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
  btn.addEventListener('click', () => {
    mode = btn.dataset.mode as Mode;
    for (const other of document.querySelectorAll('[data-mode]')) other.classList.remove('on');
    btn.classList.add('on');
    friendEl.hidden = mode !== 'friend';
    aiLevelEl.hidden = mode !== 'ai';
    currentOrientation = 'w';
    render();
    if (mode === 'ai' && game.status === 'playing' && game.color === 'b') engineMove();
  });
}

$('create-room').addEventListener('click', () => {
  net.host(sync());
  shareEl.hidden = false;
  shareLinkEl.value = net.link;
});

function startJoin(code: string) {
  net.join(code);
  shareEl.hidden = false;
  shareLinkEl.value = net.link;
}

$('join-room').addEventListener('click', () => {
  const code = joinInput.value.trim().toLowerCase();
  if (code.length >= 4) startJoin(code);
});

$('copy-link').addEventListener('click', async () => {
  shareLinkEl.select();
  try {
    await navigator.clipboard.writeText(shareLinkEl.value);
    $('copy-link').textContent = 'Copied';
    setTimeout(() => ($('copy-link').textContent = 'Copy'), 1500);
  } catch {
    document.execCommand('copy');
  }
});

window.addEventListener('resize', () => render());

const joinCode = new URL(window.location.href).searchParams.get('join');
if (joinCode) {
  mode = 'friend';
  for (const other of document.querySelectorAll('[data-mode]')) other.classList.remove('on');
  document.querySelector('[data-mode="friend"]')!.classList.add('on');
  friendEl.hidden = false;
  joinInput.value = joinCode;
  startJoin(joinCode);
}

if (location.hash === '#check') {
  const failures = runEngineChecks();
  document.body.replaceChildren();
  const pre = document.createElement('pre');
  pre.style.cssText = 'padding:24px;font-size:14px;line-height:1.6';
  pre.textContent = failures.length === 0 ? 'engine checks: all passed' : failures.map((f) => 'FAILED: ' + f).join('\n');
  document.body.append(pre);
} else if (new URL(window.location.href).searchParams.has('view')) {
  // demo state for a visual check of the board, portals and a selected piece
  const at = (name: string) => ('abcdefgh'.indexOf(name[0]) + (Number(name[1]) - 1) * 8);
  const board = Array<string>(64).fill('.');
  for (const [sq, ch] of Object.entries({
    e1: 'K', g1: 'R', c3: 'P', d4: 'N', a5: 'p', b5: 'B', h8: 'q', f6: 'n', e5: 'P', h1: 'k', c8: 'r',
  })) board[at(sq)] = ch;
  game = refresh({
    ...game,
    pos: { chess: board.join(''), color: 'w', portals: [at('d5'), at('e4')] },
    portals: [at('d5'), at('e4')],
    status: 'playing',
    color: 'w',
    history: [{ pos: game.pos, move: null, san: 'e4' }],
    lastMove: { from: at('e2'), to: at('e4') },
  });
  selected = at('d4');
  render();
} else {
  render();
}
