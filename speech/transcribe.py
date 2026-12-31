"""Local transcription for PLDHE. Read a single mono recording from stdin."""
import json
import sys
from pathlib import Path

import numpy as np

from saraiki_stt.audio import RATE
from saraiki_stt.agent_asr import AGRICULTURAL_IDENTITY
from saraiki_stt.model import OnnxRecognizer
from saraiki_stt.veterinary import VeterinaryAgent

ROOT = Path(__file__).resolve().parent
MODEL = ROOT.parent / ".models" / "livestock-v2-agri"


def transcribe():
    max_bytes = 20 * RATE * 4
    raw = sys.stdin.buffer.read(max_bytes + 1)
    if len(raw) % 4 or not 2 * RATE <= len(raw) <= max_bytes:
        return ""
    audio = np.frombuffer(raw, dtype="<f4")
    if not np.isfinite(audio).all() or np.abs(audio).max() > 1.01 or audio.std() < 0.0005:
        return ""
    recognizer = OnnxRecognizer(MODEL, threads=2)
    if recognizer.identity() != AGRICULTURAL_IDENTITY:
        raise ValueError("Unexpected model identity")
    return recognizer(audio)


def answer(agent):
    try:
        question = json.loads(sys.stdin.buffer.read(8193))
    except (UnicodeError, ValueError):
        return None
    if not isinstance(question, dict) or question.get("confirmed") is not True:
        return None
    transcript = question.get("transcript")
    if not isinstance(transcript, str) or not 2 <= len(transcript.strip()) <= 600:
        return None
    return agent.answer(transcript.strip())


if __name__ == "__main__":
    agent = VeterinaryAgent(ROOT / "data")
    if sys.argv[1:] == ["--answer"]:
        result = answer(agent)
    else:
        text = transcribe()
        result = {"text": text, "urgent": agent.emergency(text), "suggestions": agent.suggestions(text)}
    print(json.dumps(result))
