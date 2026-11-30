import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  ExternalLink,
  Hand,
  Lock,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  DAY_LABELS,
  type CommunitySchedule,
  type ExamPeriod,
  type LiveReport,
  type NoticeEvent,
} from '../types/timetable';
import { formatMinutes, getDayKeyFromYmd } from '../lib/availability';

interface IrregularEventsDrawerProps {
  noticeEvents: NoticeEvent[];
  examPeriods: ExamPeriod[];
  communitySchedules: CommunitySchedule[];
  liveReports: LiveReport[];
  roomNameMap: Record<string, string>;
  clientToken: string;
  onJumpToEvent: (date: string, startMin: number, roomId: string) => void;
  onJumpToDate: (date: string) => void;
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
  onJumpToEvent,
  onJumpToDate,
  onDeleteSchedule,
  onDeleteReport,
  onOpenRegisterModal,
  onClose,
}: IrregularEventsDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>('notice');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="animate-overlay fixed inset-0 z-50 flex items-end justify-center bg-ink/30 backdrop-blur-[1px] sm:items-stretch sm:justify-end"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-[16px] bg-surface shadow-2xl sm:ml-auto sm:h-full sm:max-h-none sm:w-[500px] sm:rounded-none sm:border-l sm:border-line"
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b border-line px-5 py-4">
          <div>
            <h2 className="text-[17px] font-bold tracking-tight text-ink">
              비정기 공지 · 동아리 · 현장 제보
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              항목을 선택하면 해당 날짜·시각과 강의실 타임라인으로 이동합니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="rounded-[6px] p-2 text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Segmented Tabs */}
        <div className="border-b border-line bg-surface-subtle px-5 py-2.5">
          <div className="flex gap-1 rounded-[8px] bg-surface-muted p-1">
            <button
              type="button"
              onClick={() => setTab('notice')}
              className={`flex-1 rounded-[6px] py-1.5 text-xs transition-colors ${
                tab === 'notice'
                  ? 'bg-surface font-semibold text-ink shadow-2xs'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              공지 행사 <span className="font-num text-ink-muted">{noticeEvents.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('club')}
              className={`flex-1 rounded-[6px] py-1.5 text-xs transition-colors ${
                tab === 'club'
                  ? 'bg-surface font-semibold text-ink shadow-2xs'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              동아리·보강{' '}
              <span className="font-num text-ink-muted">{communitySchedules.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('reports')}
              className={`flex-1 rounded-[6px] py-1.5 text-xs transition-colors ${
                tab === 'reports'
                  ? 'bg-surface font-semibold text-ink shadow-2xs'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              실시간 제보 <span className="font-num text-ink-muted">{liveReports.length}</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {tab === 'notice' && (
            <div className="space-y-3">
              {examPeriods.length > 0 && (
                <div className="rounded-[10px] border border-ochre-border border-l-[3px] border-l-ochre bg-ochre-soft p-3.5 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-ochre">
                    <Calendar className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>아주대 공식 정기시험 기간</span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-secondary">
                    시험 고사장 혼동을 막기 위해 시험기간 날짜를 선택하면 별도 확인 안내 배너가
                    표시됩니다.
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
                        className="font-num rounded-[6px] border border-ochre-border bg-surface px-2.5 py-1 text-[11px] font-medium text-ochre transition-colors hover:bg-surface-subtle"
                      >
                        {ep.title}: {ep.startDate.slice(5)} ~ {ep.endDate.slice(5)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {noticeEvents.length === 0 ? (
                <p className="py-12 text-center text-xs text-ink-muted">
                  수집된 공지사항 비정기 행사가 없습니다.
                </p>
              ) : (
                noticeEvents.map((ev) => {
                  const dayLabel = DAY_LABELS[getDayKeyFromYmd(ev.date)];
                  return (
                    <div
                      key={ev.id}
                      className="rounded-[10px] border border-line bg-surface p-3.5 transition-colors hover:border-line-strong"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-num rounded-[4px] border border-brand-border bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">
                            {ev.date.slice(5)}({dayLabel}) {formatMinutes(ev.startMin)}–
                            {formatMinutes(ev.endMin)}
                          </span>
                          <span className="font-semibold text-ink">{ev.room.displayName}</span>
                          <span className="text-[11px] text-ink-muted">· {ev.category}</span>
                        </div>
                        <a
                          href={ev.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-ink-muted hover:text-brand"
                        >
                          원문 <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                        </a>
                      </div>

                      <div className="mt-2 text-sm font-semibold text-ink">{ev.title}</div>
                      {ev.noticeTitle && ev.noticeTitle !== ev.title && (
                        <div className="mt-0.5 text-[11px] text-ink-muted">
                          출처 공지: {ev.noticeTitle}
                        </div>
                      )}
                      <div className="mt-2.5 flex items-center justify-between">
                        <span className="text-[11px] text-ink-muted">
                          {ev.department || '아주대학교 공지'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onJumpToEvent(ev.date, ev.startMin, ev.room.id)}
                          className="inline-flex items-center gap-1 rounded-[6px] border border-line bg-surface-subtle px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-brand-border hover:bg-brand-soft hover:text-brand"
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
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 rounded-[8px] border border-line bg-surface-subtle px-3.5 py-2.5 text-xs text-ink-secondary">
                <span>동아리 정기모임이나 보강 일정을 등록해 공유할 수 있습니다.</span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenRegisterModal();
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-[6px] bg-brand px-2.5 py-1.5 font-medium text-white transition-colors hover:bg-brand-hover"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.75} /> 등록
                </button>
              </div>

              {communitySchedules.length === 0 ? (
                <p className="py-12 text-center text-xs text-ink-muted">
                  아직 등록된 동아리·보강 일정이 없습니다.
                </p>
              ) : (
                communitySchedules.map((sch) => {
                  const isMine = sch.creatorToken === clientToken;
                  const catLabel =
                    sch.category === 'CLUB'
                      ? '동아리·소학회'
                      : sch.category === 'MAKEUP'
                        ? '보강·시험'
                        : '세미나·학생회';
                  const whenLabel =
                    sch.scope === 'WEEKLY' && sch.day
                      ? `매주 ${DAY_LABELS[sch.day]}요일`
                      : (sch.date ?? '');

                  return (
                    <div
                      key={sch.id}
                      className="rounded-[10px] border border-line bg-surface p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="inline-flex items-center gap-1 rounded-[4px] border border-brand-border bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">
                            <Users className="h-3 w-3" strokeWidth={1.75} />
                            {catLabel}
                          </span>
                          <span className="font-semibold text-ink">
                            {sch.roomSnapshot.displayName}
                          </span>
                          <span className="font-num text-ink-muted">
                            {whenLabel} {formatMinutes(sch.startMin)}–{formatMinutes(sch.endMin)}
                          </span>
                        </div>

                        {isMine && (
                          <button
                            type="button"
                            onClick={() => onDeleteSchedule(sch.id)}
                            aria-label="일정 삭제"
                            className="rounded-[5px] p-1 text-ink-muted transition-colors hover:bg-vermilion-soft hover:text-vermilion"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        )}
                      </div>

                      <div className="mt-1.5 text-sm font-semibold text-ink">
                        {sch.organization} · {sch.title}
                      </div>

                      {sch.scope === 'ONCE' && sch.date && (
                        <div className="mt-2.5 flex justify-end">
                          <button
                            type="button"
                            onClick={() => onJumpToEvent(sch.date!, sch.startMin, sch.roomId)}
                            className="inline-flex items-center gap-1 rounded-[6px] border border-line bg-surface-subtle px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-line-strong"
                          >
                            <Calendar className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} />
                            해당 날짜로 이동
                          </button>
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
                <div className="py-12 text-center text-xs text-ink-muted">
                  <p>현재 활성화된 실시간 현장 제보가 없습니다.</p>
                  <p className="mt-1">
                    강의실 상세 시트에서 &quot;사용 중 제보&quot; 또는 &quot;문 잠김&quot;을 등록할
                    수 있습니다.
                  </p>
                </div>
              ) : (
                liveReports.map((rep) => {
                  const isMine = rep.reporterToken === clientToken;
                  const roomLabel = roomNameMap[rep.roomId] ?? rep.roomId;
                  const isLocked = rep.reportType === 'LOCKED';
                  return (
                    <div
                      key={rep.id}
                      className="rounded-[10px] border border-line bg-surface p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span
                            className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 text-[11px] font-semibold ${
                              isLocked
                                ? 'border-line-strong bg-surface-muted text-ink-secondary'
                                : 'border-vermilion-border bg-vermilion-soft text-vermilion'
                            }`}
                          >
                            {isLocked ? (
                              <Lock className="h-3 w-3" strokeWidth={1.75} />
                            ) : (
                              <Hand className="h-3 w-3" strokeWidth={1.75} />
                            )}
                            {isLocked ? '문 잠김' : '현장 사용 중'}
                          </span>
                          <span className="font-semibold text-ink">{roomLabel}</span>
                          <span className="font-num text-ink-muted">
                            {formatMinutes(rep.startMin)}–{formatMinutes(rep.endMin)} 예상
                          </span>
                        </div>
                        {isMine && (
                          <button
                            type="button"
                            onClick={() => onDeleteReport(rep.id)}
                            aria-label="제보 해제"
                            className="rounded-[5px] p-1 text-ink-muted transition-colors hover:bg-vermilion-soft hover:text-vermilion"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        )}
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs text-ink-secondary">
                        <span>
                          사유: <strong className="font-semibold text-ink">{rep.reason}</strong> ·
                          공감 <span className="font-num">{rep.upvotes}</span>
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
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
