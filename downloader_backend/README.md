# downloader_backend

FastAPI + yt-dlp backend for the Downloader app.

| Route | Purpose |
|---|---|
| `GET /health` | health check (`cookies: true/false`) |
| `GET /api/download/search?q=&limit=` | YouTube search |
| `GET /api/download/audio?id=&format=m4a\|mp3` | download audio (mp3 needs ffmpeg) |
| `GET /api/download/stream?id=` | stream with Range support |
| `PUT /api/download/cookies` | upload Netscape cookies (body = file text) |
| `GET /api/download/cookies` | whether cookies are loaded |

Auth: `x-api-key` header or `?key=` (set `DOWNLOAD_API_KEY`).

## YouTube "Sign in to confirm you’re not a bot"

YouTube's captcha runs only in a **browser**, not inside the phone app. The server must send cookies from a browser session that already passed the check.

**Export (yt-dlp-safe, so cookies don't rotate):**

1. Open a **new private/incognito** window.
2. Log into YouTube and solve any captcha there.
3. In that **same tab**, go to `https://www.youtube.com/robots.txt` (only this private tab should be open).
4. Export `youtube.com` cookies with a cookie-export extension (Netscape / cookies.txt format). Do **not** use `--cookies-from-browser` for this private session.
5. Close the private window so that session never opens again in the browser.

**Install cookies on the server (pick one):**

- **No redeploy:**  
  `curl -X PUT -H "x-api-key: YOUR_KEY" --data-binary @cookies.txt https://YOUR-HOST/api/download/cookies`
- **Env (Render):** set `YOUTUBE_COOKIES` to the file contents, or base64 of the file. Or set `YOUTUBE_COOKIES_FILE` to a path if you mount a secret file.

`GET /health` should show `"cookies": true`. Then retry play/download.

Use a throwaway Google account if you can; tying your main account to a cloud IP risks a ban if you download too hard.

## Run locally
```
pip install -r requirements.txt   # also needs Node.js on PATH (yt-dlp challenge solver)
cp .env.example .env              # set DOWNLOAD_API_KEY
python main.py
```

## Deploy (Docker: Render / Railway / Fly.io)
`docker build -t downloader-backend . && docker run -p 5000:5000 -e DOWNLOAD_API_KEY=... -e YOUTUBE_COOKIES=... downloader-backend`

Keep yt-dlp fresh: `pip install -U "yt-dlp[default]"` (rebuild the image).
