import { abonner, type Trame } from '#lib/server/hermes.ts';

// Flux SSE d'un tour de parole. Rejoue ce qui a déjà été reçu (reconnexion transparente).
export function GET({ params, request }) {
  let desabonner: (() => void) | null = null;
  const flux = new ReadableStream({
    start(ctrl) {
      const enc = new TextEncoder();
      const ecrire = (t: Trame) => {
        try {
          ctrl.enqueue(enc.encode(`data: ${JSON.stringify(t)}\n\n`));
          if (t.t === 'fin') ctrl.close();
        } catch {
          desabonner?.();
        }
      };
      desabonner = abonner(params.id, ecrire);
      if (!desabonner) {
        ctrl.enqueue(enc.encode(`data: ${JSON.stringify({ t: 'aucun' })}\n\n`));
        ctrl.close();
        return;
      }
      const battement = setInterval(() => {
        try { ctrl.enqueue(enc.encode(': battement\n\n')); } catch { clearInterval(battement); }
      }, 15_000);
      request.signal.addEventListener('abort', () => {
        clearInterval(battement);
        desabonner?.();
      });
    },
    cancel() {
      desabonner?.();
    }
  });
  return new Response(flux, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' } });
}
