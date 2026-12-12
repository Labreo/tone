"""Draws the DEV cover image (2000x840) from a real screenshot of Tone's page.

Usage: python3 -I eval/cover.py docs/post/figures/page-replay-full.png docs/post/figures/cover.png
The screenshot is Tone replaying a recorded camera check (2x scale, 1180 px wide page).
"""
import sys

from PIL import Image, ImageDraw, ImageFont

src, out = sys.argv[1], sys.argv[2]
BG, TEXT, TEXT2 = (27, 26, 24), (242, 238, 232), (184, 178, 168)
W, H = 2000, 840
cover = Image.new("RGB", (W, H), BG)
shot = Image.open(src).convert("RGB")
panel = shot.crop((128, 720, 988, 1525))  # "Your face now" card, smile read as Happy
panel = panel.resize((int(panel.width * 740 / panel.height), 740), Image.LANCZOS)
cover.paste(panel, (W - panel.width - 60, 50))
d = ImageDraw.Draw(cover)
font = lambda size, bold=False: ImageFont.truetype("/System/Library/Fonts/HelveticaNeue.ttc", size, index=1 if bold else 0)
d.text((90, 110), "Tone", font=font(150, True), fill=TEXT)
d.text((96, 330), "Your face sets the tone", font=font(58), fill=TEXT)
d.text((96, 404), "of typed speech.", font=font(58), fill=TEXT)
d.text((96, 478), "Your breath sets the pace.", font=font(58), fill=TEXT)
d.text((96, 700), "Built on the Presage SmartSpectra SDK", font=font(34), fill=TEXT2)
cover.save(out, optimize=True)
print("wrote", out, cover.size)
