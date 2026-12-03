#!/usr/bin/env python3
"""Transcrit un fichier audio en français avec faster-whisper et écrit le texte sur la sortie.

Pour la dictée de l'Atelier (TRANSCRIPTION_COMMAND). Le Python de Hermes a déjà faster-whisper
quand la transcription locale des messages vocaux est activée ; sinon : pip install faster-whisper.
Modèle : variable WHISPER_MODEL (défaut « small » ; « medium » est plus juste mais plus lent).
"""
import os
import sys

from faster_whisper import WhisperModel

modele = WhisperModel(os.environ.get("WHISPER_MODEL", "small"), device="auto", compute_type="auto")
segments, _ = modele.transcribe(sys.argv[1], language="fr", vad_filter=True, beam_size=5)
print(" ".join(s.text.strip() for s in segments).strip())
