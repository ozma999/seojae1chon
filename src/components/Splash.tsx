import Image from 'next/image';

/**
 * 로딩 화면: '책으로 지은 집' 심볼(도트 그대로 2배) + 서재일촌 글자 + 가는 진행 줄.
 * 문 안쪽 불빛이 은은하게 숨 쉬고 심볼이 살짝 떠 있다. 지난번 서재를 기기에 두고 바로 그리므로
 * 보통은 보이지 않고(0.15초 뒤에야 나타남), 처음 로그인·다른 기기처럼 정말 기다려야 할 때만 보인다.
 */
export function Splash({ label = '서재를 여는 중' }: { label?: string }) {
  return (
    <div className="splash" role="status" aria-live="polite" aria-label={label}>
      <div className="splashmark" aria-hidden>
        <span className="splashglow" />
        <Image src="/brand/symbol-v3.png" alt="" width={176} height={148} className="splashsym" priority unoptimized />
      </div>
      <p className="splashword">서재일촌</p>
      <span className="splashbar" aria-hidden><i /></span>
      <p className="splashlabel">{label}</p>
    </div>
  );
}
