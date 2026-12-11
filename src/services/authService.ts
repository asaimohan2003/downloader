import {
  GoogleSignin,
  isErrorWithCode,
  statusCodes,
  type User,
} from '@react-native-google-signin/google-signin';

import { clearSyncedData } from '@/db/database';
import { createStore, errorMessage } from '@/lib/store';

export const YOUTUBE_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';

export interface AuthState {
  signedIn: boolean;
  user: User['user'] | null;
}

export const authStore = createStore<AuthState>({ signedIn: false, user: null });

export class AuthRequiredError extends Error {
  constructor() {
    super('Sign in again to sync your playlists.');
  }
}

/** Synchronous so the first frame already knows where to route — works fully offline. */
export function initAuth(): void {
  GoogleSignin.configure({
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    scopes: [YOUTUBE_SCOPE],
  });
  authStore.set({ signedIn: GoogleSignin.hasPreviousSignIn(), user: GoogleSignin.getCurrentUser()?.user ?? null });
  if (authStore.get().signedIn) {
    // Restores the profile + warms the token through the shared request; offline failure keeps the session.
    getAccessToken().catch(() => undefined);
  }
}

/** Returns null when the user cancelled. Throws a readable Error otherwise. */
export async function signIn(): Promise<User | null> {
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const res = await GoogleSignin.signIn();
    if (res.type !== 'success') return null;
    authStore.set({ signedIn: true, user: res.data.user });
    return res.data;
  } catch (e) {
    if (isErrorWithCode(e)) {
      if (e.code === statusCodes.IN_PROGRESS) return null;
      if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new Error('Google Play Services is missing or outdated.');
      }
      if (e.code === '10' || e.message.includes('DEVELOPER_ERROR')) {
        throw new Error('DEVELOPER_ERROR: package name / SHA-1 do not match the Android OAuth client.');
      }
    }
    throw new Error(errorMessage(e));
  }
}

/** Clears the Google session and synced metadata. Downloaded audio files are kept. */
export async function signOut(): Promise<void> {
  try {
    await GoogleSignin.signOut();
  } catch {
    // Local state is cleared regardless so the user is never stuck signed in.
  }
  cachedToken = null;
  clearSyncedData();
  authStore.set({ signedIn: false, user: null });
}

// The native module rejects overlapping getTokens() calls, so parallel API requests share one in-flight
// promise. Tokens live ~60 min; a 401 triggers refreshAccessToken() before this TTL matters.
const TOKEN_TTL_MS = 45 * 60 * 1000;
let cachedToken: { value: string; at: number } | null = null;
let tokenRequest: Promise<string> | null = null;
let refreshRequest: Promise<string> | null = null;

export function getAccessToken(): Promise<string> {
  if (cachedToken && Date.now() - cachedToken.at < TOKEN_TTL_MS) return Promise.resolve(cachedToken.value);
  tokenRequest ??= fetchAccessToken()
    .then((value) => {
      cachedToken = { value, at: Date.now() };
      return value;
    })
    .finally(() => {
      tokenRequest = null;
    });
  return tokenRequest;
}

async function fetchAccessToken(): Promise<string> {
  try {
    if (!GoogleSignin.getCurrentUser()) {
      const res = await GoogleSignin.signInSilently();
      if (res.type !== 'success') {
        authStore.set({ signedIn: false, user: null });
        throw new AuthRequiredError();
      }
      authStore.set({ signedIn: true, user: res.data.user });
    }
    return (await GoogleSignin.getTokens()).accessToken;
  } catch (e) {
    if (e instanceof AuthRequiredError) throw e;
    if (isErrorWithCode(e) && e.code === statusCodes.SIGN_IN_REQUIRED) {
      authStore.set({ signedIn: false, user: null });
      throw new AuthRequiredError();
    }
    throw e;
  }
}

/** Android caches access tokens past expiry; drop the stale one and fetch a fresh token. */
export function refreshAccessToken(stale: string): Promise<string> {
  if (cachedToken && cachedToken.value !== stale) return Promise.resolve(cachedToken.value);
  refreshRequest ??= (async () => {
    cachedToken = null;
    await GoogleSignin.clearCachedAccessToken(stale);
    return getAccessToken();
  })().finally(() => {
    refreshRequest = null;
  });
  return refreshRequest;
}
