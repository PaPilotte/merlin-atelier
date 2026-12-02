import { error, json } from '@sveltejs/kit';
import fs from 'node:fs';
import { annoter, depot, supprimerDepot } from '#lib/server/depot.ts';

export function GET({ params }) {
  const d = depot(params.id);
  if (!d) error(404, 'Introuvable');
  const texte = d.cheminTexte && fs.existsSync(d.cheminTexte) ? fs.readFileSync(d.cheminTexte, 'utf8').slice(0, 300_000) : '';
  return json({ ...d, texte });
}

export async function PATCH({ params, request }) {
  const { note } = await request.json();
  annoter(params.id, String(note ?? ''));
  return json({ ok: true });
}

export async function DELETE({ params }) {
  await supprimerDepot(params.id);
  return json({ ok: true });
}
