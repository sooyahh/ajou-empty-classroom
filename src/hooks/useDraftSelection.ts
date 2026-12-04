import { useEffect, useState } from 'react';
import type {
  CustomTimeBlock,
  DayKey,
  MyFreeGap,
  MyTimetableState,
  ScheduleBlockItem,
} from '../types/timetable';
import { generateId } from '../lib/communityStore';
import { findConflictingBlocks } from '../lib/myTimetable';
import {
  clampSelectionToFreeSpace,
  PIXELS_PER_HOUR,
  SNAP_MIN,
  snapMinutes,
} from '../lib/timetableGrid';

export interface DraftSelection {
  day: DayKey;
  anchorMin: number;
  startMin: number;
  endMin: number;
}

interface DraftSelectionParams {
  timetable: MyTimetableState;
  blocksByDay: Record<DayKey, ScheduleBlockItem[]>;
  gridStartMin: number;
  gridEndMin: number;
  /** 고른 시간으로 빈 강의실 찾기 */
  onPickGap: (gap: MyFreeGap) => void;
  onAddCustomBlock: (block: CustomTimeBlock) => void;
}

/**
 * 내 시간표 격자에서 빈 칸을 끌어(모바일은 탭) 시간을 고르고,
 * 그 시간으로 빈 강의실을 찾거나 개인 일정으로 채우는 상태와 동작.
 * 수업 블록을 눌러 고른 상태(pickedBlock)도 함께 다룹니다.
 */
export function useDraftSelection({
  timetable,
  blocksByDay,
  gridStartMin,
  gridEndMin,
  onPickGap,
  onAddCustomBlock,
}: DraftSelectionParams) {
  const [selection, setSelection] = useState<DraftSelection | null>(null);
  const [pickedBlock, setPickedBlock] = useState<ScheduleBlockItem | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customTitle, setCustomTitle] = useState('');

  const yToMinutes = (clientY: number, rect: DOMRect): number => {
    const relY = Math.max(0, Math.min(rect.height, clientY - rect.top));
    const rawMin = gridStartMin + (relY / PIXELS_PER_HOUR) * 60;
    return Math.max(
      gridStartMin,
      Math.min(gridEndMin - SNAP_MIN, Math.floor(rawMin / SNAP_MIN) * SNAP_MIN),
    );
  };

  useEffect(() => {
    if (!isDragging) return;
    const onPointerUp = () => setIsDragging(false);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [isDragging]);

  const handleColumnPointerDown = (day: DayKey, e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const anchorMin = yToMinutes(e.clientY, rect);
    const dayBlocks = blocksByDay[day];

    if (e.pointerType === 'mouse') {
      const clamped = clampSelectionToFreeSpace(
        dayBlocks,
        anchorMin,
        anchorMin,
        gridStartMin,
        gridEndMin,
      );
      if (!clamped) return;
      setSelection({ day, anchorMin, ...clamped });
      setPickedBlock(null);
      setShowCustomForm(false);
      setIsDragging(true);
    } else {
      // 터치/펜: 탭 시 기본 1시간(가능한 범위 내) 선택
      const clamped = clampSelectionToFreeSpace(
        dayBlocks,
        anchorMin,
        anchorMin + SNAP_MIN,
        gridStartMin,
        gridEndMin,
      );
      if (!clamped) return;
      setSelection({ day, anchorMin, ...clamped });
      setPickedBlock(null);
      setShowCustomForm(false);
    }
  };

  const handleColumnPointerMove = (day: DayKey, e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !selection || selection.day !== day) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const targetMin = yToMinutes(e.clientY, rect);
    const clamped = clampSelectionToFreeSpace(
      blocksByDay[day],
      selection.anchorMin,
      targetMin,
      gridStartMin,
      gridEndMin,
    );
    if (clamped) {
      setSelection((prev) => (prev ? { ...prev, ...clamped } : null));
    }
  };

  const adjustSelectionEnd = (deltaMin: number) => {
    if (!selection) return;
    const nextEnd = snapMinutes(selection.endMin + deltaMin);
    if (nextEnd <= selection.startMin || nextEnd > gridEndMin) return;
    // 기존 블록과 겹치지 않는지 확인
    const conflicts = findConflictingBlocks(timetable, [
      { day: selection.day, startMin: selection.startMin, endMin: nextEnd },
    ]);
    if (conflicts.length > 0) return;
    setSelection({ ...selection, endMin: nextEnd });
  };

  const adjustSelectionStart = (deltaMin: number) => {
    if (!selection) return;
    const nextStart = snapMinutes(selection.startMin + deltaMin);
    if (nextStart >= selection.endMin || nextStart < gridStartMin) return;
    const conflicts = findConflictingBlocks(timetable, [
      { day: selection.day, startMin: nextStart, endMin: selection.endMin },
    ]);
    if (conflicts.length > 0) return;
    setSelection({ ...selection, startMin: nextStart });
  };

  const cancelSelection = () => {
    setSelection(null);
    setShowCustomForm(false);
  };

  const togglePickedBlock = (block: ScheduleBlockItem) => {
    setSelection(null);
    setPickedBlock((prev) => (prev?.key === block.key ? null : block));
  };

  const handleFindRoomsForSelection = () => {
    if (!selection) return;
    onPickGap({
      id: `custom-gap-${selection.day}-${selection.startMin}-${selection.endMin}`,
      kind: 'CUSTOM',
      day: selection.day,
      startMin: selection.startMin,
      endMin: selection.endMin,
      durationMin: selection.endMin - selection.startMin,
      prevClass: null,
      nextClass: null,
    });
  };

  const handleSaveCustomBlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selection) return;
    const title = customTitle.trim() || '개인 일정';
    onAddCustomBlock({
      id: generateId('myblk'),
      title,
      day: selection.day,
      startMin: selection.startMin,
      endMin: selection.endMin,
    });
    setCustomTitle('');
    setShowCustomForm(false);
    setSelection(null);
  };

  return {
    selection,
    pickedBlock,
    setPickedBlock,
    showCustomForm,
    setShowCustomForm,
    customTitle,
    setCustomTitle,
    handleColumnPointerDown,
    handleColumnPointerMove,
    adjustSelectionStart,
    adjustSelectionEnd,
    cancelSelection,
    togglePickedBlock,
    handleFindRoomsForSelection,
    handleSaveCustomBlock,
  };
}

export type DraftSelectionState = ReturnType<typeof useDraftSelection>;
