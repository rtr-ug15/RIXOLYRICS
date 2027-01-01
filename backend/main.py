"""TypoFlow Python Backend (FastAPI + faster-whisper + native FFmpeg).

Provides:
  - GET  /api/health      Health check (FFmpeg & model readiness)
  - POST /api/transcribe  Word-level Hindi/Hinglish/English transcription
  - POST /api/export      Animated ASS kinetic typography MP4 rendering
"""

from __future__ import annotations

import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
import threading
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from dotenv import load_dotenv
from fastapi import BackgroundTasks, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field, ValidationError

load_dotenv()

# ---------------------------------------------------------------------------
# Configuration (strictly from environment variables)
# ---------------------------------------------------------------------------
WHISPER_MODEL_SIZE = os.getenv("WHISPER_MODEL_SIZE", "small").strip() or "small"
WHISPER_DEVICE = os.getenv("WHISPER_DEVICE", "cpu").strip() or "cpu"
WHISPER_COMPUTE_TYPE = os.getenv("WHISPER_COMPUTE_TYPE", "int8").strip() or "int8"
MAX_UPLOAD_MB = max(5, int(os.getenv("MAX_UPLOAD_MB", "100")))
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024
FFMPEG_TIMEOUT_SEC = max(30, int(os.getenv("FFMPEG_TIMEOUT_SEC", "180")))
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]

ALLOWED_AUDIO_EXTENSIONS = {".mp3", ".wav", ".m4a", ".aac", ".ogg"}
ALLOWED_AUDIO_MIMES = {
    "audio/mpeg",
    "audio/mp3",
    "audio/wav",
    "audio/wave",
    "audio/x-wav",
    "audio/mp4",
    "audio/x-m4a",
    "audio/m4a",
    "audio/aac",
    "audio/x-aac",
    "audio/ogg",
    "audio/vorbis",
    "application/octet-stream",  # Some mobile browsers send this for valid audio files
}

ASPECT_DIMENSIONS: Dict[str, Tuple[int, int]] = {
    "9:16": (1080, 1920),
    "16:9": (1920, 1080),
    "1:1": (1080, 1080),
    "4:5": (1080, 1350),
}

HEX_COLOR_RE = re.compile(r"^#?([0-9a-fA-F]{6})$")
SAFE_FONT_RE = re.compile(r"[^a-zA-Z0-9 \-]")

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("typoflow")

app = FastAPI(
    title="TypoFlow Kinetic Typography API",
    version="1.0.0",
    description="FastAPI backend powered by faster-whisper and native FFmpeg.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS if ALLOWED_ORIGINS != ["*"] else ["*"],
    allow_credentials=ALLOWED_ORIGINS != ["*"],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Lazy-loaded Whisper singleton (thread-safe)
# ---------------------------------------------------------------------------
_whisper_model = None
_whisper_lock = threading.Lock()


def get_whisper_model():
    global _whisper_model
    if _whisper_model is not None:
        return _whisper_model
    with _whisper_lock:
        if _whisper_model is None:
            try:
                from faster_whisper import WhisperModel
            except ImportError as exc:
                raise HTTPException(
                    status_code=500,
                    detail="faster-whisper is not installed. Run: pip install -r requirements.txt",
                ) from exc

            logger.info(
                "Loading faster-whisper model='%s' device='%s' compute_type='%s'",
                WHISPER_MODEL_SIZE,
                WHISPER_DEVICE,
                WHISPER_COMPUTE_TYPE,
            )
            _whisper_model = WhisperModel(
                WHISPER_MODEL_SIZE,
                device=WHISPER_DEVICE,
                compute_type=WHISPER_COMPUTE_TYPE,
            )
    return _whisper_model


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------
class WordTiming(BaseModel):
    word: str
    start: float = Field(ge=0.0)
    end: float = Field(ge=0.0)


class SceneItem(BaseModel):
    id: str
    text: str
    start: float = Field(ge=0.0)
    end: float = Field(ge=0.0)
    words: List[WordTiming] = Field(default_factory=list)


class ExportStyle(BaseModel):
    font: str = "Outfit"
    font_size: int = Field(default=84, ge=24, le=180)
    primary_color: str = "#FFFFFF"
    highlight_color: str = "#8B5CF6"
    outline_color: str = "#000000"
    outline_width: int = Field(default=5, ge=0, le=14)
    background_color: str = "#0B1120"
    gradient_color: Optional[str] = "#1E1B4B"
    aspect_ratio: str = "9:16"
    animation: str = "pop"  # "pop" | "karaoke" | "fade"
    margin_v: int = Field(default=160, ge=20, le=600)
    uppercase: bool = False


# ---------------------------------------------------------------------------
# Utilities
# ---------------------------------------------------------------------------
def cleanup_dir(path: Path) -> None:
    try:
        shutil.rmtree(path, ignore_errors=True)
    except Exception:
        pass


def validate_hex_color(value: Optional[str], fallback: str) -> str:
    if not value:
        return fallback
    match = HEX_COLOR_RE.match(value.strip())
    if not match:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid hex color '{value}'. Expected format like #8B5CF6.",
        )
    return f"#{match.group(1).upper()}"


def hex_to_ass_color(hex_rgb: str, alpha: int = 0) -> str:
    """Convert #RRGGBB to ASS &HAABBGGRR& format (alpha 00=opaque, FF=transparent)."""
    clean = hex_rgb.lstrip("#")
    r, g, b = clean[0:2], clean[2:4], clean[4:6]
    return f"&H{alpha:02X}{b}{g}{r}&"


def hex_to_ffmpeg_color(hex_rgb: str) -> str:
    return f"0x{hex_rgb.lstrip('#').upper()}"


def sanitize_font_name(name: str) -> str:
    cleaned = SAFE_FONT_RE.sub("", name or "").strip()
    return cleaned[:48] or "Arial"


def escape_ass_text(text: str) -> str:
    """Escape characters that ASS treats as override/control syntax."""
    return (
        text.replace("\\", r"\\")
        .replace("{", r"\{")
        .replace("}", r"\}")
        .replace("\r", " ")
        .replace("\n", " ")
        .strip()
    )


def format_ass_time(seconds: float) -> str:
    safe = max(0.0, seconds)
    total_cs = int(round(safe * 100))
    cs = total_cs % 100
    total_sec = total_cs // 100
    s = total_sec % 60
    total_min = total_sec // 60
    m = total_min % 60
    h = total_min // 60
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def check_ffmpeg_binary(name: str = "ffmpeg") -> bool:
    return shutil.which(name) is not None


def ffmpeg_has_gradients_filter() -> bool:
    try:
        proc = subprocess.run(
            ["ffmpeg", "-hide_banner", "-filters"],
            capture_output=True,
            text=True,
            timeout=10,
            shell=False,
        )
        return proc.returncode == 0 and " gradients " in proc.stdout
    except Exception:
        return False


_HAS_GRADIENTS_FILTER = ffmpeg_has_gradients_filter() if check_ffmpeg_binary("ffmpeg") else False


async def save_and_validate_audio(upload: UploadFile, target_dir: Path) -> Path:
    filename = upload.filename or ""
    ext = Path(filename).suffix.lower()
    content_type = (upload.content_type or "").lower().split(";")[0].strip()

    if ext not in ALLOWED_AUDIO_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Unsupported audio format '{ext or 'unknown'}'. "
                "Upload MP3, WAV, M4A, AAC, or OGG files only."
            ),
        )

    if content_type and content_type not in ALLOWED_AUDIO_MIMES and not content_type.startswith("audio/"):
        raise HTTPException(
            status_code=400,
            detail=f"Invalid MIME type '{content_type}'. Please upload a valid audio file.",
        )

    dest = target_dir / f"input_{uuid.uuid4().hex}{ext}"
    total_bytes = 0
    chunk_size = 1024 * 1024  # 1 MB

    with dest.open("wb") as out_file:
        while True:
            chunk = await upload.read(chunk_size)
            if not chunk:
                break
            total_bytes += len(chunk)
            if total_bytes > MAX_UPLOAD_BYTES:
                raise HTTPException(
                    status_code=413,
                    detail=f"Audio file exceeds {MAX_UPLOAD_MB} MB limit.",
                )
            out_file.write(chunk)

    if total_bytes == 0:
        raise HTTPException(
            status_code=400,
            detail="Uploaded audio file is empty (0 bytes).",
        )

    return dest


def probe_audio_duration(audio_path: Path) -> float:
    if not check_ffmpeg_binary("ffprobe"):
        raise HTTPException(
            status_code=500,
            detail="ffprobe is not installed on the server. Install FFmpeg and retry.",
        )

    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        str(audio_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=20, shell=False)
    if proc.returncode != 0:
        raise HTTPException(
            status_code=400,
            detail="Could not decode audio metadata. File may be corrupted or unsupported.",
        )

    try:
        duration = float(proc.stdout.strip())
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail="Audio file does not contain a valid duration.",
        ) from exc

    if duration <= 0:
        raise HTTPException(status_code=400, detail="Audio duration must be greater than 0 seconds.")
    return round(duration, 3)


def group_words_into_scenes(
    words: List[Dict[str, Any]],
    total_duration: float,
    words_per_scene: int = 5,
) -> List[Dict[str, Any]]:
    """Group word-level timestamps into clean scenes covering 0:00 to audio end."""
    if not words:
        return []

    scenes: List[Dict[str, Any]] = []
    bucket: List[Dict[str, Any]] = []

    for i, w in enumerate(words):
        bucket.append(w)
        pause_after = False
        if i + 1 < len(words):
            gap = words[i + 1]["start"] - w["end"]
            if gap >= 0.65:
                pause_after = True

        ends_sentence = w["word"].endswith((".", "!", "?", "।"))
        if len(bucket) >= words_per_scene or pause_after or ends_sentence or i == len(words) - 1:
            s_start = round(bucket[0]["start"], 3)
            s_end = round(max(s_start + 0.12, bucket[-1]["end"]), 3)
            scenes.append(
                {
                    "id": f"scene_{len(scenes) + 1}",
                    "text": " ".join(item["word"] for item in bucket),
                    "start": s_start,
                    "end": min(total_duration, s_end),
                    "words": bucket,
                }
            )
            bucket = []

    # Close visual gaps cleanly so captions stay anchored smoothly from 0:00 to end
    if scenes:
        scenes[0]["start"] = 0.0
        for idx in range(len(scenes) - 1):
            next_start = scenes[idx + 1]["start"]
            if scenes[idx]["end"] < next_start:
                scenes[idx]["end"] = round(next_start, 3)
            elif scenes[idx]["end"] > next_start:
                scenes[idx]["end"] = round(max(scenes[idx]["start"] + 0.1, next_start), 3)
        scenes[-1]["end"] = round(max(scenes[-1]["end"], total_duration), 3)

    return scenes


def generate_ass_subtitles(
    scenes: List[SceneItem],
    style: ExportStyle,
    width: int,
    height: int,
) -> str:
    """Build an ASS file with animated word-by-word kinetic typography."""
    font_name = sanitize_font_name(style.font)
    primary = hex_to_ass_color(style.primary_color, 0)
    highlight = hex_to_ass_color(style.highlight_color, 0)
    outline = hex_to_ass_color(style.outline_color, 0)
    back_shadow = hex_to_ass_color("#000000", 128)
    anim = style.animation.lower().strip()

    header = f"""[Script Info]
Title: TypoFlow Kinetic Typography
ScriptType: v4.00+
PlayResX: {width}
PlayResY: {height}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Kinetic,{font_name},{style.font_size},{primary},{highlight},{outline},{back_shadow},-1,0,0,0,100,100,0,0,1,{style.outline_width},2,2,64,64,{style.margin_v},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    lines: List[str] = [header]

    for scene in scenes:
        words = scene.words
        if not words:
            text = escape_ass_text(scene.text.upper() if style.uppercase else scene.text)
            if not text:
                continue
            s_t = format_ass_time(scene.start)
            e_t = format_ass_time(max(scene.start + 0.15, scene.end))
            fx = r"{\fad(120,120)}" if anim == "fade" else r"{\fscx85\fscy85\t(0,140,\fscx100\fscy100)}"
            lines.append(f"Dialogue: 0,{s_t},{e_t},Kinetic,,0,0,0,,{fx}{text}")
            continue

        if anim == "karaoke":
            # Single karaoke sweep line using \kf centisecond fills
            parts: List[str] = []
            for w in words:
                dur_cs = max(8, int(round((w.end - w.start) * 100)))
                token = escape_ass_text(w.word.upper() if style.uppercase else w.word)
                parts.append(f"{{\\kf{dur_cs}}}{token}")
            s_t = format_ass_time(scene.start)
            e_t = format_ass_time(max(scene.start + 0.15, scene.end))
            lines.append(f"Dialogue: 0,{s_t},{e_t},Kinetic,,0,0,0,,{' '.join(parts)}")
            continue

        # Word-by-word active kinetic pop/highlight events:
        # Render each word interval with the active word enlarged & colored.
        for active_idx, active_word in enumerate(words):
            w_start = max(scene.start, active_word.start)
            if active_idx + 1 < len(words):
                w_end = max(w_start + 0.08, words[active_idx + 1].start)
            else:
                w_end = max(w_start + 0.1, scene.end)

            rendered_tokens: List[str] = []
            for idx, w in enumerate(words):
                token = escape_ass_text(w.word.upper() if style.uppercase else w.word)
                if not token:
                    continue
                if idx == active_idx:
                    if anim == "fade":
                        rendered_tokens.append(f"{{\\1c{highlight}}}{token}{{\\1c{primary}}}")
                    else:
                        # Crisp kinetic pop animation on the active spoken word
                        rendered_tokens.append(
                            f"{{\\1c{highlight}\\fscx118\\fscy118\\t(0,110,\\fscx106\\fscy106)}}"
                            f"{token}{{\\1c{primary}\\fscx100\\fscy100}}"
                        )
                else:
                    rendered_tokens.append(f"{{\\1c{primary}}}{token}")

            if rendered_tokens:
                s_t = format_ass_time(w_start)
                e_t = format_ass_time(w_end)
                lines.append(
                    f"Dialogue: 0,{s_t},{e_t},Kinetic,,0,0,0,,{' '.join(rendered_tokens)}"
                )

    return "\n".join(lines) + "\n"


def escape_ffmpeg_filter_path(path: Path) -> str:
    """Escape path for FFmpeg libass filter on Linux/macOS/Windows."""
    raw = str(path.resolve()).replace("\\", "/")
    return raw.replace(":", r"\:").replace("'", r"\'")


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/health")
def health_check() -> Dict[str, Any]:
    return {
        "ok": True,
        "service": "TypoFlow FastAPI Backend",
        "whisper_model": WHISPER_MODEL_SIZE,
        "ffmpeg_available": check_ffmpeg_binary("ffmpeg"),
        "ffprobe_available": check_ffmpeg_binary("ffprobe"),
    }


@app.post("/api/transcribe")
async def transcribe_audio(
    file: UploadFile = File(...),
    language: str = Form("hinglish"),
    words_per_scene: int = Form(5),
) -> JSONResponse:
    """Transcribe full audio duration with faster-whisper word-level timestamps."""
    tmp_dir = Path(tempfile.mkdtemp(prefix="typoflow_transcribe_"))
    try:
        audio_path = await save_and_validate_audio(file, tmp_dir)
        duration = probe_audio_duration(audio_path)
        clamped_wps = max(2, min(10, int(words_per_scene)))

        lang_norm = (language or "hinglish").strip().lower()
        whisper_lang: Optional[str] = None
        initial_prompt: Optional[str] = None

        if "hinglish" in lang_norm:
            # Guide Whisper to emit natural Romanized Hinglish when spoken in Hindi/English mix
            whisper_lang = "hi"
            initial_prompt = "Transcribe in Roman Hinglish (Latin script) accurately with every spoken word."
        elif "hindi" in lang_norm or lang_norm == "hi":
            whisper_lang = "hi"
        elif "english" in lang_norm or lang_norm == "en":
            whisper_lang = "en"
        # "auto" / "detect" leaves whisper_lang=None

        model = get_whisper_model()
        segments_iter, info = model.transcribe(
            str(audio_path),
            language=whisper_lang,
            initial_prompt=initial_prompt,
            word_timestamps=True,
            vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 400},
        )

        extracted_words: List[Dict[str, Any]] = []
        for seg in segments_iter:
            if seg.words:
                for w in seg.words:
                    text = (w.word or "").strip()
                    if not text:
                        continue
                    w_start = max(0.0, min(duration, float(w.start)))
                    w_end = max(w_start + 0.04, min(duration, float(w.end)))
                    extracted_words.append(
                        {
                            "word": text,
                            "start": round(w_start, 3),
                            "end": round(w_end, 3),
                        }
                    )
            else:
                # Fallback when segment lacks granular word entries
                raw_text = (seg.text or "").strip()
                tokens = raw_text.split()
                if not tokens:
                    continue
                seg_start = max(0.0, min(duration, float(seg.start)))
                seg_end = max(seg_start + 0.1, min(duration, float(seg.end)))
                step = (seg_end - seg_start) / len(tokens)
                for idx, tok in enumerate(tokens):
                    extracted_words.append(
                        {
                            "word": tok,
                            "start": round(seg_start + idx * step, 3),
                            "end": round(seg_start + (idx + 1) * step, 3),
                        }
                    )

        scenes = group_words_into_scenes(
            extracted_words,
            total_duration=duration,
            words_per_scene=clamped_wps,
        )

        return JSONResponse(
            content={
                "duration": duration,
                "detected_language": getattr(info, "language", whisper_lang or "unknown"),
                "scenes": scenes,
            }
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Transcription failed")
        return JSONResponse(
            status_code=500,
            content={"detail": f"Transcription error: {str(exc)}"},
        )
    finally:
        cleanup_dir(tmp_dir)


@app.post("/api/export")
async def export_video(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    scenes_json: str = Form(...),
    style_json: str = Form("{}"),
) -> FileResponse:
    """Burn animated word-by-word ASS captions onto a styled background + audio using native FFmpeg."""
    if not check_ffmpeg_binary("ffmpeg"):
        raise HTTPException(
            status_code=500,
            detail="System FFmpeg is not installed. Install FFmpeg and ensure it is on PATH.",
        )

    tmp_dir = Path(tempfile.mkdtemp(prefix="typoflow_export_"))
    try:
        audio_path = await save_and_validate_audio(file, tmp_dir)
        duration = probe_audio_duration(audio_path)

        # Parse & validate scenes JSON
        try:
            raw_scenes_payload = json.loads(scenes_json)
            if isinstance(raw_scenes_payload, dict) and "scenes" in raw_scenes_payload:
                raw_scenes_list = raw_scenes_payload["scenes"]
            elif isinstance(raw_scenes_payload, list):
                raw_scenes_list = raw_scenes_payload
            else:
                raise ValueError("scenes_json must be a JSON array or { scenes: [...] } object.")
            scenes = [SceneItem.model_validate(item) for item in raw_scenes_list]
        except (json.JSONDecodeError, ValidationError, ValueError) as exc:
            raise HTTPException(status_code=400, detail=f"Invalid scenes_json: {exc}") from exc

        if not scenes:
            raise HTTPException(
                status_code=400,
                detail="Cannot export without at least one scene.",
            )

        # Parse & validate style JSON
        try:
            raw_style = json.loads(style_json) if style_json.strip() else {}
            style = ExportStyle.model_validate(raw_style)
        except (json.JSONDecodeError, ValidationError) as exc:
            raise HTTPException(status_code=400, detail=f"Invalid style_json: {exc}") from exc

        style.primary_color = validate_hex_color(style.primary_color, "#FFFFFF")
        style.highlight_color = validate_hex_color(style.highlight_color, "#8B5CF6")
        style.outline_color = validate_hex_color(style.outline_color, "#000000")
        style.background_color = validate_hex_color(style.background_color, "#0B1120")
        if style.gradient_color:
            style.gradient_color = validate_hex_color(style.gradient_color, "#1E1B4B")

        if style.aspect_ratio not in ASPECT_DIMENSIONS:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported aspect_ratio '{style.aspect_ratio}'. Use one of: {', '.join(ASPECT_DIMENSIONS)}.",
            )
        width, height = ASPECT_DIMENSIONS[style.aspect_ratio]

        # Generate ASS subtitle file
        ass_path = tmp_dir / "captions.ass"
        ass_content = generate_ass_subtitles(scenes, style, width, height)
        ass_path.write_text(ass_content, encoding="utf-8")

        output_path = tmp_dir / f"typoflow_{uuid.uuid4().hex[:8]}.mp4"

        # Build background video input (smooth gradient when supported, crisp solid otherwise)
        bg_c0 = hex_to_ffmpeg_color(style.background_color)
        if style.gradient_color and _HAS_GRADIENTS_FILTER:
            bg_c1 = hex_to_ffmpeg_color(style.gradient_color)
            bg_input = (
                f"gradients=size={width}x{height}:rate=30:"
                f"c0={bg_c0}:c1={bg_c1}:x0=0:y0=0:x1={width}:y1={height}:duration={duration}"
            )
        else:
            bg_input = f"color=c={bg_c0}:s={width}x{height}:r=30:d={duration}"

        ass_filter = f"ass='{escape_ffmpeg_filter_path(ass_path)}'"
        cmd = [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            bg_input,
            "-i",
            str(audio_path),
            "-vf",
            ass_filter,
            "-t",
            f"{duration:.3f}",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-crf",
            "20",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-shortest",
            "-movflags",
            "+faststart",
            str(output_path),
        ]

        logger.info("Running FFmpeg export (%dx%d, %.2fs)...", width, height, duration)
        try:
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=FFMPEG_TIMEOUT_SEC,
                shell=False,
            )
        except subprocess.TimeoutExpired as exc:
            raise HTTPException(
                status_code=504,
                detail=f"FFmpeg render timed out after {FFMPEG_TIMEOUT_SEC}s.",
            ) from exc

        if proc.returncode != 0 or not output_path.exists() or output_path.stat().st_size == 0:
            err_tail = (proc.stderr or "")[-600:].strip()
            logger.error("FFmpeg failed: %s", err_tail)
            raise HTTPException(
                status_code=500,
                detail=f"FFmpeg export failed: {err_tail or 'Unknown rendering error.'}",
            )

        # Clean up temporary folder only after the MP4 finishes streaming
        background_tasks.add_task(cleanup_dir, tmp_dir)

        return FileResponse(
            path=str(output_path),
            media_type="video/mp4",
            filename=f"typoflow_{style.aspect_ratio.replace(':', 'x')}_1080p.mp4",
            background=background_tasks,
        )
    except HTTPException:
        cleanup_dir(tmp_dir)
        raise
    except Exception as exc:
        cleanup_dir(tmp_dir)
        logger.exception("Export failed")
        raise HTTPException(status_code=500, detail=f"Export error: {str(exc)}") from exc


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    host = os.getenv("HOST", "0.0.0.0")
    uvicorn.run("main:app", host=host, port=port, reload=True)
