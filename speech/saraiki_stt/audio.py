"""Audio in, 16 kHz mono float32 out."""

import math
from pathlib import Path

import numpy as np
import soundfile as sf

RATE = 16_000
MAX_SECONDS = 40  # the model's own limit per clip


def load(path: str | Path) -> np.ndarray:
    if not Path(path).is_file():
        raise ValueError(f"{path} does not exist")
    try:
        audio, rate = sf.read(str(path), dtype="float32", always_2d=True)
    except sf.LibsndfileError as error:
        raise ValueError(
            f"cannot read {path}: {error}. Convert it first: ffmpeg -i INPUT -ar 16000 -ac 1 clip.wav"
        ) from None
    return resample(audio.mean(axis=1), rate)


def resample(audio: np.ndarray, rate: int) -> np.ndarray:
    """Windowed-sinc resampling, numerically the same as torchaudio's default.

    Meta's pipeline uses torchaudio. A different resampler changed words in testing, so this
    follows it exactly without needing PyTorch.
    """
    if rate == RATE or len(audio) == 0:
        return audio.astype(np.float32)
    common = math.gcd(rate, RATE)
    old, new = rate // common, RATE // common
    zeros, base = 6, min(old, new) * 0.99
    width = math.ceil(zeros * old / base)
    t = np.arange(0, -new, -1)[:, None] / new + np.arange(-width, width + old)[None] / old
    t = np.clip(t * base, -zeros, zeros)
    kernel = np.sinc(t) * np.cos(t * math.pi / zeros / 2) ** 2 * base / old
    padded = np.pad(audio, (width, width + old))
    frames = np.lib.stride_tricks.sliding_window_view(padded, kernel.shape[1])[::old]
    out = frames @ kernel.T.astype(np.float32)
    return out.reshape(-1)[: math.ceil(new * len(audio) / old)].astype(np.float32)


def standardize(audio: np.ndarray) -> np.ndarray:
    """Zero mean and unit variance per clip: the form in which the model takes audio."""
    return ((audio - audio.mean()) / np.sqrt(audio.var() + 1e-5)).astype(np.float32)


def split_long(audio: np.ndarray, limit: int = MAX_SECONDS * RATE) -> list[np.ndarray]:
    """Cut audio over the model's limit at the quietest moment in the last third of each window."""
    parts = []
    while len(audio) > limit:
        frame = RATE // 20
        start = limit * 2 // 3
        window = audio[start:limit]
        window = window[: len(window) // frame * frame].reshape(-1, frame)
        cut = start + int((window**2).mean(axis=1).argmin()) * frame + frame // 2
        parts.append(audio[:cut])
        audio = audio[cut:]
    return parts + [audio]
