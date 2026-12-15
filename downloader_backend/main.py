"""Personal YouTube audio backend: search, download and stream via yt-dlp.

Run:  uvicorn main:app --host 0.0.0.0 --port 5000
Auth: `x-api-key` header, or `?key=` for players that can't send headers.
"""
import asyncio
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

# YouTube needs a JS runtime to solve its signature challenge; without one, downloads randomly 403.
BASE = {
    "quiet": True,
    "no_warnings": True,
    "noplaylist": True,
    "retries": 5,
    "js_runtimes": {"node": {}},
    # Prefer m4a audio; fall back to any audio / any best muxed stream.
    "format": "bestaudio[ext=m4a]/bestaudio/best",
}

def log(msg: str) -> None:
    print(f"[yt] {msg}", flush=True)


def _load_cookies() -> Path | None:
    """Find Netscape cookies and copy to /tmp (Render secret files are read-only)."""
    dest = Path(tempfile.gettempdir()) / "yt-cookies.txt"
    # Raw contents via env (optional alternative to a secret file).
    raw = os.environ.get("YTDLP_COOKIES", "").strip()
    if raw:
        dest.write_text(raw if raw.startswith("#") else "# Netscape HTTP Cookie File\n" + raw, encoding="utf-8")
        return dest
    candidates = []
    if os.environ.get("YTDLP_COOKIES_FILE"):
        candidates.append(Path(os.environ["YTDLP_COOKIES_FILE"]))
    candidates += [
        Path(__file__).with_name("cookies.txt"),  # local / next to main.py
        Path("/etc/secrets/cookies.txt"),  # Render Secret Files default
        Path("/app/cookies.txt"),
    ]
    for src in candidates:
        if src.is_file():
            shutil.copy(src, dest)
            log(f"cookies loaded from {src} -> {dest} ({dest.stat().st_size} bytes)")
            return dest
    log(f"cookies missing (tried: {', '.join(str(p) for p in candidates)})")
    return None


_cookies = _load_cookies()
if _cookies:
    BASE["cookiefile"] = str(_cookies)
    # android/ios are skipped when cookies are set → "Requested format is not available".
    # Use cookie-capable clients instead (yt-dlp defaults for logged-in).
    BASE["extractor_args"] = {"youtube": {"player_client": ["tv", "web_embedded", "web"]}}
    log("player_client=tv,web_embedded,web (cookies on)")
else:
    # No cookies: android avoids some bot checks on residential IPs; datacenter still needs cookies.
    BASE["extractor_args"] = {"youtube": {"player_client": ["android", "web"]}}
    log("player_client=android,web (no cookies)")

app = FastAPI(title="Downloader backend")


@app.exception_handler(StarletteHTTPException)
async def http_error(_: Request, e: StarletteHTTPException):
    return JSONResponse({"message": e.detail}, status_code=e.status_code)


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, e: RequestValidationError):
    return JSONResponse({"message": "Invalid or missing query parameter"}, status_code=400)


@app.get("/health")
def health():
    return {"message": "Health check passed build 0.03", "status": "OK"}


def auth(request: Request, key: str | None = Query(None)):
    if (request.headers.get("x-api-key") or key) != API_KEY:
        raise HTTPException(401, "Invalid API key")


router = APIRouter(prefix="/api/download", dependencies=[Depends(auth)])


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
    log(f"search q={q!r} limit={limit}")
    try:
        with yt_dlp.YoutubeDL({**BASE, "extract_flat": True}) as ydl:
            info = ydl.extract_info(f"ytsearch{limit}:{q.strip()}", download=False)
    except Exception as e:
        log(f"search failed: {error_detail(e)}")
        raise HTTPException(502, f"Search failed: {error_detail(e)}")
    hits = [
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
    log(f"search ok count={len(hits)}")
    return hits


# GET /api/download/audio?id=<videoId|url>&format=m4a|mp3   (mp3 needs ffmpeg on the server)
@router.get("/audio")
def audio(background: BackgroundTasks, id: str, format: str = "m4a"):
    vid = parse_video_id(id)
    log(f"audio start id={vid} format={format} cookies={'yes' if 'cookiefile' in BASE else 'no'}")
    tmp = tempfile.mkdtemp(prefix="ytdl-")
    opts = {**BASE, "outtmpl": f"{tmp}/%(id)s.%(ext)s"}
    if format == "mp3":
        opts |= {"format": "bestaudio/best", "postprocessors": [{"key": "FFmpegExtractAudio", "preferredcodec": "mp3"}]}
    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            ydl.download([watch_url(vid)])
        file = next(Path(tmp).iterdir())
    except Exception as e:
        shutil.rmtree(tmp, ignore_errors=True)
        log(f"audio failed id={vid}: {error_detail(e)}")
        raise HTTPException(502, f"Download failed: {error_detail(e)}")
    log(f"audio ok id={vid} file={file.name} size={file.stat().st_size}")
    background.add_task(shutil.rmtree, tmp, True)
    return FileResponse(file, filename=file.name, media_type=MIME.get(file.suffix, "application/octet-stream"))


# ---- streaming (play before download) ----
# ponytail: caches live in this process / the OS tmp dir; add expiry or a size cap if it runs for months.
resolved: dict[str, dict] = {}  # id -> {"url", "headers"}; stream URLs stay valid for hours, so seeks are instant
no_direct: set[str] = set()  # ids whose direct URL 403s for us; they go straight to the file cache
CACHE_DIR = Path(tempfile.gettempdir()) / "ytstream-cache"
cache_locks: dict[str, asyncio.Lock] = {}


def resolve(vid: str) -> dict:
    if vid not in resolved:
        log(f"resolve extract id={vid}")
        with yt_dlp.YoutubeDL(BASE) as ydl:
            info = ydl.extract_info(watch_url(vid), download=False)
        resolved[vid] = {"url": info["url"], "headers": info.get("http_headers", {})}
        log(f"resolve ok id={vid}")
    return resolved[vid]


def find_cached(vid: str) -> Path | None:
    return next((p for p in CACHE_DIR.glob(f"{vid}.*") if p.suffix in MIME), None)


def download_to_cache(vid: str) -> None:
    log(f"cache download id={vid}")
    CACHE_DIR.mkdir(exist_ok=True)
    with yt_dlp.YoutubeDL({**BASE, "outtmpl": f"{CACHE_DIR}/%(id)s.%(ext)s"}) as ydl:
        ydl.download([watch_url(vid)])


async def cached_file(vid: str) -> Path:
    async with cache_locks.setdefault(vid, asyncio.Lock()):
        if not find_cached(vid):
            await asyncio.to_thread(download_to_cache, vid)
        file = find_cached(vid)
    if not file:
        raise RuntimeError("yt-dlp produced no file")
    log(f"cache hit id={vid} file={file.name} size={file.stat().st_size}")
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
    rng = request.headers.get("range", "-")
    log(f"stream start id={vid} range={rng} cookies={'yes' if 'cookiefile' in BASE else 'no'}")
    if vid not in no_direct:
        try:
            resp = await proxy(request, await asyncio.to_thread(resolve, vid))
            log(f"stream direct ok id={vid}")
            return resp
        except Exception as e:
            log(f"stream direct failed id={vid}: {error_detail(e)}")
            resolved.pop(vid, None)
            no_direct.add(vid)
    # Some YouTube clients hand out URLs only yt-dlp itself can fetch: let yt-dlp download once, then serve the file.
    try:
        file = await cached_file(vid)
    except Exception as e:
        log(f"stream failed id={vid}: {error_detail(e)}")
        raise HTTPException(502, f"Stream failed: {error_detail(e)}")
    log(f"stream file ok id={vid}")
    return FileResponse(file, media_type=MIME.get(file.suffix, "application/octet-stream"))


app.include_router(router)

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", 5000)))
