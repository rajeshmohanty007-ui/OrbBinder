"""Generate OrbBinder enemy sheets (tank/striker/resistant/leech) + attack FX, 4 elements each.
Run from repo root:  python tools/gen_enemies.py
Art is drawn once in 7 palette slots (fire palette) then recoloured by EXACT colour swap per element."""
import math, json, os, sys
from PIL import Image, ImageDraw

H = lambda s: tuple(int(s[i:i+2], 16) for i in (1, 3, 5))
SLOTS = ['M', 'MD', 'A', 'AD', 'E', 'O', 'L']
ELEM = {
 'fire':  dict(M='#eb564b', MD='#a70101', A='#8fde5d', AD='#3ca370', E='#73275c', O='#4a0d0d', L='#ffd9a8'),
 'water': dict(M='#4aa8eb', MD='#1b4fa7', A='#5dd6c4', AD='#2a8a9a', E='#73275c', O='#0f2a5c', L='#d6f0ff'),
 'wind':  dict(M='#d9f2ee', MD='#7fb8b0', A='#b6e86a', AD='#5aa860', E='#73275c', O='#2a6a70', L='#ffffff'),
 'earth': dict(M='#b8844a', MD='#6b4220', A='#7a9a4a', AD='#4a6a35', E='#73275c', O='#3a2410', L='#e8d3a0'),
}
BASE = {k: H(v) for k, v in ELEM['fire'].items()}

class Cv:
    def __init__(s, w=64, h=64):
        s.w, s.h = w, h
        s.im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); s.d = ImageDraw.Draw(s.im)
    def col(s, k): return BASE[k] + (255,)
    def poly(s, pts, k): s.d.polygon([(round(x), round(y)) for x, y in pts], fill=s.col(k))
    def ell(s, cx, cy, rx, ry, k): s.d.ellipse([round(cx-rx), round(cy-ry), round(cx+rx), round(cy+ry)], fill=s.col(k))
    def line(s, a, b, k, w=1): s.d.line([(round(a[0]), round(a[1])), (round(b[0]), round(b[1]))], fill=s.col(k), width=w)
    def rect(s, x0, y0, x1, y1, k): s.d.rectangle([round(x0), round(y0), round(x1), round(y1)], fill=s.col(k))
    def px(s, x, y, k):
        x, y = round(x), round(y)
        if 0 <= x < s.w and 0 <= y < s.h: s.im.putpixel((x, y), s.col(k))
    def done(s):
        src = s.im.copy(); p = src.load(); o = s.im.load()
        for y in range(s.h):
            for x in range(s.w):
                if p[x, y][3] == 0:
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        nx, ny = x+dx, y+dy
                        if 0 <= nx < s.w and 0 <= ny < s.h and p[nx, ny][3] > 0:
                            o[x, y] = s.col('O'); break
        return s.im

def rot(p, piv, deg):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a)
    x, y = p[0]-piv[0], p[1]-piv[1]
    return (piv[0]+x*c-y*s, piv[1]+x*s+y*c)

def recolor(img, el):
    m = {BASE[k]: H(ELEM[el][k]) for k in SLOTS}
    out = img.copy(); px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a and (r, g, b) in m: px[x, y] = m[(r, g, b)] + (a,)
    return out

# ------------------------------------------------------------------ TANK (Boulderback)
def tank(dx=0, dy=0, sy=1.0, hx=0, hy=0, tilt=0, spikes=0, glow=False, dust=0, eye=1):
    c = Cv(); piv = (58, 62)
    def T(p):
        q = (p[0]+dx, p[1]+dy)
        return rot(q, piv, tilt) if tilt else q
    for lx in (50, 42):                                   # planted rear legs
        c.rect(lx+dx*0.6, 52, lx+5+dx*0.6, 62, 'AD'); c.rect(lx+dx*0.6, 52, lx+5+dx*0.6, 54, 'A')
    for lx in (24, 32):                                   # front legs
        top = [T((lx, 52)), T((lx+6, 52))]
        bot = [T((lx+6, 62)), T((lx, 62))] if tilt else [(lx+6+dx, 62), (lx+dx, 62)]
        c.poly(top+bot, 'AD'); c.line(top[0], top[1], 'A', 2)
    cx, rx, base, ry = 40, 19, 56, 22*sy
    arc = [T((cx+rx*math.cos(math.radians(a)), base-ry*math.sin(math.radians(a)))) for a in range(0, 181, 8)]
    c.poly(arc+[T((cx-rx, 58)), T((cx+rx, 58))], 'M')
    c.poly([T((cx-rx, 50)), T((cx+rx, 50)), T((cx+rx, 58)), T((cx-rx, 58))], 'MD')   # dark lower band
    c.poly(arc[:], 'M') if False else None
    for a in (30, 65, 115, 150):                          # plate seams
        r = math.radians(a)
        c.line(T((cx+7*math.cos(r), base-8*sy*math.sin(r))), T((cx+rx*math.cos(r), base-ry*math.sin(r))), 'MD', 2)
    for a in (48, 90, 132):                               # studs (+ spikes)
        r = math.radians(a); sx, sy_ = T((cx+rx*0.8*math.cos(r), base-ry*0.8*math.sin(r)))
        if spikes:
            c.poly([(sx-2, sy_), (sx+2, sy_), (sx, sy_-spikes)], 'L' if glow else 'A')
        c.ell(sx, sy_, 3, 2, 'A'); c.px(sx-1, sy_-1, 'L')
    hc = T((cx-rx-5+hx, 50+hy))
    c.ell(hc[0], hc[1]+3, 7, 4, 'AD'); c.ell(hc[0], hc[1], 8, 7, 'A')
    c.line((hc[0]-8, hc[1]+4), (hc[0]-3, hc[1]+4), 'MD', 1)
    c.rect(hc[0]-5, hc[1]-3, hc[0]-4, hc[1]-3+eye, 'E'); c.rect(hc[0]-4, hc[1]-3, hc[0]-3, hc[1]-3+eye, 'E'); c.px(hc[0]-5, hc[1]-3, 'L')
    c.line((hc[0]-7, hc[1]-5), (hc[0]-1, hc[1]-3), 'AD', 1)
    for d in range(1, dust+1):
        c.ell(20-4*d, 61-d, 3, 2, 'L'); c.ell(46+5*d, 61-(d//2), 3, 2, 'L')
    return c.done()

def tank_frames():
    idle = [tank(), tank(dy=-1, sy=1.03, hy=-1), tank(dy=-1, sy=1.03), tank(hy=1)]
    strike = [tank(dx=2, hx=2, sy=.95), tank(dx=4, hx=4, sy=.92), tank(dx=-3, hx=6), tank(dx=-6, hx=6, eye=2),
              tank(dx=-6, hx=6, eye=2, dust=1), tank(dx=-5, hx=5), tank(dx=-2, hx=2), tank()]
    heavy = [tank(dy=1, sy=.93), tank(tilt=8, hy=-1), tank(tilt=16, hy=-2), tank(tilt=22, hy=-3, glow=True, eye=2),
             tank(dy=2, sy=.86, dust=1, eye=2), tank(dy=1, sy=.94, dust=2), tank(sy=.98, dust=3), tank()]
    barr = [tank(sy=.95), tank(dx=-1, spikes=3), tank(dx=1, spikes=6), tank(spikes=9, glow=True, eye=2),
            tank(dx=-1, spikes=7), tank(spikes=9, glow=True, eye=2), tank(spikes=3), tank()]
    return idle, strike, heavy, barr

# ------------------------------------------------------------------ STRIKER (Razormantis)
def arm(c, top, ang, far=False):
    sh = (top[0]-1, top[1]+7)
    a1, a2, a3 = [math.radians(a) for a in ang]
    el = (sh[0]+11*math.cos(a1), sh[1]+11*math.sin(a1))
    wr = (el[0]+12*math.cos(a2), el[1]+12*math.sin(a2))
    tip = (wr[0]+10*math.cos(a3), wr[1]+10*math.sin(a3))
    k = 'AD' if far else 'A'
    c.line(sh, el, k, 3); c.line(el, wr, k, 3)
    nx, ny = -math.sin(a3), math.cos(a3)
    c.poly([(wr[0]+nx*2.5, wr[1]+ny*2.5), tip, (wr[0]-nx*2.5, wr[1]-ny*2.5)], 'MD' if far else 'L')
    c.line(wr, tip, 'O' if far else 'MD', 1)

def striker(lean=0, crouch=0, aN=(150, 250, 255), aF=(160, 240, 245), hd=0):
    c = Cv()
    hip = (42, 46+crouch*0.5); top = (36+lean, 27+crouch)
    for kx, fx in ((52, 54), (34, 28)):
        ky = 52+crouch*0.3
        c.line(hip, (kx, ky), 'AD', 3); c.line((kx, ky), (fx, 62), 'AD', 3); c.rect(fx-2, 61, fx+2, 62, 'AD')
    arm(c, top, aF, far=True)
    c.ell(51+lean*0.3, 44+crouch*0.5, 10, 6, 'M'); c.ell(52+lean*0.3, 46+crouch*0.5, 9, 3, 'MD')
    c.poly([(59, 42+crouch*0.5), (63, 40+crouch*0.5), (60, 47+crouch*0.5)], 'MD')
    c.poly([(hip[0]-5, hip[1]), (hip[0]+5, hip[1]), (top[0]+4, top[1]+4), (top[0]-4, top[1]+4)], 'M')
    c.line((hip[0], hip[1]-1), (top[0]+1, top[1]+6), 'MD', 2)
    c.line((hip[0]-3, hip[1]-2), (top[0]-2, top[1]+6), 'A', 1)
    hx, hy = top[0]-7, top[1]-3+hd
    c.poly([(hx-9, hy+3), (hx, hy-6), (hx+6, hy+3), (hx, hy+7)], 'A'); c.poly([(hx-9, hy+3), (hx, hy+7), (hx+6, hy+3)], 'AD')
    c.rect(hx-5, hy, hx-3, hy+2, 'E'); c.px(hx-5, hy, 'L')
    c.line((hx, hy-6), (hx+4, hy-13), 'AD'); c.line((hx+2, hy-6), (hx+10, hy-11), 'AD')
    arm(c, top, aN)
    return c.done()

def striker_frames():
    r = (150, 250, 255)
    idle = [striker(aN=(150, 250, 255)), striker(crouch=.5, aN=(150, 246, 252), hd=1), striker(aN=(150, 250, 255)), striker(crouch=.5, aN=(150, 254, 258), hd=-1)]
    slash = [striker(2, 1, (200, 280, 290)), striker(4, 2, (230, 300, 305), (220, 280, 285)), striker(0, 0, (190, 200, 150)),
             striker(-3, 0, (165, 110, 95)), striker(-3, 0, (150, 95, 92)), striker(-1, 0, (155, 160, 170)), striker()]
    heavy = [striker(1, 1, (200, 260, 270), (200, 260, 270)), striker(3, 2, (235, 300, 305), (225, 290, 295)),
             striker(5, 0, (240, 310, 320), (230, 300, 310)), striker(5, 0, (242, 312, 322), (232, 302, 312)),
             striker(-2, 0, (190, 170, 120), (185, 160, 115)), striker(-4, 0, (165, 105, 95), (165, 100, 90)),
             striker(-4, 0, (160, 100, 92), (160, 98, 90)), striker(-1)]
    pierce = [striker(4, 3, (20, 185, 180), (10, 190, 185)), striker(6, 3, (20, 185, 180), (10, 190, 185)),
              striker(-4, 1, (175, 180, 180), (170, 178, 180)), striker(-6, 1, (178, 180, 180), (172, 178, 180)),
              striker(-5, 1, (178, 180, 180), (172, 178, 180)), striker(-2, 0, (160, 215, 220)), striker()]
    return idle, slash, heavy, pierce

# ------------------------------------------------------------------ RESISTANT (Prismling)
def resist(spin=0, bob=0, eye=2, gather=0, rune=0, hide=(), flash=False):
    c = Cv(); cx, cy = 32, 30+bob
    c.ell(32, 60, 11, 2.5, 'MD')
    shards = []
    for i in range(3):
        th = math.radians(spin+i*120)
        ox, oy, dep = cx+21*math.cos(th), cy+7*math.sin(th), math.sin(th)
        tx, ty = cx-22, cy+(i-1)*7
        shards.append((ox+(tx-ox)*gather, oy+(ty-oy)*gather, dep, i))
    def shard(s):
        x, y, dep, i = s
        if i in hide: return
        k = 0.7+0.3*(dep+1)/2
        c.poly([(x, y-7*k), (x+3.5*k, y), (x, y+7*k), (x-3.5*k, y)], 'A' if dep > 0 else 'AD')
        c.line((x-1, y-4*k), (x-1, y+2*k), 'L')
    for s in shards:
        if s[2] <= 0: shard(s)
    if flash: c.ell(cx, cy, 15, 22, 'L')
    c.poly([(cx, cy-19), (cx+11, cy), (cx, cy+19), (cx-11, cy)], 'MD')
    c.poly([(cx, cy-19), (cx-11, cy), (cx, cy+19)], 'M')
    c.line((cx-1, cy-16), (cx-8, cy-2), 'L'); c.line((cx, cy-19), (cx, cy+19), 'AD')
    c.ell(cx, cy, 4, eye, 'E'); c.px(cx-2, cy-1, 'L')
    if rune:
        rx_, ry_ = cx-21, cy
        c.ell(rx_, ry_, rune, rune, 'AD'); c.ell(rx_, ry_, max(1, rune-2), max(1, rune-2), 'E')
        for k in range(3):
            a = math.radians(spin*2+k*120); c.line((rx_, ry_), (rx_+rune*.9*math.cos(a), ry_+rune*.9*math.sin(a)), 'L')
    for s in shards:
        if s[2] > 0: shard(s)
    return c.done()

def resist_frames():
    idle = [resist(spin=s, bob=b) for s, b in ((0, 0), (30, -1), (60, -2), (90, -1))]
    bolt = [resist(spin=20*i, gather=g, eye=e, flash=(i in (3, 4)))
            for i, (g, e) in enumerate(((0, 2), (.3, 3), (.6, 3), (1, 4), (1, 5), (.5, 3), (0, 2)))]
    hexa = [resist(spin=50*i, rune=r, eye=e, bob=-(i % 2))
            for i, (r, e) in enumerate(((0, 2), (0, 3), (3, 4), (6, 5), (9, 5), (9, 5), (6, 4), (0, 2)))]
    bar = []
    for i, g in enumerate((0, .4, .8, 1, 1, 1, .5, 0)):
        h = set()
        if i in (3, 4, 5): h.add(0)
        if i in (5, 6): h.add(1)
        bar.append(resist(spin=15*i, gather=g, hide=h, eye=3 if i in (3, 5) else 2))
    return idle, bolt, hexa, bar

# ------------------------------------------------------------------ LEECH (Bloodmaw)
def leech(lean=0, drop=0, sway=0, mouth=0, pulse=0, prob=0, mist=0):
    c = Cv(); B = (50, 60); Cc = (56+sway, 40); Hd = (32+lean, 25+drop); N = 10
    c.ell(B[0], 61, 8, 2.5, 'AD')
    for i in range(N+1):
        t = i/N
        x = (1-t)**2*B[0]+2*(1-t)*t*Cc[0]+t*t*Hd[0]; y = (1-t)**2*B[1]+2*(1-t)*t*Cc[1]+t*t*Hd[1]
        r = 4.5+3.5*t**1.5+pulse*math.sin(math.pi*t)
        c.ell(x, y, r, r, 'MD'); c.ell(x-1, y-1, r-1.5, r-1.5, 'M')
        if i % 2: c.ell(x+r*.35, y+r*.35, 1.5, 1.5, 'A')
        else: c.px(x-r*.4, y-r*.5, 'L')
    mx, my = Hd[0]-7, Hd[1]+1
    if prob: c.line((mx-1, my), (mx-1-prob, my), 'L', 2); c.px(mx-2-prob, my, 'A'); c.px(mx-2-prob, my+1, 'A')
    c.ell(mx, my, 4+mouth*.5, 6+mouth, 'A'); c.ell(mx-.5, my, 2+mouth*.5, 4+mouth, 'E')
    for a in range(0, 360, 60):
        r = math.radians(a); c.px(mx-.5+(3+mouth*.5)*math.cos(r), my+(5+mouth)*math.sin(r), 'L')
    c.rect(Hd[0]-1, Hd[1]-6, Hd[0], Hd[1]-5, 'E'); c.rect(Hd[0]+3, Hd[1]-7, Hd[0]+4, Hd[1]-6, 'E'); c.px(Hd[0]-1, Hd[1]-6, 'L')
    for k in range(mist):
        c.ell(mx-8-k*5, my-2+(k % 2)*5, 3, 3, 'L' if k % 2 else 'A')
    return c.done()

def leech_frames():
    idle = [leech(sway=s, drop=d) for s, d in ((0, 0), (2, 1), (0, 2), (-2, 1))]
    bite = [leech(5, 3), leech(9, 5, 3), leech(-6, 0, mouth=2), leech(-10, 1, mouth=4), leech(-10, 1, mouth=0),
            leech(-6, 0), leech(-2, 0), leech()]
    hexa = [leech(pulse=0), leech(pulse=1, mouth=1), leech(pulse=1.5, mouth=2, drop=1), leech(pulse=2, mouth=3, mist=1),
            leech(pulse=2, mouth=3, mist=2), leech(pulse=1.5, mouth=3, mist=3), leech(pulse=1, mouth=2), leech()]
    pierce = [leech(6, 3), leech(9, 5, 3, mouth=1), leech(9, 5, 3, mouth=2, prob=3), leech(5, 3, mouth=2, prob=8),
              leech(2, 1, mouth=1, prob=8), leech(0, 0, mouth=1, prob=4), leech(0, 0), leech()]
    return idle, bite, hexa, pierce

# ------------------------------------------------------------------ PROJECTILES / FX (32x32, 5 frames)
def crescent(c, cx, cy, rx, ry, thick, k, a0=105, a1=255):
    out = [(cx+rx*math.cos(math.radians(a)), cy+ry*math.sin(math.radians(a))) for a in range(a0, a1+1, 10)]
    inn = [(cx+thick+(rx-1)*math.cos(math.radians(a)), cy+(ry-2)*math.sin(math.radians(a))) for a in range(a1, a0-1, -10)]
    c.poly(out+inn, k)

def fx_shock(i):
    c = Cv(32, 32); h = [6, 9, 12, 10, 7][i]
    c.poly([(2, 30), (5, 30-h), (10, 28-h*.5), (14, 30-h*1.2), (20, 30-h*.7), (26, 30-h*.4), (30, 30)], 'M')
    c.rect(2, 27, 30, 30, 'MD')
    for k in range(3): c.px(5+k*9, 29-h*(1.0 if k == 1 else .6), 'L')
    for k in range(3): c.ell(8+k*8+i, 13+((i+k) % 3)*2, 2, 2, 'A')
    return c.done()
def fx_shard(i):
    c = Cv(32, 32); hh = [4, 5, 4, 3, 4][i]
    c.poly([(1, 16), (10, 16-hh), (27, 14), (31, 16), (27, 18), (10, 16+hh)], 'A'); c.poly([(1, 16), (10, 16+hh), (27, 18), (31, 16)], 'AD')
    c.line((5, 16), (24, 15), 'L')
    for k in range(3): c.px(29-k*2, 8+(i*3+k*4) % 14, 'L')
    return c.done()
def fx_slash(i):
    c = Cv(32, 32); s = [10, 12, 13, 12, 11][i]
    crescent(c, 20, 16, s, 14, 8, 'MD'); crescent(c, 20, 16, s-2, 12, 6, 'L')
    for k in range(3): c.line((26+k, 6+k*10), (31, 6+k*10), 'A')
    return c.done()
def fx_cleave(i):
    c = Cv(32, 32); s = [11, 13, 14, 13, 12][i]
    crescent(c, 24, 16, s, 15, 8, 'MD'); crescent(c, 24, 16, s-2, 13, 6, 'M'); crescent(c, 17, 16, s-3, 11, 6, 'L')
    for k in range(4): c.px(28-k*3, 3+(i+k*5) % 26, 'L')
    return c.done()
def fx_needle(i):
    c = Cv(32, 32)
    c.poly([(0, 16), (8, 14), (31, 15), (31, 17), (8, 18)], 'L'); c.line((8, 16), (30, 16), 'A'); c.px(0, 16, 'MD'); c.px(1, 16, 'MD')
    for k in range(4): c.px(30-((i*6+k*7) % 24), 12 if k % 2 else 20, 'M')
    return c.done()
def fx_bolt(i):
    c = Cv(32, 32); w = [7, 4, 1, 4, 7][i]
    c.poly([(2, 16), (20, 16-w), (31, 16), (20, 16+w)], 'MD'); c.poly([(2, 16), (20, 16-w), (31, 16)], 'M')
    c.line((6, 16), (24, 16-w+1), 'L'); c.px(2, 16, 'L')
    return c.done()
def fx_rune(i):
    c = Cv(32, 32)
    c.ell(16, 16, 11, 11, 'AD'); c.ell(16, 16, 9, 9, 'A'); c.ell(16, 16, 7, 7, 'AD')
    for k in range(3):
        a = math.radians(i*24+k*120); c.line((16, 16), (16+6*math.cos(a), 16+6*math.sin(a)), 'L')
        c.px(16+9*math.cos(a+1), 16+9*math.sin(a+1), 'L')
    c.ell(16, 16, 2, 2, 'E')
    return c.done()
def fx_crystal(i):
    c = Cv(32, 32); a = i*18
    pts = [rot((16+x, 16+y), (16, 16), a-20) for x, y in ((-9, 0), (0, -4), (9, 0), (0, 4))]
    c.poly(pts, 'A'); c.poly([pts[0], pts[3], pts[2]], 'AD'); c.line(pts[0], pts[1], 'L')
    return c.done()
def fx_mist(i):
    c = Cv(32, 32)
    c.ell(16, 16, 8, 8, 'MD')
    for k in range(5):
        a = math.radians(i*72/1+k*72); c.ell(16+9*math.cos(a), 16+9*math.sin(a), 3, 3, ('M', 'A', 'L', 'A', 'M')[k])
    c.ell(16, 16, 4, 4, 'E'); c.px(14, 14, 'L')
    return c.done()
def fx_fang(i):
    c = Cv(32, 32)
    c.poly([(2, 16), (10, 12), (22, 12), (30, 16), (22, 17), (10, 17)], 'L'); c.poly([(2, 16), (10, 17), (22, 17), (30, 16)], 'A')
    c.px(1, 16, 'MD'); c.px(28-((i*3) % 10), 21+(i % 3), 'M'); c.px(18-((i*2) % 8), 23, 'M')
    return c.done()

FX = {
 'tank': [('shock', fx_shock), ('shard', fx_shard)],
 'striker': [('slash', fx_slash), ('cleave', fx_cleave), ('needle', fx_needle)],
 'resistant': [('bolt', fx_bolt), ('rune', fx_rune), ('crystal', fx_crystal)],
 'leech': [('mist', fx_mist), ('fang', fx_fang)],
}
FRAMES = {'tank': tank_frames, 'striker': striker_frames, 'resistant': resist_frames, 'leech': leech_frames}

def sheet(rows, cols, fw):
    im = Image.new('RGBA', (cols*fw, len(rows)*fw), (0, 0, 0, 0))
    for r, fr in enumerate(rows):
        for i, f in enumerate(fr): im.paste(f, (i*fw, r*fw))
    return im

def main(out='public/assets/sprites/enemies/sprites', prev='public/assets/sprites/enemies'):
    os.makedirs(out, exist_ok=True)
    for v, fn in FRAMES.items():
        base = sheet(fn(), 8, 64)
        fxs = sheet([[f(i) for i in range(5)] for _, f in FX[v]], 5, 32)
        for el in ELEM:
            recolor(base, el).save(os.path.join(out, f'{v}_{el}.png'))
            recolor(fxs, el).save(os.path.join(out, f'{v}Fx_{el}.png'))
    print('done')
if __name__ == '__main__':
    main(*sys.argv[1:])
