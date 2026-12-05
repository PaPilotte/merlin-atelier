#!/usr/bin/env python3
"""Serveur vocal de l'Atelier de Merlin : oreilles et voix, en local, sur processeur.

- Oreilles (STT) : NVIDIA Canary 1B v2 en int8 (onnx-asr), français imposé. Secours : Parakeet TDT 0.6B v3.
- Voix (TTS) : Kyutai Pocket TTS, modèle français, en streaming (~2x le temps réel, premier son ~0,2 s).
  Secours : Piper (fr_FR), si le modèle de Pocket TTS ne charge pas.

API compatible OpenAI, pour l'Atelier ET pour Hermes (messages vocaux Telegram, mode voix) :
  POST /v1/audio/transcriptions   multipart « file » → {"text": "..."}
  POST /v1/audio/speech           {"input", "voice"?, "response_format"?: pcm|wav|mp3|opus} → audio en flux
  GET  /voix                      voix disponibles ;  GET /sante

N'écoute que sur 127.0.0.1. Réglages par variables d'environnement (voir voix/README.md).
"""
from __future__ import annotations

import asyncio
import io
import logging
import os
import queue
import re
import shutil
import struct
import subprocess
import threading
import time
from pathlib import Path

import numpy as np
import soundfile as sf
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel

ICI = Path(__file__).resolve().parent
FILS = int(os.environ.get("VOIX_FILS", str(min(4, os.cpu_count() or 4))))
VOIX_DEFAUT = os.environ.get("VOIX_DEFAUT", "estelle")
LANGUE_TTS = os.environ.get("VOIX_LANGUE_TTS", "french")
DOSSIER_VOIX = Path(os.environ.get("VOIX_DOSSIER", ICI / "voix-perso"))  # .wav ou .safetensors (voix clonées)
PIPER_MODELE = os.environ.get("VOIX_PIPER", str(ICI / "modeles" / "fr_FR-tom-medium.onnx"))

log = logging.getLogger("voix")
logging.basicConfig(level=logging.INFO, format="[voix] %(message)s")

os.environ.setdefault("OMP_NUM_THREADS", str(FILS))
import torch  # noqa: E402  (après OMP_NUM_THREADS)

torch.set_num_threads(FILS)

# ─── Oreilles ───────────────────────────────────────────────────────────
import onnx_asr  # noqa: E402

# Canary impose la langue (Parakeet v3 la devine à chaque enregistrement et bascule parfois en anglais
# sur une phrase courte ou pleine de termes techniques). Parakeet reste le secours, plus léger.
t = time.time()
LANGUE_STT = os.environ.get("VOIX_LANGUE_STT", "fr")
STT_NOM = os.environ.get("VOIX_STT", "nemo-canary-1b-v2")
QUANT = os.environ.get("VOIX_STT_QUANT", "int8")
try:
    stt = onnx_asr.load_model(STT_NOM, quantization=QUANT)
except Exception as e:  # pragma: no cover
    log.warning("%s indisponible (%s) : repli sur Parakeet v3 (langue devinée, pas imposée)", STT_NOM, e)
    STT_NOM = "nemo-parakeet-tdt-0.6b-v3"
    stt = onnx_asr.load_model(STT_NOM, quantization=QUANT)
# seuls Canary et Whisper acceptent qu'on leur impose la langue
LANGUE_IMPOSEE = "canary" in STT_NOM or "whisper" in STT_NOM
vad = onnx_asr.load_vad("silero")
stt_long = stt.with_vad(vad)
verrou_stt = threading.Lock()
log.info("transcription %s prête (%.1f s)", STT_NOM, time.time() - t)

# ─── Voix ───────────────────────────────────────────────────────────────
tts = None
piper = None
etats: dict[str, object] = {}
verrou_tts = threading.Lock()
VOIX_POCKET = ["estelle", "marius", "jean", "javert", "cosette", "fantine", "charles", "paul", "eponine", "azelma"]

try:
    from pocket_tts import TTSModel

    t = time.time()
    tts = TTSModel.load_model(language=LANGUE_TTS)
    log.info("Pocket TTS (%s) prêt (%.1f s)", LANGUE_TTS, time.time() - t)
except Exception as e:  # pragma: no cover
    log.warning("Pocket TTS indisponible (%s) : repli sur Piper", e)

if Path(PIPER_MODELE).exists():
    try:
        from piper import PiperVoice

        piper = PiperVoice.load(PIPER_MODELE)
        log.info("Piper prêt (%s)", Path(PIPER_MODELE).name)
    except Exception as e:  # pragma: no cover
        log.warning("Piper indisponible : %s", e)

if tts is None and piper is None:
    raise SystemExit("Aucune voix n'a pu être chargée (Pocket TTS ni Piper).")


def voix_perso() -> dict[str, Path]:
    if not DOSSIER_VOIX.is_dir():
        return {}
    return {p.stem: p for p in sorted(DOSSIER_VOIX.iterdir()) if p.suffix in (".wav", ".safetensors", ".flac")}


def etat_voix(nom: str):
    """État de Pocket TTS pour une voix (préchargée, clonée ou intégrée), gardé en cache."""
    if nom in etats:
        return etats[nom]
    perso = voix_perso()
    source = str(perso[nom]) if nom in perso else nom
    etats[nom] = tts.get_state_for_audio_prompt(source, truncate=True)
    return etats[nom]


def voix_disponibles() -> list[dict]:
    l = []
    if tts is not None:
        l += [{"id": n, "moteur": "pocket", "perso": False} for n in VOIX_POCKET]
        l += [{"id": n, "moteur": "pocket", "perso": True} for n in voix_perso()]
    if piper is not None:
        l.append({"id": "piper", "moteur": "piper", "perso": False})
    return l


# ─── Texte à dire ───────────────────────────────────────────────────────
def pour_la_voix(t: str) -> str:
    """Retire ce qui ne se dit pas : Markdown, liens, LaTeX simple, émojis."""
    t = re.sub(r"```[\s\S]*?```", " ", t)
    t = re.sub(r"\$\$[\s\S]*?\$\$", " ", t)
    t = re.sub(r"\$([^$\n]{1,60})\$", lambda m: re.sub(r"\\[a-zA-Z]+|[{}^_]", " ", m.group(1)), t)
    t = re.sub(r"\[\[([^\]|]+)\|([^\]]+)\]\]", r"\2", t)
    t = re.sub(r"\[\[([^\]]+)\]\]", r"\1", t)
    t = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", t)
    t = re.sub(r"[*_`#>|~]+", " ", t)
    t = re.sub(r"📍\s*\d+\s*/\s*\d+\s*·?", " ", t)
    t = re.sub(r"[\U0001F000-\U0001FFFF☀-➿]", " ", t)
    return re.sub(r"\s+", " ", t).strip()


# ─── Audio ──────────────────────────────────────────────────────────────
def decoder(donnees: bytes) -> tuple[np.ndarray, int]:
    """WAV/FLAC/OGG lus directement ; WebM, MP4, MP3… par ffmpeg s'il est installé."""
    try:
        a, sr = sf.read(io.BytesIO(donnees), dtype="float32", always_2d=True)
        return a.mean(axis=1), sr
    except Exception:
        if not shutil.which("ffmpeg"):
            raise HTTPException(415, "Format audio illisible sans ffmpeg (envoie du WAV, ou installe ffmpeg).")
        r = subprocess.run(
            ["ffmpeg", "-loglevel", "error", "-i", "pipe:0", "-ac", "1", "-ar", "16000", "-f", "f32le", "pipe:1"],
            input=donnees, capture_output=True, timeout=120,
        )
        if r.returncode:
            raise HTTPException(415, f"ffmpeg : {r.stderr.decode()[-200:]}")
        return np.frombuffer(r.stdout, dtype=np.float32), 16000


def reechantillonner(a: np.ndarray, sr: int, cible: int = 16000) -> np.ndarray:
    if sr == cible:
        return a
    n = int(len(a) * cible / sr)
    return np.interp(np.linspace(0, len(a) - 1, n), np.arange(len(a)), a).astype(np.float32)


def entete_wav(sr: int, n_octets: int = 0xFFFFFFFF - 36) -> bytes:
    return b"RIFF" + struct.pack("<I", min(0xFFFFFFFF, n_octets + 36)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, sr, sr * 2, 2, 16) + b"data" + struct.pack("<I", n_octets)


def en_pcm16(x: np.ndarray) -> bytes:
    return (np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()


# ─── API ────────────────────────────────────────────────────────────────
app = FastAPI(title="Voix de Merlin")


@app.get("/sante")
def sante():
    return {
        "ok": True,
        "stt": STT_NOM,
        "langue_stt": LANGUE_STT if LANGUE_IMPOSEE else "devinée",
        "tts": f"pocket-tts {LANGUE_TTS}" if tts is not None else "piper",
        "voix_defaut": VOIX_DEFAUT,
        "taux": tts.sample_rate if tts is not None else (piper.config.sample_rate if piper else None),
    }


@app.get("/voix")
def voix():
    return {"defaut": VOIX_DEFAUT, "voix": voix_disponibles()}


@app.post("/v1/audio/transcriptions")
def transcrire(file: UploadFile = File(...), model: str = Form(""), language: str = Form(""), response_format: str = Form("json")):
    a, sr = decoder(file.file.read())
    if len(a) < sr * 0.25:
        return {"text": ""}
    a = reechantillonner(a, sr)
    t = time.time()
    opts = {"language": (language or LANGUE_STT).split("-")[0].lower()} if LANGUE_IMPOSEE else {}
    with verrou_stt:
        if len(a) > 16000 * 20:  # long (dictée) : découpé par Silero aux silences
            texte = " ".join(s.text.strip() for s in stt_long.recognize(a, sample_rate=16000, **opts) if s.text.strip())
        else:
            texte = stt.recognize(a, sample_rate=16000, **opts).strip()
    log.info("transcrit %.1f s d'audio en %.2f s", len(a) / 16000, time.time() - t)
    if response_format == "text":
        return JSONResponse(content=texte)
    return {"text": texte}


class Parole(BaseModel):
    input: str
    voice: str | None = None
    model: str | None = None
    response_format: str = "wav"
    speed: float | None = None


def flux_pocket(texte: str, nom: str, arret: threading.Event):
    etat = etat_voix(nom)
    for morceau in tts.generate_audio_stream(etat, texte, stop=arret):
        yield morceau.numpy()


def flux_piper(texte: str):
    for c in piper.synthesize(texte):
        yield np.frombuffer(c.audio_int16_bytes, dtype="<i2").astype(np.float32) / 32768


FIN = object()


def synthetiser(texte: str, nom: str, utiliser_piper: bool, arret: threading.Event, file: "queue.Queue"):
    """Fil de synthèse : une voix à la fois (le modèle n'est pas réentrant). S'arrête dès que `arret` est levé
    (client parti : Pat a interrompu Merlin), ce qui libère le verrou pour la phrase suivante."""
    debut = time.time()
    try:
        while not verrou_tts.acquire(timeout=0.1):
            if arret.is_set():
                return
        try:
            source = flux_piper(texte) if utiliser_piper else flux_pocket(texte, nom, arret)
            premier = True
            for x in source:
                if arret.is_set():
                    break
                if premier:
                    log.info("premier son en %.2f s (%s)", time.time() - debut, nom)
                    premier = False
                file.put(en_pcm16(x))
        finally:
            verrou_tts.release()
    except Exception as e:  # pragma: no cover
        log.warning("synthèse : %s", e)
    finally:
        file.put(FIN)


@app.post("/v1/audio/speech")
async def parler(p: Parole, requete: Request):
    texte = pour_la_voix(p.input)
    if not texte:
        raise HTTPException(400, "Rien à dire")
    nom = p.voice if p.voice and p.voice not in ("alloy", "echo", "fable", "onyx", "nova", "shimmer") else VOIX_DEFAUT
    utiliser_piper = tts is None or nom == "piper"
    sr = piper.config.sample_rate if utiliser_piper else tts.sample_rate
    arret = threading.Event()
    file: queue.Queue = queue.Queue()
    threading.Thread(target=synthetiser, args=(texte, nom, utiliser_piper, arret, file), daemon=True).start()

    async def pcm():
        try:
            while True:
                try:
                    x = file.get_nowait()
                except queue.Empty:
                    if await requete.is_disconnected():
                        return
                    await asyncio.sleep(0.02)
                    continue
                if x is FIN:
                    return
                yield x
        finally:
            arret.set()  # fin, erreur ou client parti : le fil de synthèse s'arrête et rend la main

    fmt = p.response_format
    if fmt == "pcm":
        return StreamingResponse(pcm(), media_type="audio/pcm", headers={"X-Taux": str(sr)})
    if fmt == "wav":
        async def wav():
            yield entete_wav(sr)
            async for x in pcm():
                yield x
        return StreamingResponse(wav(), media_type="audio/wav", headers={"X-Taux": str(sr)})
    if fmt in ("mp3", "opus", "aac", "flac"):
        if not shutil.which("ffmpeg"):
            raise HTTPException(400, "Format compressé : installe ffmpeg, ou demande wav/pcm.")
        brut = b"".join([x async for x in pcm()])
        sortie = {"mp3": ["-f", "mp3"], "opus": ["-c:a", "libopus", "-f", "ogg"], "aac": ["-f", "adts"], "flac": ["-f", "flac"]}[fmt]
        r = subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "s16le", "-ar", str(sr), "-ac", "1", "-i", "pipe:0", *sortie, "pipe:1"], input=brut, capture_output=True, timeout=120)
        if r.returncode:
            raise HTTPException(500, r.stderr.decode()[-200:])
        return StreamingResponse(iter([r.stdout]), media_type={"mp3": "audio/mpeg", "opus": "audio/ogg", "aac": "audio/aac", "flac": "audio/flac"}[fmt])
    raise HTTPException(400, "response_format : pcm, wav, mp3, opus, aac ou flac")


# Échauffement : la toute première phrase est lente (~2 s) ; on la paie au démarrage.
if tts is not None:
    try:
        for _ in tts.generate_audio_stream(etat_voix(VOIX_DEFAUT), "Bonjour."):
            pass
        log.info("voix « %s » échauffée", VOIX_DEFAUT)
    except Exception as e:  # pragma: no cover
        log.warning("échauffement : %s", e)

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("VOIX_PORT", "8662")), log_level="warning")
