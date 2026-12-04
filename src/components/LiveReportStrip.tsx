import { Hand, Lock, ThumbsUp } from 'lucide-react';
import type { LiveReport } from '../types/timetable';
import { formatMinutes } from '../lib/availability';
import { IN_USE_REASONS, type RoomReportForm } from '../hooks/useRoomReportForm';

interface LiveReportStripProps {
  form: RoomReportForm;
  activeReports: LiveReport[];
  clientToken: string;
  onUpvoteReport: (reportId: string) => Promise<void>;
  onDeleteReport: (reportId: string) => Promise<void>;
}

/** 현장 상황 제보 줄: 사용 중·문 잠김 제보 버튼과 지금 올라온 제보 목록 */
export function LiveReportStrip({
  form,
  activeReports,
  clientToken,
  onUpvoteReport,
  onDeleteReport,
}: LiveReportStripProps) {
  const {
    showInUseForm,
    setShowInUseForm,
    selectedReason,
    setSelectedReason,
    durationMin,
    setDurationMin,
    submitting,
    handleSubmitInUse,
    handleSubmitLocked,
  } = form;

  return (
    <div className="rounded-[18px] glass-card px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[12.5px] font-bold text-grey-800">
          현장 상황이 시간표와 다른가요?
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={submitting}
            onClick={() => setShowInUseForm((v) => !v)}
            className="inline-flex h-8 items-center gap-1 rounded-full bg-white/85 px-3 text-[12px] font-bold text-vermilion ring-1 ring-white transition-colors hover:bg-vermilion-soft"
          >
            <Hand className="h-3.5 w-3.5" strokeWidth={1.75} />
            사용 중 제보
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmitLocked}
            className="inline-flex h-8 items-center gap-1 rounded-full bg-white/85 px-3 text-[12px] font-bold text-grey-700 ring-1 ring-white transition-colors hover:bg-white"
          >
            <Lock className="h-3.5 w-3.5" strokeWidth={1.75} />문 잠김
          </button>
        </div>
      </div>

      {showInUseForm && (
        <div className="mt-3 space-y-2.5 rounded-[12px] bg-white p-3 shadow-[0_1px_4px_rgba(0,0,0,0.05)]">
          <div className="flex flex-wrap gap-1.5">
            {IN_USE_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setSelectedReason(r)}
                className={`rounded-full px-3 py-1 text-[12px] font-medium ${
                  selectedReason === r
                    ? 'bg-brand-soft text-brand ring-1 ring-brand-border'
                    : 'bg-grey-100 text-grey-700 hover:bg-grey-200'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 text-[12px]">
              <span className="text-grey-500">예상 시간</span>
              {[60, 90, 120].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDurationMin(m)}
                  className={`rounded-full px-2.5 py-0.5 text-[12px] font-medium ${
                    durationMin === m
                      ? 'bg-brand-soft text-brand ring-1 ring-brand-border'
                      : 'bg-grey-100 text-grey-600 hover:bg-grey-200'
                  }`}
                >
                  {m === 60 ? '1시간' : m === 90 ? '1.5시간' : '2시간'}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmitInUse}
              className="rounded-full bg-vermilion px-3.5 py-1 text-[12px] font-semibold text-on-color hover:opacity-90 disabled:opacity-60"
            >
              등록
            </button>
          </div>
        </div>
      )}

      {activeReports.length > 0 && (
        <div className="mt-2.5 space-y-1.5">
          {activeReports.map((rep) => {
            const isMine = rep.reporterToken === clientToken;
            return (
              <div
                key={rep.id}
                className="flex items-center justify-between gap-2 rounded-[10px] bg-white px-3 py-2 text-[12px]"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  {rep.reportType === 'LOCKED' ? (
                    <Lock className="h-3.5 w-3.5 shrink-0 text-grey-600" strokeWidth={1.75} />
                  ) : (
                    <Hand className="h-3.5 w-3.5 shrink-0 text-vermilion" strokeWidth={1.75} />
                  )}
                  <span className="truncate font-semibold text-grey-900">
                    {rep.reportType === 'LOCKED' ? '문 잠김' : rep.reason}
                  </span>
                  <span className="shrink-0 text-[11px] text-grey-500">
                    {formatMinutes(rep.startMin)}–{formatMinutes(rep.endMin)}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onUpvoteReport(rep.id)}
                    className="inline-flex items-center gap-1 rounded-full bg-grey-100 px-2.5 py-1 text-[11px] font-medium text-grey-700 hover:bg-brand-soft hover:text-brand"
                  >
                    <ThumbsUp className="h-3 w-3" strokeWidth={1.75} />
                    맞아요 {rep.upvotes}
                  </button>
                  {isMine && (
                    <button
                      type="button"
                      onClick={() => onDeleteReport(rep.id)}
                      className="rounded-full bg-vermilion-soft px-2.5 py-1 text-[11px] font-medium text-vermilion hover:opacity-85"
                    >
                      해제
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
