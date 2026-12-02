// Petit client JSON avec messages d'erreur lisibles.
export async function api<T = unknown>(url: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...reste } = init;
  const r = await fetch(url, {
    ...reste,
    headers: json !== undefined ? { 'Content-Type': 'application/json', ...(reste.headers ?? {}) } : reste.headers,
    body: json !== undefined ? JSON.stringify(json) : reste.body
  });
  if (!r.ok) {
    let m = `${r.status} ${r.statusText}`;
    try {
      const j = await r.json();
      m = j.message ?? j.erreur ?? m;
    } catch {
      /* corps non JSON */
    }
    throw Object.assign(new Error(m), { status: r.status });
  }
  return r.json() as Promise<T>;
}

export function dateRelative(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
  const j = Math.round((d.getTime() - Date.now()) / 86_400_000);
  const rtf = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });
  if (iso.length === 10) {
    const auj = new Date();
    auj.setHours(12, 0, 0, 0);
    return rtf.format(Math.round((d.getTime() - auj.getTime()) / 86_400_000), 'day');
  }
  const min = Math.round((d.getTime() - Date.now()) / 60_000);
  if (Math.abs(min) < 60) return rtf.format(min, 'minute');
  if (Math.abs(min) < 60 * 24) return rtf.format(Math.round(min / 60), 'hour');
  return rtf.format(j, 'day');
}

export function taille(o: number): string {
  if (o < 1024) return `${o} o`;
  if (o < 1048576) return `${(o / 1024).toFixed(0)} Ko`;
  return `${(o / 1048576).toFixed(1)} Mo`;
}

export function dateLongue(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
  return d.toLocaleDateString('fr-CA', { weekday: 'short', day: 'numeric', month: 'short' });
}
