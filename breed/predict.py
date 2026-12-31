"""PLDHE photo classifier adapted from syedMoeenhaider/Pldhe, revision 8946928."""
import io
import json
import sys
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

MODELS = Path(__file__).resolve().parents[1] / ".models"
MAX_BYTES = 10 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 25_000_000

CLASSES = ["Friesian/HF type", "Friesian cross", "Jersey cross", "Sahiwal zebu",
           "Cholistani zebu", "Local zebu", "Crossbred (mixed)"]
MILK = {"Friesian/HF type": "30-35", "Friesian cross": "20-25", "Jersey cross": "15-20",
        "Sahiwal zebu": "10-15", "Cholistani zebu": "10-15", "Local zebu": "5-10",
        "Crossbred (mixed)": "15-20"}


def summarize(probabilities):
    order = sorted(range(len(CLASSES)), key=probabilities.__getitem__, reverse=True)
    top = [(CLASSES[i], round(float(probabilities[i]) * 100)) for i in order[:3]]
    main, confidence = top[0]
    confirmed = confidence >= 55 and confidence - top[1][1] >= 15
    return {
        "breed": main if confirmed else None,
        "confidence": confidence,
        "alternatives": [{"breed": name, "score": score} for name, score in top[1:] if score >= 3],
        "milk": MILK[main] if confirmed else None,
    }


def predict(image, checkpoint):
    import torch
    from torchvision import models, transforms

    torch.set_num_threads(2)
    model = models.efficientnet_b0()
    model.classifier[1] = torch.nn.Linear(model.classifier[1].in_features, len(CLASSES))
    weights = torch.load(checkpoint, map_location="cpu", weights_only=True)
    model.load_state_dict(weights["state"] if "state" in weights else weights)
    model.eval()
    transform = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])
    with torch.inference_mode():
        scores = model(transform(image).unsqueeze(0)).softmax(dim=1)[0]
    return summarize(scores.tolist())


def classify(raw):
    if not raw or len(raw) > MAX_BYTES:
        return {"error": "invalid_photo"}
    try:
        with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as photo:
            if photo.width * photo.height > Image.MAX_IMAGE_PIXELS:
                return {"error": "invalid_photo"}
            image = ImageOps.exif_transpose(photo).convert("RGB")
    except (UnidentifiedImageError, Image.DecompressionBombError, ValueError, OSError, SyntaxError):
        return {"error": "invalid_photo"}
    for name in ("PLDHE-Breed-Model-94.9.pt", "breed_model.pt"):
        checkpoint = MODELS / name
        if checkpoint.is_file():
            return predict(image, checkpoint)
    return {"error": "model_missing"}


if __name__ == "__main__":
    print(json.dumps(classify(sys.stdin.buffer.read(MAX_BYTES + 1))))
