# 식물 정원: 식물 스프라이트(public/art/plants/*.png) + 목록·심는 자리(public/art/plants.json)
#   python3 export_plants.py            (art/ 에서 실행)
# 식물마다 '이 책 수부터' 기준이 있고, 기준을 넘으면 방의 빈자리에 몇 개든 심을 수 있다(씨앗 없음).
#   slot 종류: floor(바닥, size L/M) · top(책장 위·창틀·책 더미 위) · hang(천장) · wall(평평한 벽·창가) · pillar(기둥, 아이비만)
#              rail(복층 난간) · bed(바닥 화단 자리) · sym(상징목, 방마다 하나)
import os, json, hashlib, io, sys
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plantcat as P
import planttrees as T

# id, 이름, 그리는 함수, 분류, (안 씀), 심는 자리, 기준점(bottom=화분 바닥 / top=매다는 끈 끝), (안 씀)
# 책 수 기준은 아래 UNLOCK(분류 안에서 목록 순서대로)
L4 = 1000
PLANTS = [
 # 큰 바닥 화분(씨앗 4) — 바닥 L 자리
 ('monstera', '몬스테라', lambda: P.monstera(80), 'L', 4, 'floorL', 'bottom', 0),
 ('fiddle', '떡갈고무나무', lambda: P.fiddle(120), 'L', 4, 'floorL', 'bottom', 0),
 ('kentia', '켄차 야자', lambda: P.kentia(130), 'L', 4, 'floorL', 'bottom', 0),
 ('areca', '아레카 야자', lambda: P.areca(110), 'L', 4, 'floorL', 'bottom', 0),
 ('banana', '바나나 나무', lambda: P.banana(150), 'L', 4, 'floorL', 'bottom', 0),
 ('bird', '극락조', lambda: P.bird(120), 'L', 4, 'floorL', 'bottom', 0),
 ('alocasia', '알로카시아', lambda: P.alocasia(110), 'L', 4, 'floorL', 'bottom', 0),
 ('olive', '올리브 나무', lambda: P.olive(110), 'L', 4, 'floorL', 'bottom', 0),
 ('lemon', '레몬나무', lambda: P.lemon(110), 'L', 4, 'floorL', 'bottom', 0),
 ('traveler', '여인초', lambda: P.traveler(150), 'L', 4, 'floorL', 'bottom', 0),
 ('pachira', '파키라', lambda: P.pachira(110), 'L', 4, 'floorL', 'bottom', 0),
 ('dracaena', '드라세나', lambda: P.dracaena(120), 'L', 4, 'floorL', 'bottom', 0),
 ('rubber', '고무나무', lambda: P.rubber(110), 'L', 4, 'floorL', 'bottom', 0),
 ('treefern', '나무고사리', lambda: P.treefern(130), 'L', 4, 'floorL', 'bottom', 0),
 ('bamboo', '대나무', lambda: P.bamboo(140), 'L', 4, 'floorL', 'bottom', 0),
 ('papyrus', '파피루스 수반', lambda: P.papyrus(110), 'L', 4, 'floorL', 'bottom', 0),
 ('kelptank', '켈프 수조', lambda: P.kelp_tank(130), 'L', 4, 'floorL', 'bottom', 0),
 ('agave', '아가베', lambda: P.agave(80), 'L', 4, 'floorL', 'bottom', 0),
 # 중간 화분(씨앗 2) — 바닥 L·M 자리
 ('hydrangea', '수국', lambda: P.hydrangea(50), 'M', 2, 'floorM', 'bottom', 0),
 ('cactuscol', '기둥 선인장', lambda: P.cactus_col(70), 'M', 2, 'floorM', 'bottom', 0),
 ('snake', '산세베리아', lambda: P.snake(60), 'M', 2, 'floorM', 'bottom', 0),
 ('fernstand', '고사리 화분대', lambda: P.fern_stand(60), 'M', 2, 'floorM', 'bottom', 0),
 ('calathea', '칼라테아', lambda: P.calathea(55), 'M', 2, 'floorM', 'bottom', 0),
 ('peacelily', '스파티필름', lambda: P.peace_lily(55), 'M', 2, 'floorM', 'bottom', 0),
 ('aglaonema', '아글라오네마', lambda: P.aglaonema(50), 'M', 2, 'floorM', 'bottom', 0),
 ('selloum', '셀렘', lambda: P.selloum(60), 'M', 2, 'floorM', 'bottom', 0),
 ('zz', '금전수', lambda: P.zz(55), 'M', 2, 'floorM', 'bottom', 0),
 ('anthurium', '안스리움', lambda: P.anthurium(50), 'M', 2, 'floorM', 'bottom', 0),
 ('coffee', '커피나무', lambda: P.coffee(70), 'M', 2, 'floorM', 'bottom', 0),
 ('eucalyptus', '유칼립투스', lambda: P.eucalyptus(70), 'M', 2, 'floorM', 'bottom', 0),
 ('coral', '산호 선인장', lambda: P.coral_cactus(50), 'M', 2, 'floorM', 'bottom', 0),
 ('roses', '장미', lambda: P.roses(50), 'M', 2, 'floorM', 'bottom', 0),
 ('lavender', '라벤더', lambda: P.lavender(50), 'M', 2, 'floorM', 'bottom', 0),
 ('sunflower', '해바라기', lambda: P.sunflower(70), 'M', 2, 'floorM', 'bottom', 0),
 # 작은 화분(씨앗 1) — 책장 위·창틀·창가 의자
 ('succulent', '다육이', lambda: P.succulent(), 'S', 1, 'top', 'bottom', 0),
 ('ballcactus', '꽃 선인장', lambda: P.ball_cactus(), 'S', 1, 'top', 'bottom', 0),
 ('tulips', '튤립', lambda: P.tulips(), 'S', 1, 'top', 'bottom', 0),
 ('violet', '바이올렛', lambda: P.violet(), 'S', 1, 'top', 'bottom', 0),
 ('terrarium', '테라리움', lambda: P.terrarium(), 'S', 1, 'top', 'bottom', 0),
 ('basil', '바질', lambda: P.basil(), 'S', 1, 'top', 'bottom', 0),
 ('stucky', '스투키', lambda: P.stucky(), 'S', 1, 'top', 'bottom', 0),
 ('pothosshelf', '흘러내리는 스킨답서스', lambda: P.pothos_shelf(), 'S', 1, 'top', 'pot', 0),
 ('pilea', '필레아', lambda: P.pilea(), 'S', 1, 'top', 'bottom', 0),
 ('marimo', '마리모 병', lambda: P.marimo(), 'S', 1, 'top', 'bottom', 0),
 ('kokedama', '코케다마', lambda: P.kokedama(), 'S', 1, 'top', 'bottom', 0),
 ('shellair', '조개 에어플랜트', lambda: P.shell_air(), 'S', 1, 'top', 'bottom', 0),
 ('haworthia', '하월시아', lambda: P.haworthia(), 'S', 1, 'top', 'bottom', 0),
 ('rosemary', '로즈마리', lambda: P.rosemary(), 'S', 1, 'top', 'bottom', 0),
 ('daisy', '데이지', lambda: P.daisy(), 'S', 1, 'top', 'bottom', 0),
 ('minitank', '미니 산호 수조', lambda: P.mini_tank(), 'S', 1, 'top', 'bottom', 0),
 # 행잉(씨앗 2)
 ('hangpothos', '마크라메 스킨답서스', lambda: P.hang_pothos(90), 'H', 2, 'hang', 'top', 0),
 ('pearls', '구슬 덩굴', lambda: P.hang_pearls(80), 'H', 2, 'hang', 'top', 0),
 ('hangfern', '행잉 고사리', lambda: P.hang_fern(60), 'H', 2, 'hang', 'top', 0),
 ('airorb', '틸란드시아 유리구슬', lambda: P.air_orb(46), 'H', 2, 'hang', 'top', 0),
 ('hoya', '호야', lambda: P.hoya(70), 'H', 2, 'hang', 'top', 0),
 ('rhipsalis', '립살리스', lambda: P.rhipsalis(80), 'H', 2, 'hang', 'top', 0),
 ('staghornball', '박쥐란 볼', lambda: P.staghorn_ball(60), 'H', 2, 'hang', 'top', 0),
 ('jellyhang', '해파리 행잉', lambda: P.jelly_hang(100), 'H', 2, 'hang', 'top', 0),
 ('ivybasket', '아이비 바구니', lambda: P.ivy_basket(64), 'H', 2, 'hang', 'top', 0),
 ('spanishmoss', '수염 틸란드시아', lambda: P.spanish_moss(56), 'H', 2, 'hang', 'top', 0),
 # 벽걸이(씨앗 2)
 ('staghorn', '박쥐란 판', lambda: P.staghorn_board(40), 'W', 2, 'wall', 'bottom', 0),
 ('wallshelf', '벽 선반 화분', lambda: P.wall_shelf(36), 'W', 2, 'wall', 'bottom', 0),
 ('mossframe', '이끼 액자', lambda: P.moss_frame(30), 'W', 2, 'wall', 'bottom', 0),
 ('ivy', '벽 아이비', lambda: P.ivy_wall(150, 18, 2), 'W', 2, 'pillar', 'bottom', 0),
 ('greenpanel', '수직 정원 패널', lambda: P.green_panel(60), 'W', 2, 'wall', 'bottom', 0),
 ('walltank', '벽 어항', lambda: P.wall_tank(40), 'W', 2, 'wall', 'bottom', 0),
 ('ring', '링 행잉', lambda: P.ring_planter(40), 'W', 2, 'wall', 'bottom', 0),
 ('seaweed', '해초 액자', lambda: P.seaweed_frame(36), 'W', 2, 'wall', 'bottom', 0),
 # 온실 소품(1000권부터)
 ('bed', '바닥 화단', lambda: P.planter_bed(190, 74, 19), 'G', 6, 'bed', 'bottom', L4),
 ('railplanter', '난간 플랜터', lambda: P.rail_planter(48), 'G', 3, 'rail', 'bottom', L4),
 ('vinecurtain', '덩굴 커튼', lambda: P.vine_curtain(48, 34, 8), 'G', 4, 'railTop', 'top', L4),
 ('plantladder', '계단 화분대', lambda: P.plant_ladder(56), 'G', 5, 'floorM', 'bottom', L4),
 # 상징목(1000권부터, 방마다 하나)
 ('banyan', '숲의 지붕 · 반얀 우산나무', lambda: T.banyan(440, 440), 'SYM', 20, 'sym', 'bottom', L4),
 ('kelpcolumn', '바다 기둥 · 켈프 수조', lambda: T.kelp_column(150, 440), 'SYM', 20, 'sym', 'bottom', L4),
 ('jellygarden', '빛 해파리 정원', lambda: T.jelly_garden(320, 400), 'SYM', 20, 'symTop', 'top', L4),
]
UNLOCK = {"S": [0, 0, 10, 10, 20, 20, 30, 30, 40, 40, 50, 60, 70, 80, 90, 100], "H": [10, 20, 30, 40, 60, 80, 100, 150, 200, 300], "W": [20, 40, 60, 80, 100, 150, 200, 300], "M": [30, 40, 50, 60, 70, 80, 90, 100, 120, 140, 160, 180, 200, 250, 300, 400], "L": [110, 120, 140, 160, 180, 200, 230, 260, 300, 350, 400, 450, 500, 600, 700, 800, 900, 950], "G": [1000, 1000, 1000, 1000], "SYM": [800, 800, 800]}
# 상징목은 800권(큰 서재)부터: 큰 서재에는 천장이 낮아 작게 그린 판을 따로 쓴다 {레벨 번호: 그리는 함수}
SMALL = {'banyan': {2: lambda: T.banyan(330, 300)}, 'kelpcolumn': {2: lambda: T.kelp_column(120, 300)}, 'jellygarden': {2: lambda: T.jelly_garden(250, 270)}}
CATS = [('L', '큰 화분'), ('M', '중간 화분'), ('S', '작은 화분'), ('H', '행잉'), ('W', '벽걸이'), ('G', '온실'), ('SYM', '상징목')]

# ---------- 방마다 심는 자리 ----------
# floor: [x, 바닥 y, 'L'|'M'] (L 자리엔 큰·중간 모두, M 자리엔 중간만)
# top: [x, 놓이는 y, (바닥 물건 위면) 그 물건 바닥 y]   wall/pillar/rail/bed: [x, 바닥 y]   hang: [x, 천장 y]   sym: [x, 바닥 y, 천장 y]
# 같은 종류 안에서 번호 순서가 방마다 비슷한 위치(뒤쪽 구석 → 앞쪽)가 되게 → 방이 넓어져도 비슷한 자리로 옮겨 간다
SLOTS = [   # 자리를 조금씩 흩뜨려 화분이 한 줄로 가지런하지 않게(행잉은 [x, 천장 y, 끈을 더 내린 길이])
 dict(floor=[[252, 162, 'M'], [101, 158, 'M'], [179, 148, 'M'], [13, 209, 'M'], [230, 206, 'M']], top=[[197, 56], [223, 56], [132, 84], [156, 84]], hang=[[112, 12, 0], [176, 12, 6]], wall=[[144, 120]]),
 dict(floor=[[19, 216, 'L'], [365, 215, 'L'], [293, 245, 'L'], [123, 216, 'M'], [255, 211, 'M'], [26, 278, 'M'], [361, 282, 'M'], [65, 218, 'M']], top=[[123, 40], [145, 40], [241, 40], [267, 40], [290, 40], [178, 92], [201, 92]], hang=[[162, 12, 26], [222, 12, 26], [330, 14, 34], [60, 14, 6]], wall=[[192, 154]]),
 dict(floor=[[25, 311, 'L'], [475, 302, 'L'], [127, 288, 'L'], [422, 295, 'L'], [46, 375, 'L'], [473, 377, 'L'], [327, 287, 'M'], [199, 287, 'M'], [131, 369, 'M'], [387, 372, 'M']], top=[[237, 240], [280, 240]], hang=[[120, 23, 18], [170, 23, 12], [340, 23, 26], [400, 23, 0], [30, 30, 0], [482, 30, 26]], wall=[[258, 226]], pillar=[[227, 266], [285, 266]], sym=[[256, 300, 16]]),
 dict(floor=[[89, 439, 'L'], [686, 438, 'L'], [181, 437, 'L'], [598, 423, 'L'], [264, 436, 'L'], [507, 437, 'L'], [46, 491, 'L'], [738, 499, 'L'], [43, 570, 'L'], [738, 563, 'L'], [331, 574, 'M'], [476, 564, 'M']], top=[[261, 481, 502], [613, 506, 522], [358, 374], [412, 374]], hang=[[40, 28, 12], [100, 18, 0], [155, 18, 18], [290, 18, 12], [480, 18, 6], [615, 18, 26], [670, 18, 0], [728, 28, 18]], wall=[[384, 372]], pillar=[[335, 404], [433, 404], [335, 206], [433, 206]], rail=[[94, 188], [144, 188], [194, 188], [464, 188], [514, 188], [628, 188], [678, 188]], bed=[[150, 568], [640, 572]], sym=[[384, 446, 8]]),
]

def foot_width(im, ay):
    """화분 바닥(기준선 바로 위 3줄)의 폭 → 캐릭터가 피해 가는 폭"""
    a = im.split()[3].load(); xs = [x for y in range(max(0, ay - 3), ay + 1) for x in range(im.width) if a[x, y]]
    return (max(xs) - min(xs) + 1) if xs else im.width // 3

def render_one(fn, anchor, name, pdir):
    P.reseed(name); s = fn(); W = s.W - 2 * s.ox; H = s.H - s.oy; cx = s.ox + W // 2
    ax, ay = (cx, s.oy) if anchor == 'top' else (cx, s.oy + H - 2)
    bb = s.im.getbbox(); im = s.im.crop(bb); ax -= bb[0]; ay -= bb[1]
    b = io.BytesIO(); im.save(b, 'PNG', optimize=True); raw = b.getvalue()
    f = f'{name}.{hashlib.sha1(raw).hexdigest()[:8]}.png'; open(os.path.join(pdir, f), 'wb').write(raw)
    return dict(img='plants/' + f, w=im.width, h=im.height, ax=ax, ay=ay)

def export(out='../public/art', only=None):
    """only: 이 식물만 다시 그린다(나머지는 기존 plants.json·그림 그대로)"""
    pdir = os.path.join(out, 'plants'); os.makedirs(pdir, exist_ok=True)
    old = {p['id']: p for p in json.load(open(os.path.join(out, 'plants.json'), encoding='utf-8'))['plants']} if only else {}
    keep = {v['img'].split('/')[-1] for k in old if k not in only for v in [old[k], *old[k].get('lv', {}).values()]} if only else set()
    for f in os.listdir(pdir):
        if f.endswith('.png') and f not in keep: os.remove(os.path.join(pdir, f))
    items = []; nth = {k: 0 for k in UNLOCK}
    for pid, name, fn, cat, seeds, slot, anchor, unlock in PLANTS:
        unlock = UNLOCK[cat][nth[cat]]; nth[cat] += 1
        if only and pid not in only and pid in old:
            items.append(dict(old[pid], name=name, cat=cat, slot=slot, unlock=unlock)); continue
        P.reseed(pid); s = fn(); W = s.W - 2 * s.ox; H = s.H - s.oy; cx = s.ox + W // 2
        if anchor == 'top': ax, ay = cx, s.oy
        elif anchor == 'pot': ax, ay = cx, s.oy + 12        # 책장 위에 놓고 아래로 흘러내리는 화분: 화분 바닥이 기준
        else: ax, ay = cx, s.oy + H - 2
        bb = s.im.getbbox(); im = s.im.crop(bb); ax -= bb[0]; ay -= bb[1]
        b = io.BytesIO(); im.save(b, 'PNG', optimize=True); raw = b.getvalue()
        fn_ = f'{pid}.{hashlib.sha1(raw).hexdigest()[:8]}.png'; open(os.path.join(pdir, fn_), 'wb').write(raw)
        it = dict(id=pid, name=name, cat=cat, slot=slot, img='plants/' + fn_, w=im.width, h=im.height, ax=ax, ay=ay, unlock=unlock)
        if anchor in ('bottom',) and slot.startswith('floor') or slot in ('sym', 'bed'): it['foot'] = foot_width(im, min(ay, im.height - 1))
        for li, sfn in SMALL.get(pid, {}).items():
            v = render_one(sfn, anchor, f'{pid}-lv{li + 1}', pdir)
            if slot == 'sym': v['foot'] = foot_width(Image.open(os.path.join(pdir, v['img'].split('/')[-1])), v['ay'])
            it.setdefault('lv', {})[str(li)] = v
        items.append(it)
    data = dict(plants=items, cats=[dict(id=k, name=n) for k, n in CATS], slots=SLOTS)
    json.dump(data, open(os.path.join(out, 'plants.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    size = sum(os.path.getsize(os.path.join(pdir, f)) for f in os.listdir(pdir))
    print(f'{len(items)} plants, {size // 1024}KB')

if __name__ == '__main__':
    # python3 export_plants.py                 → 모두 다시 그림(약 4분)
    # python3 export_plants.py hoya,ivybasket  → 이 식물만
    export(only=set(sys.argv[1].split(',')) if len(sys.argv) > 1 else None)
