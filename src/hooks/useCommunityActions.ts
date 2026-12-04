import { useMemo } from 'react';
import type { CommunitySchedule, LiveReport, LiveReportType } from '../types/timetable';
import {
  confirmCommunitySchedule,
  deleteCommunitySchedule,
  deleteLiveReport,
  generateId,
  getClientToken,
  reportCommunitySchedule,
  submitCommunitySchedule,
  submitLiveReport,
  upvoteLiveReport,
  type CommunityStorageMode,
} from '../lib/communityStore';
import type { AjouAuthSession } from '../lib/ajouAuth';

interface CommunityActionsParams {
  activeDateYmd: string;
  activeMin: number;
  storageMode: CommunityStorageMode;
  ajouSession: AjouAuthSession | null;
  refreshCommunity: () => Promise<void>;
}

/** 현장 제보·커뮤니티 일정의 등록/추천/삭제/확인/신고. 처리 후 목록을 새로 불러옵니다. */
export function useCommunityActions({
  activeDateYmd,
  activeMin,
  storageMode,
  ajouSession,
  refreshCommunity,
}: CommunityActionsParams) {
  const clientToken = useMemo(() => getClientToken(), []);

  const handleCreateReport = async (
    roomId: string,
    reportType: LiveReportType,
    reason: string,
    durationMin: number,
  ) => {
    const startMin = activeMin;
    const endMin = Math.min(23 * 60 + 59, startMin + durationMin);
    const now = new Date();
    const expires = new Date(now.getTime() + durationMin * 60_000);
    const report: LiveReport = {
      id: generateId('rep'),
      roomId,
      reportType,
      reason,
      date: activeDateYmd,
      startMin,
      endMin,
      createdAt: now.toISOString(),
      expiresAt: expires.toISOString(),
      upvotes: 1,
      reporterToken: clientToken,
    };
    await submitLiveReport(report, storageMode);
    await refreshCommunity();
  };

  const handleUpvoteReport = async (reportId: string) => {
    await upvoteLiveReport(reportId, storageMode);
    await refreshCommunity();
  };

  const handleDeleteReport = async (reportId: string) => {
    await deleteLiveReport(reportId, clientToken, storageMode);
    await refreshCommunity();
  };

  const handleSubmitSchedule = async (schedule: CommunitySchedule) => {
    await submitCommunitySchedule(
      schedule,
      storageMode,
      ajouSession?.accessToken,
      ajouSession?.userId,
    );
    await refreshCommunity();
  };

  const handleDeleteSchedule = async (scheduleId: string) => {
    await deleteCommunitySchedule(
      scheduleId,
      clientToken,
      storageMode,
      ajouSession?.accessToken,
      ajouSession?.userId,
    );
    await refreshCommunity();
  };

  const handleConfirmSchedule = async (scheduleId: string) => {
    const voterId = ajouSession?.userId || clientToken;
    await confirmCommunitySchedule(scheduleId, storageMode, voterId, ajouSession?.accessToken);
    await refreshCommunity();
  };

  const handleReportSchedule = async (scheduleId: string, reason: string) => {
    const reporterId = ajouSession?.userId || clientToken;
    await reportCommunitySchedule(
      scheduleId,
      reason,
      storageMode,
      reporterId,
      ajouSession?.accessToken,
    );
    await refreshCommunity();
  };

  return {
    clientToken,
    handleCreateReport,
    handleUpvoteReport,
    handleDeleteReport,
    handleSubmitSchedule,
    handleDeleteSchedule,
    handleConfirmSchedule,
    handleReportSchedule,
  };
}
