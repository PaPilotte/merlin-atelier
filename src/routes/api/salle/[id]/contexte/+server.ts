import { error, json } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';
import { hermesJson } from '#lib/server/hermes.ts';

// /status, /context, /usage : la séance vue par Hermes (modèle, jetons, coût) et par l'Atelier.
export async function GET({ params }) {
  const conv = db().prepare('SELECT * FROM conversations WHERE id = ?').get(params.id) as Record<string, any> | undefined;
  if (!conv) error(404, 'Séance inconnue');
  const tours = db()
    .prepare("SELECT extras FROM messages WHERE conversation = ? AND role = 'assistant' ORDER BY id")
    .all(params.id)
    .map((r: any) => JSON.parse(r.extras || '{}'));
  const local = {
    messages: (db().prepare('SELECT COUNT(*) n FROM messages WHERE conversation = ?').get(params.id) as { n: number }).n,
    dernierModele: [...tours].reverse().find((x) => x.modele)?.modele ?? null,
    entree: tours.reduce((s, x) => s + (x.usage?.entree ?? 0), 0),
    sortie: tours.reduce((s, x) => s + (x.usage?.sortie ?? 0), 0),
    cout: tours.reduce((s, x) => s + (x.usage?.cout ?? 0), 0)
  };
  let session: Record<string, any> | null = null;
  let probleme: string | null = null;
  if (conv.session_hermes) {
    try {
      session = (await hermesJson<{ session: Record<string, any> }>(`/api/sessions/${encodeURIComponent(conv.session_hermes)}`)).session;
    } catch (e) {
      probleme = (e as Error).message;
    }
  }
  return json({
    reglages: { modele: conv.modele, fournisseur: conv.fournisseur, raisonnement: conv.raisonnement },
    session,
    sessionId: conv.session_hermes ?? null,
    local,
    probleme
  });
}
