import { useEffect, useState } from 'react';
import type { DayKey } from '../types/timetable';
import {
  formatDateYmd,
  getDateForDayInSameWeek,
  getDayKeyFromDate,
  getDayKeyFromYmd,
  getMinutesFromDate,
} from '../lib/availability';

/**
 * 조회 기준 시각. '지금'(30초마다 갱신)이거나 사용자가 고른 날짜·시각입니다.
 */
export function useQueryTime() {
  const [isLive, setIsLive] = useState(true);
  const [nowDate, setNowDate] = useState<Date>(() => new Date());
  const [customDateYmd, setCustomDateYmd] = useState<string>(() => formatDateYmd(new Date()));
  const [customMin, setCustomMin] = useState<number>(() => getMinutesFromDate(new Date()));

  // Tick every 30s in live mode
  useEffect(() => {
    if (!isLive) return;
    const id = window.setInterval(() => setNowDate(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, [isLive]);

  const activeDateYmd: string = isLive ? formatDateYmd(nowDate) : customDateYmd;
  const activeDay: DayKey = isLive ? getDayKeyFromDate(nowDate) : getDayKeyFromYmd(customDateYmd);
  const activeMin: number = isLive ? getMinutesFromDate(nowDate) : customMin;

  const handleSelectDate = (ymd: string) => {
    if (isLive) {
      setCustomMin(getMinutesFromDate(nowDate));
      setIsLive(false);
    }
    setCustomDateYmd(ymd);
  };

  const handleSelectDay = (day: DayKey) => {
    const baseYmd = isLive ? formatDateYmd(nowDate) : customDateYmd;
    const nextYmd = getDateForDayInSameWeek(baseYmd, day);
    if (isLive) {
      setCustomMin(getMinutesFromDate(nowDate));
      setIsLive(false);
    }
    setCustomDateYmd(nextYmd);
  };

  const handleChangeMinutes = (minutes: number) => {
    const clamped = Math.max(0, Math.min(23 * 60 + 59, minutes));
    if (isLive) {
      setCustomDateYmd(formatDateYmd(nowDate));
      setIsLive(false);
    }
    setCustomMin(clamped);
  };

  const handleShiftMinutes = (delta: number) => {
    const base = isLive ? getMinutesFromDate(nowDate) : customMin;
    handleChangeMinutes(base + delta);
  };

  const handleResetLive = () => {
    const fresh = new Date();
    setNowDate(fresh);
    setCustomDateYmd(formatDateYmd(fresh));
    setCustomMin(getMinutesFromDate(fresh));
    setIsLive(true);
  };

  return {
    isLive,
    setIsLive,
    nowDate,
    setCustomDateYmd,
    setCustomMin,
    activeDateYmd,
    activeDay,
    activeMin,
    handleSelectDate,
    handleSelectDay,
    handleChangeMinutes,
    handleShiftMinutes,
    handleResetLive,
  };
}
