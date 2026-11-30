import { Splash } from '@/components/Splash';

/** 화면을 옮기는 동안(서버에서 준비 중일 때) 보이는 로딩 화면 */
export default function Loading() {
  return <Splash label="여는 중" />;
}
