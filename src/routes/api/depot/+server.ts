import { error, json } from '@sveltejs/kit';
import { deposer, listerDepots } from '#lib/server/depot.ts';

export function GET() {
  return json(listerDepots());
}

export async function POST({ request }) {
  const form = await request.formData();
  const fichiers = form.getAll('fichier').filter((f): f is File => f instanceof File && f.size > 0);
  if (!fichiers.length) error(400, 'Aucun fichier');
  const note = String(form.get('note') ?? '');
  try {
    const out = [];
    for (const f of fichiers) out.push(await deposer(f, note));
    return json(out);
  } catch (e) {
    error(400, (e as Error).message);
  }
}
