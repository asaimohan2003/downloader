# Python for yt-dlp + FastAPI, Node for yt-dlp's YouTube challenge solver, ffmpeg for MP3.
FROM python:3.13-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends nodejs ffmpeg \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY main.py .
ENV PORT=5000
EXPOSE 5000
# DOWNLOAD_API_KEY must be provided by the host's environment settings.
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT}"]
