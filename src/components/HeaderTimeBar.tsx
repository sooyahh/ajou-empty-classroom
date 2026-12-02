import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Bell, CalendarDays, ChevronDown, X } from 'lucide-react';
import { DAY_KEYS, DAY_LABELS, type DayKey } from '../types/timetable';
import { formatMinutes } from '../lib/availability';

const MY_TIMETABLE_HINT_DISMISSED_KEY = 'ajou_empty_my_timetable_hint_dismissed_v1';

function loadTimetableHintDismissed(): boolean {
  try {
    return localStorage.getItem(MY_TIMETABLE_HINT_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

function formatKoreanDate(ymd: string, day: DayKey): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return `${m}월 ${d}일 ${DAY_LABELS[day]}요일`;
}

interface TimeSelectorProps {
  isLive: boolean;
  selectedDate: string; // YYYY-MM-DD
  selectedDay: DayKey;
  queryMin: number;
  onSelectDate: (ymd: string) => void;
  onSelectDay: (day: DayKey) => void;
  onChangeMinutes: (minutes: number) => void;
  onShiftMinutes: (delta: number) => void;
  onResetLive: () => void;
  /** desktop: 목록 패널 맨 위 알약 버튼 + 떠 있는 패널, mobile: 지도 위 플로팅 칩, mobile-inline: 헤더 안 인라인 */
  variant: 'desktop' | 'mobile' | 'mobile-inline';
}

/** 조회 기준 시각(요일·날짜·시각) 선택기 */
export function TimeSelector({
  isLive,
  selectedDate,
  selectedDay,
  queryMin,
  onSelectDate,
  onSelectDay,
  onChangeMinutes,
  onShiftMinutes,
  onResetLive,
  variant,
}: TimeSelectorProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const timeStr = formatMinutes(queryMin);
  const label = `${formatKoreanDate(selectedDate, selectedDay)} ${timeStr} 기준`;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleTimeInput = (value: string) => {
    const [hStr, mStr] = value.split(':');
    const h = Number(hStr);
    const m = Number(mStr);
    if (!Number.isNaN(h) && !Number.isNaN(m)) {
      onChangeMinutes(h * 60 + m);
    }
  };

  const timePanel = open && (
    <div
      className={`space-y-3 rounded-[var(--radius-card)] bg-surface p-4 shadow-[var(--shadow-floating)] ${
        variant === 'desktop'
          ? 'absolute top-full left-0 z-40 mt-2 w-[348px]'
          : variant === 'mobile'
            ? 'absolute top-full left-0 z-40 mt-2 w-[min(348px,calc(100vw-2rem))]'
            : 'mt-2 w-full'
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold text-grey-800">조회 시각 설정</span>
        {!isLive && (
          <button
            type="button"
            onClick={() => {
              onResetLive();
              setOpen(false);
            }}
            className="text-[13px] font-medium text-brand hover:underline"
          >
            지금 시각으로 복귀
          </button>
        )}
      </div>

      <div className="flex rounded-[10px] bg-grey-100 p-1">
        {DAY_KEYS.map((day) => {
          const active = selectedDay === day;
          return (
            <button
              key={day}
              type="button"
              onClick={() => onSelectDay(day)}
              className={`h-8 flex-1 rounded-[8px] text-[14px] ${
                active
                  ? 'bg-white font-semibold text-grey-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'text-grey-600 hover:text-grey-900'
              }`}
            >
              {DAY_LABELS[day]}
            </button>
          );
        })}
      </div>

      <div className="flex gap-2">
        <input
          type="date"
          aria-label="기준 날짜 선택"
          value={selectedDate}
          onChange={(e) => {
            if (e.target.value) onSelectDate(e.target.value);
          }}
          className="h-10 flex-1 rounded-[10px] border border-grey-200 bg-white px-3 text-[14px] text-grey-900 focus:border-brand focus:outline-none"
        />
        <input
          type="time"
          aria-label="기준 시각 선택"
          value={timeStr}
          onChange={(e) => handleTimeInput(e.target.value)}
          className="h-10 flex-1 rounded-[10px] border border-grey-200 bg-white px-3 text-[14px] text-grey-900 focus:border-brand focus:outline-none"
        />
      </div>

      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={() => onShiftMinutes(-30)}
          className="h-8 flex-1 rounded-full border border-grey-200 bg-white text-[13px] font-medium text-grey-700 hover:bg-grey-100"
        >
          -30분
        </button>
        <button
          type="button"
          onClick={() => onShiftMinutes(30)}
          className="h-8 flex-1 rounded-full border border-grey-200 bg-white text-[13px] font-medium text-grey-700 hover:bg-grey-100"
        >
          +30분
        </button>
        <button
          type="button"
          onClick={() => onShiftMinutes(60)}
          className="h-8 flex-1 rounded-full border border-grey-200 bg-white text-[13px] font-medium text-grey-700 hover:bg-grey-100"
        >
          +1시간
        </button>
      </div>
    </div>
  );

  if (variant === 'mobile') {
    return (
      <div ref={containerRef} className="relative inline-flex max-w-full">
        <div className="inline-flex max-w-full items-center gap-1.5">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className={`inline-flex h-8 max-w-full items-center gap-1 rounded-full px-3 text-[12.5px] font-semibold whitespace-nowrap shadow-[var(--shadow-floating)] backdrop-blur-[14px] transition-colors ${
              isLive
                ? 'bg-[rgba(255,255,255,0.82)] text-grey-800 hover:bg-white/92'
                : 'bg-brand-soft/90 text-brand hover:bg-brand-border/80'
            }`}
          >
            <span className="truncate">{label}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-grey-500 transition-transform ${open ? 'rotate-180' : ''}`}
              strokeWidth={1.75}
            />
          </button>
          {!isLive && (
            <button
              type="button"
              onClick={onResetLive}
              className="inline-flex h-8 items-center rounded-full bg-[rgba(255,255,255,0.82)] px-2.5 text-[12px] font-medium whitespace-nowrap text-grey-600 shadow-[var(--shadow-floating)] backdrop-blur-[14px] hover:text-grey-900"
            >
              지금
            </button>
          )}
        </div>
        {timePanel}
      </div>
    );
  }

  return (
    <div ref={containerRef} className={variant === 'desktop' ? 'relative' : ''}>
      {variant === 'desktop' ? (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className={`inline-flex h-8 items-center gap-1 rounded-full px-3 text-[14px] font-semibold whitespace-nowrap transition-colors ${
              isLive
                ? 'bg-grey-100 text-grey-900 hover:bg-grey-200'
                : 'bg-brand-soft text-brand hover:bg-brand-border'
            }`}
          >
            {label}
            <ChevronDown
              className={`h-4 w-4 text-grey-500 transition-transform ${open ? 'rotate-180' : ''}`}
              strokeWidth={1.75}
            />
          </button>
          {!isLive && (
            <button
              type="button"
              onClick={onResetLive}
              className="text-[13px] font-medium whitespace-nowrap text-grey-500 underline-offset-2 hover:text-grey-900 hover:underline"
            >
              지금으로
            </button>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2 text-[13px]">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className={`inline-flex items-center gap-0.5 font-medium ${
              isLive ? 'text-grey-600' : 'text-brand'
            }`}
          >
            <span>{label}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
              strokeWidth={1.75}
            />
          </button>
          {!isLive && (
            <button
              type="button"
              onClick={onResetLive}
              className="text-grey-500 underline-offset-2 hover:underline"
            >
              지금
            </button>
          )}
        </div>
      )}
      {timePanel}
    </div>
  );
}

interface HeaderTimeBarProps {
  irregularCount: number;
  /** 내 시간표에 등록된 과목·일정 수 */
  myTimetableCount: number;
  onOpenMyTimetable: () => void;
  onOpenEventsDrawer: () => void;
  onOpenRegisterModal: () => void;
  /** 모바일 헤더 아래 별도 플로팅 칩으로 렌더할 시각 선택기 */
  mobileTimeSelector: ReactNode;
  /** 바텀시트가 올라온(half/full) 상태면 날짜 칩을 숨긴다 */
  hideMobileTimeChip?: boolean;
}

const MOBILE_PILL =
  'pointer-events-auto inline-flex h-11 items-center rounded-full bg-[rgba(255,255,255,0.85)] shadow-[var(--shadow-floating)] backdrop-blur-[14px]';

export function HeaderTimeBar({
  irregularCount,
  myTimetableCount,
  onOpenMyTimetable,
  onOpenEventsDrawer,
  onOpenRegisterModal,
  mobileTimeSelector,
  hideMobileTimeChip = false,
}: HeaderTimeBarProps) {
  const iconSrc = `${import.meta.env.BASE_URL}icon.svg`;
  const [hintDismissed, setHintDismissed] = useState(loadTimetableHintDismissed);
  const showTimetableHint = myTimetableCount === 0 && !hintDismissed;

  const dismissHint = () => {
    setHintDismissed(true);
    try {
      localStorage.setItem(MY_TIMETABLE_HINT_DISMISSED_KEY, '1');
    } catch {
      // 저장이 막힌 환경에서는 이번 방문 동안만 숨긴다
    }
  };

  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-30 px-3 pt-3 lg:px-5 lg:pt-5">
      {/* Mobile: 좌·우 독립 글래스 알약 + 날짜 칩 */}
      <div className="lg:hidden">
        <div className="pointer-events-none flex items-center justify-between gap-2">
          <h1
            className={`${MOBILE_PILL} gap-1.5 py-0 pr-3 pl-2 text-[15px] font-bold tracking-tight whitespace-nowrap text-grey-900`}
          >
            <img src={iconSrc} alt="" className="h-5 w-5 shrink-0" />
            아주 빈강의실
          </h1>
          <div className={`${MOBILE_PILL} gap-2.5 py-0 pr-1.5 pl-3`}>
            <button
              type="button"
              onClick={onOpenMyTimetable}
              aria-label={`시간표${myTimetableCount > 0 ? ` ${myTimetableCount}` : ''}`}
              className="tactile-press relative inline-flex h-9 w-9 items-center justify-center rounded-full text-grey-700 hover:bg-black/5"
            >
              <CalendarDays className="h-4 w-4" strokeWidth={1.75} />
              {myTimetableCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-on-color tabular-nums">
                  {myTimetableCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={onOpenEventsDrawer}
              aria-label={`공지 ${irregularCount}`}
              className="tactile-press relative inline-flex h-9 w-9 items-center justify-center rounded-full text-grey-700 hover:bg-black/5"
            >
              <Bell className="h-4 w-4" strokeWidth={1.75} />
              <span className="absolute -top-0.5 -right-0.5 inline-flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-grey-800 px-1 text-[10px] font-bold text-on-color tabular-nums ring-2 ring-white">
                {irregularCount > 99 ? '99+' : irregularCount}
              </span>
            </button>
            <button
              type="button"
              onClick={onOpenRegisterModal}
              className="tactile-press inline-flex h-9 items-center rounded-full bg-brand px-2.5 text-[12px] font-semibold whitespace-nowrap text-on-color"
            >
              일정 등록
            </button>
          </div>
        </div>
        <div
          className={`mt-2 flex flex-col items-start gap-1.5 px-0.5 transition-opacity duration-200 ${
            hideMobileTimeChip
              ? 'pointer-events-none opacity-0'
              : 'pointer-events-auto opacity-100'
          }`}
        >
          {mobileTimeSelector}
          {showTimetableHint && (
            <div className="relative inline-flex max-w-[calc(100vw-1.5rem)] items-center rounded-[12px] bg-[rgba(255,255,255,0.9)] py-2 pr-8 pl-3 text-[12px] leading-none whitespace-nowrap text-grey-700 shadow-[var(--shadow-floating)] backdrop-blur-[14px]">
              시간표를 등록하면 공강 빈 강의실을 바로 볼 수 있어요
              <button
                type="button"
                onClick={dismissHint}
                aria-label="시간표 안내 닫기"
                className="absolute top-1/2 right-1 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-grey-500 hover:bg-grey-100 hover:text-grey-900"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Desktop: 지도 위 좌상단 로고, 우상단 동작 버튼 */}
      <div className="hidden lg:flex lg:items-start lg:justify-between">
        <h1 className="pointer-events-auto inline-flex items-center gap-2.5 rounded-[14px] bg-white/95 py-2 pr-4 pl-2.5 text-[16px] font-extrabold tracking-tight whitespace-nowrap text-grey-900 shadow-[var(--shadow-floating)] backdrop-blur-md">
          <img src={iconSrc} alt="" className="h-7 w-7" />
          아주 빈강의실
        </h1>
        <div className="pointer-events-auto inline-flex items-center gap-2">
          <div className="relative">
            <button
              type="button"
              onClick={onOpenMyTimetable}
              className="tactile-press h-10 rounded-[12px] bg-white/95 px-4 text-[14px] font-semibold whitespace-nowrap text-grey-700 shadow-[var(--shadow-floating)] backdrop-blur-md transition-colors hover:bg-white"
            >
              내 시간표
              {myTimetableCount > 0 && <span className="ml-1 text-brand">{myTimetableCount}</span>}
            </button>
            {showTimetableHint && (
              <div
                role="status"
                className="absolute top-full left-0 z-30 mt-2 w-[236px] rounded-[12px] bg-white/98 py-2.5 pr-8 pl-3 text-[12.5px] leading-snug text-grey-700 shadow-[0_6px_20px_rgba(25,31,40,0.12)] ring-1 ring-black/8 backdrop-blur-md"
              >
                <span
                  aria-hidden="true"
                  className="absolute -top-1 left-6 h-2 w-2 rotate-45 border-t border-l border-black/8 bg-white/98"
                />
                시간표를 등록하면 공강 빈 강의실을 바로 볼 수 있어요
                <button
                  type="button"
                  onClick={dismissHint}
                  aria-label="시간표 안내 닫기"
                  className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full text-grey-400 hover:bg-grey-100 hover:text-grey-700"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenEventsDrawer}
            className="tactile-press h-10 rounded-[12px] bg-white/95 px-4 text-[14px] font-semibold whitespace-nowrap text-grey-700 shadow-[var(--shadow-floating)] backdrop-blur-md transition-colors hover:bg-white"
          >
            공지·제보 <span className="ml-0.5 text-grey-500">{irregularCount}</span>
          </button>
          <button
            type="button"
            onClick={onOpenRegisterModal}
            className="tactile-press h-10 rounded-[12px] bg-brand px-4 text-[14px] font-semibold whitespace-nowrap text-on-color shadow-[0_6px_18px_rgba(26,115,232,0.28)] transition-colors hover:bg-brand-hover"
          >
            일정 등록
          </button>
        </div>
      </div>
    </header>
  );
}
