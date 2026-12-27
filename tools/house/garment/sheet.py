import sys
from PIL import Image
out, files = sys.argv[1], sys.argv[2:]
ims = [Image.open(f).convert('RGB') for f in files]
w = sum(i.width for i in ims); h = max(i.height for i in ims); s = Image.new('RGB', (w, h)); x = 0
for i in ims: s.paste(i, (x, 0)); x += i.width
s.save(out, quality=90)
