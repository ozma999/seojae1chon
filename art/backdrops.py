# 뚫린 방(수족관·숲·설원·섬)의 바깥 풍경. 방 크기 그대로(화면 좌표) 32색으로 그린다.
#  hz = 지평선(소실점 조금 아래), gy = 방 바닥이 시작되는 줄(뒷벽 아래). gy 아래는 땅 색을 이어 붙인다.
#  가까운 것일수록 크고 테두리(O)를 두르고, 먼 것은 테두리 없이 흐린 색 — 방 그림의 도트 규칙과 같다.
import math, random
from PIL import Image, ImageDraw
from lib import K


class Pad:
    def __init__(s, W, H, seed):
        s.W, s.H = W, H
        s.im = Image.new('RGB', (W, H), K['sky']); s.d = ImageDraw.Draw(s.im); s.px = s.im.load()
        s.r = random.Random(seed)

    def P(s, x, y, c):
        if 0 <= x < s.W and 0 <= y < s.H: s.px[x, y] = K[c]

    def R(s, x0, y0, x1, y1, c):
        if x1 > x0 and y1 > y0: s.d.rectangle([x0, y0, x1 - 1, y1 - 1], fill=K[c])

    def bands(s, y0, y1, keys):
        """세로 그라데이션을 몇 개의 띠로 — 띠 경계 두 줄은 체크무늬로 섞는다"""
        n = len(keys)
        for y in range(y0, y1):
            i = min(n - 1, int((y - y0) * n / max(1, y1 - y0)))
            s.R(0, y, s.W, y + 1, keys[i])
            if i > 0:
                b = y0 + math.ceil(i * (y1 - y0) / n)
                if y - b in (0, 1):
                    for x in range((y + (y - b)) % 2, s.W, 2 if y == b else 4): s.P(x, y, keys[i - 1])

    def blob(s, cx, cy, r, c, ol=False):
        if ol: s.d.ellipse([cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1], fill=K['O'])
        s.d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=K[c])

    def poly(s, pts, c, ol=False):
        s.d.polygon(pts, fill=K[c], outline=K['O'] if ol else None)

    def ridge(s, y_of, c, y_bot):
        """x마다 높이가 다른 능선을 아래(y_bot)까지 채운다"""
        for x in range(s.W):
            y = int(y_of(x))
            if y < y_bot: s.R(x, y, x + 1, y_bot, c)

    def noise(s, x, f, seed):  # 부드러운 1D 노이즈(사인 합)
        return sum(math.sin(x * f * m + seed * (m + 1.7)) / m for m in (1, 2.3, 4.1))

    def ground_below(s, gy, c):  # 바닥 아래(옆벽 아래 삼각형)는 땅 색 한 가지로
        s.R(0, gy, s.W, s.H, c)


# ---------------------------------------------------------------- 수족관
def aqua(W, H, hz, gy, seed=11):
    p = Pad(W, H, seed); k = gy / 186; r = p.r
    p.bands(0, gy, ['sea', 'sea', 'seaD', 'blue', 'navy'])
    # 위에서 비스듬히 내려오는 빛줄기(한 단계 밝게, 체크무늬)
    up = {K['navy']: 'blue', K['blue']: 'seaD', K['seaD']: 'sea', K['sea']: 'teal'}
    for i in range(5):
        x0 = r.randint(-W // 4, W); w = int(r.randint(10, 22) * k)
        for y in range(0, int(gy * .8)):
            xs = x0 + int(y * .35)
            for x in range(xs, xs + w):
                if 0 <= x < W and (x + y) % 2 == 0 and (y < gy * .55 or (x * 7 + y) % 3 == 0):
                    c = up.get(p.px[x, y]);
                    if c: p.P(x, y, c)
    # 먼 암초(테두리 없이 어둡게)
    p.ridge(lambda x: gy - (16 + 9 * p.noise(x, .03, 1)) * k, 'navyD', gy)
    # 바닷말 숲(살랑이는 줄기)
    for i in range(int(W / 26)):
        x0 = r.randint(0, W); hgt = r.randint(int(gy * .3), int(gy * .62)); ph = r.random() * 6
        col = r.choice(['greenD', 'greenD', 'teal'])
        for y in range(gy, gy - hgt, -1):
            t = (gy - y) / hgt; x = x0 + int(math.sin(y * .07 + ph) * 3 * k * t)
            p.R(x, y, x + max(2, int(2 * k)), y + 1, col)
            if (y + i) % int(9 * k + 1) == 0: p.R(x - int(4 * k), y, x, y + max(2, int(2 * k)), col)
            if (y + i + 4) % int(11 * k + 1) == 0: p.R(x + 2, y, x + int(5 * k) + 2, y + max(2, int(2 * k)), col)
    # 만타가오리(멀리, 실루엣)
    mx, my, mw = int(W * r.uniform(.55, .8)), int(gy * .3), int(46 * k)
    p.poly([(mx - mw, my + 4 * k), (mx, my - 6 * k), (mx + mw, my + 4 * k), (mx + 8 * k, my + 8 * k), (mx, my + 20 * k), (mx - 8 * k, my + 8 * k)], 'navyD')
    p.R(mx - 1, int(my + 20 * k), mx + 1, int(my + 34 * k), 'navyD')
    # 거북이
    tx, ty = int(W * r.uniform(.12, .3)), int(gy * .42); tr = int(9 * k)
    for dx, dy in ((-tr, -tr // 2), (tr, -tr // 2), (-tr + 2, tr // 2 + 2), (tr - 2, tr // 2 + 2)): p.blob(tx + dx, ty + dy, max(2, tr // 3), 'green', True)
    p.blob(tx + tr + tr // 2, ty - 1, max(2, tr // 3), 'green', True)
    p.d.ellipse([tx - tr, ty - tr * .75, tx + tr, ty + tr * .75], fill=K['O'])
    p.d.ellipse([tx - tr + 1, ty - tr * .75 + 1, tx + tr - 1, ty + tr * .75 - 1], fill=K['greenD'])
    for dx in (-tr // 2, tr // 3): p.blob(tx + dx, ty - 1, max(1, tr // 4), 'green')
    # 물고기 떼
    for sch in range(int(3 + W / 200)):
        cx, cy = r.randint(0, W), r.randint(int(gy * .15), int(gy * .7))
        col = r.choice(['yellow', 'orange', 'white', 'skyL', 'pink'])
        for f in range(r.randint(5, 11)):
            fx, fy = cx + r.randint(-24, 24) * k, cy + r.randint(-10, 10) * k
            fx, fy = int(fx), int(fy); L = max(3, int(4 * k))
            p.R(fx, fy, fx + L, fy + 2, col); p.P(fx + L, fy, col); p.P(fx + L, fy + 1, col)
            p.P(fx - 1, fy - 1, col); p.P(fx - 1, fy + 2, col); p.P(fx + L - 1, fy, 'O')
    # 큰 물고기 몇 마리(흰 띠 무늬)
    for i in range(int(2 + W / 300)):
        fx, fy = r.randint(20, W - 20), r.randint(int(gy * .4), int(gy * .78)); L = int(12 * k); h = max(4, int(5 * k))
        p.d.ellipse([fx - 1, fy - 1, fx + L + 1, fy + h + 1], fill=K['O']); p.d.ellipse([fx, fy, fx + L, fy + h], fill=K['orange'])
        p.poly([(fx + L, fy + h // 2), (fx + L + h, fy - 1), (fx + L + h, fy + h + 1)], 'orange', True)
        for sx in (fx + L // 3, fx + 2 * L // 3): p.R(sx, fy + 1, sx + max(1, int(k)), fy + h, 'white')
        p.P(fx + 2, fy + h // 2 - 1, 'O')
    # 산호와 모래
    sand = int(7 * k)
    for i in range(int(W / 14)):
        x0 = r.randint(0, W); c = r.choice(['pink', 'orange', 'purple', 'red', 'yellow', 'pink'])
        kind = r.random(); base = gy - sand + 2
        if kind < .45:   # 가지 산호
            def br(x, y, ang, ln, d):
                if d == 0 or ln < 2: return
                x2, y2 = x + math.cos(ang) * ln, y - math.sin(ang) * ln
                p.d.line([(x, y), (x2, y2)], fill=K[c], width=max(1, int(2 * k)))
                br(x2, y2, ang + .5, ln * .7, d - 1); br(x2, y2, ang - .5, ln * .7, d - 1)
            br(x0, base, math.pi / 2, 7 * k, 4)
        elif kind < .75: # 둥근 뇌산호
            rr = int(r.randint(4, 8) * k); p.d.chord([x0 - rr - 1, base - rr - 1, x0 + rr + 1, base + rr + 1], 180, 360, fill=K['O'])
            p.d.chord([x0 - rr, base - rr, x0 + rr, base + rr], 180, 360, fill=K[c])
            for j in range(-rr + 2, rr - 1, 3): p.P(x0 + j, base - rr // 2, 'O')
        else:            # 부채 산호
            rr = int(r.randint(8, 14) * k)
            for a in range(20, 161, 14):
                t = math.radians(a); p.d.line([(x0, base), (x0 + math.cos(t) * rr, base - math.sin(t) * rr)], fill=K[c])
    p.bands(gy - sand, gy, ['floorL', 'floorL', 'cream'])
    for x in range(0, W, 3):
        if r.random() < .3: p.P(x, gy - sand + r.randint(1, sand - 1), 'yellowD')
    # 물방울
    for i in range(int(W / 18)):
        bx, by = r.randint(0, W), r.randint(4, gy - 20); rr = r.choice([1, 1, 2, 2, 3])
        if rr == 1: p.P(bx, by, 'skyL')
        else: p.d.ellipse([bx - rr, by - rr, bx + rr, by + rr], outline=K['skyL']); p.P(bx - rr // 2, by - rr // 2, 'white')
    p.ground_below(gy, 'cream'); return p.im


# ---------------------------------------------------------------- 공통: 하늘·구름·나무
def sky(p, hz, keys=('sky', 'sky', 'skyL')):
    p.bands(0, hz + 2, list(keys))
    k = p.W / 384
    for i in range(int(3 + p.W / 160)):
        cx, cy = p.r.randint(0, p.W), p.r.randint(4, max(6, int(hz * .6))); w = p.r.randint(14, 30) * max(.8, k)
        for j in range(4):
            p.blob(int(cx + (j - 1.5) * w / 3), int(cy - (4 if j in (1, 2) else 0) * max(1, k)), int(w / 4 + (3 if j in (1, 2) else 0)), 'white')
        p.R(int(cx - w * .7), cy + 1, int(cx + w * .7), cy + int(w / 4), 'white')
        p.R(int(cx - w * .6), cy + int(w / 4) - 1, int(cx + w * .6), cy + int(w / 4), 'skyL')


def broadleaf(p, x, yb, s, cols=('greenD', 'green', 'teal'), ol=True):
    """둥근 활엽수: 줄기 + 덩어리 잎 3겹(그늘·몸·빛)"""
    tw = max(2, int(s * .12)); th = int(s * .55)
    if ol: p.R(x - tw // 2 - 1, yb - th, x + tw - tw // 2 + 1, yb, 'O')
    p.R(x - tw // 2, yb - th, x + tw - tw // 2, yb, 'woodD')
    cy = yb - th - s * .25; R = s * .38
    pts = [(-.55, .15, .7), (.55, .15, .7), (0, -.35, .8), (-.3, -.1, .75), (.3, -.1, .75)]
    if ol:
        for dx, dy, rr in pts: p.blob(int(x + dx * R), int(cy + dy * R), int(rr * R), 'O', False) if False else p.d.ellipse([x + dx * R - rr * R - 1, cy + dy * R - rr * R - 1, x + dx * R + rr * R + 1, cy + dy * R + rr * R + 1], fill=K['O'])
    for dx, dy, rr in pts: p.d.ellipse([x + dx * R - rr * R, cy + dy * R - rr * R, x + dx * R + rr * R, cy + dy * R + rr * R], fill=K[cols[0]])
    for dx, dy, rr in pts: p.d.ellipse([x + dx * R - rr * R * .8 - R * .12, cy + dy * R - rr * R * .8 - R * .15, x + dx * R + rr * R * .7 - R * .12, cy + dy * R + rr * R * .6 - R * .15], fill=K[cols[1]])
    if len(cols) > 2:
        for dx, dy, rr in pts[2:]: p.d.ellipse([x + dx * R - rr * R * .4 - R * .25, cy + dy * R - rr * R * .5 - R * .3, x + dx * R + rr * R * .1 - R * .25, cy + dy * R - R * .3], fill=K[cols[2]])


def pine(p, x, yb, s, cols=('greenD', 'green'), snow=False, ol=True):
    """뾰족한 침엽수: 층층이 삼각형(눈이 얹히면 층마다 흰 턱)"""
    tw = max(2, int(s * .08)); p.R(x - tw // 2, yb - int(s * .18), x + tw - tw // 2 + 0, yb, 'woodD')
    tiers = 4; top = yb - s
    for i in range(tiers):
        t0 = top + (s * .82) * i / tiers; t1 = top + (s * .82) * (i + 1.4) / tiers; w = s * (.16 + .1 * i)
        pts = [(x, t0), (x + w, t1), (x - w, t1)]
        p.poly(pts, cols[0], ol)
        p.poly([(x, t0 + 1), (x - w * .15, t1 - 1), (x - w + 2, t1 - 1)], cols[1])
        if snow:
            p.poly([(x, t0), (x + w * .45, t0 + (t1 - t0) * .42), (x - w * .45, t0 + (t1 - t0) * .42)], 'white')
            p.R(int(x - w + 1), int(t1 - 2), int(x + w), int(t1), 'white')


def scatter_depth(p, hz, gy, n, draw, xs=None):
    """나무를 지평선(작게)~방 앞(크게)까지 깊이 순서로 세운다"""
    r = p.r; items = []
    for i in range(n):
        t = r.random() ** 1.6
        yb = int(hz + 3 + (gy - hz - 3) * t)
        x = r.randint(-10, p.W + 10) if xs is None else xs(r)
        items.append((yb, x, t))
    for yb, x, t in sorted(items): draw(x, yb, t)


# ---------------------------------------------------------------- 숲
def forest(W, H, hz, gy, seed=21):
    p = Pad(W, H, seed); k = gy / 186; r = p.r
    sky(p, hz)
    # 먼 숲 띠 두 겹(테두리 없이, 푸른 기)
    p.ridge(lambda x: hz - (14 + 7 * p.noise(x, .05, 2) + 3 * math.sin(x * .9)) * k, 'teal', hz + 2)
    p.ridge(lambda x: hz - (6 + 5 * p.noise(x, .08, 5) + 2 * abs(math.sin(x * .6))) * k, 'greenD', hz + 2)
    p.bands(hz, gy, ['green', 'green', 'greenD'])
    for y in range(hz, gy):                     # 풀결
        for x in range((y * 7) % 5, W, 5):
            if (x * 13 + y * 7) % 11 == 0: p.P(x, y, 'greenD' if y < (hz + gy) / 2 else 'green')
    for i in range(int(W / 5)):                 # 들꽃
        x, y = r.randint(0, W), r.randint(hz + 4, gy - 1)
        p.P(x, y, r.choice(['yellow', 'white', 'pink', 'white']))
    # 오솔길(가운데로 멀어지는 흙길)
    for y in range(hz + 4, gy):
        t = (y - hz) / (gy - hz); half = int(2 + 22 * k * t * t); cx = W // 2 + int(math.sin(t * 3) * 10 * k)
        p.R(cx - half, y, cx + half, y + 1, 'floorL' if (y % 3) else 'woodL')

    def tree(x, yb, t):
        s = (12 + 78 * t) * k
        if r.random() < .55: broadleaf(p, x, yb, s, ol=t > .25)
        else: pine(p, x, yb, s * 1.1, ol=t > .25)
        if t > .3 and r.random() < .5: p.R(x + int(s * .22), yb - 2, x + int(s * .22) + 1, yb, 'white'); p.R(x + int(s * .22) - 1, yb - 3, x + int(s * .22) + 2, yb - 2, 'red')   # 버섯
    scatter_depth(p, hz, gy, int(W / 9), tree, xs=lambda r: r.choice([r.randint(-10, int(W * .4)), r.randint(int(W * .6), W + 10)]) if r.random() < .7 else r.randint(0, W))
    p.ground_below(gy, 'greenD'); return p.im


# ---------------------------------------------------------------- 설원
def snow(W, H, hz, gy, seed=31):
    p = Pad(W, H, seed); k = gy / 186; r = p.r
    sky(p, hz, ('sky', 'sky', 'skyL'))
    # 먼 산맥(하늘빛) → 가까운 큰 봉우리(회색 몸 + 눈 덮인 꼭대기)
    p.ridge(lambda x: hz - (30 + 14 * p.noise(x, .02, 3)) * k, 'skyL', hz + 2)
    peaks = sorted([(r.randint(0, W), int(r.randint(40, 80) * k), int(r.randint(50, 110) * k)) for _ in range(int(2 + W / 220))])
    for px_, ph, pw in peaks:
        top = hz - ph
        p.poly([(px_, top), (px_ + pw, hz + 2), (px_ - pw, hz + 2)], 'grey')
        p.poly([(px_, top), (px_ + pw, hz + 2), (px_ + pw * .15, hz + 2)], 'greyD')
        cap = .38
        p.poly([(px_, top), (px_ + pw * cap, top + ph * cap), (px_ + pw * .1, top + ph * cap * .8), (px_ - pw * .12, top + ph * cap * 1.05), (px_ - pw * cap, top + ph * cap)], 'white')
    # 눈밭(굽이치는 언덕 그늘)
    p.bands(hz, gy, ['white'])
    for j in range(3):
        base = hz + (gy - hz) * (j + 1) / 4
        for x in range(W):
            y = int(base + 5 * k * math.sin(x * .02 + j * 2) + 3 * k * math.sin(x * .05 + j))
            p.R(x, y, x + 1, y + max(1, int(2 * k)), 'skyL')
            if x % 2 == 0: p.P(x, y + max(1, int(2 * k)), 'skyL')
    # 얼어붙은 호수
    lx, ly = int(W * r.uniform(.3, .6)), int(hz + (gy - hz) * .3); lw, lh = int(60 * k), int(7 * k)
    p.d.ellipse([lx - lw, ly - lh, lx + lw, ly + lh], fill=K['sky']); p.d.ellipse([lx - lw + 4, ly - lh + 2, lx + lw - 4, ly], fill=K['skyL'])

    def tree(x, yb, t):
        s = (14 + 110 * t) * k; pine(p, x, yb, s, snow=True, ol=t > .25)
    scatter_depth(p, hz, gy, int(W / 11), tree, xs=lambda r: r.choice([r.randint(-10, int(W * .38)), r.randint(int(W * .62), W + 10)]) if r.random() < .75 else r.randint(0, W))
    # 내리는 눈(하늘·나무 위로만 보인다)
    for i in range(int(W * gy / 220)):
        x, y = r.randint(0, W - 1), r.randint(0, gy - 1)
        if p.px[x, y] != K['white']: p.P(x, y, 'white')
    p.ground_below(gy, 'white'); return p.im


# ---------------------------------------------------------------- 바다 위 섬
def palm(p, x, yb, s, lean):
    """휘어진 야자수: 마디 진 줄기 + 늘어진 잎 6장 + 코코넛"""
    segs = 10; pts = []
    for i in range(segs + 1):
        t = i / segs; pts.append((x + lean * s * .4 * t * t, yb - s * t))
    w = max(2, int(s * .07))
    for i in range(segs):
        (x0, y0), (x1, y1) = pts[i], pts[i + 1]
        p.d.line([(x0, y0), (x1, y1)], fill=K['O'], width=w + 2)
    for i in range(segs):
        (x0, y0), (x1, y1) = pts[i], pts[i + 1]
        p.d.line([(x0, y0), (x1, y1)], fill=K['woodL' if i % 2 else 'wood'], width=w)
    tx, ty = pts[-1]; L = s * .42
    for d in (-1, -.72, -.38, .38, .72, 1, -.1, .15):
        up = .26 - .12 * abs(d); mid = (tx + d * L * .5, ty - L * up); end = (tx + d * L, ty + L * (.12 + .22 * abs(d)))
        for c, wd in (('O', max(2, int(s * .045)) + 2), ('greenD', max(2, int(s * .045)))):
            p.d.line([(tx, ty), mid, end], fill=K[c], width=wd, joint='curve')
        for j in range(3, 9):                 # 잎맥에서 늘어진 작은 잎
            u = j / 9; qx = (1 - u) ** 2 * tx + 2 * (1 - u) * u * mid[0] + u * u * end[0]; qy = (1 - u) ** 2 * ty + 2 * (1 - u) * u * mid[1] + u * u * end[1]
            p.d.line([(qx, qy), (qx + d * 2, qy + s * .06 * (1 - u * .4))], fill=K['green' if j % 2 else 'greenD'])
    for dx in (-2, 2, 0): p.blob(int(tx + dx * s * .015), int(ty + s * .03), max(1, int(s * .025)), 'woodD', True)


def island(W, H, hz, gy, seed=41):
    p = Pad(W, H, seed); k = gy / 186; r = p.r
    sky(p, hz)
    beach = gy - int(max(10, (gy - hz) * .28))
    p.bands(hz, beach, ['seaD', 'sea', 'sea', 'teal'])
    for y in range(hz + 2, beach, 3):            # 잔물결
        for x in range(r.randint(0, 12), W, r.randint(14, 28)):
            p.R(x, y, x + r.randint(2, 6) * max(1, int(k)), y + 1, 'skyL' if y > (hz + beach) / 2 else 'sea')
    # 먼 섬 두어 개 + 돛단배
    for i in range(2):
        cx, w = r.randint(int(W * .1), int(W * .9)), int(r.randint(30, 60) * k)
        p.d.chord([cx - w, hz - w * .3, cx + w, hz + w * .3], 180, 360, fill=K['teal'])
        p.d.chord([cx - w * .6, hz - w * .22, cx + w * .5, hz + w * .22], 180, 360, fill=K['greenD'])
    bx, by = int(W * r.uniform(.6, .85)), hz + int((beach - hz) * .35); bs = int(10 * k)
    p.poly([(bx - bs, by), (bx + bs, by), (bx + bs * .7, by + bs * .4), (bx - bs * .7, by + bs * .4)], 'red', True)
    p.poly([(bx, by - bs * 1.6), (bx, by - 1), (bx + bs * .9, by - 1)], 'white', True)
    p.poly([(bx - 1, by - bs * 1.3), (bx - 1, by - 1), (bx - bs * .7, by - 1)], 'white', True)
    # 파도가 닿는 모래사장
    p.bands(beach, gy, ['cream', 'floorL', 'floorL'])
    for x in range(W):
        y = beach + int(1.5 * k * math.sin(x * .09)); p.R(x, y - 1, x + 1, y + 1, 'white')
    for i in range(int(W / 12)):
        x, y = r.randint(0, W), r.randint(beach + 3, gy - 1); p.P(x, y, r.choice(['yellowD', 'woodL', 'white']))
    for i in range(int(W / 120) + 1):            # 불가사리·조개
        x, y = r.randint(10, W - 10), r.randint(beach + 4, gy - 3)
        c = r.choice(['orange', 'pink']); p.P(x, y, c); p.P(x - 1, y, c); p.P(x + 1, y, c); p.P(x, y - 1, c); p.P(x, y + 1, c)
    # 갈매기
    for i in range(int(2 + W / 200)):
        x, y = r.randint(0, W), r.randint(6, int(hz * .7)); w = max(2, int(3 * k))
        p.d.line([(x - w, y - w // 2), (x, y), (x + w, y - w // 2)], fill=K['O'])
    # 야자수(양옆 모래사장에 몰려 있다)
    n = int(2 + W / 130)
    for i in range(n):
        left = i % 2 == 0
        x = r.randint(0, int(W * .32)) if left else r.randint(int(W * .68), W)
        yb = r.randint(beach + 2, gy - 1); s = (40 + 70 * (yb - beach) / max(1, gy - beach)) * k
        palm(p, x, yb, s, -1 if not left else 1)
    p.ground_below(gy, 'floorL'); return p.im


PAINT = {'aqua': aqua, 'forest': forest, 'snow': snow, 'island': island}
