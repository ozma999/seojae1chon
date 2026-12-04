# 상징목 3종: 실루엣이 완전히 다르게 (돔 / 기둥 / 거꾸로 매달린 종)
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from plantpx import *
from plantcat import base, PI2

def banyan(W=440, H=430, seed=3):
    """숲의 지붕(v2): 가는 줄기가 위에서 여러 갈래로 우산처럼 퍼지고, 수관은 양옆이 두껍고 가운데는 얇은 M자.
    가운데(창·샹들리에·책장)가 막히지 않게 줄기는 가늘게, 잎은 높게."""
    s, cx = base(W, H); r = random.Random(seed); yb = H - 2
    B = s.layer(); B.ell(cx - 58, yb - 14, cx + 58, yb + 3, 'wallS'); B.ell(cx - 53, yb - 11, cx + 53, yb, 'woodD'); s.put(B)
    # 가는 줄기: 살짝 휘며 올라가고, 밑동만 조금 넓다
    T = s.layer(); top_y = H * .5
    for i in range(int(yb - 8), int(top_y), -1):
        t = (yb - 8 - i) / (yb - 8 - top_y); x = cx + math.sin(t * 2.2) * 6; w = 7 + max(0, (0.25 - t)) * 30
        T.R(x - w / 2, i, x + w / 2, i + 1, 'woodD'); T.R(x - w / 2 + 1, i, x - w / 2 + 3, i + 1, 'wood')
    for dx in (-16, 15): T.poly([(cx + dx * .2, yb - 26), (cx + dx * 1.3, yb - 6), (cx + dx * .7, yb - 6)], 'woodD')   # 작은 뿌리
    s.put(T)
    jx = cx + math.sin(2.2) * 6
    def limb(x, y, ex, ey, w):
        L = s.layer(); mx, my = (x + ex) / 2, min(y, ey) + (max(y, ey) - min(y, ey)) * .25
        pts = [((1 - t) ** 2 * x + 2 * (1 - t) * t * mx + t * t * ex, (1 - t) ** 2 * y + 2 * (1 - t) * t * my + t * t * ey) for t in [i / 16 for i in range(17)]]
        for (a, bq), (c, d) in zip(pts, pts[1:]): L.line((a, bq), (c, d), 'woodD', w)
        s.put(L)
    ends = [(-190, H * .2), (-130, H * .14), (-60, H * .1), (55, H * .1), (125, H * .14), (190, H * .2)]
    for dx, ey in ends: limb(jx, top_y, cx + dx, ey + 22, 5 if abs(dx) < 100 else 4)
    # 공기뿌리: 바깥 가지에서만 가늘게
    for dx in (-176, -150, 148, 172):
        x = cx + dx; y0 = H * .27; y1 = yb - 18 - r.randint(0, 60)
        L = s.layer(); stem(L, [(x + math.sin(y / 30) * 2, y) for y in range(int(y0), int(y1), 3)], 'wood', 1); s.put(L)
    # 수관: M자(양옆 두껍게, 가운데 얇게)
    def band(t):   # 가로 위치 t(-1~1)에서 수관 아래 끝 높이
        return H * (.12 + .17 * abs(t) ** 1.4)
    for row, (tn, rx) in enumerate([(T_DARK, 40), (T_DEEP, 36), (T_GREEN, 32)]):
        n = 11 - row
        for k in range(n):
            t = -1 + 2 * (k + .5) / n; x = cx + t * W * (.47 - row * .05) + r.randint(-6, 6)
            yb2 = band(t); y = H * .05 + row * H * .025 + (yb2 - H * .1) * .55 + r.randint(-4, 4)
            blob(s, x, y, rx * (0.7 + .5 * abs(t)), rx * (.5 + .25 * abs(t)), tn, 8, seed * 100 + row * 10 + k)
    for k in range(6):   # 아래로 늘어진 잎 끝(양옆)
        sd = -1 if k < 3 else 1; x = cx + sd * (110 + (k % 3) * 34)
        blob(s, x, H * .27 + (k % 3) * 8, 16, 12, T_GREEN, 6, 50 + k)
    for k in range(7): blob(s, cx + (k - 3) * 15 + r.randint(-3, 3), yb - 12 + r.randint(-2, 2), 10, 7, (T_GREEN, T_DEEP)[k % 2], 6, k)
    return s

def kelp_column(W=150, H=430, seed=4):
    """바다 기둥(오셔너리움 켈프 숲): 천장까지 닿는 원통 수조, 켈프·빛줄기·물고기 떼·산호."""
    s, cx = base(W, H); r = random.Random(seed); w = 72; x0, x1 = cx - w / 2, cx + w / 2; top, bot = 16, H - 30
    # 물·유리는 반투명(뒤 책장이 비친다) — 외곽선 없이 깔고, 테두리만 또렷하게
    sea, seaD, sky, skyL = C['sea'] + (150,), C['seaD'] + (170,), C['sky'] + (150,), C['skyL'] + (190,)
    G = s.layer(); G.R(x0, top, x1, bot, sea)
    G.R(x0, top, x0 + 7, bot, sky); G.R(x0 + 2, top, x0 + 4, bot, skyL); G.R(x1 - 9, top, x1, bot, seaD)
    for k in range(2):   # 위에서 비스듬히 내려오는 빛줄기
        a = x0 + 16 + k * 22; G.poly([(a, top), (a + 5, top), (a - 18 + 5, bot), (a - 18, bot)], C['skyL'] + (70,))
    s.put(G, False)
    for k in range(3):   # 켈프: 길게 일렁이는 띠 + 드문드문 넓은 잎
        x = x0 + 14 + k * 22; ln = r.randint(int(H * .6), int(H * .88))
        pts = [(x + math.sin(y / 26 + k * 1.7) * 7, y) for y in range(int(bot - 6), int(bot - ln), -3)]
        L = s.layer(); stem(L, pts, ('yellowD', 'greenD')[k % 2], 3); s.put(L)
        for i in range(5, len(pts), 13): leaf(s, *pts[i], -PI2 + (1 if (i // 13) % 2 else -1) * .55, 20, 4, (('greenD', 'yellowD', 'yellow'), T_DEEP)[k % 2], 'lance', bend=.25 * (1 if (i // 13) % 2 else -1), vein=False)
    for (fx, fy, k) in [(cx - 30, H * .25, 'orange'), (cx - 18, H * .27, 'orange'), (cx - 24, H * .3, 'orange'), (cx + 14, H * .45, 'yellow'), (cx + 24, H * .47, 'yellow'), (cx + 6, H * .62, 'white'), (cx - 26, H * .7, 'pink')]:
        F = s.layer(); F.R(fx, fy, fx + 6, fy + 3, k); F.poly([(fx + 6, fy + 1), (fx + 9, fy - 1), (fx + 9, fy + 4)], k); F.P(fx + 1, fy + 1, 'O'); s.put(F)
    M = s.layer(); M.poly([(cx - 14, H * .15), (cx + 6, H * .12), (cx + 22, H * .17), (cx + 6, H * .19)], 'navy'); M.poly([(cx + 2, H * .13), (cx + 10, H * .08), (cx + 12, H * .14)], 'navy'); M.R(cx - 6, H * .165, cx + 16, H * .175, 'skyL'); s.put(M)
    for k in range(14): s.P(cx + 22 + math.sin(k) * 3, bot - 20 - k * 22, 'white')
    for x, k in [(x0 + 10, 'pink'), (x0 + 26, 'orange'), (x0 + 44, 'red'), (x0 + 60, 'purple')]:
        L = s.layer()
        for j in range(5): a = -PI2 + (j - 2) * .45; L.line((x, bot - 3), (x + math.cos(a) * 8, bot - 3 + math.sin(a) * 10), k, 2)
        s.put(L)
    R = s.layer()
    for y0, h in ((top - 10, 12), (bot - 2, 30), (H * .5 - 4, 6)):
        R.R(x0 - 6, y0, x1 + 6, y0 + h, 'greyD'); R.R(x0 - 6, y0, x1 + 6, y0 + 2, 'grey'); R.R(x0 - 2, y0 + 2, x0 + 2, y0 + h, 'grey')
    s.put(R)
    for k in range(8): blob(s, x0 - 14 + k * 19, H - 6 + r.randint(-2, 2), 12, 8, (T_GREEN, T_DEEP)[k % 2], 6, k)
    shadow(s, x0 - 26, x1 + 26, H - 1)
    return s

def jelly_garden(W=300, H=420, seed=5):
    """빛 해파리 정원(천장에서 내려옴): 이끼·고사리로 덮인 거대한 종 화분 + 빛나는 촉수 덩굴 + 작은 해파리들."""
    s, cx = base(W, H); r = random.Random(seed)
    for x in (cx - 60, cx, cx + 60): s.line((cx, 0), (x, 40), 'greyD')
    bell_y, bw, bh = 40, 200, 70
    G = s.layer(); G.ell(cx - bw / 2 - 8, bell_y + bh - 22, cx + bw / 2 + 8, bell_y + bh + 6, 'skyL'); G.shade(('sky', 'skyL', 'white')); s.put(G)   # 빛나는 밑면
    for k in range(9):   # 종 위를 덮은 잎 덩어리
        a = math.pi + (k + .5) / 9 * math.pi; x = cx + math.cos(a) * bw * .45; y = bell_y + bh - 14 + math.sin(a) * bh * .8
        blob(s, x, y, 30, 22, (T_DARK, T_DEEP, T_GREEN)[k % 3], 7, k)
    blob(s, cx, bell_y + 18, 44, 24, T_GREEN, 8, 77)
    for k in range(9): leaf(s, cx - bw / 2 + 10 + k * 22, bell_y + bh - 14, -PI2 + (k - 4) * .25, 22, 4, T_LIME, 'lance', bend=.2)
    for k in range(11):   # 촉수 덩굴: 길이를 다르게 해서 종 모양 실루엣
        x = cx - bw / 2 + 10 + k * (bw - 20) / 10; mid = 1 - abs(k - 5) / 5
        ln = int(H * (.35 + .45 * mid) - r.randint(0, 30))
        tn = (T_TEAL, T_GREEN, T_SAGE)[k % 3]
        end = vine(s, x, bell_y + bh + 2, ln, k * 7, tn, 3.5, 7, 4)
        flower(s, end, bell_y + bh + ln + 2, ('white', 'skyL', 'pink')[k % 3], 'sky', 3)
        for y in range(bell_y + bh + 20, bell_y + bh + ln, 47): flower(s, x + math.sin(y / 9 + k * 7) * 3, y, ('white', 'pink')[(y // 47 + k) % 2], 'sky', 2)
    for (jx, jy, jr) in [(cx - 130, 130, 18), (cx + 128, 170, 14), (cx - 110, 250, 12), (cx + 120, 290, 16)]:   # 작은 해파리 조명
        s.line((jx, 0), (jx, jy - jr), 'greyD')
        J = s.layer(); J.ell(jx - jr, jy - jr, jx + jr, jy + jr * .3, 'skyL'); J.shade(('sky', 'skyL', 'white')); J.ell(jx - jr * .5, jy - jr * .6, jx + jr * .5, jy - jr * .1, 'pink'); s.put(J)
        for k in range(4): vine(s, jx - jr * .6 + k * jr * .4, jy + jr * .3, int(jr * 3.5), k + jx, T_TEAL, 1.5, 6, 2)
    return s
