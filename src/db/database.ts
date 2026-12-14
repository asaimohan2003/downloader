import { openDatabaseSync } from 'expo-sqlite';
import { useSyncExternalStore } from 'react';

import { createStore } from '@/lib/store';
import type { AudioFormat, Playlist, Track } from '@/types/models';

const db = openDatabaseSync('downloader.db');

/** Bumped after every write; query results are cached per version so renders never re-hit SQLite. */
const version = createStore(0);
const bump = () => version.set((v) => v + 1);
const cache = new Map<string, unknown>();
let cacheVersion = -1;

function cached<T>(key: string, run: () => T): T {
  if (cacheVersion !== version.get()) {
    cache.clear();
    cacheVersion = version.get();
  }
  if (!cache.has(key)) cache.set(key, run());
  return cache.get(key) as T;
}

/** Live query: re-runs only after a write. `key` must uniquely identify `run`'s result. */
export function useLive<T>(key: string, run: () => T): T {
  return useSyncExternalStore(version.subscribe, () => cached(key, run));
}

export function initDatabase(): void {
  db.execSync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS playlists (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      thumbnail TEXT,
      position INTEGER NOT NULL DEFAULT 0,
      lastSyncedAt INTEGER
    );
    CREATE TABLE IF NOT EXISTS tracks (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      thumbnail TEXT,
      durationSec INTEGER NOT NULL DEFAULT 0,
      localUri TEXT,
      format TEXT,
      sizeBytes INTEGER
    );
    CREATE TABLE IF NOT EXISTS playlist_tracks (
      playlistId TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
      trackId TEXT NOT NULL REFERENCES tracks(id),
      position INTEGER NOT NULL,
      PRIMARY KEY (playlistId, trackId)
    );
    CREATE INDEX IF NOT EXISTS idx_pt_playlist ON playlist_tracks(playlistId, position);
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT);
  `);
  const userVersion = db.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
  if (userVersion < 1) {
    // manual = added by link; account syncs never delete these.
    db.execSync('ALTER TABLE playlists ADD COLUMN manual INTEGER NOT NULL DEFAULT 0; PRAGMA user_version = 1;');
  }
}

// ---------- reads ----------

export function getPlaylists(): Playlist[] {
  return db.getAllSync<Playlist>(`
    SELECT p.id, p.title, p.thumbnail, p.lastSyncedAt, p.manual,
      COUNT(pt.trackId) AS itemCount,
      COUNT(t.localUri) AS offlineCount
    FROM playlists p
    LEFT JOIN playlist_tracks pt ON pt.playlistId = p.id
    LEFT JOIN tracks t ON t.id = pt.trackId
    GROUP BY p.id
    ORDER BY p.manual, p.position
  `);
}

export function getPlaylist(id: string): Playlist | null {
  return getPlaylists().find((p) => p.id === id) ?? null;
}

export function getPlaylistTracks(playlistId: string): Track[] {
  return db.getAllSync<Track>(
    `SELECT t.* FROM playlist_tracks pt JOIN tracks t ON t.id = pt.trackId
     WHERE pt.playlistId = ? ORDER BY pt.position`,
    playlistId,
  );
}

/** Every downloaded file, including tracks no longer in any synced playlist. */
export function getOfflineTracks(): Track[] {
  return db.getAllSync<Track>(
    'SELECT * FROM tracks WHERE localUri IS NOT NULL ORDER BY title COLLATE NOCASE',
  );
}

export function getStorageStats(): { count: number; bytes: number } {
  return (
    db.getFirstSync<{ count: number; bytes: number }>(
      'SELECT COUNT(*) AS count, COALESCE(SUM(sizeBytes), 0) AS bytes FROM tracks WHERE localUri IS NOT NULL',
    ) ?? { count: 0, bytes: 0 }
  );
}

export function getMeta(key: string): string | null {
  return db.getFirstSync<{ value: string }>('SELECT value FROM meta WHERE key = ?', key)?.value ?? null;
}

export function setMeta(key: string, value: string): void {
  db.runSync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', key, value);
}

export function getTrack(id: string): Track | null {
  return db.getFirstSync<Track>('SELECT * FROM tracks WHERE id = ?', id);
}

/** Rows for the given ids, in the same order; ids with no row are skipped. */
export function getTracksByIds(ids: string[]): Track[] {
  if (ids.length === 0) return [];
  const rows = db.getAllSync<Track>(`SELECT * FROM tracks WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids);
  const byId = new Map(rows.map((t) => [t.id, t]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

// ---------- writes ----------

/** Stores search results so they can be downloaded; existing rows (and their offline files) are untouched. */
export function ensureTracks(tracks: RemoteTrack[]): void {
  db.withTransactionSync(() => {
    for (const t of tracks) {
      db.runSync(
        'INSERT OR IGNORE INTO tracks (id, title, artist, thumbnail, durationSec) VALUES (?, ?, ?, ?, ?)',
        t.id,
        t.title,
        t.artist,
        t.thumbnail,
        t.durationSec,
      );
    }
  });
  bump();
}

export interface RemotePlaylist {
  id: string;
  title: string;
  thumbnail: string | null;
}

export type RemoteTrack = Omit<Track, 'localUri' | 'format' | 'sizeBytes'>;

/** Upserts playlists and drops ones deleted on YouTube. Downloaded files are never touched. */
export function savePlaylists(remote: RemotePlaylist[]): void {
  db.withTransactionSync(() => {
    const upsert = db.prepareSync(
      `INSERT INTO playlists (id, title, thumbnail, position) VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET title = excluded.title, thumbnail = excluded.thumbnail, position = excluded.position`,
    );
    try {
      remote.forEach((p, i) => upsert.executeSync(p.id, p.title, p.thumbnail, i));
    } finally {
      upsert.finalizeSync();
    }
    const ids = remote.map((p) => p.id);
    db.runSync(
      `DELETE FROM playlists WHERE manual = 0 AND id NOT IN (${ids.map(() => '?').join(',') || "''"})`,
      ...ids,
    );
    db.runSync('DELETE FROM tracks WHERE localUri IS NULL AND id NOT IN (SELECT trackId FROM playlist_tracks)');
    db.runSync(`INSERT OR REPLACE INTO meta (key, value) VALUES ('playlistsSyncedAt', ?)`, String(Date.now()));
  });
  bump();
}

export function addManualPlaylist(p: RemotePlaylist): void {
  db.runSync(
    `INSERT INTO playlists (id, title, thumbnail, position, manual)
     VALUES (?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM playlists), 1)
     ON CONFLICT(id) DO UPDATE SET title = excluded.title, thumbnail = excluded.thumbnail`,
    p.id,
    p.title,
    p.thumbnail,
  );
  bump();
}

/** Removes a playlist; tracks with downloaded files stay in "Offline". */
export function removePlaylist(id: string): void {
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM playlists WHERE id = ?', id);
    db.runSync('DELETE FROM tracks WHERE localUri IS NULL AND id NOT IN (SELECT trackId FROM playlist_tracks)');
  });
  bump();
}

/** Replaces a playlist's track list while preserving each track's localUri/format/size. */
export function savePlaylistTracks(playlistId: string, remote: RemoteTrack[]): void {
  db.withTransactionSync(() => {
    const upsert = db.prepareSync(
      `INSERT INTO tracks (id, title, artist, thumbnail, durationSec) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET title = excluded.title, artist = excluded.artist,
         thumbnail = excluded.thumbnail, durationSec = excluded.durationSec`,
    );
    const link = db.prepareSync('INSERT OR REPLACE INTO playlist_tracks (playlistId, trackId, position) VALUES (?, ?, ?)');
    try {
      db.runSync('DELETE FROM playlist_tracks WHERE playlistId = ?', playlistId);
      remote.forEach((t, i) => {
        upsert.executeSync(t.id, t.title, t.artist, t.thumbnail, t.durationSec);
        link.executeSync(playlistId, t.id, i);
      });
    } finally {
      upsert.finalizeSync();
      link.finalizeSync();
    }
    // Drop metadata-only tracks no playlist references; downloaded ones stay for "All Offline Files".
    db.runSync(
      'DELETE FROM tracks WHERE localUri IS NULL AND id NOT IN (SELECT trackId FROM playlist_tracks)',
    );
    db.runSync('UPDATE playlists SET lastSyncedAt = ? WHERE id = ?', Date.now(), playlistId);
  });
  bump();
}

export function setTrackFile(
  trackId: string,
  file: { localUri: string; format: AudioFormat; sizeBytes: number } | null,
): void {
  db.runSync(
    'UPDATE tracks SET localUri = ?, format = ?, sizeBytes = ? WHERE id = ?',
    file?.localUri ?? null,
    file?.format ?? null,
    file?.sizeBytes ?? null,
    trackId,
  );
  if (!file) {
    db.runSync(
      'DELETE FROM tracks WHERE id = ? AND id NOT IN (SELECT trackId FROM playlist_tracks)',
      trackId,
    );
  }
  bump();
}

export function clearSyncedData(): void {
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM playlist_tracks');
    db.runSync('DELETE FROM playlists');
    db.runSync('DELETE FROM tracks WHERE localUri IS NULL');
    db.runSync(`DELETE FROM meta WHERE key = 'playlistsSyncedAt'`);
  });
  bump();
}
