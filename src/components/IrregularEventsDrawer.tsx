import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Flag,
  Hand,
  Lock,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DAY_LABELS,
  type CommunitySchedule,
  type ExamPeriod,
  type LiveReport,
  type NoticeEvent,
} from '../types/timetable';
import {
  formatMinutes,
  getDayKeyFromYmd,
  getRequiredConfirmations,
  isVerifiedCommunitySchedule,
} from '../lib/availability';
import type { AjouAuthSession } from '../lib/ajouAuth';
import { AjouAuthInlineBox } from './AjouAuthInlineBox';

const CONFIRMED_SCHEDULES_KEY = 'ajou_confirmed_schedules_v1';
const REPORTED_SCHEDULES_KEY = 'ajou_reported_schedules_v1';
const REPORT_REASON_CHIPS = ['강의실 비어있음', '시간·장소 다름', '허위·장난 일정'];

function loadStoredScheduleIds(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function formatExpiryMmDd(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${m}/${day}까지 유효`;
}

interface IrregularEventsDrawerProps {
  noticeEvents: NoticeEvent[];
  examPeriods: ExamPeriod[];
  communitySchedules: CommunitySchedule[];
  liveReports: LiveReport[];
  roomNameMap: Record<string, string>;
  clientToken: string;
  ajouSession: AjouAuthSession | null;
  onAuthChange: (session: AjouAuthSession | null) => void;
  onJumpToEvent: (date: string, startMin: number, roomId: string) => void;
  onJumpToDate: (date: string) => void;
  onConfirmSchedule: (scheduleId: string) => Promise<void> | void;
  onReportSchedule: (scheduleId: string, reason: string) => Promise<void>;
  onDeleteSchedule: (scheduleId: string) => void;
  onDeleteReport: (reportId: string) => void;
  onOpenRegisterModal: () => void;
  onClose: () => void;
}

type DrawerTab = 'notice' | 'club' | 'reports';

export function IrregularEventsDrawer({
  noticeEvents,
  examPeriods,
  communitySchedules,
  liveReports,
  roomNameMap,
  clientToken,
  ajouSession,
  onAuthChange,
  onJumpToEvent,
  onJumpToDate,
  onConfirmSchedule,
  onReportSchedule,
  onDeleteSchedule,
  onDeleteReport,
  onOpenRegisterModal,
  onClose,
}: IrregularEventsDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>('notice');
  const [confirmedIds, setConfirmedIds] = useState<string[]>(() =>
    loadStoredScheduleIds(CONFIRMED_SCHEDULES_KEY),
  );
  const [reportedIds, setReportedIds] = useState<string[]>(() =>
    loadStoredScheduleIds(REPORTED_SCHEDULES_KEY),
  );
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState(REPORT_REASON_CHIPS[0]);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleConfirmClick = async (scheduleId: string) => {
    setActionError(null);
    if (!ajouSession) {
      setShowAuthPrompt(true);
      return;
    }
    if (confirmedIds.includes(scheduleId)) return;
    try {
      await onConfirmSchedule(scheduleId);
      const next = [...confirmedIds, scheduleId];
      setConfirmedIds(next);
      try {
        localStorage.setItem(CONFIRMED_SCHEDULES_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '일정 확인에 실패했어요.');
    }
  };

  const handleReportSubmit = async (scheduleId: string) => {
    setActionError(null);
    if (!ajouSession) {
      setShowAuthPrompt(true);
      return;
    }
    if (reportedIds.includes(scheduleId)) return;
    try {
      await onReportSchedule(scheduleId, reportReason);
      const next = [...reportedIds, scheduleId];
      setReportedIds(next);
      setReportingId(null);
      try {
        localStorage.setItem(REPORTED_SCHEDULES_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '허위 일정 신고에 실패했어요.');
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="animate-overlay fixed inset-0 z-50 flex items-end justify-center bg-scrim/35 backdrop-blur-[2px] sm:items-stretch sm:justify-end"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="공지 및 현장 제보 목록"
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-[20px] bg-white shadow-2xl sm:ml-auto sm:h-full sm:max-h-none sm:w-[460px] sm:rounded-none sm:border-l sm:border-grey-200"
      >
        {/* Mobile Handle */}
        <div
          className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-grey-200 sm:hidden"
          aria-hidden="true"
        />

        {/* Header */}
        <div className="flex items-start justify-between px-5 pt-4 pb-3">
          <div>
            <h2 className="text-[19px] font-bold tracking-tight text-grey-900">
              공지 · 동아리 · 현장 제보
            </h2>
            <p className="mt-0.5 text-[13px] text-grey-500">
              항목을 누르면 해당 시각의 강의실 시간표로 바로 이동해요.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="rounded-full p-2 text-grey-400 transition-colors hover:bg-grey-100 hover:text-grey-800"
          >
            <X className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        </div>

        {/* Segmented Tabs */}
        <div className="px-5 pb-3">
          <div className="flex gap-1 rounded-[10px] bg-grey-100 p-1">
            <button
              type="button"
              onClick={() => setTab('notice')}
              className={`flex-1 rounded-[8px] py-1.5 text-[13px] ${
                tab === 'notice'
                  ? 'bg-white font-semibold text-grey-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'text-grey-600 hover:text-grey-900'
              }`}
            >
              공지 행사 <span className="text-grey-400">{noticeEvents.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('club')}
              className={`flex-1 rounded-[8px] py-1.5 text-[13px] ${
                tab === 'club'
                  ? 'bg-white font-semibold text-grey-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'text-grey-600 hover:text-grey-900'
              }`}
            >
              동아리·보강 <span className="text-grey-400">{communitySchedules.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('reports')}
              className={`flex-1 rounded-[8px] py-1.5 text-[13px] ${
                tab === 'reports'
                  ? 'bg-white font-semibold text-grey-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'text-grey-600 hover:text-grey-900'
              }`}
            >
              실시간 제보 <span className="text-grey-400">{liveReports.length}</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 pb-6">
          {tab === 'notice' && (
            <div className="space-y-3">
              {examPeriods.length > 0 && (
                <div className="rounded-[14px] bg-ochre-soft px-4 py-3.5 text-[13px]">
                  <div className="flex items-center gap-1.5 font-bold text-ochre">
                    <Calendar className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>아주대 정기시험 기간</span>
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-grey-700">
                    시험기간 날짜를 누르면 해당 기간으로 이동해 고사장 안내 배너를 확인할 수 있어요.
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {examPeriods.map((ep) => (
                      <button
                        key={ep.id}
                        type="button"
                        onClick={() => {
                          onJumpToDate(ep.startDate);
                          onClose();
                        }}
                        className="rounded-full bg-white px-3 py-1 text-[12px] font-medium text-ochre shadow-[0_1px_2px_rgba(0,0,0,0.05)] hover:bg-grey-50"
                      >
                        {ep.title} {ep.startDate.slice(5)}–{ep.endDate.slice(5)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {noticeEvents.length === 0 ? (
                <p className="py-16 text-center text-[14px] text-grey-400">
                  수집된 공지 행사가 없어요.
                </p>
              ) : (
                <div className="divide-y divide-grey-100">
                  {noticeEvents.map((ev) => {
                    const dayLabel = DAY_LABELS[getDayKeyFromYmd(ev.date)];
                    return (
                      <div key={ev.id} className="py-3.5 first:pt-1">
                        <div className="flex items-center justify-between gap-2 text-[12px]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-brand">
                              {ev.date.slice(5)}({dayLabel}) {formatMinutes(ev.startMin)}–
                              {formatMinutes(ev.endMin)}
                            </span>
                            <span className="font-semibold text-grey-900">
                              {ev.room.displayName}
                            </span>
                            <span className="text-grey-400">· {ev.category}</span>
                          </div>
                          <a
                            href={ev.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex shrink-0 items-center gap-0.5 font-medium text-grey-400 hover:text-brand"
                          >
                            원문 <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                          </a>
                        </div>

                        <div className="mt-1 text-[15px] font-semibold text-grey-900">
                          {ev.title}
                        </div>
                        {ev.noticeTitle && ev.noticeTitle !== ev.title && (
                          <div className="mt-0.5 text-[12px] text-grey-500">
                            출처: {ev.noticeTitle}
                          </div>
                        )}
                        <div className="mt-2 flex items-center justify-between">
                          <span className="text-[12px] text-grey-400">
                            {ev.department || '아주대학교 공지'}
                          </span>
                          <button
                            type="button"
                            onClick={() => onJumpToEvent(ev.date, ev.startMin, ev.room.id)}
                            className="inline-flex items-center gap-0.5 rounded-full bg-grey-100 px-3 py-1 text-[12px] font-medium text-grey-700 hover:bg-brand-soft hover:text-brand"
                          >
                            강의실 보기
                            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'club' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 rounded-[14px] bg-grey-50 px-4 py-3 text-[13px] text-grey-700">
                <span>동아리 정기모임이나 보강 일정을 공유할 수 있어요.</span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenRegisterModal();
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand px-3 py-1.5 text-[12px] font-semibold text-on-color hover:bg-brand-hover"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.75} /> 등록
                </button>
              </div>

              {(showAuthPrompt || !ajouSession) && showAuthPrompt && (
                <AjouAuthInlineBox
                  session={ajouSession}
                  onAuthChange={(next) => {
                    onAuthChange(next);
                    if (next) setShowAuthPrompt(false);
                  }}
                  title="일정 확인·신고를 위해 아주대 인증이 필요해요"
                  description="중복 투표와 허위 신고를 막기 위해 @ajou.ac.kr 메일로 1회 인증해 주세요."
                />
              )}

              {actionError && (
                <p className="rounded-[10px] bg-vermilion-soft px-3.5 py-2 text-[12.5px] font-medium text-vermilion">
                  {actionError}
                </p>
              )}

              {communitySchedules.length === 0 ? (
                <p className="py-16 text-center text-[14px] text-grey-400">
                  등록된 동아리·보강 일정이 없어요.
                </p>
              ) : (
                <div className="divide-y divide-grey-100">
                  {communitySchedules.map((sch) => {
                    const isMine = sch.creatorToken === clientToken;
                    const isVerified = isVerifiedCommunitySchedule(sch);
                    const confirmCount = sch.confirmations ?? 1;
                    const requiredCount = getRequiredConfirmations(sch.scope);
                    const alreadyConfirmedByMe = confirmedIds.includes(sch.id);
                    const alreadyReportedByMe = reportedIds.includes(sch.id);
                    const isAiProof = sch.verificationMethod === 'AI_PROOF';
                    const expiryLabel =
                      sch.scope === 'WEEKLY' ? formatExpiryMmDd(sch.expiresAt) : null;
                    const catLabel =
                      sch.category === 'CLUB'
                        ? '동아리'
                        : sch.category === 'MAKEUP'
                          ? '보강·시험'
                          : '세미나';
                    const whenLabel =
                      sch.scope === 'WEEKLY' && sch.day
                        ? `매주 ${DAY_LABELS[sch.day]}요일`
                        : (sch.date ?? '');

                    return (
                      <div key={sch.id} className="py-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                            <span className="font-semibold text-brand">{catLabel}</span>
                            <span className="font-semibold text-grey-900">
                              {sch.roomSnapshot.displayName}
                            </span>
                            <span className="text-grey-500">
                              · {whenLabel} {formatMinutes(sch.startMin)}–
                              {formatMinutes(sch.endMin)}
                            </span>
                            {!isVerified && (
                              <span className="rounded-full bg-ochre-soft px-2 py-0.5 text-[11px] font-semibold text-ochre">
                                확인 대기 ({confirmCount}/{requiredCount})
                              </span>
                            )}
                            {expiryLabel && (
                              <span className="rounded-full bg-grey-100 px-2 py-0.5 text-[11px] font-medium text-grey-600">
                                {expiryLabel}
                              </span>
                            )}
                          </div>

                          {isMine && (
                            <button
                              type="button"
                              onClick={() => onDeleteSchedule(sch.id)}
                              aria-label="일정 삭제"
                              className="rounded-full p-1 text-grey-400 hover:bg-vermilion-soft hover:text-vermilion"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
                          )}
                        </div>

                        <div className="mt-1 text-[15px] font-semibold text-grey-900">
                          {sch.organization} · {sch.title}
                        </div>
                        {sch.proofSummary && (
                          <div className="mt-0.5 text-[12px] text-grey-500">{sch.proofSummary}</div>
                        )}

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {!isVerified ? (
                              isMine ? (
                                <span className="text-[11.5px] text-grey-500">
                                  다른 아주대 인증 학생 {requiredCount - 1}명이 확인하면 시간표에
                                  반영돼요.
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={alreadyConfirmedByMe}
                                  onClick={() => void handleConfirmClick(sch.id)}
                                  className="inline-flex items-center gap-1 rounded-full bg-ochre-soft px-3 py-1 text-[12px] font-semibold text-ochre hover:bg-ochre/15 disabled:opacity-60"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                                  {alreadyConfirmedByMe ? '확인 완료' : '이 일정 맞아요 (확인)'}
                                </button>
                              )
                            ) : isAiProof ? (
                              <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-sage">
                                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                                AI 증빙 확인됨
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11.5px] text-sage">
                                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                                시간표 반영됨 ({confirmCount}명 확인)
                              </span>
                            )}

                            {!isMine && (
                              <button
                                type="button"
                                disabled={alreadyReportedByMe}
                                onClick={() => {
                                  if (!ajouSession) {
                                    setShowAuthPrompt(true);
                                    return;
                                  }
                                  setReportingId(reportingId === sch.id ? null : sch.id);
                                }}
                                className="inline-flex items-center gap-1 rounded-full bg-grey-100 px-2.5 py-1 text-[11.5px] font-medium text-grey-600 hover:bg-vermilion-soft hover:text-vermilion disabled:opacity-50"
                              >
                                <Flag className="h-3 w-3" strokeWidth={1.75} />
                                {alreadyReportedByMe ? '신고 완료' : '비어있어요 · 허위 신고'}
                              </button>
                            )}
                          </div>

                          {sch.scope === 'ONCE' && sch.date && (
                            <button
                              type="button"
                              onClick={() => onJumpToEvent(sch.date!, sch.startMin, sch.roomId)}
                              className="ml-auto inline-flex items-center gap-1 rounded-full bg-grey-100 px-3 py-1 text-[12px] font-medium text-grey-700 hover:bg-grey-200"
                            >
                              해당 날짜로 이동
                              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
                          )}
                        </div>

                        {reportingId === sch.id && (
                          <div className="mt-2.5 space-y-2 rounded-[12px] bg-grey-50 p-3">
                            <div className="text-[12px] font-semibold text-grey-700">
                              신고 사유 선택 (2명 이상 신고 시 자동 숨김)
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {REPORT_REASON_CHIPS.map((chip) => (
                                <button
                                  key={chip}
                                  type="button"
                                  onClick={() => setReportReason(chip)}
                                  className={`rounded-full px-2.5 py-1 text-[11.5px] font-medium ${
                                    reportReason === chip
                                      ? 'bg-vermilion text-white'
                                      : 'bg-white text-grey-700 hover:bg-grey-100'
                                  }`}
                                >
                                  {chip}
                                </button>
                              ))}
                            </div>
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setReportingId(null)}
                                className="rounded-full bg-white px-3 py-1 text-[11.5px] font-medium text-grey-600 hover:bg-grey-100"
                              >
                                취소
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleReportSubmit(sch.id)}
                                className="rounded-full bg-vermilion px-3 py-1 text-[11.5px] font-semibold text-white hover:opacity-90"
                              >
                                신고 접수
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'reports' && (
            <div>
              {liveReports.length === 0 ? (
                <div className="py-16 text-center text-[14px] text-grey-400">
                  <p>현재 활성화된 현장 제보가 없어요.</p>
                  <p className="mt-1 text-[13px]">
                    강의실 상세 화면에서 &quot;사용 중 제보&quot;나 &quot;문 잠김&quot;을 등록할 수
                    있어요.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-grey-100">
                  {liveReports.map((rep) => {
                    const isMine = rep.reporterToken === clientToken;
                    const roomLabel = roomNameMap[rep.roomId] ?? rep.roomId;
                    const isLocked = rep.reportType === 'LOCKED';
                    return (
                      <div key={rep.id} className="py-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                isLocked ? 'text-grey-700' : 'text-vermilion'
                              }`}
                            >
                              {isLocked ? (
                                <Lock className="h-3 w-3" strokeWidth={1.75} />
                              ) : (
                                <Hand className="h-3 w-3" strokeWidth={1.75} />
                              )}
                              {isLocked ? '문 잠김' : '현장 사용 중'}
                            </span>
                            <span className="font-semibold text-grey-900">{roomLabel}</span>
                            <span className="text-grey-500">
                              · {formatMinutes(rep.startMin)}–{formatMinutes(rep.endMin)} 예상
                            </span>
                          </div>
                          {isMine && (
                            <button
                              type="button"
                              onClick={() => onDeleteReport(rep.id)}
                              aria-label="제보 해제"
                              className="rounded-full p-1 text-grey-400 hover:bg-vermilion-soft hover:text-vermilion"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
                          )}
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[13px] text-grey-600">
                          <span>
                            {rep.reason} · 공감 {rep.upvotes}
                          </span>
                          <button
                            type="button"
                            onClick={() => onJumpToEvent(rep.date, rep.startMin, rep.roomId)}
                            className="inline-flex items-center gap-0.5 font-medium text-brand hover:underline"
                          >
                            강의실 보기
                            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
