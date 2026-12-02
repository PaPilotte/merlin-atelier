import { EventEmitter } from 'node:events';
import type { Evenement } from '#lib/shared/types.ts';

// Bus d'événements en mémoire : fichiers modifiés, actions de Merlin via MCP → navigateurs (SSE).
const g = globalThis as unknown as { __atelierBus?: EventEmitter };
export const bus = g.__atelierBus ?? (g.__atelierBus = new EventEmitter().setMaxListeners(100));

export function emettre(e: Evenement) {
  bus.emit('evt', e);
}
