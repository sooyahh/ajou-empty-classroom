import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applySheetRubberBand,
  computeMobileMapMetrics,
  computeSheetSnapPoints,
  resolveNextSheetMode,
  type MobileSheetMode,
} from '../lib/mobileSheet';

/**
 * 모바일 하단 시트(강의실 목록)의 끌기·멈춤 위치·지도 가림 정도를 관리합니다.
 * `loading`이 끝나 시트가 화면에 붙은 뒤에 높이를 재고 위치를 맞춥니다.
 */
export function useMobileSheet(loading: boolean) {
  const [mobileSheetMode, setMobileSheetMode] = useState<MobileSheetMode>('default');
  const [isDraggingSheetHandle, setIsDraggingSheetHandle] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 1023px)').matches : false,
  );
  const [stageHeight, setStageHeight] = useState(() =>
    typeof window !== 'undefined' ? Math.max(420, window.innerHeight) : 640,
  );

  const mobileStageRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLElement | null>(null);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const sheetYRef = useRef(0);
  const mobileSheetModeRef = useRef<MobileSheetMode>(mobileSheetMode);
  mobileSheetModeRef.current = mobileSheetMode;

  const sheetDragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    source: 'handle' | 'header';
    startX: number;
    startY: number;
    startSheetY: number;
    lockedAxis: 'x' | 'y' | null;
    moved: boolean;
    lastY: number;
    lastTime: number;
    velocityY: number;
    startMode: MobileSheetMode;
  }>({
    active: false,
    pointerId: null,
    source: 'handle',
    startX: 0,
    startY: 0,
    startSheetY: 0,
    lockedAxis: null,
    moved: false,
    lastY: 0,
    lastTime: 0,
    velocityY: 0,
    startMode: 'default',
  });

  const sheetSnapPoints = useMemo(() => computeSheetSnapPoints(stageHeight), [stageHeight]);

  const applySheetYToDom = useCallback(
    (y: number) => {
      if (!isMobileViewport) return;
      if (sheetRef.current) {
        sheetRef.current.style.transform = `translate3d(0, ${y}px, 0)`;
      }
      if (mobileStageRef.current) {
        const { coveredPx, mapShiftPx, controlsOpacity } = computeMobileMapMetrics(stageHeight, y);
        mobileStageRef.current.style.setProperty('--mobile-sheet-covered', `${coveredPx}px`);
        mobileStageRef.current.style.setProperty('--mobile-map-shift', `${mapShiftPx}px`);
        mobileStageRef.current.style.setProperty('--mobile-controls-opacity', `${controlsOpacity}`);
      }
    },
    [isMobileViewport, stageHeight],
  );

  useEffect(() => {
    const mql = window.matchMedia('(max-width: 1023px)');
    const onChange = () => setIsMobileViewport(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!isMobileViewport || loading) return;
    const el = mobileStageRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientHeight > 0) setStageHeight(el.clientHeight);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isMobileViewport, loading]);

  useEffect(() => {
    if (!isMobileViewport) {
      sheetRef.current?.style.removeProperty('transform');
      if (mobileStageRef.current) {
        mobileStageRef.current.style.removeProperty('--mobile-sheet-covered');
        mobileStageRef.current.style.removeProperty('--mobile-map-shift');
        mobileStageRef.current.style.removeProperty('--mobile-controls-opacity');
      }
      return;
    }
    // 로딩이 끝나 시트가 마운트된 뒤에 스냅을 적용해야 한다.
    // (풀블리드 전환 후 stageHeight가 초기값과 같아도 이 effect가 다시 돌도록 loading을 deps에 포함한다.)
    if (loading || isDraggingSheetHandle) return;
    const targetY = sheetSnapPoints[mobileSheetMode];
    sheetYRef.current = targetY;
    applySheetYToDom(targetY);
  }, [
    isMobileViewport,
    loading,
    mobileSheetMode,
    sheetSnapPoints,
    isDraggingSheetHandle,
    applySheetYToDom,
  ]);

  const handleSheetHandlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (!isMobileViewport || e.button !== 0) return;
      sheetDragRef.current = {
        active: true,
        pointerId: e.pointerId,
        source: 'handle',
        startX: e.clientX,
        startY: e.clientY,
        startSheetY: sheetYRef.current,
        lockedAxis: 'y',
        moved: false,
        lastY: e.clientY,
        lastTime: performance.now(),
        velocityY: 0,
        startMode: mobileSheetModeRef.current,
      };
      setIsDraggingSheetHandle(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    },
    [isMobileViewport],
  );

  const handleSheetHeaderPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isMobileViewport || e.button !== 0) return;
      sheetDragRef.current = {
        active: true,
        pointerId: e.pointerId,
        source: 'header',
        startX: e.clientX,
        startY: e.clientY,
        startSheetY: sheetYRef.current,
        lockedAxis: null,
        moved: false,
        lastY: e.clientY,
        lastTime: performance.now(),
        velocityY: 0,
        startMode: mobileSheetModeRef.current,
      };
    },
    [isMobileViewport],
  );

  const handleSheetPointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const drag = sheetDragRef.current;
      if (!drag.active || drag.pointerId !== e.pointerId) return;

      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;

      if (drag.lockedAxis === null) {
        if (Math.hypot(dx, dy) < 6) return;
        if (Math.abs(dx) >= Math.abs(dy)) {
          drag.lockedAxis = 'x';
          drag.active = false;
          return;
        }
        drag.lockedAxis = 'y';
        drag.startY = e.clientY;
        drag.startSheetY = sheetYRef.current;
        drag.lastY = e.clientY;
        drag.lastTime = performance.now();
        setIsDraggingSheetHandle(true);
        if (dy > 0 && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }

      if (drag.lockedAxis !== 'y') return;
      if (Math.abs(e.clientY - drag.startY) > 6) {
        drag.moved = true;
      }

      const now = performance.now();
      const dt = Math.max(1, now - drag.lastTime);
      const instantV = (e.clientY - drag.lastY) / dt;
      drag.velocityY = drag.velocityY * 0.35 + instantV * 0.65;
      drag.lastY = e.clientY;
      drag.lastTime = now;

      const rawY = drag.startSheetY + (e.clientY - drag.startY);
      const nextY = applySheetRubberBand(rawY, sheetSnapPoints.expanded, sheetSnapPoints.collapsed);
      sheetYRef.current = nextY;
      applySheetYToDom(nextY);
    },
    [applySheetYToDom, sheetSnapPoints],
  );

  const handleSheetPointerEnd = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const drag = sheetDragRef.current;
      if (!drag.active || drag.pointerId !== e.pointerId) return;
      drag.active = false;

      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }

      if (drag.lockedAxis !== 'y') return;

      setIsDraggingSheetHandle(false);
      let nextMode: MobileSheetMode;
      if (drag.source === 'handle' && !drag.moved) {
        nextMode = drag.startMode === 'default' ? 'collapsed' : 'default';
      } else {
        nextMode = resolveNextSheetMode({
          currentY: sheetYRef.current,
          startMode: drag.startMode,
          velocityY: drag.velocityY,
          snapPoints: sheetSnapPoints,
        });
      }
      setMobileSheetMode(nextMode);
      sheetYRef.current = sheetSnapPoints[nextMode];
      applySheetYToDom(sheetYRef.current);
    },
    [applySheetYToDom, sheetSnapPoints],
  );

  const handleSheetHandleKeyDown = useCallback((e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setMobileSheetMode((prev) => (prev === 'default' ? 'collapsed' : 'default'));
    }
  }, []);

  useEffect(() => {
    if (!isMobileViewport || loading) return;
    const el = listScrollRef.current;
    if (!el) return;

    const touchState = {
      active: false,
      startX: 0,
      startY: 0,
      startSheetY: 0,
      locked: null as 'scroll' | 'sheet' | null,
      lastY: 0,
      lastTime: 0,
      velocityY: 0,
      startMode: 'default' as MobileSheetMode,
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      touchState.active = true;
      touchState.startX = t.clientX;
      touchState.startY = t.clientY;
      touchState.startSheetY = sheetYRef.current;
      touchState.locked = null;
      touchState.lastY = t.clientY;
      touchState.lastTime = performance.now();
      touchState.velocityY = 0;
      touchState.startMode = mobileSheetModeRef.current;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!touchState.active || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - touchState.startX;
      const dy = t.clientY - touchState.startY;

      if (touchState.locked === null) {
        if (Math.hypot(dx, dy) < 8) return;
        if (Math.abs(dx) >= Math.abs(dy)) {
          touchState.locked = 'scroll';
          return;
        }
        const pullingDownAtTop = el.scrollTop <= 0 && dy > 0;
        const pullingUpWhenNotExpanded = mobileSheetModeRef.current !== 'expanded' && dy < 0;
        if (pullingDownAtTop || pullingUpWhenNotExpanded) {
          touchState.locked = 'sheet';
          touchState.startY = t.clientY;
          touchState.startSheetY = sheetYRef.current;
          touchState.lastY = t.clientY;
          touchState.lastTime = performance.now();
          setIsDraggingSheetHandle(true);
        } else {
          touchState.locked = 'scroll';
          return;
        }
      }

      if (touchState.locked === 'sheet') {
        e.preventDefault();
        const now = performance.now();
        const dt = Math.max(1, now - touchState.lastTime);
        const instantV = (t.clientY - touchState.lastY) / dt;
        touchState.velocityY = touchState.velocityY * 0.35 + instantV * 0.65;
        touchState.lastY = t.clientY;
        touchState.lastTime = now;

        const rawY = touchState.startSheetY + (t.clientY - touchState.startY);
        const nextY = applySheetRubberBand(
          rawY,
          sheetSnapPoints.expanded,
          sheetSnapPoints.collapsed,
        );
        sheetYRef.current = nextY;
        applySheetYToDom(nextY);
      }
    };

    const onTouchEnd = () => {
      if (!touchState.active) return;
      touchState.active = false;
      if (touchState.locked === 'sheet') {
        setIsDraggingSheetHandle(false);
        const nextMode = resolveNextSheetMode({
          currentY: sheetYRef.current,
          startMode: touchState.startMode,
          velocityY: touchState.velocityY,
          snapPoints: sheetSnapPoints,
        });
        setMobileSheetMode(nextMode);
        sheetYRef.current = sheetSnapPoints[nextMode];
        applySheetYToDom(sheetYRef.current);
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [isMobileViewport, loading, sheetSnapPoints, applySheetYToDom]);

  return {
    mobileSheetMode,
    setMobileSheetMode,
    mobileSheetModeRef,
    isDraggingSheetHandle,
    isMobileViewport,
    stageHeight,
    mobileStageRef,
    sheetRef,
    listScrollRef,
    handleSheetHandlePointerDown,
    handleSheetHeaderPointerDown,
    handleSheetPointerMove,
    handleSheetPointerEnd,
    handleSheetHandleKeyDown,
  };
}
