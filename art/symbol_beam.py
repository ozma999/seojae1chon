# 로고 심볼의 문 불빛을 왼쪽 아래로 이어 그린 판(서재 헤더 왼쪽 위에서 화면 끝까지 불빛이 이어지게)
#  - 원본 symbol-v3.png(4배, 도트 88×74)는 그대로 두고 왼쪽·아래로 캔버스를 넓혀 불빛을 잇는다
#  - 불빛은 바닥에 비친 빛 웅덩이: 원본에서 잰 두 변을 그대로 직선으로 잇는다
#      윗변  y = 52 + 0.4·(−x)   (왼쪽으로 1칸 갈 때 0.4칸 내려감, 원본 x=26,y=41 ~ x=1,y=51)
#      아랫변 y = 73 + (28 − x)   (45°, 원본 x=51,y=50 ~ x=28,y=73)
#    → 방향이 원본과 같고 경계에서 꺾이지 않는다
#  - 번짐: 원본 가장자리에서 멀어질수록 4×4 순서 디더로 점을 성기게 해 바닥색으로 스며들 듯 옅어진다.
#    두 변 바로 안쪽 2칸도 살짝 성기게(빛 가장자리가 부드럽게). 원본에 붙은 6칸은 꽉 채워 이음매가 안 보이게
#  - 두 사람의 긴 그림자는 같은 방향(기울기 0.5)으로 몇 칸 더 늘어났다 가늘어지며 끝난다
#  - 결과: public/brand/symbol-beam-v3.png (도트 148×104, 4배). 원본 심볼은 (PL, 0)에 있다
import os
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'public', 'brand', 'symbol-v3.png')
OUT = os.path.join(HERE, '..', 'public', 'brand', 'symbol-beam-v3.png')
PL, PB = 60, 30
O, S = (242, 181, 68, 255), (122, 74, 36, 255)
BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
FULL, GONE = 6, 52          # 원본 가장자리에서 6칸까지 꽉, 52칸에서 사라짐

src = Image.open(SRC).convert('RGBA').resize((88, 74), Image.NEAREST); sp = src.load()
W, H = 88 + PL, 74 + PB
im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); im.alpha_composite(src, (PL, 0)); px = im.load()
inside = lambda x, y: 0 <= x < 88 and 0 <= y < 74
top = lambda x: 52 + 0.4 * (-x)
bot = lambda x: 73 + (28 - x)

for Y in range(H):
    for X in range(W):
        x, y = X - PL, Y
        if inside(x, y) or y < top(x) - 0.5 or y > bot(x) + 0.5: continue
        d = max(-x, y - 73, 0)                                   # 원본 사각형 밖으로 나간 거리
        dens = 1.0 if d <= FULL else max(0.0, 1 - (d - FULL) / (GONE - FULL))
        edge = min(y - top(x), bot(x) - y)                       # 가장자리까지
        if d > FULL and edge < 2: dens *= 0.55                   # 빛 가장자리는 더 부드럽게
        if dens <= 0 or BAYER[Y % 4][X % 4] >= dens * 16: continue
        px[X, Y] = O

# 그림자: 원본 왼쪽 끝(x=0) 그림자 칸을 기울기 0.5로 조금 더 늘이고 점점 가늘게
for y0 in range(74):
    if sp[0, y0][:3] != S[:3]: continue
    run = 1
    while y0 + run < 74 and sp[0, y0 + run][:3] == S[:3]: run += 1
    if y0 > 0 and sp[0, y0 - 1][:3] == S[:3]: continue          # 줄의 맨 위 칸에서만 시작
    for k in range(1, 9):
        thick = run - k // 3
        if thick <= 0: break
        for t in range(thick):
            X, Y = PL - k, y0 + t + round(k * 0.5)
            if 0 <= X < W and 0 <= Y < H and px[X, Y][3]: px[X, Y] = S

# 원본 왼쪽 아래 모서리의 빈칸(원래 그림이 끝나던 자리)은 이제 빛 한가운데라 주황으로 메운다
for _ in range(2):
    for Y in range(H):
        for X in range(W):
            if px[X, Y][3]: continue
            nb = sum(1 for dx in (-1, 0, 1) for dy in (-1, 0, 1) if (dx or dy) and 0 <= X + dx < W and 0 <= Y + dy < H and px[X + dx, Y + dy][3])
            if nb >= 6 and inside(X - PL + (1 if X - PL < 0 else 0), Y if Y < 74 else 73): px[X, Y] = O
im.resize((W * 4, H * 4), Image.NEAREST).save(OUT, optimize=True)
print('ok', (W * 4, H * 4))
