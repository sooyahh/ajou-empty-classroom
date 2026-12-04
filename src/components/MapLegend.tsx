interface MapLegendProps {
  /** 모바일 시트를 끄는 중이면 위치 애니메이션을 끕니다. */
  isSheetDragging: boolean;
  /** 모바일 시트를 끝까지 올리면 숨깁니다. */
  hideOnMobile: boolean;
}

/** 지도 왼쪽 아래 색 범례 (모바일: 시트 위에 붙어 움직임 / PC: 고정) */
export function MapLegend({ isSheetDragging, hideOnMobile }: MapLegendProps) {
  return (
    <>
      {/* Mobile Map Legend (Bottom-Left above sheet) */}
      <div
        style={{
          bottom: 'calc(var(--mobile-sheet-covered, 20px) + 12px)',
          opacity: 'var(--mobile-controls-opacity, 1)',
        }}
        className={`glass-pill pointer-events-none absolute left-3 z-20 inline-flex items-center gap-2.5 rounded-full px-3 py-1.5 text-[11.5px] font-medium text-grey-700 lg:hidden ${
          isSheetDragging
            ? 'transition-none'
            : 'transition-[bottom,opacity] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
        } ${hideOnMobile ? 'opacity-0' : ''}`}
      >
        <span className="inline-flex items-center gap-1">
          <i className="h-2 w-2 rounded-full bg-sage" aria-hidden="true" />
          여유
        </span>
        <span className="inline-flex items-center gap-1">
          <i className="h-2 w-2 rounded-full bg-ochre-dot" aria-hidden="true" />
          일부
        </span>
        <span className="inline-flex items-center gap-1">
          <i className="h-2 w-2 rounded-full bg-vermilion" aria-hidden="true" />
          만실
        </span>
      </div>

      {/* Desktop Map Legend (Bottom-Left) */}
      <div className="glass-pill pointer-events-none absolute bottom-4 left-5 z-30 hidden items-center gap-3.5 rounded-full px-3.5 py-2 text-[12.5px] font-medium text-grey-700 lg:flex">
        <span className="inline-flex items-center gap-1.5">
          <i className="h-2 w-2 rounded-full bg-sage" aria-hidden="true" />
          절반 이상 빔
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="h-2 w-2 rounded-full bg-ochre-dot" aria-hidden="true" />
          일부만 빔
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="h-2 w-2 rounded-full bg-vermilion" aria-hidden="true" />꽉 참
        </span>
      </div>
    </>
  );
}
