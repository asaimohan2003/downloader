export type AudioFormat = 'FLAC' | 'WAV' | 'AIFF' | 'MP3' | 'M4A' | 'OGG';

export interface Playlist {
  id: string;
  title: string;
  thumbnail: string | null;
  itemCount: number;
  offlineCount: number;
  lastSyncedAt: number | null;
  /** 1 when added by link rather than synced from the account. */
  manual: number;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  thumbnail: string | null;
  durationSec: number;
  localUri: string | null;
  format: AudioFormat | null;
  sizeBytes: number | null;
}

export type DownloadState =
  | { status: 'idle' }
  | { status: 'downloading'; progress: number }
  | { status: 'error'; message: string };
