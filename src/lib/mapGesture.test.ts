import { describe, expect, it } from 'vitest';
import {
  clampZoom,
  nextWheelZoom,
  normalizeWheelDelta,
  panForPinch,
  panKeepingFocus,
} from './mapGesture';

describe('mapGesture', () => {
  it('휠을 위로 굴리면 확대되고 아래로 굴리면 축소된다', () => {
    expect(nextWheelZoom(1.2, -100, 0.0015, 1, 2.1)).toBeGreaterThan(1.2);
    expect(nextWheelZoom(1.2, 100, 0.0015, 1, 2.1)).toBeLessThan(1.2);
  });

  it('확대 배율은 최소·최대를 넘지 않는다', () => {
    expect(clampZoom(0.2, 1, 2.1)).toBe(1);
    expect(nextWheelZoom(2.05, -400, 0.0015, 1, 2.1)).toBe(2.1);
    expect(nextWheelZoom(1.02, 400, 0.0015, 1, 2.1)).toBe(1);
  });

  it('줄 단위 휠 델타는 픽셀로 바꾼다', () => {
    expect(normalizeWheelDelta(3, 1, 800)).toBe(48);
    expect(normalizeWheelDelta(1, 2, 800)).toBe(800);
    expect(normalizeWheelDelta(12, 0, 800)).toBe(12);
  });

  it('커서가 있는 곳이 확대 후에도 그 자리를 유지하도록 지도를 민다', () => {
    const pan = panKeepingFocus(1, { x: 0, y: 0 }, 2, 100, 40, 0, 0);
    expect(pan.x).toBeCloseTo(-100);
    expect(pan.y).toBeCloseTo(-40);
  });

  it('배율이 그대로면 지도 위치도 그대로다', () => {
    const pan = panKeepingFocus(1.4, { x: 12, y: -8 }, 1.4, 80, 20, 10, 10);
    expect(pan).toEqual({ x: 12, y: -8 });
  });

  it('두 손가락을 옮기면 그 만큼 지도가 따라온다', () => {
    const pan = panForPinch(1, { x: 0, y: 0 }, 1, 10, 10, 30, 46, 0, 0);
    expect(pan.x).toBeCloseTo(20);
    expect(pan.y).toBeCloseTo(36);
  });

  it('손가락을 벌리기만 하면 휠로 그 지점을 확대한 것과 같다', () => {
    const focused = panKeepingFocus(1, { x: 16, y: -4 }, 2, 80, 30, 0, 0);
    const pinched = panForPinch(1, { x: 16, y: -4 }, 2, 80, 30, 80, 30, 0, 0);
    expect(pinched.x).toBeCloseTo(focused.x);
    expect(pinched.y).toBeCloseTo(focused.y);
  });
});
