"""Personal YouTube audio backend: search, download and stream via yt-dlp.

Run:  uvicorn main:app --host 0.0.0.0 --port 5000
Auth: `x-api-key` header, or `?key=` for players that can't send headers.

YouTube bot checks can't be solved inside the app. Export cookies from a browser
session that already passed the captcha/login, then set YOUTUBE_COOKIES or
PUT /api/download/cookies (see README).
"""
import asyncio
import base64
import os
import re
import shutil
import tempfile
from pathlib import Path
from urllib.parse import urlparse, parse_qs

import httpx
import yt_dlp
from dotenv import load_dotenv
from fastapi import APIRouter, BackgroundTasks, Depends, FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

load_dotenv()
API_KEY = os.environ.get("DOWNLOAD_API_KEY")
if not API_KEY:
    raise RuntimeError("DOWNLOAD_API_KEY is missing from environment variables")

CHUNK = 2 * 1024 * 1024  # YouTube throttles open-ended requests, so fetch bounded chunks
MIME = {".m4a": "audio/mp4", ".mp4": "audio/mp4", ".mp3": "audio/mpeg", ".webm": "audio/webm", ".opus": "audio/ogg", ".ogg": "audio/ogg"}
COOKIES_PATH = Path(os.environ.get("YOUTUBE_COOKIES_FILE") or Path(tempfile.gettempdir()) / "youtube-cookies.txt")


def _write_cookies(text: str) -> Path:
    text = text.strip()
    if not text.startswith("#") and "\t" not in text:
        try:
            text = base64.b64decode(text).decode("utf-8")
        except Exception as e:
            raise ValueError("Cookies must be Netscape format (or base64 of that)") from e
    if "youtube.com" not in text and ".youtube.com" not in text:
        raise ValueError("Cookie file has no youtube.com entries")
    COOKIES_PATH.write_text(text, encoding="utf-8")
    return COOKIES_PATH


def _bootstrap_cookies() -> None:
    raw = os.environ.get("YOUTUBE_COOKIES", "").strip()
    if raw:
        _write_cookies(raw)
    elif path := os.environ.get("YOUTUBE_COOKIES_FILE"):
        if not Path(path).is_file():
            raise RuntimeError(f"YOUTUBE_COOKIES_FILE not found: {path}")


_bootstrap_cookies()


# YouTube needs a JS runtime to solve its signature challenge; without one, downloads randomly 403.
def opts(**extra) -> dict:
    base = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "retries": 5,
        "js_runtimes": {"node": {}},
        "format": "bestaudio[ext=m4a]/bestaudio",
        **extra,
    }
    if COOKIES_PATH.is_file():
        base["cookiefile"] = str(COOKIES_PATH)
    return base

app = FastAPI(title="Downloader backend")


@app.exception_handler(StarletteHTTPException)
async def http_error(_: Request, e: StarletteHTTPException):
    return JSONResponse({"message": e.detail}, status_code=e.status_code)


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, e: RequestValidationError):
    return JSONResponse({"message": "Invalid or missing query parameter"}, status_code=400)


@app.get("/health")
def health():
    return {
        "message": "Health check passed",
        "status": "OK",
        "cookies": COOKIES_PATH.is_file(),
    }


def auth(request: Request, key: str | None = Query(None)):
    if (request.headers.get("x-api-key") or key) != API_KEY:
        raise HTTPException(401, "Invalid API key")


router = APIRouter(prefix="/api/download", dependencies=[Depends(auth)])

# Stream state (also cleared when cookies are replaced).
resolved: dict[str, dict] = {}
no_direct: set[str] = set()


# PUT /api/download/cookies  body = Netscape cookies.txt (or base64 of it). No redeploy needed.
@router.put("/cookies")
async def upload_cookies(request: Request):
    body = (await request.body()).decode("utf-8", errors="replace").strip()
    if not body:
        raise HTTPException(400, "Paste Netscape youtube.com cookies in the request body")
    try:
        _write_cookies(body)
    except ValueError as e:
        raise HTTPException(400, str(e))
    resolved.clear()
    no_direct.clear()
    return {"message": "Cookies saved", "cookies": True}


@router.get("/cookies")
def cookies_status():
    return {"cookies": COOKIES_PATH.is_file()}


def parse_video_id(text: str) -> str:
    """Accepts a bare 11-char id or any youtube.com / music.youtube.com / youtu.be / shorts URL."""
    s = text.strip()
    vid = s
    if not re.fullmatch(r"[\w-]{11}", s):
        u = urlparse(s)
        vid = u.path[1:] if u.hostname == "youtu.be" else (parse_qs(u.query).get("v") or [u.path.rsplit("/", 1)[-1]])[0]
    if not re.fullmatch(r"[\w-]{11}", vid):
        raise HTTPException(400, "Provide a YouTube video id or share URL in ?id=")
    return vid


def watch_url(vid: str) -> str:
    return f"https://www.youtube.com/watch?v={vid}"


def error_detail(e: Exception) -> str:
    return re.sub(r"\x1b\[[0-9;]*m", "", str(e)).strip().splitlines()[-1][:300]


# GET /api/download/search?q=<text>&limit=15  -> [{ id, title, artist, durationSec, thumbnail }]
@router.get("/search")
def search(q: str = Query(..., min_length=1), limit: int = Query(15, ge=1, le=30)):
    try:
        with yt_dlp.YoutubeDL(opts(extract_flat=True)) as ydl:
            info = ydl.extract_info(f"ytsearch{limit}:{q.strip()}", download=False)
    except Exception as e:
        raise HTTPException(502, f"Search failed: {error_detail(e)}")
    return [
        {
            "id": v["id"],
            "title": v.get("title") or "",
            "artist": re.sub(r" - Topic$", "", v.get("channel") or v.get("uploader") or ""),
            "durationSec": round(v["duration"]),
            "thumbnail": f"https://i.ytimg.com/vi/{v['id']}/mqdefault.jpg",
        }
        for v in info.get("entries", [])
        if v and v.get("duration")
    ]


# GET /api/download/audio?id=<videoId|url>&format=m4a|mp3   (mp3 needs ffmpeg on the server)
@router.get("/audio")
def audio(background: BackgroundTasks, id: str, format: str = "m4a"):
    vid = parse_video_id(id)
    tmp = tempfile.mkdtemp(prefix="ytdl-")
    ydl_opts = opts(outtmpl=f"{tmp}/%(id)s.%(ext)s")
    if format == "mp3":
        ydl_opts |= {"format": "bestaudio/best", "postprocessors": [{"key": "FFmpegExtractAudio", "preferredcodec": "mp3"}]}
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            ydl.download([watch_url(vid)])
        file = next(Path(tmp).iterdir())
    except Exception as e:
        shutil.rmtree(tmp, ignore_errors=True)
        raise HTTPException(502, f"Download failed: {error_detail(e)}")
    background.add_task(shutil.rmtree, tmp, True)
    return FileResponse(file, filename=file.name, media_type=MIME.get(file.suffix, "application/octet-stream"))


# ---- streaming (play before download) ----
# ponytail: caches live in this process / the OS tmp dir; add expiry or a size cap if it runs for months.
CACHE_DIR = Path(tempfile.gettempdir()) / "ytstream-cache"
cache_locks: dict[str, asyncio.Lock] = {}


def resolve(vid: str) -> dict:
    if vid not in resolved:
        with yt_dlp.YoutubeDL(opts()) as ydl:
            info = ydl.extract_info(watch_url(vid), download=False)
        resolved[vid] = {"url": info["url"], "headers": info.get("http_headers", {})}
    return resolved[vid]


def find_cached(vid: str) -> Path | None:
    return next((p for p in CACHE_DIR.glob(f"{vid}.*") if p.suffix in MIME), None)


def download_to_cache(vid: str) -> None:
    CACHE_DIR.mkdir(exist_ok=True)
    with yt_dlp.YoutubeDL(opts(outtmpl=f"{CACHE_DIR}/%(id)s.%(ext)s")) as ydl:
        ydl.download([watch_url(vid)])


async def cached_file(vid: str) -> Path:
    async with cache_locks.setdefault(vid, asyncio.Lock()):
        if not find_cached(vid):
            await asyncio.to_thread(download_to_cache, vid)
        file = find_cached(vid)
    if not file:
        raise RuntimeError("yt-dlp produced no file")
    return file


async def proxy(request: Request, src: dict) -> StreamingResponse:
    """Stitches bounded upstream chunks into one Range-aware response."""
    m = re.match(r"bytes=(\d+)-(\d*)", request.headers.get("range", ""))
    start = int(m[1]) if m else 0
    wanted_end = int(m[2]) if m and m[2] else None

    client = httpx.AsyncClient(headers=src["headers"], timeout=30, follow_redirects=True)

    async def chunk(pos: int) -> httpx.Response:
        stop = pos + CHUNK - 1 if wanted_end is None else min(wanted_end, pos + CHUNK - 1)
        return await client.get(src["url"], headers={"Range": f"bytes={pos}-{stop}"})

    try:
        first = await chunk(start)
        total = int(first.headers.get("content-range", "/0").split("/")[1])
        if first.status_code not in (200, 206) or not total:
            raise RuntimeError(f"upstream {first.status_code}")
    except Exception:
        await client.aclose()
        raise

    end = total - 1 if wanted_end is None else min(wanted_end, total - 1)

    async def body():
        try:
            data, pos = first, start
            while True:
                yield data.content
                pos += len(data.content)
                if pos > end or not data.content or await request.is_disconnected():
                    return
                data = await chunk(pos)
                if data.status_code not in (200, 206):
                    return
        finally:
            await client.aclose()

    headers = {"accept-ranges": "bytes", "content-length": str(end - start + 1)}
    if m:
        headers["content-range"] = f"bytes {start}-{end}/{total}"
    return StreamingResponse(body(), status_code=206 if m else 200, media_type=first.headers.get("content-type", "audio/mp4"), headers=headers)


# GET /api/download/stream?id=<videoId|url>  -> audio bytes with Range support
@router.get("/stream")
async def stream(request: Request, id: str):
    vid = parse_video_id(id)
    if vid not in no_direct:
        try:
            return await proxy(request, await asyncio.to_thread(resolve, vid))
        except Exception as e:
            print(f"direct stream failed for {vid}: {e}")
            resolved.pop(vid, None)
            no_direct.add(vid)
    # Some YouTube clients hand out URLs only yt-dlp itself can fetch: let yt-dlp download once, then serve the file.
    try:
        file = await cached_file(vid)
    except Exception as e:
        raise HTTPException(502, f"Stream failed: {error_detail(e)}")
    return FileResponse(file, media_type=MIME.get(file.suffix, "application/octet-stream"))


app.include_router(router)

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", 5000)))
