import type { Position } from './moves';

export interface AiRequest {
  id: number;
  pos: Position;
  color: 'w' | 'b';
  depth: number;
}
export interface AiResponse {
  id: number;
  move: import('./state').Move | null;
}

let worker: Worker | null = null;
let counter = 0;

function ensureWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' });
  return worker;
}

/** Run the search off the main thread so the board stays responsive. */
export function think(pos: Position, color: 'w' | 'b', depth = 2): Promise<import('./state').Move | null> {
  const w = ensureWorker();
  const id = ++counter;
  const request: AiRequest = { id, pos, color, depth };
  return new Promise((resolve) => {
    const onMessage = (event: MessageEvent<AiResponse>) => {
      if (event.data.id !== id) return;
      w.removeEventListener('message', onMessage);
      resolve(event.data.move);
    };
    w.addEventListener('message', onMessage);
    w.postMessage(request);
  });
}
