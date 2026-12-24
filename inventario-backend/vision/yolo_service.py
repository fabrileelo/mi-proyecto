import base64
import io
import os

import numpy as np
from flask import Flask, jsonify, request
from flask_cors import CORS
from PIL import Image
from ultralytics import YOLO

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.environ.get("YOLO_MODEL_PATH", os.path.join(BASE_DIR, "best.pt"))
PORT = int(os.environ.get("PORT") or os.environ.get("VISION_PORT") or "5001")

model = YOLO(MODEL_PATH)

app = Flask(__name__)
CORS(app)


@app.get("/health")
def health():
    return jsonify({
        "ok": True,
        "model": os.path.basename(MODEL_PATH),
        "classes": model.names,
        "task": model.task,
    })


@app.post("/predict")
def predict():
    body = request.get_json(silent=True) or {}
    raw = body.get("imageBase64")
    if not raw:
        return jsonify({"ok": False, "error": "Falta imageBase64"}), 400
    if "," in raw:
        raw = raw.split(",", 1)[1]
    try:
        img_bytes = base64.b64decode(raw)
        img = Image.open(io.BytesIO(img_bytes)).convert("RGB")
    except Exception as e:
        return jsonify({"ok": False, "error": f"Imagen inválida: {e}"}), 400

    conf = float(body.get("confidence", 0.4))
    conf = max(0.05, min(0.95, conf))

    results = model.predict(source=np.array(img), conf=conf, verbose=False)
    res = results[0]
    w, h = img.size

    predictions = []
    for box in res.boxes:
        cls_id = int(box.cls[0])
        xyxy = box.xyxy[0].tolist()
        x1, y1, x2, y2 = xyxy
        predictions.append({
            "class": model.names.get(cls_id, str(cls_id)),
            "classId": cls_id,
            "confidence": round(float(box.conf[0]), 4),
            "x": round((x1 + x2) / 2, 2),
            "y": round((y1 + y2) / 2, 2),
            "width": round(x2 - x1, 2),
            "height": round(y2 - y1, 2),
            "box": [round(v, 2) for v in xyxy],
        })

    return jsonify({
        "ok": True,
        "model": os.path.basename(MODEL_PATH),
        "image": {"width": w, "height": h},
        "confidence": conf,
        "count": len(predictions),
        "predictions": predictions,
    })


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=PORT, debug=False)
