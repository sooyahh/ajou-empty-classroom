import { describe, expect, it } from 'vitest';
import {
  MOBILE_SHEET_COLLAPSED_PEEK_PX,
  MOBILE_SHEET_EXPANDED_TOP_PX,
  applySheetRubberBand,
  computeMobileMapMetrics,
  computeSheetSnapPoints,
  resolveNextSheetMode,
} from './mobileSheet';

describe('mobileSheet helpers', () => {
  it('computes ordered snap points across typical mobile stage heights', () => {
    for (const height of [560, 660, 800]) {
      const pts = computeSheetSnapPoints(height);
      expect(pts.expanded).toBe(MOBILE_SHEET_EXPANDED_TOP_PX);
      expect(pts.default).toBeGreaterThan(pts.expanded);
      expect(pts.collapsed).toBeGreaterThan(pts.default);
      expect(height - pts.collapsed).toBe(MOBILE_SHEET_COLLAPSED_PEEK_PX);
    }
  });

  it('handles zero or negative stage height safely', () => {
    const pts = computeSheetSnapPoints(0);
    expect(pts.expanded).toBeGreaterThanOrEqual(0);
    expect(pts.default).toBeGreaterThan(pts.expanded);
    expect(pts.collapsed).toBeGreaterThan(pts.default);
  });

  it('applies damped rubber-band only outside bounds', () => {
    expect(applySheetRubberBand(120, 0, 500)).toBe(120);
    expect(applySheetRubberBand(-50, 0, 500)).toBe(-10);
    expect(applySheetRubberBand(-300, 0, 500)).toBe(-24);
    expect(applySheetRubberBand(550, 0, 500)).toBe(510);
    expect(applySheetRubberBand(800, 0, 500)).toBe(524);
  });

  it('resolves nearest snap point on slow drag', () => {
    const snapPoints = computeSheetSnapPoints(700);
    expect(
      resolveNextSheetMode({
        currentY: 40,
        startMode: 'default',
        velocityY: 0.05,
        snapPoints,
      }),
    ).toBe('expanded');

    expect(
      resolveNextSheetMode({
        currentY: snapPoints.default + 20,
        startMode: 'expanded',
        velocityY: 0.1,
        snapPoints,
      }),
    ).toBe('default');

    expect(
      resolveNextSheetMode({
        currentY: snapPoints.collapsed - 15,
        startMode: 'default',
        velocityY: -0.05,
        snapPoints,
      }),
    ).toBe('collapsed');
  });

  it('steps one detent on moderate flick and jumps to extremes on strong flick', () => {
    const snapPoints = computeSheetSnapPoints(700);

    // Moderate flick down from expanded -> default
    expect(
      resolveNextSheetMode({
        currentY: 90,
        startMode: 'expanded',
        velocityY: 0.55,
        snapPoints,
      }),
    ).toBe('default');

    // Moderate flick up from collapsed -> default
    expect(
      resolveNextSheetMode({
        currentY: snapPoints.collapsed - 40,
        startMode: 'collapsed',
        velocityY: -0.55,
        snapPoints,
      }),
    ).toBe('default');

    // Strong flick down from expanded -> collapsed directly
    expect(
      resolveNextSheetMode({
        currentY: 120,
        startMode: 'expanded',
        velocityY: 1.3,
        snapPoints,
      }),
    ).toBe('collapsed');

    // Strong flick up from collapsed -> expanded directly
    expect(
      resolveNextSheetMode({
        currentY: snapPoints.collapsed - 50,
        startMode: 'collapsed',
        velocityY: -1.25,
        snapPoints,
      }),
    ).toBe('expanded');
  });

  it('computes mobile map shift and controls opacity', () => {
    const stageH = 700;
    const pts = computeSheetSnapPoints(stageH);

    const collapsed = computeMobileMapMetrics(stageH, pts.collapsed);
    expect(collapsed.coveredPx).toBe(MOBILE_SHEET_COLLAPSED_PEEK_PX);
    expect(collapsed.mapShiftPx).toBe(-Math.round(MOBILE_SHEET_COLLAPSED_PEEK_PX / 2));
    expect(collapsed.controlsOpacity).toBe(1);

    const expanded = computeMobileMapMetrics(stageH, pts.expanded);
    expect(expanded.coveredPx).toBe(stageH - MOBILE_SHEET_EXPANDED_TOP_PX);
    expect(expanded.controlsOpacity).toBe(0);
  });
});
