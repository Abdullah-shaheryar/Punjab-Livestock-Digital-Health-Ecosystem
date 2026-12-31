"""Word error rate, character error rate, livestock keyword accuracy, Saraiki letter accuracy."""

import csv
import random
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

import jiwer

from .text import ALPHABET, SARAIKI_LETTERS, normalize


@dataclass
class Keyword:
    english: str
    category: str
    forms: list[list[str]]  # accepted spellings and inflections, longest first, as word lists


def load_keywords(path: Path) -> list[Keyword]:
    with open(path, encoding="utf-8-sig", newline="") as rows:
        table = list(csv.DictReader(rows, delimiter="\t"))
    keywords = []
    for row in table:
        forms = {tuple(normalize(form).split()) for form in row["forms"].split("|")} - {()}
        keywords.append(Keyword(row["english"], row["category"], sorted(map(list, forms), key=len, reverse=True)))
    return keywords


def count_keyword(words: list[str], keyword: Keyword) -> int:
    found = position = 0
    while position < len(words):
        for form in keyword.forms:
            if words[position : position + len(form)] == form:
                found += 1
                position += len(form)
                break
        else:
            position += 1
    return found


def keyword_scores(references: list[str], hypotheses: list[str], keywords: list[Keyword]) -> dict:
    """Of the keywords people said, how many the transcript contains, in any accepted spelling."""
    said, right, written = Counter(), Counter(), Counter()
    for reference, hypothesis in zip(references, hypotheses, strict=True):
        ref_words, hyp_words = reference.split(), hypothesis.split()
        for keyword in keywords:
            in_ref, in_hyp = count_keyword(ref_words, keyword), count_keyword(hyp_words, keyword)
            said[keyword.english] += in_ref
            written[keyword.english] += in_hyp
            right[keyword.english] += min(in_ref, in_hyp)
    total = sum(said.values())
    return {
        "said": total,
        "accuracy": right.total() / total if total else None,
        "precision": right.total() / written.total() if written.total() else None,
        "by_term": {k: {"said": n, "right": right[k]} for k, n in said.most_common() if n},
    }


def score(references: list[str], hypotheses: list[str], speakers: list[str], keywords: list[Keyword]) -> dict:
    """All metrics for one group of clips. Texts are raw; normalisation happens here."""
    refs, hyps = [normalize(t) for t in references], [normalize(t) for t in hypotheses]
    words, letters = jiwer.process_words(refs, hyps), jiwer.process_characters(refs, hyps)
    marked_refs = [normalize(t, keep_vowel_marks=True) for t in references]
    marked_hyps = [normalize(t, keep_vowel_marks=True) for t in hypotheses]
    livestock = [k for k in keywords if k.category != "place"]
    places = [k for k in keywords if k.category == "place"]
    return {
        "clips": len(refs),
        "speakers": len(set(speakers)),
        "wer": words.wer,
        "wer_95ci": interval([word_errors(r, h) for r, h in zip(refs, hyps)], speakers),
        "cer": letters.cer,
        "wer_with_vowel_marks": jiwer.wer(marked_refs, marked_hyps),
        "exact_sentences": sum(r == h for r, h in zip(refs, hyps)) / len(refs),
        "livestock_keywords": keyword_scores(refs, hyps, livestock),
        "place_names": keyword_scores(refs, hyps, places),
        "saraiki_letters": _letter_scores(letters),
        "non_saraiki_letters": _foreign_letters(hyps),
        "common_confusions": _confusions(words),
    }


def word_errors(reference: str, hypothesis: str) -> tuple[int, int]:
    """Errors and reference length for one pair of normalised texts."""
    out = jiwer.process_words([reference], [hypothesis])
    return out.substitutions + out.deletions + out.insertions, out.hits + out.substitutions + out.deletions


def interval(errors: list[tuple[int, int]], speakers: list[str], rounds: int = 2000) -> list[float] | None:
    """95% bootstrap interval for an error rate, drawing whole speakers rather than single clips.

    Clips by one person are alike, so treating them as independent would look too certain.
    """
    groups = defaultdict(lambda: [0, 0])
    for (wrong, total), speaker in zip(errors, speakers, strict=True):
        groups[speaker][0] += wrong
        groups[speaker][1] += total
    if len(groups) < 5:
        return None
    groups, rng = list(groups.values()), random.Random(0)
    rates = []
    for _ in range(rounds):
        draw = rng.choices(groups, k=len(groups))
        rates.append(sum(w for w, _ in draw) / max(1, sum(t for _, t in draw)))
    rates.sort()
    return [rates[int(rounds * 0.025)], rates[int(rounds * 0.975)]]


def _foreign_letters(hypotheses: list[str]) -> float:
    """Share of transcript letters that Saraiki does not use: the wrong script or a neighbour's alphabet."""
    letters = [c for text in hypotheses for c in text if c.isalpha()]
    return sum(c not in ALPHABET for c in letters) / len(letters) if letters else 0.0


def _letter_scores(aligned) -> dict:
    """For each Saraiki-only letter: how often it was said and how often it came out right."""
    said, right = Counter(), Counter()
    for reference, chunks in zip(aligned.references, aligned.alignments):
        said.update(c for c in reference if c in SARAIKI_LETTERS)
        for chunk in chunks:
            if chunk.type == "equal":
                right.update(c for c in reference[chunk.ref_start_idx : chunk.ref_end_idx] if c in SARAIKI_LETTERS)
    return {("ن٘" if c == "\u0658" else c): {"said": said[c], "right": right[c]} for c in SARAIKI_LETTERS if said[c]}


def _confusions(aligned, top: int = 20) -> list:
    pairs = Counter()
    for reference, hypothesis, chunks in zip(aligned.references, aligned.hypotheses, aligned.alignments):
        for c in chunks:
            if c.type == "substitute":
                pairs.update(zip(reference[c.ref_start_idx : c.ref_end_idx], hypothesis[c.hyp_start_idx : c.hyp_end_idx]))
    return [[said, wrote, n] for (said, wrote), n in pairs.most_common(top)]
