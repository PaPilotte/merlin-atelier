import { json } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';

export function GET() {
  return json(db().prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT 50').all());
}

export async function POST({ request }) {
  const b = await request.json().catch(() => ({}));
  if (b.toutLu) db().prepare('UPDATE notifications SET lue = 1').run();
  if (b.id) db().prepare('DELETE FROM notifications WHERE id = ?').run(Number(b.id));
  return json({ ok: true });
}
