import { AlertTriangle, ShieldAlert } from 'lucide-react';
import type { RoomAccessPolicy } from '../types/timetable';

function SourceLink({ policy, className }: { policy: RoomAccessPolicy; className: string }) {
  if (!policy.sourceUrl) return null;
  return (
    <>
      {' '}
      <a href={policy.sourceUrl} target="_blank" rel="noreferrer" className={className}>
        {policy.sourceLabel ?? '안내 원문'}
      </a>
    </>
  );
}

/** 캠퍼스 전체 안내 (예: 19시 이후 주출입구 학생증 태그) — 한 줄씩 */
export function CampusInfoNotices({ policies }: { policies: RoomAccessPolicy[] }) {
  if (policies.length === 0) return null;
  return (
    <div className="px-3.5 pt-2.5">
      <div className="space-y-1 rounded-[14px] glass-card px-3.5 py-2.5 text-[12.5px] leading-snug text-grey-700">
        {policies.map((pol) => (
          <p key={pol.id} className="truncate">
            <b className="font-semibold text-grey-900">{pol.title}</b> · {pol.description}
            <SourceLink policy={pol} className="font-semibold text-brand hover:underline" />
          </p>
        ))}
      </div>
    </div>
  );
}

/** 고른 건물에 걸린 출입 제한·주의 안내 */
export function BuildingPolicyNotices({ policies }: { policies: RoomAccessPolicy[] }) {
  if (policies.length === 0) return null;
  return (
    <div className="space-y-2">
      {policies.map((pol) => {
        const isRestricted = pol.level === 'RESTRICTED';
        return (
          <div
            key={pol.id}
            className={`flex items-start gap-2 rounded-[14px] px-3.5 py-2.5 text-[13px] ${
              isRestricted ? 'bg-vermilion-soft text-vermilion' : 'bg-ochre-soft text-ochre'
            }`}
          >
            {isRestricted ? (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
            )}
            <div className="min-w-0 leading-snug">
              <div className="font-semibold">{pol.title}</div>
              <p className="mt-0.5 text-[12.5px] opacity-90">
                {pol.description}
                <SourceLink policy={pol} className="font-semibold underline underline-offset-2" />
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
