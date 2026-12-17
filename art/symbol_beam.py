# 로고 심볼의 문 불빛을 왼쪽 아래로 길게 이어 그린 판(헤더 왼쪽 위에서 화면 끝까지 불빛이 이어지게)
#  - 원본 symbol-v3.png(4배, 도트 88×74)를 그대로 두고, 왼쪽·아래로 캔버스를 넓혀 불빛 원뿔을 연장한다
#  - 문 자리에서 뻗은 빛줄기를 거꾸로 따라가 원본 가장자리 색을 이어 쓴다(띠가 방사형으로 자연스럽게 이어짐).
#    멀리 갈수록 안쪽 밝은 색은 주황으로 바뀌고, 두 사람의 긴 그림자는 조금 더 늘어났다 끝난다
#  - 결과: public/brand/symbol-beam-v3.png (도트 148×104, 4배) — 문(원본의 왼쪽 위 기준점)은 (PL, 0)
import os
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'public', 'brand', 'symbol-v3.png')
OUT = os.path.join(HERE, '..', 'public', 'brand', 'symbol-beam-v3.png')
PL, PB = 60, 30
O, L, S = (242, 181, 68, 255), (255, 243, 184, 255), (122, 74, 36, 255)
src = Image.open(SRC).convert('RGBA').resize((88, 74), Image.NEAREST)
W, H = 88 + PL, 74 + PB
im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); im.alpha_composite(src, (PL, 0))
sp = src.load(); px = im.load()
BEAM = {O[:3], L[:3], (255, 253, 242), (255, 217, 112), (246, 232, 198)}
AX, AY = 44, 36                                   # 불빛이 퍼져 나오는 문 자리(원본 좌표)
def inside(x, y): return 0 <= x < 88 and 0 <= y < 74
# 따라가기용 원본: 빛 속의 작은 빈칸(모서리 1~2px)은 주황으로 메워 둔다(안 그러면 그 틈으로 빈 줄이 생긴다)
trace = src.copy(); tp = trace.load()
for yy in range(74):
    for xx in range(88):
        if sp[xx, yy][3]: continue
        nb = sum(1 for ddx in (-1, 0, 1) for ddy in (-1, 0, 1) if (ddx or ddy) and inside(xx + ddx, yy + ddy) and sp[xx + ddx, yy + ddy][:3] in BEAM | {S[:3]})
        edge = xx == 0 or yy == 73
        if nb >= 3 and edge: tp[xx, yy] = O
for Y in range(H):
    for X in range(W):
        x, y = X - PL, Y
        if inside(x, y): continue                        # 원본 영역은 그대로
        # 문에서 이 점으로 뻗은 빛줄기를 거꾸로 따라가 원본 가장자리의 색을 이어 쓴다(띠가 방사형으로 이어진다)
        dx, dy = AX - x, AY - y; n = max(abs(dx), abs(dy)); sx, sy = dx / n, dy / n
        cx, cy, k, col, shadow_at, enter = float(x), float(y), 0, None, None, None
        while k < n:
            cx += sx; cy += sy; k += 1
            ix, iy = round(cx), round(cy)
            if not inside(ix, iy): continue
            if enter is None: enter = k
            c = tp[ix, iy]
            if not c[3]: break                           # 원본에서 빛 밖 → 이 점도 빛 밖
            if c[:3] == S[:3]:
                if shadow_at is None: shadow_at = k
                continue                                 # 그림자는 건너뛰고 그 뒤의 빛 색을 찾는다
            if c[:3] in BEAM: col = c; break
            break
        if col is None: continue
        far = k if shadow_at is None else shadow_at       # 원본 가장자리까지 거리
        if shadow_at is not None and shadow_at <= 10 - far * 0: # 그림자는 가장자리에서 10px 안쪽까지만 이어진다
            if (k - shadow_at) < 3 and shadow_at < 10: px[X, Y] = S; continue
        # 멀어질수록 안쪽 밝은 색이 주황으로(빛이 퍼지며 옅어짐)
        if col[:3] != O[:3] and (enter or 0) > 8: col = O   # 원본 가장자리에서 8px 넘게 떨어지면 주황만
        px[X, Y] = col
# 마무리: 연장한 빛 속에 가늘게 남은 빈 줄(빛줄기가 원본의 틈을 지나며 생김, 폭 5px 이하)은 주황으로 메운다
for Y in range(H):
    X = 0
    while X < W:
        if px[X, Y][3]: X += 1; continue
        e = X
        while e < W and not px[e, Y][3]: e += 1
        if 0 < X and e < W and e - X <= 5 and all(not (0 <= q - PL < 88 and Y < 74) for q in range(X, e)):
            for q in range(X, e): px[q, Y] = O
        X = e
# 원본 왼쪽 아래 모서리의 빈칸(원래 그림의 끝)도 이제 빛 한가운데라 메운다
for _ in range(2):
    for Y in range(H):
        for X in range(W):
            if px[X, Y][3]: continue
            nb = sum(1 for dx in (-1, 0, 1) for dy in (-1, 0, 1) if (dx or dy) and 0 <= X + dx < W and 0 <= Y + dy < H and px[X + dx, Y + dy][3])
            if nb >= 6: px[X, Y] = O
im4 = im.resize((W * 4, H * 4), Image.NEAREST)
im4.save(OUT, optimize=True)
print('ok', im4.size)
