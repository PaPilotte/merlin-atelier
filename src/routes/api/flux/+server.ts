import { bus } from '#lib/server/bus.ts';
import type { Evenement } from '#lib/shared/types.ts';

// Flux SSE global : changements du grimoire, actions de Merlin (afficher, QCM, progression), notifications.
export function GET({ request }) {
  let fermer = () => {};
  const flux = new ReadableStream({
    start(ctrl) {
      const enc = new TextEncoder();
      const ecrire = (s: string) => {
        try {
          ctrl.enqueue(enc.encode(s));
        } catch {
          fermer();
        }
      };
      const surEvt = (e: Evenement) => ecrire(`data: ${JSON.stringify(e)}\n\n`);
      const battement = setInterval(() => ecrire(': battement\n\n'), 20_000);
      bus.on('evt', surEvt);
      ecrire('retry: 3000\n\n');
      fermer = () => {
        clearInterval(battement);
        bus.off('evt', surEvt);
      };
      request.signal.addEventListener('abort', () => {
        fermer();
        try { ctrl.close(); } catch { /* déjà fermé */ }
      });
    },
    cancel() {
      fermer();
    }
  });
  return new Response(flux, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' } });
}
