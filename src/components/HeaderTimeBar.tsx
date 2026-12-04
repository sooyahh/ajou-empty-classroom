import { useEffect, useRef, useState } from 'react';
import { Bell, ChevronDown, X } from 'lucide-react';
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
  /** desktop: 목록 패널 맨 위 알약 버튼, mobile: 지도 위 플로팅 칩, mobile-inline: 헤더 안 인라인, sheet: 시트 상단 시안 A 통합 시간 바 */
  variant: 'desktop' | 'mobile' | 'mobile-inline' | 'sheet';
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
      className={`space-y-3 rounded-[var(--radius-card)] bg-white/95 p-4 shadow-[var(--shadow-floating)] ring-1 ring-black/5 backdrop-blur-xl ${
        variant === 'desktop' || variant === 'sheet'
          ? 'absolute top-full left-0 z-40 mt-2 w-[min(348px,calc(100vw-2.5rem))]'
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

  if (variant === 'sheet') {
    return (
      <div ref={containerRef} className="relative flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={`tactile-press inline-flex h-8 min-w-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-bold whitespace-nowrap transition-colors ${
            isLive
              ? 'bg-brand-soft text-brand hover:bg-brand-border/70'
              : 'bg-brand text-on-color hover:bg-brand-hover'
          }`}
        >
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${isLive ? 'bg-sage' : 'bg-on-color'}`}
            aria-hidden="true"
          />
          <span className="tabular-nums truncate">
            {isLive
              ? `지금 ${timeStr}`
              : `${formatKoreanDate(selectedDate, selectedDay).replace(/요일$/, '')} ${timeStr}`}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 transition-transform ${
              isLive ? 'text-brand' : 'text-on-color/85'
            } ${open ? 'rotate-180' : ''}`}
            strokeWidth={2}
          />
        </button>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onShiftMinutes(30)}
            className="tactile-press h-8 rounded-full bg-white/65 px-2.5 text-[12px] font-semibold text-grey-800 ring-1 ring-white/80 hover:bg-white/90"
          >
            +30분
          </button>
          <button
            type="button"
            onClick={() => onShiftMinutes(60)}
            className="tactile-press h-8 rounded-full bg-white/65 px-2.5 text-[12px] font-semibold text-grey-800 ring-1 ring-white/80 hover:bg-white/90"
          >
            +1시간
          </button>
          {!isLive && (
            <button
              type="button"
              onClick={onResetLive}
              className="tactile-press h-8 rounded-full px-2 text-[12px] font-semibold text-brand hover:bg-brand-soft/60"
            >
              지금으로
            </button>
          )}
        </div>
        {timePanel}
      </div>
    );
  }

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
}

const MOBILE_PILL = 'glass-pill pointer-events-auto inline-flex h-10 items-center rounded-full';

export function HeaderTimeBar({
  irregularCount,
  myTimetableCount,
  onOpenMyTimetable,
  onOpenEventsDrawer,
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
    <header className="pointer-events-none absolute inset-x-0 top-0 z-30 px-3 pt-3 lg:px-5 lg:pt-4 lg:pr-[428px] xl:pr-[456px]">
      {/* Mobile: 좌측 브랜드 알약 + 우측 공지·내 공강 찾기 주연 버튼 */}
      <div className="lg:hidden">
        <div className="pointer-events-none flex items-center justify-between gap-2">
          <h1
            className={`${MOBILE_PILL} gap-1.5 py-0 pr-3.5 pl-2.5 text-[14.5px] font-extrabold tracking-tight whitespace-nowrap text-grey-900`}
          >
            <img src={iconSrc} alt="" className="h-5 w-5 shrink-0" />
            아주 빈강의실
          </h1>
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenEventsDrawer}
              aria-label={`공지·제보 ${irregularCount}건`}
              className="glass-pill tactile-press relative inline-flex h-10 w-10 items-center justify-center rounded-full text-grey-800 hover:bg-white/85"
            >
              <Bell className="h-[18px] w-[18px]" strokeWidth={1.85} />
              {irregularCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-brand ring-2 ring-white/90"
                />
              )}
            </button>
            <button
              type="button"
              onClick={onOpenMyTimetable}
              className="tactile-press inline-flex h-10 items-center gap-1.5 rounded-full bg-brand px-3.5 text-[13px] font-bold whitespace-nowrap text-on-color shadow-[0_4px_14px_rgba(26,115,232,0.3)] hover:bg-brand-hover"
            >
              <span>내 공강 찾기</span>
              {myTimetableCount > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-white/25 px-1 text-[11px] font-extrabold tabular-nums">
                  {myTimetableCount}
                </span>
              )}
            </button>
          </div>
        </div>
        {showTimetableHint && (
          <div className="pointer-events-auto mt-2 flex justify-end">
            <div className="glass-pill relative inline-flex max-w-[calc(100vw-1.5rem)] items-center rounded-[12px] py-2 pr-8 pl-3 text-[12px] leading-none whitespace-nowrap text-grey-800">
              시간표를 등록하면 공강 빈 강의실을 바로 볼 수 있어요
              <button
                type="button"
                onClick={dismissHint}
                aria-label="시간표 안내 닫기"
                className="absolute top-1/2 right-1 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-grey-500 hover:bg-grey-200/70 hover:text-grey-900"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Desktop: 지도 위 좌상단 로고, 우상단 공지·내 시간표 주연 버튼 */}
      <div className="hidden lg:flex lg:items-start lg:justify-between">
        <h1 className="glass-pill pointer-events-auto inline-flex items-center gap-2.5 rounded-[14px] py-2 pr-4 pl-2.5 text-[16px] font-extrabold tracking-tight whitespace-nowrap text-grey-900">
          <img src={iconSrc} alt="" className="h-7 w-7" />
          아주 빈강의실
        </h1>
        <div className="pointer-events-auto inline-flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenEventsDrawer}
            className="glass-pill tactile-press inline-flex h-10 items-center gap-1.5 rounded-[12px] px-4 text-[14px] font-semibold whitespace-nowrap text-grey-800 transition-colors hover:bg-white/85"
          >
            <span>공지·제보</span>
            {irregularCount > 0 && (
              <span className="inline-flex items-center gap-1 text-[13px] font-bold text-brand tabular-nums">
                <i className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" />
                {irregularCount}
              </span>
            )}
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={onOpenMyTimetable}
              className="tactile-press inline-flex h-10 items-center gap-1.5 rounded-[12px] bg-brand px-4 text-[14px] font-bold whitespace-nowrap text-on-color shadow-[0_6px_18px_rgba(26,115,232,0.28)] transition-colors hover:bg-brand-hover"
            >
              <span>내 시간표</span>
              {myTimetableCount > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white/25 px-1.5 text-[12px] font-extrabold tabular-nums">
                  {myTimetableCount}
                </span>
              )}
            </button>
            {showTimetableHint && (
              <div
                role="status"
                className="glass-pill absolute top-full right-0 z-30 mt-2 w-[236px] rounded-[12px] py-2.5 pr-8 pl-3 text-[12.5px] leading-snug text-grey-800"
              >
                <span
                  aria-hidden="true"
                  className="absolute -top-1 right-6 h-2 w-2 rotate-45 border-t border-l border-white/80 bg-white/80"
                />
                시간표를 등록하면 공강 빈 강의실을 바로 볼 수 있어요
                <button
                  type="button"
                  onClick={dismissHint}
                  aria-label="시간표 안내 닫기"
                  className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full text-grey-500 hover:bg-grey-200/70 hover:text-grey-900"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
