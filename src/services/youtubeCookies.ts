import CookieManager, { type Cookie } from '@preeternal/react-native-cookie-manager';
import { Platform } from 'react-native';

const SERVER_URL = process.env.EXPO_PUBLIC_DOWNLOAD_API_URL;
const SERVER_KEY = process.env.EXPO_PUBLIC_DOWNLOAD_API_KEY;

const READ_OPTS = Platform.OS === 'ios' ? { iosCookieStore: 'webKit' as const } : {};

const YT_URLS = ['https://www.youtube.com/', 'https://youtube.com/', 'https://m.youtube.com/', 'https://accounts.google.com/'];

function toNetscape(cookies: Cookie[]): string {
  const lines = ['# Netscape HTTP Cookie File', '# https://curl.se/docs/http-cookies.html'];
  for (const c of cookies) {
    if (!c.name) continue;
    const domain = c.domain?.startsWith('.') ? c.domain : c.domain ? `.${c.domain.replace(/^\./, '')}` : '.youtube.com';
    const includeSub = 'TRUE';
    const path = c.path || '/';
    const secure = c.secure ? 'TRUE' : 'FALSE';
    const expires = c.expires ? Math.floor(new Date(c.expires).getTime() / 1000) : 0;
    // Netscape is tab-separated; values rarely contain tabs.
    lines.push([domain, includeSub, path, secure, String(expires), c.name, c.value].join('\t'));
  }
  return lines.join('\n') + '\n';
}

/** Collects WebView YouTube/Google cookies into a Netscape cookies.txt body. */
export async function collectYoutubeCookiesTxt(): Promise<string> {
  if (Platform.OS === 'android') await CookieManager.flush();
  const byKey = new Map<string, Cookie>();
  for (const url of YT_URLS) {
    const bag = await CookieManager.get(url, READ_OPTS);
    for (const c of Object.values(bag)) {
      const host = (c.domain ?? url).replace(/^\./, '');
      byKey.set(`${host}\t${c.path ?? '/'}\t${c.name}`, c);
    }
  }
  const list = [...byKey.values()];
  if (!list.some((c) => /youtube\.com/i.test(c.domain ?? '') || /VISITOR|SID|LOGIN|APISID|SAPISID|HSID|SSID|PREF|CONSENT/i.test(c.name))) {
    throw new Error('No YouTube cookies found. Open YouTube, solve the captcha (or sign in), then try again.');
  }
  return toNetscape(list);
}

export async function cookiesOnServer(): Promise<boolean> {
  if (!SERVER_URL || !SERVER_KEY) return false;
  const res = await fetch(`${SERVER_URL}/api/download/cookies`, { headers: { 'x-api-key': SERVER_KEY } });
  if (!res.ok) return false;
  return !!(await res.json() as { cookies?: boolean }).cookies;
}

/** Uploads Netscape cookies from the phone WebView to the download server. */
export async function uploadYoutubeCookies(): Promise<void> {
  if (!SERVER_URL || !SERVER_KEY) throw new Error('Download server is not configured.');
  const body = await collectYoutubeCookiesTxt();
  const res = await fetch(`${SERVER_URL}/api/download/cookies`, {
    method: 'PUT',
    headers: { 'x-api-key': SERVER_KEY, 'Content-Type': 'text/plain' },
    body,
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(err?.message ?? `Upload failed (${res.status})`);
  }
}
