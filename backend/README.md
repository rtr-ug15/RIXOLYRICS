# TypoFlow Python Backend (FastAPI)

Fast, local-first Python backend using **faster-whisper** for word-level Hindi, Hinglish, and English transcription and native system **FFmpeg** for crisp 1080p MP4 kinetic typography export.

## 1. Install System FFmpeg

- **macOS (Homebrew):** `brew install ffmpeg`
- **Ubuntu / Debian:** `sudo apt update && sudo apt install -y ffmpeg`
- **Windows (winget):** `winget install Gyan.FFmpeg`

Verify installation:
```bash
ffmpeg -version
ffprobe -version
```

## 2. Install Python Dependencies

Requires **Python 3.10+**.

```bash
cd backend
python -m venv .venv
# Linux / macOS:
source .venv/bin/activate
# Windows (PowerShell):
# .\.venv\Scripts\Activate.ps1

pip install -r requirements.txt
cp .env.example .env
```

Edit `.env` if you want to switch `WHISPER_MODEL_SIZE` (`base` for fastest speed, `small` for higher Hindi/Hinglish accuracy), `WHISPER_DEVICE` (`cpu` or `cuda`), or `ALLOWED_ORIGINS`.

## 3. Run Locally

```bash
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

Interactive API docs will be available at:
- Swagger UI: `http://localhost:8000/docs`
- Health check: `http://localhost:8000/api/health`

## 4. Endpoints

### `POST /api/transcribe` (multipart/form-data)
- `file`: Audio file (`.mp3`, `.wav`, `.m4a`, `.aac`, `.ogg`)
- `language`: `hinglish` (default), `hindi`, `english`, or `auto`
- `words_per_scene`: `2`–`10` (default `5`)

```bash
curl -X POST http://localhost:8000/api/transcribe \
  -F "file=@sample.mp3" \
  -F "language=hinglish" \
  -F "words_per_scene=5"
```

### `POST /api/export` (multipart/form-data)
- `file`: Original audio file
- `scenes_json`: JSON array (or `{ "scenes": [...] }`) returned by `/api/transcribe`
- `style_json`: Optional JSON object (`font`, `font_size`, `primary_color`, `highlight_color`, `background_color`, `gradient_color`, `aspect_ratio`, `animation`, `margin_v`, `uppercase`)

```bash
curl -X POST http://localhost:8000/api/export \
  -F "file=@sample.mp3" \
  -F 'scenes_json=[{"id":"scene_1","text":"Dil se mehsoos","start":0,"end":2.5,"words":[{"word":"Dil","start":0,"end":0.6},{"word":"se","start":0.6,"end":1.1},{"word":"mehsoos","start":1.1,"end":2.5}]}]' \
  -F 'style_json={"font":"Outfit","primary_color":"#FFFFFF","highlight_color":"#8B5CF6","background_color":"#0B1120","gradient_color":"#1E1B4B","aspect_ratio":"9:16","animation":"pop"}' \
  --output typoflow_export.mp4
```
