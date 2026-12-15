import { createAudioPlaylist, setAudioModeAsync, type AudioMetadata, type AudioPlaylist, type AudioSource } from 'expo-audio';

import { showToast } from '@/components/Toast';
import { createStore, useStore } from '@/lib/store';
import { getTrack } from '@/db/database';
import { onTrackSaved, streamSource } from '@/services/offlineStorage';
import type { Track } from '@/types/models';

interface PlayerState {
  queue: Track[];
  index: number;
  playing: boolean;
  /** True from the moment a track is requested until it is ready (streams take a few seconds to start). */
  loading: boolean;
}

interface Progress {
  position: number;
  duration: number;
}

const playerStore = createStore<PlayerState>({ queue: [], index: -1, playing: false, loading: false });
// Kept separate so 4Hz position ticks only re-render the progress bar, not every track row.
const progressStore = createStore<Progress>({ position: 0, duration: 0 });

export const useCurrentTrack = () => useStore(playerStore, (s) => s.queue[s.index] ?? null);
export const useIsPlaying = () => useStore(playerStore, (s) => s.playing);
export const useIsLoading = () => useStore(playerStore, (s) => s.loading);
export const useIsCurrent = (trackId: string) =>
  useStore(playerStore, (s) => s.queue[s.index]?.id === trackId);
export const useQueue = () => useStore(playerStore, (s) => s.queue);
export const useQueueIndex = () => useStore(playerStore, (s) => s.index);
export const usePosition = () => useStore(progressStore, (s) => s.position);
export const useDuration = () => useStore(progressStore, (s) => s.duration);

let playlist: AudioPlaylist | null = null;

const metadata = (t: Track): AudioMetadata => ({
  title: t.title,
  artist: t.artist,
  albumTitle: 'Downloader',
  ...(t.thumbnail ? { artworkUrl: t.thumbnail } : {}),
});

function ensurePlaylist(): AudioPlaylist {
  if (playlist) return playlist;
  const p = createAudioPlaylist({ updateInterval: 250, loop: 'none' });
  p.addListener('playlistStatusUpdate', (s) => {
    // The native module attaches `error` on failures even though the type doesn't declare it.
    const failed = (s as { error?: { message?: string } }).error;
    if (failed) {
      showToast("Couldn't play this track — is your server running?", 'error');
      playerStore.set((prev) => ({ ...prev, playing: false, loading: false }));
      return;
    }
    playerStore.set((prev) => {
      // Stay "loading" after a request until the track is actually ready, even if early events look idle.
      const loading = s.isBuffering || (prev.loading && !s.isLoaded);
      return prev.playing === s.playing && prev.index === s.currentIndex && prev.loading === loading
        ? prev
        : { ...prev, playing: s.playing, index: s.currentIndex, loading };
    });
    progressStore.set((prev) =>
      prev.position === s.currentTime && prev.duration === s.duration
        ? prev
        : { position: s.currentTime, duration: s.duration },
    );
  });
  p.addListener('trackChanged', ({ currentIndex }) => {
    const track = playerStore.get().queue[currentIndex];
    if (track) p.updateLockScreenMetadata(metadata(track));
  });
  playlist = p;
  return p;
}

// A queued track that finishes downloading stops streaming: swap in the offline file (the playing one is left alone).
onTrackSaved((id) => {
  const { queue, index } = playerStore.get();
  const i = queue.findIndex((t) => t.id === id);
  const saved = getTrack(id);
  if (!playlist || i === -1 || i === index || !saved?.localUri) return;
  playlist.remove(i);
  playlist.insert({ uri: saved.localUri, name: saved.title }, i);
  playerStore.set((s) => ({ ...s, queue: s.queue.map((t) => (t.id === id ? saved : t)) }));
});

export async function initAudio(): Promise<void> {
  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    });
  } catch (e) {
    console.warn('Audio mode setup failed', e);
  }
}

/** Offline file when we have one, otherwise a stream from the backend (play before downloading). */
const sourceOf = (t: Track): AudioSource | null => {
  if (t.localUri) {
    console.log('[player] offline source', { id: t.id });
    return { uri: t.localUri, name: t.title };
  }
  const s = streamSource(t.id);
  console.log('[player] stream source', { id: t.id, ok: !!s });
  return s && { ...s, name: t.title };
};

/** Plays `startId` with the list's other playable tracks queued for gapless next/previous. */
export function playFromList(tracks: Track[], startId: string): void {
  const state = playerStore.get();
  const current = state.queue[state.index];
  // Same track: toggle — unless it's still streaming but has since been downloaded, then reload from the file.
  const nowOffline = !current?.localUri && tracks.some((t) => t.id === startId && t.localUri);
  if (current?.id === startId && !nowOffline) {
    togglePlay();
    return;
  }
  const queue = tracks.filter((t) => sourceOf(t));
  const index = queue.findIndex((t) => t.id === startId);
  if (index === -1) return;

  const p = ensurePlaylist();
  p.pause();
  p.clear();
  for (const t of queue) p.add(sourceOf(t) as AudioSource);
  p.skipTo(index);
  p.play();
  p.setActiveForLockScreen(true, metadata(queue[index]), { showNextTrack: true, showPreviousTrack: true });
  playerStore.set({ queue, index, playing: true, loading: true });
}

export function togglePlay(): void {
  if (!playlist) return;
  if (playlist.playing) playlist.pause();
  else playlist.play();
}

/** Jumps to a track already in the queue. */
export function playIndex(i: number): void {
  if (!playlist || i === playerStore.get().index) return togglePlay();
  playlist.skipTo(i);
  playlist.play();
  playerStore.set((s) => ({ ...s, loading: true }));
}

export function next(): void {
  const s = playerStore.get();
  if (playlist && s.index < s.queue.length - 1) playlist.next();
}

/** DJ-style previous: restart the track unless we're within the first 3 seconds. */
export function previous(): void {
  if (!playlist) return;
  if (progressStore.get().position > 3 || playerStore.get().index === 0) playlist.seekTo(0);
  else playlist.previous();
}

export function seekTo(seconds: number): void {
  playlist?.seekTo(seconds);
  progressStore.set((p) => ({ ...p, position: seconds }));
}

/** Stops playback if the given track (e.g. one whose file was just deleted) is in the queue. */
export function stopIfQueued(trackId: string): void {
  if (!playlist || !playerStore.get().queue.some((t) => t.id === trackId)) return;
  playlist.pause();
  playlist.clear();
  playlist.clearLockScreenControls();
  playerStore.set({ queue: [], index: -1, playing: false, loading: false });
  progressStore.set({ position: 0, duration: 0 });
}
