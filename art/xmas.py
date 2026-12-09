# 크리스마스 시즌: 자라는 트리 4단계 + 오너먼트·선물 상자 도트 맵
#  - 방 그림과 같은 규칙: 1px 먹색 외곽선, 잎 3톤(그늘·바탕·빛), 빛은 왼쪽 위
#  - 트리 단마다 따로 그려 외곽선을 두르고, 위 단이 아래 단 위로 겹친다(전나무 가지 느낌)
#  - 오너먼트는 그림에 굽지 않는다: 자리(orn)만 내보내고 앱이 받은 순서대로 단다
#  - 결과: public/art/xmas/tree{0..3}.<해시>.png + xmas.json
#  - 미리보기: out/xmas-preview.png (오너먼트를 다 단 모습, 8배)
# 사용: python3 xmas.py
import os, sys, json, math, hashlib, io
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
from plantpx import Spr, C, T_DEEP, T_GREEN, rgba, pot

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'art', 'xmas')

# 단계: 잎 높이·밑 폭·단 수·오너먼트 자리 수·전구 수
STAGES = [
    dict(h=20, w=21, tiers=2, orn=6, lights=5, pot=(9, 6, 'terra')),
    dict(h=30, w=31, tiers=3, orn=12, lights=9, pot=(11, 7, 'red')),
    dict(h=42, w=43, tiers=4, orn=22, lights=14, pot=(13, 8, 'red')),
    dict(h=54, w=55, tiers=5, orn=36, lights=20, pot=(15, 9, 'red')),
]

def tier_poly(cx, top, bot, half):
    """단 하나: 꼭짓점에서 내려오는 삼각형, 밑단은 톱니(가지 끝)"""
    pts = [(cx, top)]
    n = max(3, round(half / 3))
    for i in range(n + 1):                      # 오른쪽 → 왼쪽으로 밑단 톱니
        x = cx + half - 2 * half * i / n
        y = bot + (1 if i % 2 == 0 else -1)
        pts.append((x, y))
    return [pts[0]] + pts[1:]

def red_pot(s, cx, yb, w, h):
    """빨간 천으로 감싼 화분 + 금색 띠"""
    L = s.layer()
    L.poly([(cx - w / 2, yb - h), (cx + w / 2, yb - h), (cx + w / 2 - 1, yb), (cx - w / 2 + 1, yb)], 'red')
    L.shade(('redD', 'red', 'pink'), d=2)
    L.R(cx - w / 2, yb - h + 2, cx + w / 2, yb - h + 3, 'yellow')
    L.R(cx - w / 2 + w * .55, yb - h + 2, cx + w / 2, yb - h + 3, 'yellowD')
    s.put(L)

def make(i, st):
    h, w = st['h'], st['w']
    pw, ph, pstyle = st['pot']
    star = 7 if i == 3 else 0
    W, H = w + 4, h + ph + 4 + star
    s = Spr(W, H)
    cx = W // 2
    yb = H - 1                                   # 화분 바닥
    ft = yb - ph - 1                             # 잎이 끝나는 줄
    # 줄기
    s.R(cx - 1, ft - 3, cx + 2, ft + 1, 'woodD')
    # 단: 아래부터 그리고 위 단이 겹친다
    tiers = st['tiers']
    top0 = ft - h + star * 0
    foliage = s.layer()
    for k in range(tiers - 1, -1, -1):
        f0 = k / tiers
        t_top = top0 + (h * f0 * 0.82 if k else 0)
        t_bot = top0 + h * (k + 1) / tiers
        half = (w / 2) * (0.3 + 0.7 * (k + 1) / tiers)
        L = s.layer()
        L.poly(tier_poly(cx, t_top, t_bot, half), 'green')
        L.shade(T_DEEP, d=max(2, round(half * .35)))
        s.put(L)
        foliage.poly(tier_poly(cx, t_top, t_bot, half), 'green')
    # 화분
    if pstyle == 'terra':
        pot(s, cx, yb, pw, ph, style='terra')
    else:
        red_pot(s, cx, yb, pw, ph)
    # 금색 줄(큰 트리부터): 잎 위에만, 대각선 물결
    fa = foliage.im.split()[3].load()
    def inside(x, y, m=1):
        return all(0 <= x + dx < W and 0 <= y + dy < H and fa[x + dx, y + dy] for dx in range(-m, m + 1) for dy in range(-m, m + 1))
    if i >= 2:
        for band in range(1, tiers):
            yy = top0 + h * band / tiers - 3
            for x in range(W):
                y = round(yy - (x - cx) * 0.28 + math.sin(x * .7) * .8)
                if inside(x, y) and x % 2 == 0: s.Praw(x, y, 'yellow')
    # 꼭대기 별
    starxy = None
    if star:
        sx, sy = cx, top0 - 3
        pts = []
        for k in range(10):
            a = -math.pi / 2 + k * math.pi / 5; r = 3.6 if k % 2 == 0 else 1.6
            pts.append((sx + r * math.cos(a), sy + r * math.sin(a)))
        L = s.layer(); L.poly(pts, 'yellow'); L.shade(('yellowD', 'yellow', 'cream'), d=1); s.put(L)
        starxy = [sx, sy]
    # 오너먼트·전구 자리: 잎 안쪽(가장자리 2px 안), 서로 멀리 떨어지게 뽑는다(먼저 뽑힌 것부터 단다)
    cand = [(x, y) for y in range(H) for x in range(W) if inside(x, y, 2) and y < ft - 2]
    def spread(n, avoid=(), mind=0, mind_self=5.5):
        pick = []
        # 첫 자리: 가운데 줄 위쪽 3분의 1
        pool = [p for p in cand if all(math.dist(p, a) >= mind for a in avoid)]
        if not pool: return pick
        first = min(pool, key=lambda p: abs(p[0] - cx) + abs(p[1] - (top0 + h * .45)))
        pick.append(first)
        while len(pick) < n:
            best = max(pool, key=lambda p: min(math.dist(p, q) for q in pick) + (0.01 * ((p[0] * 7 + p[1] * 13) % 5)))
            if min(math.dist(best, q) for q in pick) < mind_self: break
            pick.append(best)
        return pick
    orn = spread(st['orn'])
    lights = spread(st['lights'], avoid=orn, mind=3.5, mind_self=3.5)
    return s.im, dict(w=W, h=H, ax=cx, ay=yb, foot=pw + 2, orn=[list(p) for p in orn], lights=[list(p) for p in lights], star=starxy)

# ---------- 오너먼트 도트 맵(글자 → PAL32 이름) ----------
PALK = {'O': 'O', 'r': 'red', 'R': 'redD', 'w': 'white', 'y': 'yellow', 'Y': 'yellowD', 'g': 'green', 'G': 'greenD', 'b': 'blue', 'n': 'navy',
        'p': 'pink', 'k': 'woodL', 'K': 'wood', 's': 'skyL', 'c': 'cream', 'v': 'purple'}
ORN = {
    'red':    ["..Y..", ".OOO.", "OwrrO", "OrrRO", ".OOO."],
    'gold':   ["..Y..", ".OOO.", "OwyyO", "OyyYO", ".OOO."],
    'gift':   ["..y..", ".OOO.", "OvyvO", "OyyyO", "OvyvO", ".OOO."],
    'book':   ["OOOO", "ObwO", "ObwO", "OnwO", "OOOO"],
    'berry':  [".gGg.", "OrrrO", "OrwrO", ".OrO.", "..O.."],
    'cane':   [".OOO.", "OrwrO", "OwOwO", "OrOO.", "OwO..", "OrO..", ".O..."],
    'bell':   ["..O..", ".OyO.", "OyyyO", "OyyYO", "OOOOO", "..O.."],
    'bow':    ["OO.OO", "OrOrO", ".OrO.", "OrOrO", "O...O"],
    'snow':   ["..s..", "s.w.s", ".www.", "s.w.s", "..s.."],
    'house':  ["..O..", ".OrO.", "OrrrO", "OcOcO", "OcccO", "OOOOO"],
    'cookie': ["..O..", ".OkO.", "OkwkO", ".OkO.", "Ok.kO", ".O.O."],
    'heart':  [".O.O.", "OrOrO", "OrrrO", ".OrO.", "..O.."],
    'bubble': [".OOOO.", "OwwwwO", "OwwwwO", ".OwOO.", ".OO..."],
    'letter': ["OOOOOO", "OcOOcO", "OcrccO", "OOOOOO"],
}
GIFT = [".O.O.", "OyOyO", "OOOOOOO", "ObbybbO", "ObbybbO", "OOOOOOO"]
GIFT = ["..O.O..", ".OyOyO.", "OOOOOOO", "ObbybbO", "ObbybbO", "OOOOOOO"]
GIFT_COLORS = [('b', 'n'), ('r', 'R'), ('g', 'G'), ('v', 'n'), ('c', 'k'), ('p', 'r')]
# 가장 큰 트리 밑 선물 자리(화분 바닥 기준 [dx, dy]) — 앞에서부터 하나씩 늘어난다
GIFT_AT = [[-15, 1], [13, 1], [-23, 3], [21, 3], [-8, 4], [6, 4]]

def stamp(im, rows, x, y, sub=None):
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch == '.': continue
            ch = (sub or {}).get(ch, ch)
            X, Y = x + i, y + j
            if 0 <= X < im.width and 0 <= Y < im.height: im.putpixel((X, Y), rgba(PALK[ch]))

def main():
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.endswith('.png'): os.remove(os.path.join(OUT, f))
    stages = []
    previews = []
    kinds = list(ORN)
    for i, st in enumerate(STAGES):
        im, meta = make(i, st)
        buf = io.BytesIO(); im.save(buf, 'PNG'); raw = buf.getvalue()
        fn = f'tree{i}.{hashlib.sha1(raw).hexdigest()[:8]}.png'
        open(os.path.join(OUT, fn), 'wb').write(raw)
        meta['img'] = f'xmas/{fn}'
        stages.append(meta)
        # 미리보기: 오너먼트를 모두 단 모습 + 전구 + (마지막 단계) 선물
        pv = Image.new('RGBA', (im.width + 60, im.height + 12), (232, 220, 196, 255))
        ox, oy = 30, 6
        pv.alpha_composite(im, (ox, oy))
        for k, (x, y) in enumerate(meta['orn']):
            rows = ORN[kinds[k % len(kinds)]]
            stamp(pv, rows, ox + x - len(rows[0]) // 2, oy + y - len(rows) // 2)
        for k, (x, y) in enumerate(meta['lights']):
            pv.putpixel((ox + x, oy + y), rgba(['yellow', 'red', 'skyL', 'pink'][k % 4]))
        if i == 3:
            for k, (dx, dy) in enumerate(GIFT_AT):
                a, b = GIFT_COLORS[k]
                stamp(pv, GIFT, ox + meta['ax'] + dx - 3, oy + meta['ay'] + dy - 5, {'b': a, 'n': b})
        previews.append(pv)
    json.dump(dict(stages=stages, orn=ORN, gift=GIFT, giftColors=GIFT_COLORS, giftAt=GIFT_AT,
                   pal={k: list(C[v]) for k, v in PALK.items()}), open(os.path.join(OUT, 'xmas.json'), 'w'), ensure_ascii=False)
    # 미리보기 시트(8배)
    Wt = sum(p.width for p in previews) + 10 * len(previews); Ht = max(p.height for p in previews)
    sheet = Image.new('RGBA', (Wt, Ht), (210, 194, 162, 255)); x = 0
    for p in previews: sheet.alpha_composite(p, (x, Ht - p.height)); x += p.width + 10
    os.makedirs(os.path.join(HERE, 'out'), exist_ok=True)
    sheet.resize((sheet.width * 6, sheet.height * 6), Image.NEAREST).save(os.path.join(HERE, 'out', 'xmas-preview.png'))
    # 오너먼트 낱개 시트
    os_ = Image.new('RGBA', (len(ORN) * 9 + 9 * 7, 10), (58, 110, 68, 255))
    for k, (name, rows) in enumerate(ORN.items()): stamp(os_, rows, 2 + k * 9, 2)
    for k, (a, b) in enumerate(GIFT_COLORS): stamp(os_, GIFT, 2 + len(ORN) * 9 + k * 9, 2, {'b': a, 'n': b})
    os_.resize((os_.width * 10, os_.height * 10), Image.NEAREST).save(os.path.join(HERE, 'out', 'xmas-ornaments.png'))
    print('ok', [s['img'] for s in stages], [len(s['orn']) for s in stages], [len(s['lights']) for s in stages])

if __name__ == '__main__':
    main()
