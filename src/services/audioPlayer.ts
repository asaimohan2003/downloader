import { createAudioPlaylist, setAudioModeAsync, type AudioMetadata, type AudioPlaylist } from 'expo-audio';

import { createStore, useStore } from '@/lib/store';
import type { Track } from '@/types/models';

interface PlayerState {
  queue: Track[];
  index: number;
  playing: boolean;
}

interface Progress {
  position: number;
  duration: number;
}

const playerStore = createStore<PlayerState>({ queue: [], index: -1, playing: false });
// Kept separate so 4Hz position ticks only re-render the progress bar, not every track row.
const progressStore = createStore<Progress>({ position: 0, duration: 0 });

export const useCurrentTrack = () => useStore(playerStore, (s) => s.queue[s.index] ?? null);
export const useIsPlaying = () => useStore(playerStore, (s) => s.playing);
export const useIsCurrent = (trackId: string) =>
  useStore(playerStore, (s) => s.queue[s.index]?.id === trackId);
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
    playerStore.set((prev) =>
      prev.playing === s.playing && prev.index === s.currentIndex
        ? prev
        : { ...prev, playing: s.playing, index: s.currentIndex },
    );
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

/** Plays `startId` with the playlist's other offline tracks queued for gapless next/previous. */
export function playFromList(tracks: Track[], startId: string): void {
  const state = playerStore.get();
  if (state.queue[state.index]?.id === startId) {
    togglePlay();
    return;
  }
  const queue = tracks.filter((t) => t.localUri);
  const index = queue.findIndex((t) => t.id === startId);
  if (index === -1) return;

  const p = ensurePlaylist();
  p.pause();
  p.clear();
  for (const t of queue) p.add({ uri: t.localUri as string, name: t.title });
  p.skipTo(index);
  p.play();
  p.setActiveForLockScreen(true, metadata(queue[index]), { showNextTrack: true, showPreviousTrack: true });
  playerStore.set({ queue, index, playing: true });
}

export function togglePlay(): void {
  if (!playlist) return;
  if (playlist.playing) playlist.pause();
  else playlist.play();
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
  playerStore.set({ queue: [], index: -1, playing: false });
  progressStore.set({ position: 0, duration: 0 });
}
