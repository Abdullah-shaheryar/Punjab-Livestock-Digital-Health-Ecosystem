"""Local ASR backends. The current benchmark winner remains available for comparison."""
from pathlib import Path
import json
from .model import OnnxRecognizer

AGRICULTURAL_IDENTITY = (
    "f59b93e938c722bb32894731a12e543aa6c7c376a52b4fef31d3b780ab919be4:"
    "d5a58f60b3aa7537468272e2053e54b26efc606b9e48d4d052845486c8147c65:"
    "4c9837b18b5c4cba2e770ce9739fe2897890a767aee821c690010539c956d0c6"
)

class WhisperAdapter:
    """Runtime for a checked PEFT checkpoint with the exact training feature layout."""
    def __init__(self, folder, threads=2):
        import torch
        from peft import PeftModel
        from whisper_features import processor, backbone, setup_encoder
        torch.set_num_threads(threads)
        self.proc=processor()
        info=json.loads((Path(folder)/"training.json").read_text())
        self.native=info["native"]
        self.device='cuda' if info["fp32"] and torch.cuda.is_available() else 'cpu'
        self.model=PeftModel.from_pretrained(backbone(self.device),Path(folder)/f"epoch-{info['best_epoch']}").merge_and_unload().eval()
        self.encoder=setup_encoder(self.model,not info["fp32"])

    def __call__(self,x):
        from whisper_features import encode
        from whisper_lora import decode
        features=encode(self.encoder,self.proc,x,self.native).half().float()[None]
        return decode(self.model,features,self.proc.tokenizer)[0]


def model_folder():
    agricultural=Path("models/livestock-v2-agri")
    return agricultural if (agricultural/"model.onnx").is_file() else Path("models/livestock-v2")


def load_asr(adapter=None):
    if adapter:
        return WhisperAdapter(Path(adapter))
    folder=model_folder()
    model=OnnxRecognizer(folder,threads=2)
    if folder.name == "livestock-v2-agri" and model.identity() != AGRICULTURAL_IDENTITY:
        raise ValueError("The agricultural model differs from the verified archive")
    return model
