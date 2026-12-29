"""Saraiki text rules.

`normalize` is for scoring and for training labels only. Transcripts given to the user are the
model's own characters and never pass through it.
"""

import re
import unicodedata

# Letters Saraiki adds to the Urdu alphabet. ن٘ is noon followed by U+0658, so that mark counts too.
SARAIKI_LETTERS = "ٻڄݙڳݨ\u0658"

# Every letter used in the 5,994 public Common Voice Saraiki sentences, plus ژ. Vowel marks are left out.
ALPHABET = "آابٻپتٹثجڄچحخدݙڈذرڑزژسشصضطظعغفقکگڳلمنںݨوؤہھۃءئیے\u0658\u0670"

# The same letter typed on an Arabic keyboard arrives as a different code point.
_KEYBOARD = str.maketrans({"ي": "ی", "ى": "ی", "ك": "ک", "ه": "ہ", "ة": "ۃ"})
_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")

# Optional short-vowel marks. This is the set Meta's own normaliser deletes, so the checkpoint was
# trained without them. U+0658 is not in it: it is part of the spelling.
_VOWEL_MARKS = re.compile("[\u064b-\u0652\u0656\u0657]")
_INVISIBLE = re.compile("[\u0640\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]")


def normalize(text: str, keep_vowel_marks: bool = False) -> str:
    """Remove differences that are not speech errors: punctuation, keyboard variants, vowel marks."""
    text = unicodedata.normalize("NFKC", text)
    text = _INVISIBLE.sub("", text)
    text = text.replace("ی\u0654", "ئ").translate(_KEYBOARD).translate(_DIGITS)
    if not keep_vowel_marks:
        text = _VOWEL_MARKS.sub("", text)
    text = "".join(" " if unicodedata.category(c)[0] in "PS" else c for c in text)
    return " ".join(text.lower().split())


def transcript_problem(text: str) -> str | None:
    """Why a hand-typed transcript cannot be used, or None if it is fine."""
    clean = normalize(text)
    if not clean:
        # Excel replaces every Saraiki letter with "?" when a sheet is saved as plain CSV.
        return "empty after cleaning" + (" (saved as plain CSV? use 'CSV UTF-8')" if "?" in text else "")
    if re.search("[0-9]", clean):
        return "contains digits; write numbers as the words that were spoken"
    foreign = sorted({c for c in clean if c != " " and not _is_arabic_script(c)})
    if foreign:
        return "contains non-Saraiki characters: " + " ".join(foreign)
    return None


def _is_arabic_script(c: str) -> bool:
    return "\u0600" <= c <= "\u06ff" or "\u0750" <= c <= "\u077f"
