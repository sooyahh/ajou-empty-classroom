import { useState } from 'react';
import { useEscapeToClose } from '../hooks/useEscapeToClose';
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
  type BuildingClosure,
  type CommunitySchedule,
  type ExamPeriod,
  type LiveReport,
  type NoticeEvent,
} from '../types/timetable';
import {
  formatDateYmd,
  formatMinutes,
  getDayKeyFromYmd,
  getExamPeriodJumpDate,
  getRequiredConfirmations,
  isVerifiedCommunitySchedule,
} from '../lib/availability';
import type { AjouAuthSession } from '../lib/ajouAuth';
import { AjouAuthInlineBox } from './AjouAuthInlineBox';
import { loadStringList, saveStringList } from '../lib/localStore';

const CONFIRMED_SCHEDULES_KEY = 'ajou_confirmed_schedules_v1';
const REPORTED_SCHEDULES_KEY = 'ajou_reported_schedules_v1';
const REPORT_REASON_CHIPS = ['강의실 비어있음', '시간·장소 다름', '허위·장난 일정'];

function formatExpiryMmDd(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${m}/${day}까지 유효`;
}

interface BuildingClosureGroup {
  key: string;
  title: string;
  buildingNames: string;
  sourceUrl: string;
  items: BuildingClosure[];
}

/** 같은 공지·같은 건물들의 날짜별 통제를 한 줄로 묶어요 (예: 논술고사 12/5, 12/6). */
function groupBuildingClosures(closures: BuildingClosure[]): BuildingClosureGroup[] {
  const groups = new Map<string, BuildingClosureGroup>();
  for (const cl of closures) {
    const buildingNames = cl.buildings.map((b) => b.name).join(', ');
    const key = `${cl.articleNo}|${buildingNames}`;
    const group = groups.get(key);
    if (group) {
      group.items.push(cl);
    } else {
      groups.set(key, {
        key,
        title: cl.title,
        buildingNames,
        sourceUrl: cl.sourceUrl,
        items: [cl],
      });
    }
  }
  return Array.from(groups.values());
}

interface IrregularEventsDrawerProps {
  noticeEvents: NoticeEvent[];
  examPeriods: ExamPeriod[];
  buildingClosures?: BuildingClosure[];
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
  buildingClosures = [],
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
    loadStringList(CONFIRMED_SCHEDULES_KEY),
  );
  const [reportedIds, setReportedIds] = useState<string[]>(() =>
    loadStringList(REPORTED_SCHEDULES_KEY),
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
      saveStringList(CONFIRMED_SCHEDULES_KEY, next);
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
      saveStringList(REPORTED_SCHEDULES_KEY, next);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '허위 일정 신고에 실패했어요.');
    }
  };

  useEscapeToClose(onClose);

  return (
    <div
      className="animate-overlay fixed inset-0 z-50 flex items-end justify-center bg-scrim/20 backdrop-blur-[2px] lg:items-stretch lg:justify-end lg:bg-transparent lg:p-3 lg:backdrop-blur-none"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="공지 및 현장 제보 목록"
        onClick={(e) => e.stopPropagation()}
        className="glass-sheet animate-sheet flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-[26px] lg:ml-auto lg:h-full lg:max-h-none lg:w-[404px] lg:rounded-[24px] xl:w-[432px]"
      >
        {/* Mobile Handle */}
        <div
          className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-grey-400/60 lg:hidden"
          aria-hidden="true"
        />

        {/* Header (+ 일정 등록 상시 배치) */}
        <div className="flex items-start justify-between gap-2 border-b border-white/60 px-5 pt-4 pb-3">
          <div className="min-w-0">
            <h2 className="text-[18px] font-extrabold tracking-tight text-grey-900">
              공지 · 동아리 · 제보
            </h2>
            <p className="mt-0.5 text-[12.5px] text-grey-600">
              항목을 누르면 해당 시각의 강의실로 이동해요.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenRegisterModal();
              }}
              className="tactile-press inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-brand px-3 text-[12px] font-bold text-on-color shadow-xs hover:bg-brand-hover"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
              일정 등록
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/65 text-grey-600 transition-colors hover:bg-white hover:text-grey-900"
            >
              <X className="h-[18px] w-[18px]" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Segmented Tabs */}
        <div className="px-4 pt-3 pb-2">
          <div className="flex gap-1 rounded-[12px] glass-well p-1">
            <button
              type="button"
              onClick={() => setTab('notice')}
              className={`flex-1 rounded-[9px] py-1.5 text-[12.5px] font-bold transition-colors ${
                tab === 'notice'
                  ? 'bg-white text-grey-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'text-grey-600 hover:text-grey-900'
              }`}
            >
              공지 행사 <span className="text-grey-400">{noticeEvents.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('club')}
              className={`flex-1 rounded-[9px] py-1.5 text-[12.5px] font-bold transition-colors ${
                tab === 'club'
                  ? 'bg-white text-grey-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'text-grey-600 hover:text-grey-900'
              }`}
            >
              동아리·보강 <span className="text-grey-400">{communitySchedules.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('reports')}
              className={`flex-1 rounded-[9px] py-1.5 text-[12.5px] font-bold transition-colors ${
                tab === 'reports'
                  ? 'bg-white text-grey-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'text-grey-600 hover:text-grey-900'
              }`}
            >
              실시간 제보 <span className="text-grey-400">{liveReports.length}</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 pt-1 pb-6 no-scrollbar">
          {tab === 'notice' && (
            <div className="space-y-2.5">
              {examPeriods.length > 0 && (
                <div className="rounded-[18px] border border-ochre-border/70 bg-ochre-soft/90 px-4 py-3 text-[12.5px]">
                  <div className="flex items-center gap-1.5 font-bold text-ochre">
                    <Calendar className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>아주대 정기시험 기간</span>
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-grey-700">
                    시험기간 날짜를 누르면 해당 기간(진행 중이면 오늘)으로 이동해 고사장 안내 배너를 확인할 수 있어요.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {examPeriods.map((ep) => {
                      const todayYmd = formatDateYmd(new Date());
                      const isOngoing = ep.startDate <= todayYmd && todayYmd <= ep.endDate;
                      const rangeLabel = `${ep.startDate.slice(5).replace('-', '.')}–${ep.endDate
                        .slice(5)
                        .replace('-', '.')}`;
                      return (
                        <button
                          key={ep.id}
                          type="button"
                          onClick={() => {
                            onJumpToDate(getExamPeriodJumpDate(ep, todayYmd));
                            onClose();
                          }}
                          aria-label={`${ep.title} ${rangeLabel}${isOngoing ? ', 진행 중, 오늘로 이동' : ', 시작일로 이동'}`}
                          className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[12px] font-semibold text-ochre shadow-xs hover:bg-grey-50"
                        >
                          {isOngoing && (
                            <span className="rounded-full bg-ochre-soft px-1.5 py-px text-[10.5px] font-bold text-ochre ring-1 ring-ochre-border">
                              진행 중
                            </span>
                          )}
                          {ep.title} {rangeLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {buildingClosures.length > 0 && (
                <div className="rounded-[18px] border border-vermilion-border/70 bg-vermilion-soft/80 px-4 py-3 text-[12.5px]">
                  <div className="flex items-center gap-1.5 font-bold text-vermilion">
                    <Lock className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>건물 출입 통제</span>
                  </div>
                  <ul className="mt-2 space-y-2.5">
                    {groupBuildingClosures(buildingClosures).map((group) => (
                      <li key={group.key} className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap gap-1.5">
                            {group.items.map((cl) => (
                              <button
                                key={cl.id}
                                type="button"
                                onClick={() => {
                                  onJumpToDate(cl.date);
                                  onClose();
                                }}
                                className="rounded-full bg-white px-2.5 py-0.5 text-[12px] font-bold text-vermilion tabular-nums shadow-xs hover:bg-grey-50"
                              >
                                {cl.date.slice(5)}({DAY_LABELS[getDayKeyFromYmd(cl.date)]}){' '}
                                {formatMinutes(cl.startMin)}–{formatMinutes(cl.endMin)}
                              </button>
                            ))}
                          </div>
                          <span className="mt-1 block font-semibold text-grey-900">
                            {group.buildingNames}
                          </span>
                          <span className="block text-[12px] leading-snug text-grey-600">
                            {group.title}
                          </span>
                        </div>
                        <a
                          href={group.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex shrink-0 items-center gap-0.5 text-[12px] font-medium text-grey-500 hover:text-vermilion"
                        >
                          공지 <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {noticeEvents.length === 0 ? (
                <div className="rounded-[18px] glass-card py-14 text-center text-[14px] text-grey-500">
                  수집된 공지 행사가 없어요.
                </div>
              ) : (
                noticeEvents.map((ev) => {
                  const dayLabel = DAY_LABELS[getDayKeyFromYmd(ev.date)];
                  return (
                    <div key={ev.id} className="rounded-[18px] glass-card p-3.5">
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-brand-soft px-2.5 py-0.5 font-bold text-brand tabular-nums">
                            {ev.date.slice(5)}({dayLabel}) {formatMinutes(ev.startMin)}–
                            {formatMinutes(ev.endMin)}
                          </span>
                          <span className="font-bold text-grey-900">{ev.room.displayName}</span>
                        </div>
                        <a
                          href={ev.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex shrink-0 items-center gap-0.5 font-medium text-grey-500 hover:text-brand"
                        >
                          원문 <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                        </a>
                      </div>

                      <div className="mt-2 text-[14.5px] font-bold text-grey-900">{ev.title}</div>
                      {ev.noticeTitle && ev.noticeTitle !== ev.title && (
                        <div className="mt-0.5 text-[12px] text-grey-500">
                          출처: {ev.noticeTitle}
                        </div>
                      )}
                      <div className="mt-2.5 flex items-center justify-between">
                        <span className="text-[12px] text-grey-500">
                          {ev.department || '아주대학교 공지'} · {ev.category}
                        </span>
                        <button
                          type="button"
                          onClick={() => onJumpToEvent(ev.date, ev.startMin, ev.room.id)}
                          className="tactile-press inline-flex items-center gap-0.5 rounded-full bg-white/85 px-3 py-1.5 text-[12px] font-bold text-brand ring-1 ring-white hover:bg-brand-soft"
                        >
                          강의실 보기
                          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'club' && (
            <div className="space-y-2.5">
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
                <p className="rounded-[12px] bg-vermilion-soft px-3.5 py-2 text-[12.5px] font-medium text-vermilion">
                  {actionError}
                </p>
              )}

              {communitySchedules.length === 0 ? (
                <div className="rounded-[18px] glass-card py-14 text-center text-[14px] text-grey-500">
                  등록된 동아리·보강 일정이 없어요.
                </div>
              ) : (
                communitySchedules.map((sch) => {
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
                    <div key={sch.id} className="rounded-[18px] glass-card p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                          <span className="rounded-full bg-brand-soft px-2.5 py-0.5 font-bold text-brand">
                            {catLabel} · {sch.roomSnapshot.displayName}
                          </span>
                          {!isVerified && (
                            <span className="rounded-full bg-ochre-soft px-2 py-0.5 text-[11px] font-bold text-ochre">
                              확인 대기 ({confirmCount}/{requiredCount})
                            </span>
                          )}
                          {expiryLabel && (
                            <span className="rounded-full bg-white/75 px-2 py-0.5 text-[11px] font-medium text-grey-600">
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

                      <div className="mt-2 text-[14.5px] font-bold text-grey-900">
                        {sch.organization} · {sch.title}
                      </div>
                      <p className="mt-0.5 text-[12px] text-grey-600 tabular-nums">
                        {whenLabel} {formatMinutes(sch.startMin)}–{formatMinutes(sch.endMin)}
                      </p>
                      {sch.proofSummary && (
                        <div className="mt-0.5 text-[12px] text-grey-500">{sch.proofSummary}</div>
                      )}

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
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
                                className="inline-flex items-center gap-1 rounded-full bg-ochre-soft px-3 py-1.5 text-[12px] font-bold text-ochre hover:bg-ochre/15 disabled:opacity-60"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                                {alreadyConfirmedByMe ? '확인 완료' : '이 일정 맞아요'}
                              </button>
                            )
                          ) : isAiProof ? (
                            <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-sage">
                              <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                              AI 증빙 확인됨
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-sage">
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
                              className="inline-flex items-center gap-1 rounded-full bg-white/75 px-2.5 py-1.5 text-[11.5px] font-medium text-grey-600 hover:bg-vermilion-soft hover:text-vermilion disabled:opacity-50"
                            >
                              <Flag className="h-3 w-3" strokeWidth={1.75} />
                              {alreadyReportedByMe ? '신고 완료' : '허위 신고'}
                            </button>
                          )}
                        </div>

                        {sch.scope === 'ONCE' && sch.date && (
                          <button
                            type="button"
                            onClick={() => onJumpToEvent(sch.date!, sch.startMin, sch.roomId)}
                            className="ml-auto inline-flex items-center gap-1 rounded-full bg-white/85 px-3 py-1.5 text-[12px] font-bold text-brand ring-1 ring-white hover:bg-brand-soft"
                          >
                            강의실 보기
                            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        )}
                      </div>

                      {reportingId === sch.id && (
                        <div className="mt-2.5 space-y-2 rounded-[12px] bg-white/80 p-3">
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
                                    : 'bg-grey-100 text-grey-700 hover:bg-grey-200'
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
                              className="rounded-full bg-grey-100 px-3 py-1 text-[11.5px] font-medium text-grey-600 hover:bg-grey-200"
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
                })
              )}
            </div>
          )}

          {tab === 'reports' && (
            <div className="space-y-2.5">
              {liveReports.length === 0 ? (
                <div className="rounded-[18px] glass-card py-14 text-center text-[14px] text-grey-500">
                  <p>현재 활성화된 현장 제보가 없어요.</p>
                  <p className="mt-1 text-[13px]">
                    강의실 상세 화면에서 &quot;사용 중 제보&quot;나 &quot;문 잠김&quot;을 등록할 수
                    있어요.
                  </p>
                </div>
              ) : (
                liveReports.map((rep) => {
                  const isMine = rep.reporterToken === clientToken;
                  const roomLabel = roomNameMap[rep.roomId] ?? rep.roomId;
                  const isLocked = rep.reportType === 'LOCKED';
                  return (
                    <div key={rep.id} className="rounded-[18px] glass-card p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-bold ${
                              isLocked
                                ? 'bg-grey-100 text-grey-700'
                                : 'bg-vermilion-soft text-vermilion'
                            }`}
                          >
                            {isLocked ? (
                              <Lock className="h-3 w-3" strokeWidth={1.75} />
                            ) : (
                              <Hand className="h-3 w-3" strokeWidth={1.75} />
                            )}
                            {isLocked ? '문 잠김' : '현장 사용 중'}
                          </span>
                          <span className="font-bold text-grey-900">{roomLabel}</span>
                          <span className="text-grey-500 tabular-nums">
                            · {formatMinutes(rep.startMin)}–{formatMinutes(rep.endMin)}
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
                      <div className="mt-2 flex items-center justify-between text-[13px] text-grey-700">
                        <span className="font-semibold">
                          {rep.reason} · 공감 {rep.upvotes}
                        </span>
                        <button
                          type="button"
                          onClick={() => onJumpToEvent(rep.date, rep.startMin, rep.roomId)}
                          className="inline-flex items-center gap-0.5 rounded-full bg-white/85 px-3 py-1.5 text-[12px] font-bold text-brand ring-1 ring-white hover:bg-brand-soft"
                        >
                          강의실 보기
                          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
