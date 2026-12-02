import { useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { CAMPUS_LANDMARKS, CAMPUS_MAP_NODES } from '../data/campusMapNodes';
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
/** 군소 건물 숫자 배지가 드러나는 줌 임계값 */
const MINOR_LABEL_ZOOM = 1.45;

export function CampusMapStage({
  buildingStats,
  selectedBuilding,
  onSelectBuilding,
  isSheetDragging = false,
  hideMobileControls = false,
}: CampusMapStageProps) {
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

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

  const clampPan = (nx: number, ny: number, z: number) => {
    if (z <= 1.02) return { x: 0, y: 0 };
    const stageW = stageRef.current?.clientWidth ?? 0;
    const stageH = stageRef.current?.clientHeight ?? 0;
    const baseW = contentRef.current?.offsetWidth ?? 0;
    const baseH = contentRef.current?.offsetHeight ?? 0;

    const maxOffsetX =
      stageW > 0 && baseW > 0 ? Math.max(0, (baseW * z - stageW) / 2) + 56 : (z - 1) * 320;
    const maxOffsetY =
      stageH > 0 && baseH > 0 ? Math.max(0, (baseH * z - stageH) / 2) + 56 : (z - 1) * 200;

    return {
      x: Math.max(-maxOffsetX, Math.min(maxOffsetX, nx)),
      y: Math.max(-maxOffsetY, Math.min(maxOffsetY, ny)),
    };
  };

  const handleZoomStep = (delta: number) => {
    setZoom((prev) => {
      const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((prev + delta).toFixed(2))));
      setPan((p) => clampPan(p.x, p.y, next));
      return next;
    });
  };

  const handleResetView = () => {
    setZoom(DEFAULT_ZOOM);
    setPan({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    dragRef.current = {
      active: true,
      captured: false,
      startX: e.clientX,
      startY: e.clientY,
      originX: pan.x,
      originY: pan.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 5) {
      dragRef.current.moved = true;
      if (zoom > 1.02 && !dragRef.current.captured) {
        dragRef.current.captured = true;
        setIsDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore if capture is unavailable
        }
      }
    }
    if (zoom > 1.02 && dragRef.current.moved) {
      setPan(clampPan(dragRef.current.originX + dx, dragRef.current.originY + dy, zoom));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current.captured) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
    }
    dragRef.current.active = false;
    dragRef.current.captured = false;
    setIsDragging(false);
  };

  const handleStageBackgroundClick = () => {
    if (dragRef.current.moved) return;
    if (selectedBuilding !== 'all') {
      onSelectBuilding('all');
    }
  };

  const hasSelection = selectedBuilding !== 'all';
  const pinCounterScale = 1 / Math.pow(zoom, 0.42);
  const showReset = Math.abs(zoom - DEFAULT_ZOOM) > 0.02 || hasSelection || pan.x !== 0 || pan.y !== 0;

  return (
    <div
      ref={stageRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onClick={handleStageBackgroundClick}
      className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-map-bg select-none ${
        zoom > 1.02 ? 'touch-none cursor-grab active:cursor-grabbing' : 'cursor-default'
      }`}
    >
      {/* Synchronized Isometric Image + Pin Layer */}
      <div
        style={{
          transform: 'translate3d(0, var(--mobile-map-shift, 0px), 0)',
        }}
        className={`flex h-full w-full items-center justify-center lg:!transform-none ${
          isSheetDragging
            ? 'transition-none'
            : 'transition-transform duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
        }`}
      >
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
                  className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[12px] font-semibold whitespace-nowrap tabular-nums shadow-[var(--shadow-pin)] ${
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
                  <span className="sm:hidden">{isSelected ? node.shortLabel : node.mobileLabel}</span>
                  <span className="hidden sm:inline">{node.shortLabel}</span>
                  <span
                    className={`font-bold tabular-nums ${
                      isSelected
                        ? 'text-on-color'
                        : stats.empty > 0
                          ? 'text-[var(--color-free)]'
                          : TONE_TEXT[tone]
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
                className={`tabular-nums inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[rgba(255,255,255,0.94)] px-1.5 text-[10px] font-bold shadow-[var(--shadow-pin)] ${
                  stats.empty > 0 ? 'text-[var(--color-free)]' : TONE_TEXT[tone]
                }`}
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
                  transform: `translate(-50%, -92%) scale(${
                    pinCounterScale * (isSelected ? 1.08 : isHovered ? 1.04 : 1)
                  })`,
                }}
                aria-label={`${node.shortLabel} 빈 강의실 ${stats.empty}곳 (전체 ${stats.total}곳)`}
                className={`group absolute flex cursor-pointer flex-col items-center focus:outline-none ${
                  isSelected ? 'z-30' : isHovered ? 'z-25' : node.tier === 'major' ? 'z-20' : 'z-15'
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

      {/* Zoom & Reset Controls (Bottom-Right) */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          bottom: 'calc(var(--mobile-sheet-covered, 20px) + 12px)',
          opacity: 'var(--mobile-controls-opacity, 1)',
        }}
        className={`absolute right-3 z-30 flex items-center gap-1 rounded-full bg-white/90 p-1 shadow-[0_3px_14px_rgba(25,31,40,0.1)] ring-1 ring-black/6 backdrop-blur-md lg:right-4 lg:!bottom-4 lg:!opacity-100 ${
          isSheetDragging
            ? 'transition-none'
            : 'transition-[bottom,opacity] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
        } ${hideMobileControls ? 'pointer-events-none lg:pointer-events-auto' : ''}`}
      >
        {showReset && (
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
        )}
        <button
          type="button"
          onClick={() => handleZoomStep(-0.35)}
          disabled={zoom <= MIN_ZOOM}
          aria-label="지도 축소"
          className="flex h-7 w-7 items-center justify-center rounded-full text-grey-700 hover:bg-grey-100 disabled:opacity-35"
        >
          <Minus className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
        <button
          type="button"
          onClick={() => handleZoomStep(0.35)}
          disabled={zoom >= MAX_ZOOM}
          aria-label="지도 확대"
          className="flex h-7 w-7 items-center justify-center rounded-full text-grey-700 hover:bg-grey-100 disabled:opacity-35"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      </div>
    </div>
  );
}
