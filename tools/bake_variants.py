"""Bake element-recolored sheets for OrbBinder enemies.
Usage (from the repo root):  python tools/bake_variants.py
Reads  public/assets/sprites/creeper_sps.png and PoisonBall.png
Writes public/assets/sprites/creeper_<element>.png and poisonball_<element>.png
Pixel colors are swapped EXACTLY (no tint, no blending), so the flat 5-colour look is preserved.
"""
from PIL import Image
import os, sys

SRC_DIR = os.path.join('public', 'assets', 'sprites')
H = lambda s: tuple(int(s[i:i+2], 16) for i in (1, 3, 5))

# slot -> original colour in creeper_sps.png
CREEPER_SLOTS = {'head': H('#eb564b'), 'head_dark': H('#a70101'), 'stem': H('#8fde5d'),
                 'stem_dark': H('#3ca370'), 'eye': H('#73275c')}
CREEPER = {
 'fire':  {},  # original art
 'water': {'head':'#4aa8eb','head_dark':'#1b4fa7','stem':'#5dd6c4','stem_dark':'#2a8a9a'},
 'wind':  {'head':'#d9f2ee','head_dark':'#7fb8b0','stem':'#b6e86a','stem_dark':'#5aa860'},
 'earth': {'head':'#b8844a','head_dark':'#6b4220','stem':'#7a9a4a','stem_dark':'#4a6a35'},
}
# slot -> original colour in PoisonBall.png (earth keeps the original purple "poison" look)
BALL_SLOTS = {'mid': H('#9f3dc9'), 'dark': H('#5d0d51'), 'light': H('#fec9ff'), 'edge': H('#73275c')}
BALL = {
 'earth': {},
 'fire':  {'mid':'#ff8a2b','dark':'#8a2100','light':'#ffe9a8','edge':'#5a1500'},
 'water': {'mid':'#4aa8eb','dark':'#1b4fa7','light':'#e0f6ff','edge':'#12306a'},
 'wind':  {'mid':'#9fe8d8','dark':'#3a8a8a','light':'#f0fffb','edge':'#2a6a70'},
}

def swap(img, slots, recipe):
    mapping = {slots[k]: H(v) for k, v in recipe.items()}
    out = img.copy(); px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a and (r, g, b) in mapping:
                px[x, y] = mapping[(r, g, b)] + (a,)
    return out

def main():
    creeper = Image.open(os.path.join(SRC_DIR, 'creeper_sps.png')).convert('RGBA')
    ball = Image.open(os.path.join(SRC_DIR, 'PoisonBall.png')).convert('RGBA')
    for el, recipe in CREEPER.items():
        swap(creeper, CREEPER_SLOTS, recipe).save(os.path.join(SRC_DIR, f'creeper_{el}.png'))
    for el, recipe in BALL.items():
        swap(ball, BALL_SLOTS, recipe).save(os.path.join(SRC_DIR, f'poisonball_{el}.png'))
    print('baked', len(CREEPER), 'creeper sheets and', len(BALL), 'projectile sheets')

if __name__ == '__main__':
    main()
