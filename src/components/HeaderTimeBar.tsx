import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, X } from 'lucide-react';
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
  /** desktop: 목록 패널 맨 위 알약 버튼 + 떠 있는 패널, mobile: 헤더 안 텍스트 버튼 + 펼침 패널 */
  variant: 'desktop' | 'mobile';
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
      className={`space-y-3 rounded-[18px] bg-white p-4 shadow-[0_12px_36px_rgba(25,31,40,0.16)] ring-1 ring-black/8 ${
        variant === 'desktop' ? 'absolute top-full left-0 z-40 mt-2 w-[348px]' : 'mt-2 w-full'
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
  /** 모바일 헤더 두 번째 줄에 들어갈 시각 선택기 */
  mobileTimeSelector: ReactNode;
}

export function HeaderTimeBar({
  irregularCount,
  myTimetableCount,
  onOpenMyTimetable,
  onOpenEventsDrawer,
  onOpenRegisterModal,
  mobileTimeSelector,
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
    <header className="relative z-30 shrink-0 bg-white px-4 pt-3 pb-2.5 lg:pointer-events-none lg:absolute lg:inset-x-0 lg:top-0 lg:z-30 lg:bg-transparent lg:px-5 lg:pt-5 lg:pb-0">
      {/* Mobile */}
      <div className="lg:hidden">
        <div className="flex items-center justify-between">
          <h1 className="flex min-w-0 items-center gap-2 text-[16px] font-bold tracking-tight whitespace-nowrap text-grey-900">
            <img src={iconSrc} alt="" className="h-6 w-6 shrink-0" />
            아주 빈강의실
          </h1>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={onOpenMyTimetable}
              className="rounded-full px-2 py-1 text-[13px] font-medium whitespace-nowrap text-grey-700 hover:bg-grey-100"
            >
              내 시간표
              {myTimetableCount > 0 && (
                <span className="ml-1 font-semibold text-brand">{myTimetableCount}</span>
              )}
            </button>
            <button
              type="button"
              onClick={onOpenEventsDrawer}
              className="rounded-full px-2 py-1 text-[13px] font-medium whitespace-nowrap text-grey-700 hover:bg-grey-100"
            >
              공지·제보 <span className="text-grey-500">{irregularCount}</span>
            </button>
            <button
              type="button"
              onClick={onOpenRegisterModal}
              className="ml-0.5 rounded-full bg-brand px-3 py-1 text-[13px] font-semibold whitespace-nowrap text-on-color"
            >
              일정 등록
            </button>
          </div>
        </div>
        <div className="mt-1.5">{mobileTimeSelector}</div>
        {showTimetableHint && (
          <div className="relative mt-2 rounded-[10px] bg-brand-soft/70 py-2 pr-8 pl-3 text-[12px] leading-snug text-grey-700">
            시간표를 등록하면 공강 때 빈 강의실을 더 편하게 확인할 수 있어요.
            <button
              type="button"
              onClick={dismissHint}
              aria-label="시간표 안내 닫기"
              className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full text-grey-500 hover:bg-brand-border/50 hover:text-grey-900"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
        )}
      </div>

      {/* Desktop: 지도 위 좌상단 로고, 우상단 동작 버튼 */}
      <div className="hidden lg:flex lg:items-start lg:justify-between">
        <h1 className="pointer-events-auto inline-flex items-center gap-2.5 rounded-[14px] bg-white/95 py-2 pr-4 pl-2.5 text-[16px] font-extrabold tracking-tight whitespace-nowrap text-grey-900 shadow-[0_4px_18px_rgba(25,31,40,0.08)] ring-1 ring-black/6 backdrop-blur-md">
          <img src={iconSrc} alt="" className="h-7 w-7" />
          아주 빈강의실
        </h1>
        <div className="pointer-events-auto inline-flex items-center gap-2">
          <div className="relative">
            <button
              type="button"
              onClick={onOpenMyTimetable}
              className="h-10 rounded-[12px] bg-white/95 px-4 text-[14px] font-semibold whitespace-nowrap text-grey-700 shadow-[0_4px_18px_rgba(25,31,40,0.08)] ring-1 ring-black/6 backdrop-blur-md transition-colors hover:bg-white"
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
                시간표를 등록하면 공강 때 빈 강의실을 더 편하게 확인할 수 있어요.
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
            className="h-10 rounded-[12px] bg-white/95 px-4 text-[14px] font-semibold whitespace-nowrap text-grey-700 shadow-[0_4px_18px_rgba(25,31,40,0.08)] ring-1 ring-black/6 backdrop-blur-md transition-colors hover:bg-white"
          >
            공지·제보 <span className="ml-0.5 text-grey-500">{irregularCount}</span>
          </button>
          <button
            type="button"
            onClick={onOpenRegisterModal}
            className="h-10 rounded-[12px] bg-brand px-4 text-[14px] font-semibold whitespace-nowrap text-on-color shadow-[0_6px_18px_rgba(0,114,206,0.28)] transition-colors hover:bg-brand-hover"
          >
            일정 등록
          </button>
        </div>
      </div>
    </header>
  );
}
