import {
  addManualPlaylist,
  savePlaylists,
  savePlaylistTracks,
  type RemotePlaylist,
  type RemoteTrack,
} from '@/db/database';
import { parseIsoDuration, parsePlaylistId } from '@/lib/format';
import { getAccessToken, refreshAccessToken } from '@/services/authService';

const API = 'https://www.googleapis.com/youtube/v3';

/** Expected conditions shown as a neutral toast rather than a red error. */
export class NoticeError extends Error {}

export class OfflineError extends NoticeError {
  constructor() {
    super('Offline mode — showing cached crate');
  }
}

export class NoChannelError extends NoticeError {
  constructor() {
    super('This Google account has no YouTube channel. Tap ＋ to add playlists by link, or sign in with the account that owns them.');
  }
}

class ApiError extends Error {
  constructor(
    message: string,
    readonly reason: string | undefined,
  ) {
    super(message);
  }
}

interface Thumbs {
  medium?: { url: string };
  default?: { url: string };
}

interface Page<T> {
  nextPageToken?: string;
  items: T[];
}

/** fetch rejects with TypeError offline; Google Sign-In reports code 7 (NETWORK_ERROR). */
function isNetworkError(e: unknown): boolean {
  if (e instanceof TypeError) return true;
  if (!(e instanceof Error)) return false;
  return (e as Error & { code?: unknown }).code === '7' || /network/i.test(e.message);
}

async function api<T>(path: string, params: Record<string, string>): Promise<T> {
  const url = `${API}/${path}?${new URLSearchParams(params).toString()}`;
  const request = (t: string) => fetch(url, { headers: { Authorization: `Bearer ${t}` } });
  let res: Response;
  try {
    let token = await getAccessToken();
    res = await request(token);
    if (res.status === 401) {
      token = await refreshAccessToken(token);
      res = await request(token);
    }
  } catch (e) {
    if (isNetworkError(e)) throw new OfflineError();
    throw e;
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: { message?: string; errors?: { reason?: string }[] };
    } | null;
    console.warn(`[youtube] ${path} ${res.status}`, JSON.stringify(body?.error ?? body));
    throw new ApiError(body?.error?.message ?? `YouTube API error ${res.status}`, body?.error?.errors?.[0]?.reason);
  }
  return (await res.json()) as T;
}

async function allPages<T>(path: string, params: Record<string, string>): Promise<T[]> {
  const items: T[] = [];
  let pageToken: string | undefined;
  do {
    const page: Page<T> = await api<Page<T>>(path, { ...params, maxResults: '50', ...(pageToken ? { pageToken } : {}) });
    items.push(...page.items);
    pageToken = page.nextPageToken;
  } while (pageToken);
  return items;
}

const thumb = (t?: Thumbs) => t?.medium?.url ?? t?.default?.url ?? null;

type PlaylistItem = { id: string; snippet: { title: string; thumbnails?: Thumbs } };
const PLAYLIST_FIELDS = 'nextPageToken,items(id,snippet(title,thumbnails(default,medium)))';

export async function syncPlaylists(): Promise<void> {
  const [mine, channel] = await Promise.all([
    allPages<PlaylistItem>('playlists', { part: 'snippet', mine: 'true', fields: PLAYLIST_FIELDS }).catch(
      (e: unknown) => {
        if (e instanceof ApiError && e.reason === 'channelNotFound') return null;
        throw e;
      },
    ),
    api<{ items?: { contentDetails: { relatedPlaylists: { likes?: string } } }[] }>('channels', {
      part: 'contentDetails',
      mine: 'true',
      fields: 'items(contentDetails(relatedPlaylists(likes)))',
    }),
  ]);
  const likesId = channel.items?.[0]?.contentDetails.relatedPlaylists.likes;
  const playlists: RemotePlaylist[] = (mine ?? []).map((p) => ({
    id: p.id,
    title: p.snippet.title,
    thumbnail: thumb(p.snippet.thumbnails),
  }));
  if (likesId) playlists.unshift({ id: likesId, title: 'Liked videos', thumbnail: null });
  savePlaylists(playlists);
  if (mine === null) throw new NoChannelError();
}

/** Adds any public/unlisted playlist (YouTube or YouTube Music link) and loads its tracks. */
export async function addPlaylistByLink(input: string): Promise<string> {
  const id = parsePlaylistId(input);
  if (!id) throw new Error('Paste a YouTube or YouTube Music playlist link.');
  if (id === 'LM') throw new Error('"Liked Music" is private to YouTube Music and not available via the API.');
  const res = await api<{ items: PlaylistItem[] }>('playlists', { part: 'snippet', id, fields: PLAYLIST_FIELDS });
  const p = res.items[0];
  if (!p) throw new Error('Playlist not found — it may be private.');
  addManualPlaylist({ id: p.id, title: p.snippet.title, thumbnail: thumb(p.snippet.thumbnails) });
  await syncPlaylistTracks(p.id);
  return p.id;
}

export async function syncPlaylistTracks(playlistId: string): Promise<void> {
  type Item = {
    snippet: { title: string; videoOwnerChannelTitle?: string; thumbnails?: Thumbs };
    contentDetails: { videoId: string };
  };
  const items = await allPages<Item>('playlistItems', {
    part: 'snippet,contentDetails',
    playlistId,
    fields:
      'nextPageToken,items(snippet(title,videoOwnerChannelTitle,thumbnails(default,medium)),contentDetails(videoId))',
  });
  // Private/deleted videos have no owner channel.
  const seen = new Set<string>();
  const visible = items.filter((i) => {
    const id = i.contentDetails.videoId;
    if (!i.snippet.videoOwnerChannelTitle || seen.has(id)) return false;
    seen.add(id);
    return true;
  });

  const ids = visible.map((i) => i.contentDetails.videoId);
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 50) chunks.push(ids.slice(i, i + 50));
  const durations = new Map<string, number>();
  const results = await Promise.all(
    chunks.map((chunk) =>
      api<{ items: { id: string; contentDetails: { duration: string } }[] }>('videos', {
        part: 'contentDetails',
        id: chunk.join(','),
        fields: 'items(id,contentDetails(duration))',
      }),
    ),
  );
  results.forEach((r) => r.items.forEach((v) => durations.set(v.id, parseIsoDuration(v.contentDetails.duration))));

  const tracks: RemoteTrack[] = visible.map((i) => ({
    id: i.contentDetails.videoId,
    title: i.snippet.title,
    artist: (i.snippet.videoOwnerChannelTitle ?? '').replace(/ - Topic$/, ''),
    thumbnail: thumb(i.snippet.thumbnails),
    durationSec: durations.get(i.contentDetails.videoId) ?? 0,
  }));
  savePlaylistTracks(playlistId, tracks);
}
