import { Peer, type DataConnection } from 'peerjs';
import type { Protocol, SyncState } from '../game/proto';
import type { Color } from '../game/state';

const PREFIX = 'portal-chess-';

export interface NetHandlers {
  onState(state: SyncState): void;
  onStatus(text: string, ok?: boolean): void;
}

/** One peer link. Every message carries the whole board state, so a lost packet cannot desync the game. */
export class Net {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private initial: SyncState | null = null;
  role: 'host' | 'guest' | null = null;
  code = '';
  link = '';

  constructor(private handlers: NetHandlers) {}

  get connected() {
    return !!this.conn?.open;
  }

  myColor(): Color {
    return this.role === 'guest' ? 'b' : 'w';
  }

  host(state: SyncState) {
    this.stop();
    this.role = 'host';
    this.code = randomCode();
    this.link = shareLink(this.code);
    this.initial = state;
    this.handlers.onStatus('Creating room...');
    const peer = new Peer(PREFIX + this.code, { debug: 0 });
    this.peer = peer;
    peer.on('open', () => this.handlers.onStatus(`Room ${this.code} ready. Send the link.`, true));
    peer.on('connection', (conn) => {
      if (this.conn) {
        conn.close();
        return;
      }
      this.attach(conn);
      conn.on('open', () => {
        this.handlers.onStatus('Friend connected.', true);
        if (this.initial) this.send(this.initial, true);
      });
    });
    peer.on('error', (err) => this.fail(err));
  }

  join(code: string) {
    this.stop();
    this.role = 'guest';
    this.code = code;
    this.link = shareLink(code);
    this.handlers.onStatus('Joining room...');
    const peer = new Peer({ debug: 0 });
    this.peer = peer;
    peer.on('open', () => {
      const conn = peer.connect(PREFIX + code, { reliable: true });
      this.attach(conn);
      conn.on('open', () => this.handlers.onStatus('Connected. You play black.', true));
    });
    peer.on('error', (err) => this.fail(err));
  }

  private attach(conn: DataConnection) {
    this.conn = conn;
    conn.on('data', (raw) => {
      const msg = raw as Protocol;
      if (!msg || msg.kind !== 'portal-chess') return;
      this.handlers.onState(msg.state);
    });
    conn.on('close', () => this.handlers.onStatus('Friend disconnected.'));
    conn.on('error', (err) => this.fail(err));
  }

  private fail(err: unknown) {
    const type = err && typeof err === 'object' && 'type' in err ? String((err as { type: unknown }).type) : 'error';
    const hint =
      type === 'peer-unavailable'
        ? 'Room not found. Ask your friend for a fresh link.'
        : 'Connection failed. Check your network, or play hot-seat instead.';
    this.handlers.onStatus(hint, false);
    console.warn('peer error', err);
  }

  send(state: SyncState, full = false, last: Protocol['last'] = null) {
    if (!this.conn?.open) return;
    const msg: Protocol = { kind: 'portal-chess', from: this.role ?? 'host', state, last, full };
    this.conn.send(msg);
  }

  stop() {
    this.conn?.close();
    this.peer?.destroy();
    this.conn = null;
    this.peer = null;
    this.role = null;
  }
}

function randomCode() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out;
}

export function shareLink(code: string) {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('join', code);
  return url.toString();
}
