"""CTC beam search with interpolated Saraiki character counts and a soft word lexicon."""
from functools import lru_cache
import math
import numpy as np


def smoother(counts, size):
    totals = {s: sum(row.values()) for s, row in counts.items()}
    def probability(history, ch):
        p = (counts[''].get(ch, 0) + .1) / (totals[''] + .1 * size)
        for n in range(1, len(history)+1):
            k = history[-n:]
            row = counts.get(k)
            if not row:
                break
            backoff = len(row)+1
            p = (row.get(ch, 0) + backoff * p) / (totals[k] + backoff)
        return p
    return probability


def merge(paths, key, score):
    old = paths.get(key)
    if old is None:
        paths[key] = score
    else:
        paths[key] = max(old, score) + math.log1p(math.exp(-abs(old-score)))


class SaraikiBeam:
    def __init__(self, data, tokens):
        self.pairs = data.get("pairs", {})
        self.tokens = tokens
        self.params = data["params"]
        self.lexicon = data["lexicon"]
        cv = smoother(data["counts"], len(tokens))
        wiki = smoother(data["wiki"], len(tokens))
        @lru_cache(150000)
        def log_scores(history, letter):
            return cv(history, letter), wiki(history, letter)
        self.probabilities = log_scores

    def __call__(self, scores):
        candidates = self.candidates(scores)
        return max(candidates, key=candidates.get)

    def candidates(self, scores):
        p = self.params
        mixture, weight = p['mix'], p['weight']
        lex = p['word']
        space = self.tokens.index(' ')
        special = 4 if self.tokens[1] != ' ' else 1
        def word_score(text):
            w = text.rsplit(' ', 1)[-1]
            if len(w) == 1:
                return 0
            return lex * self.lexicon.get(w, 0)
        paths = {('', 0): 0.}
        active = np.flatnonzero(scores[:,special:].max(axis=1) >= scores[:,0]-7)
        last = -1
        for frame in active:
            row = scores[frame]
            peak = float(row.max())
            choices = [(int(i), float(row[i])-peak) for i in row.argsort()[-7:]
                       if (i == 0 or i >= special) and row[i] >= peak-8]
            if frame > last+1:
                combined = {}
                for (text, _), score in paths.items():
                    merge(combined, (text, 0), score)
                paths = combined
            new = {}
            for (text, prev), score in paths.items():
                history = (' ' + text)[-5:]
                for i, delta in choices:
                    new_score = score + delta
                    result = text
                    if i and i != prev:
                        if i == space:
                            if not text or text.endswith(' '):
                                continue
                            new_score += word_score(text)
                        ch = self.tokens[i]
                        a, b = self.probabilities(history, ch)
                        new_score += weight * (math.log((1-mixture)*a + mixture*b) + p['offset'])
                        result += ch
                    merge(new, (result,i), new_score)
            if new:
                paths = dict(sorted(new.items(), key=lambda x:-x[1])[:p['beam']])
            last = frame
        final = {}
        for (text, _), score in paths.items():
            merge(final, text.strip(), score + (word_score(text) if not text.endswith(' ') else 0))
        boost = p.get("pair_weight", 0)
        if boost:
            for text in final:
                words = text.split()
                final[text] += boost * sum(self.pairs.get(a+" "+b,0) for a,b in zip(words,words[1:]))
        return final
