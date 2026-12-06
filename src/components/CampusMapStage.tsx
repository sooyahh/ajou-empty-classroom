import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { CAMPUS_LANDMARKS, CAMPUS_MAP_NODES } from '../data/campusMapNodes';
import {
  clampZoom,
  nextWheelZoom,
  normalizeWheelDelta,
  panForPinch,
  panKeepingFocus,
  type MapPan,
} from '../lib/mapGesture';
import { TONE_TEXT, getEmptyTone, type EmptyTone } from './RatioRing';

interface BuildingStats {
  empty: number;
  total: number;
}

interface CampusMapStageProps {
  buildingStats: Record<string, BuildingStats>;
  selectedBuilding: string;
  onSelectBuilding: (code: string) => void;
  isSheetDragging?: boolean;
  hideMobileControls?: boolean;
}

const TONE_DOT: Record<EmptyTone, string> = {
  many: 'bg-sage',
  few: 'bg-ochre-dot',
  none: 'bg-vermilion',
};

/** 캠퍼스 일러스트가 시야를 채우도록 기본 줌을 살짝 키운다. */
const DEFAULT_ZOOM = 1.22;
const MIN_ZOOM = 1;
const MAX_ZOOM = 2.1;
/** 이 배율 이하에서는 빈 여백이 생기지 않게 이동을 잠근다. */
const PAN_LOCK_ZOOM = 1.02;
/** 군소 건물 숫자 배지가 드러나는 줌 임계값 */
const MINOR_LABEL_ZOOM = 1.45;
/** 마우스 휠 한 칸(약 100px)이 14% 안팎으로 변하도록. */
const WHEEL_ZOOM_INTENSITY = 0.0015;
/** 트랙패드 집기는 ctrl+휠로 들어오며 델타가 작아 조금 더 민감하게. */
const PINCH_WHEEL_INTENSITY = 0.01;

function clampPan(
  nx: number,
  ny: number,
  zoom: number,
  stage: HTMLElement | null,
  content: HTMLElement | null,
): MapPan {
  if (zoom <= PAN_LOCK_ZOOM) return { x: 0, y: 0 };
  const visibleArea = content?.parentElement;
  const stageW = visibleArea?.clientWidth ?? stage?.clientWidth ?? 0;
  const stageH = visibleArea?.clientHeight ?? stage?.clientHeight ?? 0;
  const baseW = content?.offsetWidth ?? 0;
  const baseH = content?.offsetHeight ?? 0;

  const maxOffsetX =
    stageW > 0 && baseW > 0 ? Math.max(0, (baseW * zoom - stageW) / 2) + 56 : (zoom - 1) * 320;
  const maxOffsetY =
    stageH > 0 && baseH > 0 ? Math.max(0, (baseH * zoom - stageH) / 2) + 56 : (zoom - 1) * 200;

  return {
    x: Math.max(-maxOffsetX, Math.min(maxOffsetX, nx)),
    y: Math.max(-maxOffsetY, Math.min(maxOffsetY, ny)),
  };
}

/** 이동·확대가 적용되기 전, 지도가 화면에서 놓이는 중심. */
function layoutCenterOf(content: HTMLElement | null) {
  const wrapper = content?.parentElement;
  if (!wrapper) return null;
  const rect = wrapper.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export function CampusMapStage({
  buildingStats,
  selectedBuilding,
  onSelectBuilding,
  isSheetDragging = false,
  hideMobileControls = false,
}: CampusMapStageProps) {
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [pan, setPan] = useState<MapPan>({ x: 0, y: 0 });
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(DEFAULT_ZOOM);
  const panRef = useRef<MapPan>({ x: 0, y: 0 });
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    startPan: MapPan;
    startMidX: number;
    startMidY: number;
    centerX: number;
    centerY: number;
  } | null>(null);

  const dragRef = useRef<{
    active: boolean;
    captured: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  }>({
    active: false,
    captured: false,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    moved: false,
  });

  const commitView = (nextZoom: number, nextPan: MapPan) => {
    zoomRef.current = nextZoom;
    panRef.current = nextPan;
    setZoom(nextZoom);
    setPan(nextPan);
  };

  const handleResetView = () => {
    commitView(DEFAULT_ZOOM, { x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // 두 손가락 확대는 터치 이벤트가 맡는다. 여기서 한 손가락 끌기를 다시 시작하면 집기가 끊긴다.
    if (pinchRef.current || pointersRef.current.size >= 2) {
      dragRef.current.active = false;
      dragRef.current.moved = true;
      return;
    }
    dragRef.current = {
      active: true,
      captured: false,
      startX: e.clientX,
      startY: e.clientY,
      originX: panRef.current.x,
      originY: panRef.current.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinchRef.current || pointersRef.current.size >= 2) {
      dragRef.current.active = false;
      dragRef.current.moved = true;
      return;
    }
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 5) {
      dragRef.current.moved = true;
      if (zoomRef.current > PAN_LOCK_ZOOM && !dragRef.current.captured) {
        dragRef.current.captured = true;
        setIsDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore if capture is unavailable
        }
      }
    }
    if (zoomRef.current > PAN_LOCK_ZOOM && dragRef.current.moved) {
      const nextPan = clampPan(
        dragRef.current.originX + dx,
        dragRef.current.originY + dy,
        zoomRef.current,
        stageRef.current,
        contentRef.current,
      );
      panRef.current = nextPan;
      setPan(nextPan);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    dragRef.current.captured = false;
    if (pinchRef.current || pointersRef.current.size > 0) {
      dragRef.current.active = false;
      return;
    }
    dragRef.current.active = false;
    setIsDragging(false);
  };

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let idleTimer = 0;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const dy = normalizeWheelDelta(event.deltaY, event.deltaMode, el.clientHeight || 800);
      const prevZoom = zoomRef.current;
      const prevPan = panRef.current;
      const nextZoom = nextWheelZoom(
        prevZoom,
        dy,
        event.ctrlKey ? PINCH_WHEEL_INTENSITY : WHEEL_ZOOM_INTENSITY,
        MIN_ZOOM,
        MAX_ZOOM,
      );
      const center = layoutCenterOf(contentRef.current);
      const raw = center
        ? panKeepingFocus(
            prevZoom,
            prevPan,
            nextZoom,
            event.clientX,
            event.clientY,
            center.x,
            center.y,
          )
        : prevPan;
      const nextPan = clampPan(raw.x, raw.y, nextZoom, stageRef.current, contentRef.current);
      if (
        Math.abs(nextZoom - prevZoom) < 0.0001 &&
        Math.abs(nextPan.x - prevPan.x) < 0.05 &&
        Math.abs(nextPan.y - prevPan.y) < 0.05
      ) {
        return;
      }
      zoomRef.current = nextZoom;
      panRef.current = nextPan;
      setZoom(nextZoom);
      setPan(nextPan);
      setIsDragging(true);
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        if (pointersRef.current.size === 0 && !pinchRef.current) setIsDragging(false);
      }, 140);
    };

    const rememberPinch = (touches: TouchList) => {
      const first = touches[0];
      const second = touches[1];
      const center = layoutCenterOf(contentRef.current);
      if (!first || !second || !center) return;
      const dist = Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
      pinchRef.current = {
        startDist: Math.max(dist, 1),
        startZoom: zoomRef.current,
        startPan: { ...panRef.current },
        startMidX: (first.clientX + second.clientX) / 2,
        startMidY: (first.clientY + second.clientY) / 2,
        centerX: center.x,
        centerY: center.y,
      };
      dragRef.current.active = false;
      dragRef.current.moved = true;
      setIsDragging(true);
    };

    const applyPinch = (touches: TouchList) => {
      const pinch = pinchRef.current;
      const first = touches[0];
      const second = touches[1];
      if (!pinch || !first || !second) return;
      const dist = Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
      const nextZoom = clampZoom(pinch.startZoom * (dist / pinch.startDist), MIN_ZOOM, MAX_ZOOM);
      const raw = panForPinch(
        pinch.startZoom,
        pinch.startPan,
        nextZoom,
        pinch.startMidX,
        pinch.startMidY,
        (first.clientX + second.clientX) / 2,
        (first.clientY + second.clientY) / 2,
        pinch.centerX,
        pinch.centerY,
      );
      const nextPan = clampPan(raw.x, raw.y, nextZoom, stageRef.current, contentRef.current);
      zoomRef.current = nextZoom;
      panRef.current = nextPan;
      setZoom(nextZoom);
      setPan(nextPan);
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length < 2) return;
      event.preventDefault();
      rememberPinch(event.touches);
    };

    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length < 2) return;
      event.preventDefault();
      if (!pinchRef.current) rememberPinch(event.touches);
      applyPinch(event.touches);
    };

    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length >= 2) {
        rememberPinch(event.touches);
        return;
      }
      if (!pinchRef.current) return;
      pinchRef.current = null;
      const remaining = event.touches[0];
      if (remaining) {
        dragRef.current = {
          active: true,
          captured: false,
          startX: remaining.clientX,
          startY: remaining.clientY,
          originX: panRef.current.x,
          originY: panRef.current.y,
          moved: true,
        };
        return;
      }
      dragRef.current.active = false;
      setIsDragging(false);
    };

    const stopBrowserGesture = (event: Event) => {
      event.preventDefault();
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    el.addEventListener('touchcancel', onTouchEnd);
    el.addEventListener('gesturestart', stopBrowserGesture);
    el.addEventListener('gesturechange', stopBrowserGesture);

    return () => {
      window.clearTimeout(idleTimer);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('gesturestart', stopBrowserGesture);
      el.removeEventListener('gesturechange', stopBrowserGesture);
    };
  }, []);

  const handleStageBackgroundClick = () => {
    if (dragRef.current.moved) return;
    if (selectedBuilding !== 'all') {
      onSelectBuilding('all');
    }
  };

  const hasSelection = selectedBuilding !== 'all';
  const pinCounterScale = 1 / Math.pow(zoom, 0.42);
  const showReset =
    Math.abs(zoom - DEFAULT_ZOOM) > 0.02 || hasSelection || pan.x !== 0 || pan.y !== 0;

  return (
    <div
      ref={stageRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onClick={handleStageBackgroundClick}
      className={`relative flex h-full w-full touch-none items-center justify-center overflow-hidden bg-map-bg select-none ${
        zoom > PAN_LOCK_ZOOM ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
      }`}
    >
      {/* Synchronized Isometric Image + Pin Layer */}
      <div
        style={{
          transform: 'translate3d(0, var(--mobile-map-shift, 0px), 0)',
        }}
        className={`h-full w-full lg:!transform-none lg:pr-[416px] xl:pr-[444px] ${
          isSheetDragging
            ? 'transition-none'
            : 'transition-transform duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
        }`}
      >
        <div className="flex h-full w-full items-center justify-center">
          <div
            ref={contentRef}
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            }}
            className={`relative aspect-[1800/1005] w-full max-w-[1180px] shrink-0 ${
              isDragging ? '' : 'transition-transform duration-150 ease-out'
            }`}
          >
            <img
              src={`${import.meta.env.BASE_URL}campus-map-official-3d.webp`}
              alt="아주대학교 3D 캠퍼스 미니어처 지도"
              draggable={false}
              fetchPriority="high"
              decoding="async"
              style={{
                WebkitMaskImage:
                  'linear-gradient(to bottom, transparent 0%, black 2.5%, black 97.5%, transparent 100%), linear-gradient(to right, transparent 0%, black 2.5%, black 97.5%, transparent 100%)',
                WebkitMaskComposite: 'source-in',
                maskImage:
                  'linear-gradient(to bottom, transparent 0%, black 2.5%, black 97.5%, transparent 100%), linear-gradient(to right, transparent 0%, black 2.5%, black 97.5%, transparent 100%)',
                maskComposite: 'intersect',
              }}
              className="map-image pointer-events-none block h-full w-full object-contain select-none"
            />

            {/* Non-interactive Campus Orientation Landmarks (Desktop / Tablet) */}
            {CAMPUS_LANDMARKS.map((lm) => (
              <div
                key={lm.id}
                style={{
                  left: `${lm.x}%`,
                  top: `${lm.y}%`,
                  transform: `translate(-50%, -50%) scale(${pinCounterScale})`,
                }}
                className="pointer-events-none absolute z-10 hidden rounded-full bg-[#2B302C]/55 px-2 py-0.5 text-[10px] font-medium tracking-tight whitespace-nowrap text-on-color/95 backdrop-blur-[2px] sm:block"
              >
                {lm.label}
              </div>
            ))}

            {/* Interactive Classroom Building Markers */}
            {CAMPUS_MAP_NODES.map((node) => {
              const stats = buildingStats[node.code];
              if (!stats) return null;

              const isSelected = selectedBuilding === node.code;
              const isHovered = hoveredCode === node.code;
              const tone = getEmptyTone(stats.empty, stats.total);
              const dimmed = hasSelection && !isSelected && !isHovered;
              const forceNamed = isSelected || isHovered;
              const minorNumbersVisible = zoom >= MINOR_LABEL_ZOOM;
              // major: 이름 핀 / minor: 기본은 초소형 점, 줌인 시 숫자만, 선택·호버 시 이름 핀
              const isCompactMajor = node.tier === 'major' && node.mobileCompact;

              const namedPin = (
                <>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11.5px] font-semibold whitespace-nowrap tabular-nums shadow-[var(--shadow-pin)] sm:gap-1.5 sm:px-2 sm:py-1 sm:text-[12px] ${
                      isSelected
                        ? 'bg-brand text-on-color shadow-[0_8px_22px_rgba(26,115,232,0.42)] ring-2 ring-on-color'
                        : 'bg-[rgba(255,255,255,0.94)] text-[#111827]'
                    }`}
                  >
                    <i
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        isSelected ? 'bg-on-color' : TONE_DOT[tone]
                      }`}
                    />
                    <span className="sm:hidden">
                      {isSelected ? node.shortLabel : node.mobileLabel}
                    </span>
                    <span className="hidden sm:inline">{node.shortLabel}</span>
                    <span
                      className={`font-bold tabular-nums ${
                        isSelected ? 'text-on-color' : TONE_TEXT[tone]
                      }`}
                    >
                      {stats.empty}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={`-mt-1 h-1.5 w-1.5 rotate-45 ${
                      isSelected ? 'bg-brand' : 'bg-white shadow-[1px_1px_2px_rgba(0,0,0,0.12)]'
                    }`}
                  />
                </>
              );

              const whisperDot = (
                <span
                  title={`${node.shortLabel} (${stats.empty}/${stats.total})`}
                  aria-hidden="true"
                  className={`block h-1.5 w-1.5 rounded-full opacity-65 shadow-[0_0_0_2px_rgba(255,255,255,0.75)] ${TONE_DOT[tone]}`}
                />
              );

              const numberBadge = (
                <span
                  title={`${node.shortLabel} (${stats.empty}/${stats.total})`}
                  className={`tabular-nums inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[rgba(255,255,255,0.94)] px-1.5 text-[10px] font-bold shadow-[var(--shadow-pin)] ${TONE_TEXT[tone]}`}
                >
                  {stats.empty}
                </span>
              );

              const renderPin = (preferNamed: boolean, allowCompactNumber: boolean) => {
                if (forceNamed || preferNamed) return namedPin;
                if (allowCompactNumber && minorNumbersVisible) return numberBadge;
                if (node.tier === 'minor' || isCompactMajor) return whisperDot;
                return namedPin;
              };

              return (
                <button
                  key={node.code}
                  type="button"
                  onMouseEnter={() => setHoveredCode(node.code)}
                  onMouseLeave={() => setHoveredCode((prev) => (prev === node.code ? null : prev))}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (dragRef.current.moved) return;
                    onSelectBuilding(isSelected ? 'all' : node.code);
                  }}
                  style={{
                    left: `${node.x}%`,
                    top: `${node.y}%`,
                    transform: `translate(-50%, ${node.tier === 'minor' && !forceNamed ? '-50%' : '-92%'}) scale(${
                      pinCounterScale * (isSelected ? 1.08 : isHovered ? 1.04 : 1)
                    })`,
                  }}
                  aria-label={`${node.shortLabel} 빈 강의실 ${stats.empty}곳 (전체 ${stats.total}곳)`}
                  className={`group absolute flex cursor-pointer flex-col items-center justify-center focus:outline-none ${
                    node.tier === 'minor' && !forceNamed ? 'min-h-[44px] min-w-[44px]' : ''
                  } ${
                    isSelected
                      ? 'z-30'
                      : isHovered
                        ? 'z-25'
                        : node.tier === 'major'
                          ? 'z-20'
                          : 'z-15'
                  } ${dimmed ? 'opacity-72 hover:opacity-100' : 'opacity-100'}`}
                >
                  {/* Mobile representation (< sm) */}
                  <span className="flex flex-col items-center sm:hidden">
                    {renderPin(node.tier === 'major' && !node.mobileCompact, true)}
                  </span>
                  {/* Desktop / Tablet representation (>= sm) */}
                  <span className="hidden sm:flex sm:flex-col sm:items-center">
                    {renderPin(node.tier === 'major', true)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 확대는 휠·두 손가락으로만. 화면을 움직였거나 건물을 고른 뒤에만 처음 보기로 돌아가는 버튼. */}
      {showReset && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          style={{
            bottom: 'calc(var(--mobile-sheet-covered, 20px) + 12px)',
            opacity: 'var(--mobile-controls-opacity, 1)',
          }}
          className={`glass-pill absolute right-3 z-30 flex items-center rounded-full p-1 lg:right-[428px] lg:!bottom-4 lg:!opacity-100 xl:right-[456px] ${
            isSheetDragging
              ? 'transition-none'
              : 'transition-[bottom,opacity] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
          } ${hideMobileControls ? 'pointer-events-none lg:pointer-events-auto' : ''}`}
        >
          <button
            type="button"
            onClick={() => {
              handleResetView();
              if (hasSelection) onSelectBuilding('all');
            }}
            className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[12px] font-medium text-grey-700 hover:bg-grey-100"
          >
            <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
            전체
          </button>
        </div>
      )}
    </div>
  );
}
