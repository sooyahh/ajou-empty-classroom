export type MobileSheetMode = 'collapsed' | 'default' | 'expanded';

/**
 * collapsed 상태에서 화면 하단에 남는 시트 높이(px):
 * 핸들(32px) + 검색창(~60px) + 필터 칩 상단 peek(~36px) ≈ 128px.
 * 검색창 아래로 필터 칩이 살짝 보이도록 해 빈 공간 낭비를 줄입니다.
 */
export const MOBILE_SHEET_COLLAPSED_PEEK_PX = 128;

/**
 * expanded 시 시트 상단이 멈추는 Y(px).
 * 상단 알약(≈44px) + pt(12px) + 여백(12px) ≈ 68px — 검색창·핸들이 헤더에 가려지지 않게 한다.
 */
export const MOBILE_SHEET_EXPANDED_TOP_PX = 68;

export function computeSheetSnapPoints(stageHeight: number): Record<MobileSheetMode, number> {
  const safeHeight = stageHeight > 0 ? stageHeight : 600;
  const expandedY = Math.min(MOBILE_SHEET_EXPANDED_TOP_PX, Math.max(0, safeHeight - 160));
  const defaultY = Math.max(
    expandedY + 80,
    Math.round(
      Math.max(
        190,
        Math.min(safeHeight * 0.36, 300, safeHeight - MOBILE_SHEET_COLLAPSED_PEEK_PX - 120),
      ),
    ),
  );
  const collapsedY = Math.min(
    Math.max(0, safeHeight - 64),
    Math.max(defaultY + 80, safeHeight - MOBILE_SHEET_COLLAPSED_PEEK_PX),
  );

  return {
    expanded: expandedY,
    default: defaultY,
    collapsed: collapsedY,
  };
}

export function applySheetRubberBand(
  rawY: number,
  minY: number,
  maxY: number,
  maxOvershoot = 24,
): number {
  if (rawY < minY) {
    return minY - Math.min(maxOvershoot, (minY - rawY) * 0.2);
  }
  if (rawY > maxY) {
    return maxY + Math.min(maxOvershoot, (rawY - maxY) * 0.2);
  }
  return rawY;
}

export function resolveNextSheetMode(params: {
  currentY: number;
  startMode: MobileSheetMode;
  velocityY: number;
  snapPoints: Record<MobileSheetMode, number>;
}): MobileSheetMode {
  const { currentY, startMode, velocityY, snapPoints } = params;
  const absVelocity = Math.abs(velocityY);

  // 강한 플릭: 방향 끝단으로 바로 점프
  if (absVelocity >= 1.05) {
    return velocityY > 0 ? 'collapsed' : 'expanded';
  }

  // 중간 속도 플릭: 시작 위치 기준 한 단계 이동 (이미 중간 지점을 크게 넘었으면 끝단으로)
  if (absVelocity >= 0.38) {
    if (velocityY > 0) {
      if (startMode === 'expanded') {
        const midToCollapsed = (snapPoints.default + snapPoints.collapsed) / 2;
        return currentY > midToCollapsed ? 'collapsed' : 'default';
      }
      return 'collapsed';
    }
    if (startMode === 'collapsed') {
      const midToExpanded = (snapPoints.expanded + snapPoints.default) / 2;
      return currentY < midToExpanded ? 'expanded' : 'default';
    }
    return 'expanded';
  }

  // 느린 드래그: 가장 가까운 스냅 포인트로 자석처럼 정렬
  const modes: MobileSheetMode[] = ['expanded', 'default', 'collapsed'];
  let bestMode: MobileSheetMode = 'default';
  let bestDist = Number.POSITIVE_INFINITY;
  for (const mode of modes) {
    const dist = Math.abs(snapPoints[mode] - currentY);
    if (dist < bestDist) {
      bestDist = dist;
      bestMode = mode;
    }
  }
  return bestMode;
}

export function computeMobileMapMetrics(
  stageHeight: number,
  sheetY: number,
): {
  coveredPx: number;
  mapShiftPx: number;
  controlsOpacity: number;
} {
  const safeHeight = stageHeight > 0 ? stageHeight : 600;
  const coveredPx = Math.max(0, safeHeight - sheetY);
  const mapShiftPx = -Math.round(Math.min(coveredPx, safeHeight * 0.58) / 2);
  const controlsOpacity =
    sheetY < 96 ? 0 : sheetY < 160 ? Number(((sheetY - 96) / 64).toFixed(2)) : 1;

  return { coveredPx, mapShiftPx, controlsOpacity };
}
