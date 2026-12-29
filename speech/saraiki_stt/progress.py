"""How far a long job is: a line on the screen, or an event in a file while the app is watching."""

import json
import os
import sys
from pathlib import Path

EVENTS = "SARAIKI_STT_EVENTS"  # the app sets this to the file it reads


def report(message: str, done: int | None = None, total: int | None = None, **facts) -> None:
    """`facts` are details that only the app shows."""
    if path := os.environ.get(EVENTS):
        event = {"message": message, "done": done, "total": total, **facts}
        with open(path, "a", encoding="utf-8") as file:
            file.write(json.dumps(event, ensure_ascii=False) + "\n")
    elif total:
        print(f"\r{message}: {done}/{total}", end="\n" if done == total else "", file=sys.stderr, flush=True)
    else:
        print(message, file=sys.stderr, flush=True)


def stop_requested() -> bool:
    """Whether the person pressed stop in the app, which leaves a file next to the events."""
    path = os.environ.get(EVENTS)
    return bool(path) and Path(path).with_suffix(".stop").exists()
