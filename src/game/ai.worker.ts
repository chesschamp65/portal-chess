import { bestMove } from './ai';
import type { AiRequest, AiResponse } from './engine';

self.onmessage = (event: MessageEvent<AiRequest>) => {
  const { id, pos, color, depth } = event.data;
  const move = bestMove(pos, color, depth);
  const response: AiResponse = { id, move };
  (self as unknown as Worker).postMessage(response);
};
