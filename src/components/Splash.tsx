import Image from 'next/image';

/**
 * 로딩 화면: 서재일촌 로고 + 무엇을 여는 중인지. 첫 방문(서버 HTML)부터 바로 보이고,
 * 아주 빨리 끝나는 로딩에선 깜빡이지 않게 0.12초 뒤에 살짝 나타난다.
 */
export function Splash({ label = '서재를 여는 중' }: { label?: string }) {
  return (
    <div className="splash" role="status" aria-live="polite">
      <Image src="/brand/logo-h-light-v3.png" alt="서재일촌" width={261} height={76} className="logoimg splashlogo" priority />
      <p>{label}<span className="dots" aria-hidden><i>.</i><i>.</i><i>.</i></span></p>
    </div>
  );
}
