export interface MapPan {
  x: number;
  y: number;
}

export function clampZoom(value: number, minZoom: number, maxZoom: number): number {
  if (!Number.isFinite(value)) return minZoom;
  return Math.min(maxZoom, Math.max(minZoom, value));
}

/** 마우스 휠·트랙패드 델타를 픽셀 기준으로 맞춘다. */
export function normalizeWheelDelta(deltaY: number, deltaMode: number, pageHeight: number): number {
  if (deltaMode === 1) return deltaY * 16;
  if (deltaMode === 2) return deltaY * pageHeight;
  return deltaY;
}

/** 휠을 위로 굴리면(deltaY < 0) 확대된다. */
export function nextWheelZoom(
  current: number,
  deltaY: number,
  intensity: number,
  minZoom: number,
  maxZoom: number,
): number {
  return clampZoom(current * Math.exp(-deltaY * intensity), minZoom, maxZoom);
}

/**
 * 확대·축소 후에도 화면의 focus 지점이 같은 지도 위치를 가리키게 이동량을 다시 계산한다.
 * center는 이동·확대 전 지도의 배치 중심(화면 좌표)이다.
 */
export function panKeepingFocus(
  prevZoom: number,
  prevPan: MapPan,
  nextZoom: number,
  focusX: number,
  focusY: number,
  centerX: number,
  centerY: number,
): MapPan {
  if (prevZoom <= 0) return prevPan;
  const ratio = nextZoom / prevZoom;
  const visualX = centerX + prevPan.x;
  const visualY = centerY + prevPan.y;
  return {
    x: prevPan.x + (focusX - visualX) * (1 - ratio),
    y: prevPan.y + (focusY - visualY) * (1 - ratio),
  };
}

/**
 * 두 손가락 제스처. 시작할 때 집게 중심 아래의 지도 지점을 기억하고,
 * 손가락 간격으로 확대·축소한 뒤 그 지점이 지금 집게 중심 아래에 있게 한다.
 */
export function panForPinch(
  startZoom: number,
  startPan: MapPan,
  nextZoom: number,
  startMidX: number,
  startMidY: number,
  midX: number,
  midY: number,
  centerX: number,
  centerY: number,
): MapPan {
  if (startZoom <= 0) return startPan;
  const localX = (startMidX - (centerX + startPan.x)) / startZoom;
  const localY = (startMidY - (centerY + startPan.y)) / startZoom;
  return {
    x: midX - localX * nextZoom - centerX,
    y: midY - localY * nextZoom - centerY,
  };
}
