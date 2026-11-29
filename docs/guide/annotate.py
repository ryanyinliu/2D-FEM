#!/usr/bin/env python3
"""Draw red highlight boxes (numbered when a step has several targets) on the guide screenshots."""
import json
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
SCALE, PAD, RED = 2, 6, (220, 20, 30)
steps = json.load(open(os.path.join(HERE, "steps.json")))
os.makedirs(os.path.join(HERE, "annotated"), exist_ok=True)
try:
    font = ImageFont.truetype("DejaVuSans-Bold.ttf", 30)
except OSError:
    font = ImageFont.load_default()
for s in steps:
    im = Image.open(os.path.join(HERE, "shots", s["name"] + ".png")).convert("RGB")
    d = ImageDraw.Draw(im)
    many = len(s["targets"]) > 1
    for k, t in enumerate(s["targets"], 1):
        x0, y0 = (t["x"] - PAD) * SCALE, (t["y"] - PAD) * SCALE
        x1, y1 = (t["x"] + t["w"] + PAD) * SCALE, (t["y"] + t["h"] + PAD) * SCALE
        if t.get("round"):
            d.ellipse([x0, y0, x1, y1], outline=RED, width=7)
        else:
            d.rounded_rectangle([x0, y0, x1, y1], radius=14, outline=RED, width=7)
        if many:                                    # numbered badge at the top-left corner
            r = 22
            cx, cy = max(x0, r + 2), max(y0, r + 2)
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=RED)
            d.text((cx, cy), str(k), fill="white", font=font, anchor="mm")
    im = im.resize((im.width * 3 // 4, im.height * 3 // 4), Image.LANCZOS)
    im.save(os.path.join(HERE, "annotated", s["name"] + ".jpg"), quality=88)
print(len(steps), "annotated")
