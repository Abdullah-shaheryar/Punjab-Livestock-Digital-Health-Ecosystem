"""Install the supplied livestock runtime without unpacking unrelated archive files."""
import hashlib
import shutil
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile

from saraiki_stt.agent_asr import AGRICULTURAL_IDENTITY

MODELS = Path(__file__).resolve().parents[1] / ".models"
MODEL = MODELS / "livestock-v2-agri"
FILES = ("model.onnx", "tokens.txt", "decoder.json", "LICENSE", "Apache-2.0.txt",
         "NOTICE.txt", "wiki_sources.txt")


def install(archive):
    MODELS.mkdir(exist_ok=True)
    if MODEL.exists():
        raise FileExistsError(f"Model already installed at {MODEL}")
    with ZipFile(archive) as bundle, tempfile.TemporaryDirectory(dir=MODELS) as staging:
        folder = Path(staging) / MODEL.name
        folder.mkdir()
        for name in FILES:
            entry = bundle.getinfo(f"saraiki-stt/models/{MODEL.name}/{name}")
            if entry.file_size > 400_000_000:
                raise ValueError(f"Unexpected file size for {name}")
            with bundle.open(entry) as source, (folder / name).open("xb") as target:
                shutil.copyfileobj(source, target)
        hashes = []
        for name in FILES[:3]:
            with (folder / name).open("rb") as stream:
                hashes.append(hashlib.file_digest(stream, "sha256").hexdigest())
        if ":".join(hashes) != AGRICULTURAL_IDENTITY:
            raise ValueError("The supplied model does not match the livestock agent release")
        folder.rename(MODEL)
    print("Verified Livestock v2 Agricultural model installed.")


if __name__ == "__main__":
    install(Path(sys.argv[1]))
