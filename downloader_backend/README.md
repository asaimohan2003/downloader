# downloader_backend

FastAPI + yt-dlp backend for the Downloader app. Same routes as the old Node server:

| Route | Purpose |
|---|---|
| `GET /health` | health check |
| `GET /api/download/search?q=&limit=` | YouTube search |
| `GET /api/download/audio?id=&format=m4a\|mp3` | download audio (mp3 needs ffmpeg) |
| `GET /api/download/stream?id=` | stream with Range support (play before download) |

Auth: `x-api-key` header or `?key=` (set `DOWNLOAD_API_KEY`).

## Run locally
```
pip install -r requirements.txt   # also needs Node.js on PATH (yt-dlp's YouTube challenge solver)
cp .env.example .env              # set DOWNLOAD_API_KEY
python main.py                    # or: uvicorn main:app --host 0.0.0.0 --port 5000
```

## Deploy (Docker host: Render / Railway / Fly.io)
`docker build -t downloader-backend . && docker run -p 5000:5000 -e DOWNLOAD_API_KEY=... downloader-backend`

Then set `EXPO_PUBLIC_DOWNLOAD_API_URL` in the app's `.env` to the deployed URL. Keep yt-dlp fresh:
`pip install -U "yt-dlp[default]"` (rebuild the image).
