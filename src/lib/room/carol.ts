'use client';
// 캐롤 오르골: 저작권이 끝난 전통 캐롤 3곡을 브라우저에서 바로 합성한다(음악 파일 없음).
//  · Jingle Bells(1857) · Silent Night(1818) · We Wish You a Merry Christmas(전래)
//  · 소리: 오르골(사인파 + 빨리 사라지는 배음). 트리가 큰 트리 이상이면 한 옥타브 위 종소리가 살짝 겹친다
//  · 브라우저는 사람이 누르기 전엔 소리를 못 내므로 버튼을 눌러야 시작(기본 꺼짐)

type Note = [string, number];   // [음 이름(예: 'E5', 쉼표 'R'), 박자]
interface Song { name: string; bpm: number; notes: Note[] }
const n = (s: string): Note[] => s.trim().split(/\s+/).map((t) => { const [p, b] = t.split(':'); return [p, +b]; });

export const SONGS: Song[] = [
  { name: '징글벨', bpm: 132, notes: n(`
    E5:1 E5:1 E5:2 E5:1 E5:1 E5:2 E5:1 G5:1 C5:1.5 D5:.5 E5:4
    F5:1 F5:1 F5:1.5 F5:.5 F5:1 E5:1 E5:1 E5:.5 E5:.5 E5:1 D5:1 D5:1 E5:1 D5:2 G5:2
    E5:1 E5:1 E5:2 E5:1 E5:1 E5:2 E5:1 G5:1 C5:1.5 D5:.5 E5:4
    F5:1 F5:1 F5:1.5 F5:.5 F5:1 E5:1 E5:1 E5:.5 E5:.5 G5:1 G5:1 F5:1 D5:1 C5:4`) },
  { name: '고요한 밤', bpm: 96, notes: n(`
    G4:1.5 A4:.5 G4:1 E4:3 G4:1.5 A4:.5 G4:1 E4:3
    D5:2 D5:1 B4:3 C5:2 C5:1 G4:3
    A4:2 A4:1 C5:1.5 B4:.5 A4:1 G4:1.5 A4:.5 G4:1 E4:3
    A4:2 A4:1 C5:1.5 B4:.5 A4:1 G4:1.5 A4:.5 G4:1 E4:3
    D5:2 D5:1 F5:1.5 D5:.5 B4:1 C5:3 E5:3
    C5:1 G4:1 E4:1 G4:1.5 F4:.5 D4:1 C4:6`) },
  { name: '위시 유어 메리 크리스마스', bpm: 120, notes: n(`
    G4:1 C5:1 C5:.5 D5:.5 C5:.5 B4:.5 A4:1 A4:1 A4:1
    D5:1 D5:.5 E5:.5 D5:.5 C5:.5 B4:1 G4:1 G4:1
    E5:1 E5:.5 F5:.5 E5:.5 D5:.5 C5:1 A4:1 G4:.5 G4:.5
    A4:1 D5:1 B4:1 C5:3`) },
];
const SEMI: Record<string, number> = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
const freq = (p: string) => { const m = /^([A-G])(#?)(\d)$/.exec(p)!; return 440 * 2 ** ((SEMI[m[1]] + (m[2] ? 1 : 0) + (+m[3] - 4) * 12) / 12); };

export interface CarolPlayer { stop: () => void; song: () => string; /** 종소리 겹치기를 켜고 끈다(새 소리 상자를 만들지 않음) */ setBell: (on: boolean) => void }
/**
 * 오르골 재생(곡을 차례로 돌며 반복). bell = 종소리 겹치기(큰 트리), onSong = 곡이 바뀔 때.
 * 0.1초마다 앞으로 1초 분량을 미리 예약하는 방식이라 화면이 바빠도 박자가 밀리지 않는다.
 */
export function playCarols(opts: { bell: boolean; volume?: number; onSong?: (name: string) => void }): CarolPlayer {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ac = new Ctx(), master = ac.createGain();
  void ac.resume();   // 누른 순간(사용자 동작) 안에서 깨워 둔다(iOS Safari는 멈춘 채로 시작할 수 있다)
  let bell = opts.bell;
  master.gain.value = opts.volume ?? 0.16; master.connect(ac.destination);
  const tone = (f: number, at: number, len: number, vol: number) => {
    for (const [mul, v, dec] of [[1, 1, 1.2], [2, .28, .35], [4, .08, .15]] as const) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = f * mul;
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol * v, at + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0008, at + Math.min(len + .4, dec * 1.6));
      o.connect(g); g.connect(master); o.start(at); o.stop(at + 2);
    }
  };
  let si = 0, ni = 0, t = ac.currentTime + 0.15, alive = true;
  opts.onSong?.(SONGS[0].name);
  const id = window.setInterval(() => {
    if (!alive) return;
    while (t < ac.currentTime + 1) {
      const s = SONGS[si], [p, beats] = s.notes[ni], sec = (60 / s.bpm) * beats;
      if (p !== 'R') {
        tone(freq(p), t, sec, 0.9);
        if (bell && beats >= 1) tone(freq(p) * 2, t + 0.01, sec, 0.22);
      }
      t += sec; ni++;
      if (ni >= s.notes.length) { ni = 0; si = (si + 1) % SONGS.length; t += 1.6; const nx = SONGS[si].name; window.setTimeout(() => alive && opts.onSong?.(nx), Math.max(0, (t - ac.currentTime) * 1000)); }
    }
  }, 100);
  return {
    stop: () => { alive = false; clearInterval(id); master.gain.setTargetAtTime(0, ac.currentTime, 0.08); window.setTimeout(() => ac.close(), 400); },
    song: () => SONGS[si].name,
    setBell: (on) => { bell = on; },
  };
}
