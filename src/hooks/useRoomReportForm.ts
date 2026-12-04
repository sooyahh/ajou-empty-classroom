import { useState } from 'react';
import type { LiveReportType } from '../types/timetable';

export const IN_USE_REASONS = ['동아리·학회 모임', '보강·특강 진행', '팀플·스터디'];

type CreateReport = (
  roomId: string,
  reportType: LiveReportType,
  reason: string,
  durationMin: number,
) => Promise<void>;

/** 강의실 상세의 '사용 중 / 문 잠김' 현장 제보 입력 상태와 등록 동작 */
export function useRoomReportForm(roomId: string, onCreateReport: CreateReport) {
  const [showInUseForm, setShowInUseForm] = useState(false);
  const [selectedReason, setSelectedReason] = useState(IN_USE_REASONS[0]);
  const [durationMin, setDurationMin] = useState(90);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmitInUse = async () => {
    try {
      setSubmitting(true);
      await onCreateReport(roomId, 'IN_USE', selectedReason, durationMin);
      setShowInUseForm(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitLocked = async () => {
    try {
      setSubmitting(true);
      await onCreateReport(roomId, 'LOCKED', '출입문 잠김', 180);
    } finally {
      setSubmitting(false);
    }
  };

  return {
    showInUseForm,
    setShowInUseForm,
    selectedReason,
    setSelectedReason,
    durationMin,
    setDurationMin,
    submitting,
    handleSubmitInUse,
    handleSubmitLocked,
  };
}

export type RoomReportForm = ReturnType<typeof useRoomReportForm>;
