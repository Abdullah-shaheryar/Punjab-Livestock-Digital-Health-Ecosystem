"""The recogniser: 16 kHz audio in, Saraiki text out. Runs offline once the model is downloaded."""

import hashlib
import os
import shutil
import tarfile
import tempfile
import urllib.request
from pathlib import Path

import numpy as np

from .audio import RATE, split_long, standardize
from .progress import report
from .text import ALPHABET

CHECKPOINT = "omniASR_CTC_300M_v2"
OFFICIAL_URL = "https://dl.fbaipublicfiles.com/mms/omniASR-CTC-300M-v2.pt"

# ONNX exports of the official checkpoint, published by the k2-fsa project. Unlike Meta's own
# package, they run on Windows. float32 is the reference for all results; int8 is a smaller copy.
_RELEASE = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/"
_NAME = "sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-v2-"
EXPORTS = {
    "float32": {
        "url": f"{_RELEASE}{_NAME}2026-02-05.tar.bz2",
        "sha256": "946fed5734d1e3bc633c61ed3227139948a5356dac446379d4bc4ec27ed3cd1b",
        "file": "model.onnx",
        "megabytes": 1238,
    },
    "int8": {
        "url": f"{_RELEASE}{_NAME}int8-2026-02-05.tar.bz2",
        "sha256": "951b32409aade32bd525310bb39e9666773ba3fc611a39e817f620936d76c631",
        "file": "model.int8.onnx",
        "megabytes": 292,
    },
}


def download(variant: str, models_dir: Path) -> Path:
    """Fetch one export, check it against its known SHA-256, and unpack it."""
    export = EXPORTS[variant]
    target = models_dir / f"{CHECKPOINT}-{variant}"
    if (target / "model.onnx").exists():
        return target
    models_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=models_dir) as tmp:
        archive = Path(tmp) / "model.tar.bz2"
        digest, done = hashlib.sha256(), 0
        with urllib.request.urlopen(export["url"], timeout=60) as response, open(archive, "wb") as out:
            while chunk := response.read(1 << 20):
                out.write(chunk)
                digest.update(chunk)
                done += len(chunk)
                report(f"Downloading {CHECKPOINT} (MB)", done // 1_000_000, export["megabytes"])
        report("Unpacking the model")
        if digest.hexdigest() != export["sha256"]:
            raise ValueError("the download does not match its checksum; try again")
        unpacked = Path(tmp) / "unpacked"
        unpacked.mkdir()
        wanted = {export["file"]: "model.onnx", "tokens.txt": "tokens.txt", "LICENSE": "LICENSE"}
        with tarfile.open(archive) as tar:
            for member in tar:
                name = wanted.get(Path(member.name).name)
                if name and member.isfile():
                    with tar.extractfile(member) as src, open(unpacked / name, "wb") as dst:
                        shutil.copyfileobj(src, dst)
        unpacked.rename(target)
    return target


def load_tokens(path: Path) -> list[str]:
    tokens = {}
    with open(path, encoding="utf-8", newline="\n") as lines:
        for line in lines:
            token, index = line.rstrip("\n").rsplit(" ", 1)
            tokens[int(index)] = token or " "
    return [tokens[i] for i in range(len(tokens))]


def greedy_decode(logits: np.ndarray, tokens: list[str], allowed: np.ndarray | None = None) -> str:
    """CTC as in Meta's pipeline: best token per frame, merge repeats, drop the four special tokens."""
    ids = logits.argmax(axis=1) if allowed is None else allowed[logits[:, allowed].argmax(axis=1)]
    ids = ids[np.insert(ids[1:] != ids[:-1], 0, True)]
    return "".join(tokens[i] for i in ids if i > 3).strip()


class OnnxRecognizer:
    """Default. Windows, Linux and macOS, CPU only, no PyTorch.

    CTC checkpoints have no language switch, and Meta's paper (section 5.2.1) reports that they often
    write low-resource languages in another language's script. `saraiki_only` rules that out by
    letting the decoder choose only from Saraiki letters. It changes no weights.
    """

    def __init__(self, model_dir: str | Path, threads: int | None = None, saraiki_only: bool = False):
        import onnxruntime

        self.dir = Path(model_dir)
        if not (self.dir / "model.onnx").exists():
            raise FileNotFoundError(f"no model in {self.dir}. Run: saraiki-stt download-model")
        options = onnxruntime.SessionOptions()
        # Same speed and output, about 1 GB less memory on a 40 s clip.
        options.enable_cpu_mem_arena = options.enable_mem_pattern = False
        # Left to itself, the runtime can settle for half of the cores.
        options.intra_op_num_threads = threads or os.cpu_count() or 1
        self._session = onnxruntime.InferenceSession(
            str(self.dir / "model.onnx"), options, providers=["CPUExecutionProvider"]
        )
        self._tokens = load_tokens(self.dir / "tokens.txt")
        self._decoder = None
        if (self.dir / "decoder.json").exists():
            from .decoder import Decoder
            self._decoder = Decoder.load(self.dir / "decoder.json", self._tokens)
        self._allowed = None
        if saraiki_only:
            keep = set(ALPHABET) | {" "}
            self._allowed = np.array([0] + [i for i, t in enumerate(self._tokens) if t in keep])

    def identity(self) -> str:
        """The checksum of the weights, so that results can never be mixed up between models."""
        with open(self.dir / "model.onnx", "rb") as file:
            digest = hashlib.file_digest(file, "sha256").hexdigest()
        if self._decoder:
            for name in ("tokens.txt", "decoder.json"):
                digest += ":" + hashlib.sha256((self.dir / name).read_bytes()).hexdigest()
        return digest + ("" if self._allowed is None else " saraiki-only")

    def logits(self, audio: np.ndarray) -> np.ndarray:
        return self._session.run(None, {"x": standardize(audio)[None]})[0][0]

    def __call__(self, audio: np.ndarray) -> str:
        parts = [p for p in split_long(audio) if len(p) >= RATE // 10]
        if self._decoder:
            return " ".join(filter(None, (self._decoder(self.logits(p)) for p in parts)))
        return " ".join(filter(None, (greedy_decode(self.logits(p), self._tokens, self._allowed) for p in parts)))


class OfficialRecognizer:
    """Meta's own pipeline, for checking the default against it. Linux, macOS or WSL only.

    For CTC checkpoints the pipeline ignores its `lang` argument, so `skr_Arab` is not passed.
    """

    def __init__(self, card: str = CHECKPOINT):
        import torch
        from omnilingual_asr.models.inference.pipeline import ASRInferencePipeline

        self._card = card
        self._pipeline = ASRInferencePipeline(model_card=card, dtype=torch.float32)

    def identity(self) -> str:
        return f"{self._card}, Meta's pipeline"

    def __call__(self, audio: np.ndarray) -> str:
        parts = [{"waveform": p, "sample_rate": RATE} for p in split_long(audio) if len(p) >= RATE // 10]
        return " ".join(filter(None, self._pipeline.transcribe(parts, batch_size=1))).strip()
