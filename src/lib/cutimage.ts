'use client';
// 컷 이미지: 고른 칸만 잘라 긴 변 1280px 이하로 줄이고 WebP(안 되면 JPEG)로. 캔버스로 다시 그리므로 사진 정보(위치 등)는 남지 않는다
export interface Crop { x: number; y: number; w: number; h: number }   // 원본 픽셀 기준

export async function loadPicked(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* 아래로 */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = url; await im.decode(); return im;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
export const sizeOf = (im: ImageBitmap | HTMLImageElement) => ('naturalWidth' in im ? { w: im.naturalWidth, h: im.naturalHeight } : { w: im.width, h: im.height });

export async function cutBlob(im: ImageBitmap | HTMLImageElement, c: Crop, max = 1280): Promise<{ blob: Blob; w: number; h: number }> {
  const k = Math.min(1, max / Math.max(c.w, c.h)), w = Math.max(1, Math.round(c.w * k)), h = Math.max(1, Math.round(c.h * k));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const x = cv.getContext('2d')!; x.imageSmoothingQuality = 'high';
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
  x.drawImage(im, c.x, c.y, c.w, c.h, 0, 0, w, h);
  const as = (type: string, q: number) => new Promise<Blob | null>((ok) => cv.toBlob(ok, type, q));
  let blob = await as('image/webp', 0.82);
  if (!blob || blob.type !== 'image/webp') blob = await as('image/jpeg', 0.85);   // 옛 사파리
  if (!blob) throw new Error('이미지를 만들지 못했어요');
  if (blob.size > 1_000_000) blob = (await as('image/jpeg', 0.7)) ?? blob;
  return { blob, w, h };
}
