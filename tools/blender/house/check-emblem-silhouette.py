"""Compare the orthographic front masks rendered by build-emblem.py --mask with the traced logo pieces."""
import cv2, numpy as np, os, json, sys
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "..", "..", "..", "assets", "3d", "house", "emblem")
out = {}
for piece in ("angel-wing", "dagger", "demon-wing"):
    r = cv2.imread(os.path.join(SRC, "mask-render-%s.png" % piece), cv2.IMREAD_UNCHANGED)[:, :, 3] > 127
    m = cv2.imread(os.path.join(SRC, "ref-mask-%s.png" % piece), 0) > 127
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41))
    close = lambda a: cv2.morphologyEx(a.astype(np.uint8), cv2.MORPH_CLOSE, k) > 0
    out[piece] = dict(iou=round(float((r & m).sum() / (r | m).sum()), 4),
                      iou_outline=round(float((close(r) & close(m)).sum() / (close(r) | close(m)).sum()), 4))
print(json.dumps(out, indent=1))
json.dump(out, open(os.path.join(SRC, "silhouette-iou.json"), "w"), indent=1)
