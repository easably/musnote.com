"""Probe only: one upload, every stem back, each with its own notes.

Runs on server7. It does not replace POST /v1/piano-notes on server8.
Demucs weights are not cleared for the product; this process stays on the probe host.
"""

from __future__ import annotations

import logging
import shutil
import subprocess
import tempfile
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import audio_in
import jobs
from notes import notes_from_audio
from passes import PASSES_TOTAL, PassWatch
from readers import PIANO_VARIANTS, VARIANTS_TOTAL, read_basic, read_piano
from stems import NOTE_STEM_IDS, STEM_IDS, is_quiet, parse_mean_volume_db, stem_payload

log = logging.getLogger(__name__)

MAX_BYTES = 100 * 1024 * 1024

app = FastAPI(title="MusNote stem probe")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://musnote.com",
        "https://www.musnote.com",
        "http://localhost:8080",
        "http://127.0.0.1:8080",
    ],
    allow_methods=["POST", "GET"],
    allow_headers=["*"],
)
_separator = None


@app.on_event("startup")
def _start_queue() -> None:
    jobs.start(run_job)


def mean_volume_db(path: str) -> float | None:
    proc = subprocess.run(
        ["ffmpeg", "-hide_banner", "-i", path, "-af", "volumedetect", "-f", "null", "-"],
        capture_output=True,
        text=True,
        check=False,
    )
    return parse_mean_volume_db(proc.stderr)


def get_separator():
    """One model for the life of this process. The GPU lock keeps calls one at a time."""
    global _separator
    if _separator is None:
        from demucs.api import Separator

        _separator = Separator(model="htdemucs_6s", shifts=PASSES_TOTAL, progress=False)
    return _separator


def build_stems(src: Path, on_stage=None, on_pass=None, on_variant=None) -> list[dict]:
    """Separate one file and read notes. on_stage is how a queued job reports progress.

    The one-shot request leaves on_variant empty and returns Demucs plus Basic Pitch.
    A queued job asks for every piano variant as well.
    """

    def stage(name: str) -> None:
        if on_stage is not None:
            on_stage(name)

    work = tempfile.mkdtemp(prefix="musnote-job-")
    try:
        stage("audio")
        wav = Path(work) / "input.wav"
        audio_in.to_wav(src, wav)
        stage("separate")
        demucs_dir = separate(str(wav), work, on_pass=on_pass)
        roformer_dir = None
        if on_variant is not None:
            roformer_dir = separate_roformer(wav, Path(work) / "roformer")
        stems = []
        done = 0
        for stem_id in STEM_IDS:
            stage(f"notes:{stem_id}")
            path = demucs_dir / f"{stem_id}.wav"
            if not path.is_file():
                raise RuntimeError(f"missing stem {stem_id}")
            mean_db = mean_volume_db(str(path))
            notes: list[dict] = []
            variants = None
            if stem_id in NOTE_STEM_IDS and not is_quiet(mean_db):
                notes = read_basic(path)
                if on_variant is not None and roformer_dir is not None:
                    variants, done = _variants(stem_id, path, roformer_dir, Path(work), done, on_variant)
                    if stem_id == "piano":
                        notes = _variant_notes(variants, "demucs-basic", notes)
            stems.append(stem_payload(stem_id, mean_db, notes, variants))
        return stems
    finally:
        shutil.rmtree(work, ignore_errors=True)


def _variant_notes(variants: list[dict], variant_id: str, fallback: list[dict]) -> list[dict]:
    for variant in variants:
        if variant["id"] == variant_id:
            return list(variant["notes"])
    return fallback


def _variants(stem_id, demucs_wav, roformer_dir, work, done, on_variant):
    roformer_wav = _find_wav(roformer_dir, stem_id)
    packed = []
    if stem_id == "piano":
        for variant_id, separator, reader in PIANO_VARIANTS:
            source = demucs_wav if separator == "demucs" else roformer_wav
            packed.append(
                {
                    "id": variant_id,
                    "separator": separator,
                    "reader": reader,
                    "notes": read_piano(reader, source, work),
                }
            )
            done += 1
            on_variant(done)
        return packed, done
    packed.append(
        {"id": "demucs-basic", "separator": "demucs", "reader": "basic", "notes": read_basic(demucs_wav)}
    )
    packed.append(
        {
            "id": "roformer-basic",
            "separator": "roformer",
            "reader": "basic",
            "notes": read_basic(roformer_wav),
        }
    )
    return packed, done


def _find_wav(folder: Path, stem_id: str) -> Path:
    matches = [
        path
        for path in folder.rglob("*.wav")
        if stem_id in path.stem.lower() and "instrumental" not in path.stem.lower()
    ]
    if len(matches) != 1:
        names = ", ".join(path.name for path in folder.rglob("*.wav"))
        raise RuntimeError(f"expected one {stem_id} wav, found {names}")
    return matches[0]


def separate_roformer(wav: Path, dest: Path) -> Path:
    """One BS-RoFormer SW pass. The session is closed so the card is free for the next model."""
    from bs_roformer import BSRoformerSession

    inbox = dest.parent / "roformer-in"
    inbox.mkdir(parents=True, exist_ok=True)
    staged = inbox / "song.wav"
    if staged.resolve() != wav.resolve():
        shutil.copyfile(wav, staged)
    dest.mkdir(parents=True, exist_ok=True)
    with BSRoformerSession(device="cuda") as session:
        session.infer(str(inbox), store_dir=str(dest))
    return dest


def separate(audio_path: str, out_dir: str, on_pass=None) -> Path:
    """Ten shifts of htdemucs_6s. on_pass is omitted on the one-shot request."""
    from demucs.api import save_audio

    separator = get_separator()
    watch = PassWatch(on_pass)
    separator.update_parameter(callback=watch.observe, shifts=PASSES_TOTAL, progress=False)
    try:
        _origin, sources = separator.separate_audio_file(audio_path)
    except Exception as exc:
        log.exception("demucs failed")
        raise RuntimeError("demucs failed") from exc
    finally:
        separator.update_parameter(callback=None)
    watch.complete()
    song_dir = Path(out_dir) / "stems"
    song_dir.mkdir(parents=True, exist_ok=True)
    for stem_id in STEM_IDS:
        source = sources.get(stem_id)
        if source is None:
            raise RuntimeError(f"missing stem {stem_id}")
        save_audio(
            source,
            str(song_dir / f"{stem_id}.wav"),
            samplerate=separator.samplerate,
        )
    return song_dir


@app.get("/health")
def health():
    return {"ok": True}


def run_job(src: Path, job_id: str) -> list[dict]:
    """Queue entry. A missing audio track is its own error, not a generic failure."""
    try:
        return build_stems(
            src,
            on_stage=lambda stage: jobs.mark_stage(job_id, stage),
            on_pass=lambda done: jobs.mark_passes(job_id, done),
            on_variant=lambda done: jobs.mark_variants(job_id, done),
        )
    except audio_in.NoAudio as exc:
        raise jobs.JobFailed("This file has no audio.", "no_audio") from exc
    except audio_in.Unreadable as exc:
        raise jobs.JobFailed("Could not read this file.", "unreadable") from exc


def separate_blocking(suffix: str, data: bytes) -> list[dict]:
    """Disk and the GPU lock stay off the request loop, so status polls still answer."""
    work = tempfile.mkdtemp(prefix="musnote-separate-")
    src = Path(work) / f"upload{suffix}"
    try:
        src.write_bytes(data)
        with jobs.gpu_lock:
            return build_stems(src)
    finally:
        shutil.rmtree(work, ignore_errors=True)


@app.post("/v1/separated-notes")
async def separated_notes(file: UploadFile = File(...)):
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in audio_in.ALLOWED_SUFFIXES:
        raise HTTPException(400, "Upload an audio or video file")
    data = await file.read()
    if not data:
        raise HTTPException(400, "Empty file")
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "File is larger than 100 MB")

    try:
        stems = await run_in_threadpool(separate_blocking, suffix, data)
    except audio_in.NoAudio as exc:
        raise HTTPException(400, audio_in.NO_AUDIO) from exc
    except audio_in.Unreadable as exc:
        raise HTTPException(422, "Could not read this file.") from exc
    except Exception as exc:
        log.exception("separation failed")
        raise HTTPException(422, "Could not separate this audio") from exc

    return {"stems": stems}


def _reject(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse({"error": message, "error_code": code}, status_code=status)


@app.post("/v1/jobs", status_code=202)
async def create_job(file: UploadFile = File(...)):
    data = await file.read()
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in audio_in.ALLOWED_SUFFIXES:
        return _reject(400, "bad_type", "Upload an audio or video file")
    if not data:
        return _reject(400, "empty", "Empty file")
    if len(data) > MAX_BYTES:
        return _reject(413, "too_large", "File is larger than 100 MB")
    try:
        job_id = await run_in_threadpool(jobs.create, suffix, data)
    except jobs.QueueFull:
        return _reject(429, "queue_full", "The queue is full. Try again in a few minutes.")
    return {
        "id": job_id,
        "passes_total": jobs.PASSES_TOTAL,
        "passes_done": 0,
        "variants_total": VARIANTS_TOTAL,
        "variants_done": 0,
    }


@app.get("/v1/jobs/{job_id}")
def job_status(job_id: str):
    view = jobs.public_view(job_id)
    if view is None:
        return _reject(404, "not_found", "No such job")
    return view
