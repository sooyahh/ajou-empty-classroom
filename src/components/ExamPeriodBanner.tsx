import { AlertTriangle } from 'lucide-react';
import type { ExamPeriod } from '../types/timetable';

interface ExamPeriodBannerProps {
  examPeriod: ExamPeriod;
  compact?: boolean;
}

export function ExamPeriodBanner({ examPeriod, compact = false }: ExamPeriodBannerProps) {
  const startLabel = examPeriod.startDate.replace(/-/g, '.');
  const endLabel = examPeriod.endDate.slice(5).replace('-', '.');

  if (compact) {
    return (
      <div className="mb-3 flex items-start gap-2 rounded-[8px] border border-ochre-border border-l-[3px] border-l-ochre bg-ochre-soft px-3 py-2.5 text-xs text-ochre">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        <div className="leading-relaxed">
          <strong className="font-semibold">
            {examPeriod.title} 기간 ({startLabel}~{endLabel})
          </strong>
          입니다. 시험 고사장이 평소 강의실과 다를 수 있으므로 현장 안내문이나 아주Bb 공지를 함께
          확인해 주세요.
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2.5 rounded-[14px] bg-grey-50 px-4 py-3.5">
      <span
        className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-ochre-dot"
        aria-hidden="true"
      />
      <p className="text-[14px] leading-relaxed text-grey-700">
        <b className="font-semibold text-grey-900">{examPeriod.title}</b> 기간이에요. 시험 장소가
        평소 강의실과 다를 수 있으니 문 앞 안내를 확인해 주세요.{' '}
        <a
          href={examPeriod.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-brand"
        >
          학사일정
        </a>
      </p>
    </div>
  );
}
