import { Directory, File, Paths, type DownloadTask } from 'expo-file-system';

import { showToast } from '@/components/Toast';
import { ensureTracks, getMeta, getTrack, setMeta, setTrackFile, type RemoteTrack } from '@/db/database';
import { createStore, errorMessage, useStore } from '@/lib/store';
import type { AudioFormat, DownloadState } from '@/types/models';

const crate = new Directory(Paths.document, 'downloader_crate');

const AUDIO_MIME = ['audio/flac', 'audio/x-flac', 'audio/wav', 'audio/x-wav', 'audio/aiff', 'audio/x-aiff', 'audio/mpeg', 'audio/mp4', 'audio/ogg'];

const EXT_FORMAT: Record<string, AudioFormat> = {
  flac: 'FLAC',
  wav: 'WAV',
  aif: 'AIFF',
  aiff: 'AIFF',
  mp3: 'MP3',
  m4a: 'M4A',
  aac: 'M4A',
  ogg: 'OGG',
  opus: 'OGG',
};

const downloads = createStore<Record<string, DownloadState>>({});
const tasks = new Map<string, DownloadTask>();
const IDLE: DownloadState = { status: 'idle' };

export const useDownloadState = (trackId: string) => useStore(downloads, (s) => s[trackId] ?? IDLE);

function setDownload(trackId: string, state: DownloadState | null) {
  downloads.set((prev) => {
    const next = { ...prev };
    if (state) next[trackId] = state;
    else delete next[trackId];
    return next;
  });
}

function ensureCrate() {
  if (!crate.exists) crate.create({ intermediates: true, idempotent: true });
}

function extOf(name: string): string {
  const clean = name.split(/[?#]/)[0];
  const dot = clean.lastIndexOf('.');
  return dot === -1 ? '' : clean.slice(dot + 1).toLowerCase();
}

/** Removes any previous file for this track (format may differ between imports). */
function removeExisting(trackId: string) {
  if (!crate.exists) return;
  for (const item of crate.list()) {
    if (item instanceof File && item.name.startsWith(`${trackId}.`)) item.delete();
  }
}

const savedListeners = new Set<(trackId: string) => void>();
/** Called after a track's offline file is saved, e.g. so the player can swap a stream for the file. */
export const onTrackSaved = (fn: (trackId: string) => void) => void savedListeners.add(fn);

function commit(trackId: string, file: File, ext: string) {
  setTrackFile(trackId, { localUri: file.uri, format: EXT_FORMAT[ext] ?? 'MP3', sizeBytes: file.size });
  savedListeners.forEach((fn) => fn(trackId));
}

/** Opens the system picker and copies a master file into the crate. Returns false if cancelled. */
export async function importAudioFile(trackId: string): Promise<boolean> {
  const picked = await File.pickFileAsync({ mimeTypes: AUDIO_MIME });
  if (picked.canceled) return false;
  const source = picked.result;
  const ext = extOf(source.name) || 'mp3';
  if (!EXT_FORMAT[ext]) throw new Error(`Unsupported file type ".${ext}"`);
  ensureCrate();
  removeExisting(trackId);
  const dest = new File(crate, `${trackId}.${ext}`);
  await source.copy(dest);
  commit(trackId, dest, ext);
  return true;
}

const EXPORT_KEY = 'exportDir';
const MIME: Record<string, string> = { m4a: 'audio/mp4', aac: 'audio/mp4', mp3: 'audio/mpeg', flac: 'audio/flac', wav: 'audio/wav', ogg: 'audio/ogg' };

export function getExportFolderName(): string | null {
  const uri = getMeta(EXPORT_KEY);
  return uri ? new Directory(uri).name : null;
}

/** Lets the user pick a phone folder (e.g. Music); downloads are also copied there as "Artist - Title.ext". */
export async function chooseExportFolder(): Promise<string> {
  const dir = await Directory.pickDirectoryAsync();
  setMeta(EXPORT_KEY, dir.uri);
  return dir.name;
}

async function exportToFolder(trackId: string, src: File, ext: string): Promise<void> {
  const uri = getMeta(EXPORT_KEY);
  const track = getTrack(trackId);
  if (!uri || !track) return;
  try {
    const name = `${track.artist} - ${track.title}`.replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
    const out = new Directory(uri).createFile(`${name}.${ext}`, MIME[ext] ?? 'audio/mpeg');
    await out.write(await src.bytes());
  } catch (e) {
    showToast(`Saved in app, but couldn't copy to your folder — pick it again. ${errorMessage(e)}`, 'error');
  }
}

const SERVER_URL = process.env.EXPO_PUBLIC_DOWNLOAD_API_URL;
const SERVER_KEY = process.env.EXPO_PUBLIC_DOWNLOAD_API_KEY;

const log = (msg: string, ...rest: unknown[]) => console.log(`[download] ${msg}`, ...rest);

/** Asks the personal backend to convert a YouTube video id to audio, then saves it to the crate. */
export function downloadFromServer(trackId: string): Promise<void> {
  if (!SERVER_URL || !SERVER_KEY) throw new Error('Set EXPO_PUBLIC_DOWNLOAD_API_URL and EXPO_PUBLIC_DOWNLOAD_API_KEY in .env.');
  log('audio request', { trackId, host: SERVER_URL });
  return downloadFromUrl(trackId, `${SERVER_URL}/api/download/audio?id=${trackId}`, {
    ext: 'm4a',
    headers: { 'x-api-key': SERVER_KEY },
  });
}

/** Audio source that streams a track through the personal backend, or null when it isn't configured. */
export function streamSource(trackId: string): { uri: string } | null {
  if (!SERVER_URL || !SERVER_KEY) {
    log('stream skipped — server not configured');
    return null;
  }
  // expo-audio playlists ignore request headers, so the key travels in the query string.
  const uri = `${SERVER_URL}/api/download/stream?id=${trackId}&key=${SERVER_KEY}`;
  log('stream uri', { trackId, host: SERVER_URL });
  return { uri };
}

/** Searches all of YouTube through the personal backend and stores the hits so they can be downloaded. */
export async function searchYoutube(query: string): Promise<string[]> {
  if (!SERVER_URL || !SERVER_KEY) throw new Error('Set EXPO_PUBLIC_DOWNLOAD_API_URL and EXPO_PUBLIC_DOWNLOAD_API_KEY in .env.');
  log('search request', { query, host: SERVER_URL });
  const res = await fetch(`${SERVER_URL}/api/download/search?q=${encodeURIComponent(query)}&limit=20`, {
    headers: { 'x-api-key': SERVER_KEY },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    log('search failed', { status: res.status, body: body.slice(0, 200) });
    throw new Error(`Search failed (${res.status}). Is your server running?`);
  }
  const hits = (await res.json()) as RemoteTrack[];
  ensureTracks(hits);
  log('search ok', { count: hits.length });
  return hits.map((t) => t.id);
}

/** Downloads every not-yet-offline track, two at a time. Returns how many failed. */
export async function downloadAllFromServer(tracks: { id: string; localUri: string | null }[]): Promise<number> {
  const queue = tracks.filter((t) => !t.localUri && !tasks.has(t.id));
  let failed = 0;
  const worker = async () => {
    for (let t = queue.shift(); t; t = queue.shift()) {
      await downloadFromServer(t.id).catch(() => void failed++);
    }
  };
  await Promise.all([worker(), worker()]);
  return failed;
}

export async function downloadFromUrl(
  trackId: string,
  url: string,
  opts?: { ext?: string; headers?: Record<string, string> },
): Promise<void> {
  if (!/^https?:\/\//i.test(url)) throw new Error('Enter a direct http(s) audio link.');
  if (tasks.has(trackId)) return;
  const urlExt = extOf(url);
  const ext = opts?.ext ?? (EXT_FORMAT[urlExt] ? urlExt : 'mp3');
  ensureCrate();
  removeExisting(trackId);
  const dest = new File(crate, `${trackId}.${ext}`);
  setDownload(trackId, { status: 'downloading', progress: 0 });

  let lastEmit = 0;
  const task = File.createDownloadTask(url, dest, {
    headers: opts?.headers,
    onProgress: ({ bytesWritten, totalBytes }) => {
      const now = Date.now();
      // Throttle UI updates to ~10/s; progress events can fire hundreds of times per second.
      if (totalBytes <= 0 || now - lastEmit < 100) return;
      lastEmit = now;
      setDownload(trackId, { status: 'downloading', progress: bytesWritten / totalBytes });
    },
  });
  tasks.set(trackId, task);
  log('download start', { trackId, ext, url: url.replace(/([?&]key=)[^&]+/i, '$1***') });
  try {
    const file = await task.downloadAsync();
    if (!file) throw new Error('Download paused');
    // Tasks don't reject on HTTP errors; the server answers with a small JSON body instead of audio.
    if (opts && file.size < 10_000) {
      const errBody = (await file.text()).slice(0, 200);
      log('download bad response', { trackId, size: file.size, errBody });
      throw new Error(errBody);
    }
    log('download ok', { trackId, size: file.size, ext });
    commit(trackId, file, ext);
    await exportToFolder(trackId, file, ext);
    setDownload(trackId, null);
  } catch (e) {
    if (dest.exists) dest.delete();
    log('download error', { trackId, message: errorMessage(e), cancelled: task.state === 'cancelled' });
    setDownload(trackId, task.state === 'cancelled' ? null : { status: 'error', message: errorMessage(e) });
    if (task.state !== 'cancelled') throw e;
  } finally {
    tasks.delete(trackId);
  }
}

export function cancelDownload(trackId: string): void {
  tasks.get(trackId)?.cancel();
}

export function deleteOfflineFile(trackId: string, localUri: string): void {
  const file = new File(localUri);
  if (file.exists) file.delete();
  setTrackFile(trackId, null);
}
