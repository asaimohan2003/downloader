import { Directory, File, Paths, type DownloadTask } from 'expo-file-system';

import { setTrackFile } from '@/db/database';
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

function commit(trackId: string, file: File, ext: string) {
  setTrackFile(trackId, { localUri: file.uri, format: EXT_FORMAT[ext] ?? 'MP3', sizeBytes: file.size });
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

export async function downloadFromUrl(trackId: string, url: string): Promise<void> {
  if (!/^https?:\/\//i.test(url)) throw new Error('Enter a direct http(s) audio link.');
  if (tasks.has(trackId)) return;
  const urlExt = extOf(url);
  const ext = EXT_FORMAT[urlExt] ? urlExt : 'mp3';
  ensureCrate();
  removeExisting(trackId);
  const dest = new File(crate, `${trackId}.${ext}`);
  setDownload(trackId, { status: 'downloading', progress: 0 });

  let lastEmit = 0;
  const task = File.createDownloadTask(url, dest, {
    onProgress: ({ bytesWritten, totalBytes }) => {
      const now = Date.now();
      // Throttle UI updates to ~10/s; progress events can fire hundreds of times per second.
      if (totalBytes <= 0 || now - lastEmit < 100) return;
      lastEmit = now;
      setDownload(trackId, { status: 'downloading', progress: bytesWritten / totalBytes });
    },
  });
  tasks.set(trackId, task);
  try {
    const file = await task.downloadAsync();
    if (!file) throw new Error('Download paused');
    commit(trackId, file, ext);
    setDownload(trackId, null);
  } catch (e) {
    if (dest.exists) dest.delete();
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
