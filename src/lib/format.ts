/** YouTube ISO-8601 durations, e.g. "PT1H2M3S" or "P1DT2S". */
export function parseIsoDuration(iso: string): number {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!m) return 0;
  const [d, h, min, s] = m.slice(1).map((v) => Number(v ?? 0));
  return d * 86400 + h * 3600 + min * 60 + s;
}

/** Accepts youtube.com / music.youtube.com / youtu.be links with `list=`, or a bare playlist ID. */
export function parsePlaylistId(input: string): string | null {
  const s = input.trim();
  const fromUrl = /[?&]list=([\w-]+)/.exec(s);
  if (fromUrl) return fromUrl[1];
  return /^[\w-]{12,}$/.test(s) ? s : null;
}

export function formatDuration(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

export function formatBytes(bytes: number): { value: string; unit: string } {
  if (bytes < 1024 ** 2) return { value: (bytes / 1024).toFixed(0), unit: 'KB' };
  if (bytes < 1024 ** 3) return { value: (bytes / 1024 ** 2).toFixed(bytes < 100 * 1024 ** 2 ? 1 : 0), unit: 'MB' };
  return { value: (bytes / 1024 ** 3).toFixed(2), unit: 'GB' };
}

export function formatSyncedAt(ts: number | null): string {
  if (!ts) return 'NEVER SYNCED';
  const min = Math.round((Date.now() - ts) / 60000);
  if (min < 1) return 'SYNCED JUST NOW';
  if (min < 60) return `SYNCED ${min} MIN AGO`;
  const h = Math.round(min / 60);
  if (h < 24) return `SYNCED ${h}H AGO`;
  return `SYNCED ${new Date(ts).toLocaleDateString()}`;
}
