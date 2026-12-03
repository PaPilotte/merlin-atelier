import { error, json } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';
import { tourEnCours } from '#lib/server/hermes.ts';
import { config } from '#lib/server/config.ts';

// Retirer (« supprimer ») ou réécrire (« modifier ») un de tes messages. Hermes n'a pas d'API pour
// retirer un échange de sa mémoire : on le retire de l'Atelier et une note avertit Merlin au tour suivant.
export function DELETE({ params, url }) {
  if (tourEnCours(params.id)) error(409, 'Merlin répond encore : attends la fin du tour.');
  const d = db();
  const m = d.prepare('SELECT * FROM messages WHERE id = ? AND conversation = ?').get(Number(params.mid), params.id) as
    | { id: number; role: string; contenu: string }
    | undefined;
  if (!m || m.role !== 'user') error(404, 'Message introuvable');
  const modifier = url.searchParams.get('mode') === 'modifier';
  const suivant = (d.prepare("SELECT MIN(id) AS id FROM messages WHERE conversation = ? AND id > ? AND role = 'user'").get(params.id, m.id) as { id: number | null }).id;
  // modifier : tout ce qui suit est remplacé ; supprimer : ce message et la réponse de Merlin
  if (modifier || suivant == null) d.prepare('DELETE FROM messages WHERE conversation = ? AND id >= ?').run(params.id, m.id);
  else d.prepare('DELETE FROM messages WHERE conversation = ? AND id >= ? AND id < ?').run(params.id, m.id, suivant);
  const extrait = m.contenu.replace(/\s+/g, ' ').slice(0, 200);
  const note = modifier
    ? `${config.prenom} a réécrit un message précédent. Ne tiens plus compte de « ${extrait} » ni de ce qui a suivi : la nouvelle version est le message ci-dessous.`
    : `${config.prenom} a retiré de la conversation le message « ${extrait} » et ta réponse : n’en tiens plus compte.`;
  const avant = (d.prepare('SELECT note_hermes FROM conversations WHERE id = ?').get(params.id) as { note_hermes: string | null }).note_hermes;
  d.prepare('UPDATE conversations SET note_hermes = ? WHERE id = ?').run(avant ? `${avant} Ensuite : ${note}` : note, params.id);
  return json({ ok: true });
}
