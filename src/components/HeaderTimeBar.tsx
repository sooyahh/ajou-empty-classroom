import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { DAY_KEYS, DAY_LABELS, type DayKey } from '../types/timetable';
import { formatMinutes } from '../lib/availability';

interface HeaderTimeBarProps {
  emptyCount: number;
  totalCount: number;
  isLive: boolean;
  selectedDate: string; // YYYY-MM-DD
  selectedDay: DayKey;
  queryMin: number;
  irregularCount: number;
  myTimetableCount: number;
  onSelectDate: (ymd: string) => void;
  onSelectDay: (day: DayKey) => void;
  onChangeMinutes: (minutes: number) => void;
  onShiftMinutes: (delta: number) => void;
  onResetLive: () => void;
  onOpenEventsDrawer: () => void;
  onOpenRegisterModal: () => void;
  onOpenMyTimetable: () => void;
}

function formatKoreanDate(ymd: string, day: DayKey): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return `${m}월 ${d}일 ${DAY_LABELS[day]}요일`;
}

function formatShortDate(ymd: string, day: DayKey): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return `${m}/${d}(${DAY_LABELS[day]})`;
}

export function HeaderTimeBar({
  emptyCount,
  totalCount,
  isLive,
  selectedDate,
  selectedDay,
  queryMin,
  irregularCount,
  myTimetableCount,
  onSelectDate,
  onSelectDay,
  onChangeMinutes,
  onShiftMinutes,
  onResetLive,
  onOpenEventsDrawer,
  onOpenRegisterModal,
  onOpenMyTimetable,
}: HeaderTimeBarProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLElement | null>(null);
  const timeStr = formatMinutes(queryMin);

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
    <div className="mt-2 w-full space-y-3 rounded-[18px] bg-white p-4 shadow-[0_12px_36px_rgba(25,31,40,0.16)] ring-1 ring-black/8 lg:absolute lg:top-full lg:left-0 lg:z-40 lg:w-[348px]">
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
    <header
      ref={containerRef}
      className="bg-white px-4 pt-3 pb-2.5 lg:pointer-events-none lg:absolute lg:inset-x-0 lg:top-0 lg:z-30 lg:bg-transparent lg:px-5 lg:pt-4 lg:pb-0"
    >
      <div className="flex flex-col gap-1.5 lg:flex-row lg:items-start lg:justify-between">
        {/* Left Brand + Live Summary + Time Trigger */}
        <div className="lg:pointer-events-auto lg:relative">
          {/* Mobile Row 1 */}
          <div className="flex items-center justify-between lg:hidden">
            <h1 className="text-[17px] font-bold tracking-tight text-grey-900">아주 빈강의실</h1>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onOpenMyTimetable}
                className="rounded-full px-2.5 py-1 text-[13px] font-medium text-grey-700 hover:bg-grey-100"
              >
                내 시간표
                {myTimetableCount > 0 && (
                  <span className="ml-1 font-semibold text-brand">{myTimetableCount}</span>
                )}
              </button>
              <button
                type="button"
                onClick={onOpenEventsDrawer}
                className="rounded-full px-2.5 py-1 text-[13px] font-medium text-grey-700 hover:bg-grey-100"
              >
                공지·제보 <span className="text-grey-500">{irregularCount}</span>
              </button>
              <button
                type="button"
                onClick={onOpenRegisterModal}
                className="rounded-full bg-brand px-3 py-1 text-[13px] font-semibold text-on-color"
              >
                일정 등록
              </button>
            </div>
          </div>

          {/* Mobile Row 2 */}
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 lg:hidden">
            <div className="text-[14px] text-grey-700">
              지금 빈 곳 <b className="font-bold text-sage">{emptyCount}</b>
              <span className="text-grey-400"> / {totalCount}</span>
            </div>
            <div className="flex items-center gap-2 text-[13px]">
              <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className={`inline-flex items-center gap-0.5 font-medium ${
                  isLive ? 'text-grey-600' : 'text-brand'
                }`}
              >
                <span>
                  {formatKoreanDate(selectedDate, selectedDay)} {timeStr} 기준
                </span>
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
          </div>

          {/* Desktop Floating Pill */}
          <div className="hidden lg:inline-flex lg:items-center lg:gap-3 lg:rounded-full lg:bg-white/92 lg:px-4 lg:py-2 lg:shadow-[0_4px_18px_rgba(25,31,40,0.08)] lg:ring-1 lg:ring-black/6 lg:backdrop-blur-md">
            <h1 className="text-[15px] font-bold tracking-tight whitespace-nowrap text-grey-900">
              아주 빈강의실
            </h1>
            <span className="h-3.5 w-px bg-grey-200" aria-hidden="true" />
            <span className="text-[14px] whitespace-nowrap text-grey-700">
              빈 곳 <b className="font-bold text-sage">{emptyCount}</b>
              <span className="text-grey-400"> / {totalCount}</span>
            </span>
            <span className="h-3.5 w-px bg-grey-200" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className={`inline-flex items-center gap-1 text-[13px] font-medium whitespace-nowrap ${
                isLive ? 'text-grey-600 hover:text-grey-900' : 'font-semibold text-brand'
              }`}
            >
              <span className="xl:hidden">
                {formatShortDate(selectedDate, selectedDay)} {timeStr} 기준
              </span>
              <span className="hidden xl:inline">
                {formatKoreanDate(selectedDate, selectedDay)} {timeStr} 기준
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
                strokeWidth={1.75}
              />
            </button>
            {!isLive && (
              <button
                type="button"
                onClick={onResetLive}
                className="text-[12px] font-medium whitespace-nowrap text-grey-500 underline-offset-2 hover:text-grey-900 hover:underline"
              >
                지금으로
              </button>
            )}
          </div>

          {timePanel}
        </div>

        {/* Desktop Top-Right Floating Actions */}
        <div className="hidden lg:pointer-events-auto lg:inline-flex lg:items-center lg:gap-1 lg:rounded-full lg:bg-white/92 lg:p-1 lg:shadow-[0_4px_18px_rgba(25,31,40,0.08)] lg:ring-1 lg:ring-black/6 lg:backdrop-blur-md">
          <button
            type="button"
            onClick={onOpenMyTimetable}
            className="rounded-full px-3 py-1.5 text-[13px] font-medium whitespace-nowrap text-grey-700 transition-colors hover:bg-grey-100"
          >
            내 시간표
            {myTimetableCount > 0 && (
              <span className="ml-1 font-semibold text-brand">{myTimetableCount}</span>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenEventsDrawer}
            className="rounded-full px-3 py-1.5 text-[13px] font-medium whitespace-nowrap text-grey-700 transition-colors hover:bg-grey-100"
          >
            공지·제보 <span className="ml-0.5 text-grey-500">{irregularCount}</span>
          </button>
          <button
            type="button"
            onClick={onOpenRegisterModal}
            className="rounded-full bg-brand px-3.5 py-1.5 text-[13px] font-semibold whitespace-nowrap text-on-color transition-colors hover:bg-brand-hover"
          >
            일정 등록
          </button>
        </div>
      </div>
    </header>
  );
}
