"""Small character language model and pruned CTC beam search for voice notes."""

import json
import math
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path

import numpy as np

from .text import normalize


def fit(lines, keywords, order=6):
    counts = defaultdict(Counter)

    def add(text, weight):
        history = " "
        for ch in normalize(text) + " ":
            counts[""][ch] += weight
            for n in range(1, len(history) + 1):
                counts[history[-n:]][ch] += weight
            history = (history + ch)[1-order:]

    for line in lines:
        add(line, 1)
    for keyword in keywords:
        for form in keyword.forms:
            add(" ".join(form), 2 if keyword.category != "place" else 1)
    return {"order": order, "counts": dict(counts)}


class Decoder:
    def __init__(self, data, tokens):
        self.tokens = tokens
        self.order = data["order"]
        self.weight = data["weight"]
        self.bonus = data["bonus"]
        self.beam = data.get("beam", 12)
        counts = data["counts"]
        totals = {k: sum(v.values()) for k, v in counts.items()}

        @lru_cache(65536)
        def lm(history, ch):
            row = counts[""]
            prob = (row.get(ch, 0) + 0.1) / (totals[""] + 0.1 * len(tokens))
            for i in range(1, len(history) + 1):
                key = history[-i:]
                if key not in counts:
                    break
                row = counts[key]
                mass = len(row) + 1
                prob = (row.get(ch, 0) + mass * prob) / (totals[key] + mass)
            return self.weight * math.log(prob) + self.bonus

        self.lm = lm

    @classmethod
    def load(cls, path: Path, tokens):
        data = json.loads(path.read_text(encoding="utf-8"))
        if data.get("version") == 2:
            from .decoder_v2 import SaraikiBeam
            return SaraikiBeam(data, tokens)
        return cls(data, tokens)

    def __call__(self, scores):
        # Viterbi search over (text, last frame token). Blank resets repeated letters.
        paths = {("", 0): 0.0}
        active = np.flatnonzero(scores[:, 1:].max(axis=1) >= scores[:, 0] - 7)
        last = -1
        for frame in active:
            row = scores[frame]
            peak = float(row.max())
            choices = [(int(i), float(row[i]) - peak) for i in row.argsort()[-7:]
                       if row[i] >= peak - 8]
            new = {}
            for (text, prev), score in paths.items():
                if frame > last + 1:
                    prev = 0
                for i, delta in choices:
                    value, result = score + delta, text
                    if i and prev != i:
                        ch = self.tokens[i]
                        if ch == " " and (not text or text.endswith(" ")):
                            continue
                        value += self.lm((" " + text)[1-self.order:], ch)
                        result += ch
                    key = result, i
                    if value > new.get(key, -math.inf):
                        new[key] = value
            if new:
                paths = dict(sorted(new.items(), key=lambda x: -x[1])[:self.beam])
            last = frame
        return max(paths, key=paths.get)[0].strip()
