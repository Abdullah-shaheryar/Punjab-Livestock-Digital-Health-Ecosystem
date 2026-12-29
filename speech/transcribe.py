"""Local transcription for PLDHE. Read a single mono recording from stdin."""
import json
import os
import sys
from pathlib import Path

import numpy as np

from saraiki_stt.audio import MAX_SECONDS, RATE
from saraiki_stt.model import CHECKPOINT, OnnxRecognizer, download

MODELS = Path(__file__).resolve().parents[1] / ".models"
VARIANT = "int8"


def transcribe():
    raw = sys.stdin.buffer.read(MAX_SECONDS * RATE * 4 + 1)
    if len(raw) % 4 or not RATE <= len(raw) <= MAX_SECONDS * RATE * 4:
        return ""
    audio = np.frombuffer(raw, dtype="<f4")
    if not np.isfinite(audio).all() or np.abs(audio).max() > 1.01 or audio.std() < 0.0001:
        return ""
    recognizer = OnnxRecognizer(
        MODELS / f"{CHECKPOINT}-{VARIANT}",
        threads=min(4, os.cpu_count() or 1),
        saraiki_only=True,
    )
    return recognizer(audio)


if __name__ == "__main__":
    if sys.argv[1:] == ["--download"]:
        download(VARIANT, MODELS)
    else:
        print(json.dumps({"text": transcribe()}))
