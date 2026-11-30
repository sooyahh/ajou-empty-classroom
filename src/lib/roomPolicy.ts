import { ROOM_ACCESS_POLICIES } from '../data/roomPolicies';
import type {
  Classroom,
  DayKey,
  ExamPeriod,
  RoomAccessPolicy,
  RoomPolicyCondition,
  RoomPolicyLevel,
  RoomPolicyScope,
  RoomPolicySummary,
} from '../types/timetable';

export interface PolicyEvalContext {
  dateYmd: string;
  day: DayKey;
  queryMin: number;
  activeExamPeriod: ExamPeriod | null;
}

const LEVEL_SEVERITY: Record<RoomPolicyLevel, number> = {
  RESTRICTED: 0,
  CAUTION: 1,
  INFO: 2,
};

export function matchesPolicyScope(
  room: Pick<Classroom, 'id' | 'buildingCode' | 'floor'>,
  scope: RoomPolicyScope,
): boolean {
  if (scope.roomIds && !scope.roomIds.includes(room.id)) {
    return false;
  }
  if (scope.buildingCode && room.buildingCode !== scope.buildingCode) {
    return false;
  }
  if (scope.buildingCodes && !scope.buildingCodes.includes(room.buildingCode)) {
    return false;
  }
  if (scope.floors && !scope.floors.includes(room.floor)) {
    return false;
  }
  return true;
}

export function isPolicyConditionActive(
  condition: RoomPolicyCondition,
  ctx: PolicyEvalContext,
): boolean {
  switch (condition.type) {
    case 'ALWAYS':
      return true;
    case 'EXAM_PERIOD':
      return ctx.activeExamPeriod !== null;
    case 'TIME_WINDOW': {
      if (condition.days && !condition.days.includes(ctx.day)) {
        return false;
      }
      const endMin = condition.endMin ?? 1440;
      if (endMin < condition.startMin) {
        return ctx.queryMin >= condition.startMin || ctx.queryMin < endMin;
      }
      return ctx.queryMin >= condition.startMin && ctx.queryMin < endMin;
    }
    case 'DATE_RANGE':
      return condition.startDate <= ctx.dateYmd && ctx.dateYmd <= condition.endDate;
  }
}

export function evaluateRoomPolicies(
  room: Pick<Classroom, 'id' | 'buildingCode' | 'floor'>,
  ctx: PolicyEvalContext,
  policies: RoomAccessPolicy[] = ROOM_ACCESS_POLICIES,
): RoomPolicySummary {
  const activePolicies = policies
    .filter((p) => matchesPolicyScope(room, p.scope) && isPolicyConditionActive(p.condition, ctx))
    .sort((a, b) => LEVEL_SEVERITY[a.level] - LEVEL_SEVERITY[b.level]);

  const effectiveLevel: RoomPolicyLevel | 'NONE' = activePolicies[0]?.level ?? 'NONE';
  const hasRestricted = activePolicies.some((p) => p.level === 'RESTRICTED');
  const hasCaution = activePolicies.some((p) => p.level === 'CAUTION');

  const badgePolicies = activePolicies.filter(
    (p) => p.level !== 'INFO' && typeof p.shortBadge === 'string' && p.shortBadge.trim().length > 0,
  );
  const primaryBadge = badgePolicies[0]?.shortBadge?.trim() ?? null;
  const extraBadgeCount = Math.max(0, badgePolicies.length - 1);

  return {
    activePolicies,
    effectiveLevel,
    hasRestricted,
    hasCaution,
    primaryBadge,
    extraBadgeCount,
  };
}

export function getBuildingScopePolicies(
  buildingCode: string,
  selectedFloor: number | 'all',
  ctx: PolicyEvalContext,
  policies: RoomAccessPolicy[] = ROOM_ACCESS_POLICIES,
): RoomAccessPolicy[] {
  return policies
    .filter((p) => {
      if (p.level === 'INFO') return false;
      if (!isPolicyConditionActive(p.condition, ctx)) return false;

      const { scope } = p;
      if (scope.roomIds && scope.roomIds.length > 0) return false;

      const matchesBuilding =
        (scope.buildingCode && scope.buildingCode === buildingCode) ||
        (scope.buildingCodes && scope.buildingCodes.includes(buildingCode));
      if (!matchesBuilding) return false;

      if (scope.floors && scope.floors.length > 0) {
        return selectedFloor !== 'all' && scope.floors.includes(selectedFloor);
      }
      return true;
    })
    .sort((a, b) => LEVEL_SEVERITY[a.level] - LEVEL_SEVERITY[b.level]);
}

/** 건물 이름 옆에 대표로 표시할 건물 전체 단위 정책 배지를 반환합니다. */
export function getBuildingBadgePolicy(
  buildingCode: string,
  ctx: PolicyEvalContext,
  policies: RoomAccessPolicy[] = ROOM_ACCESS_POLICIES,
): RoomAccessPolicy | null {
  const buildingPolicies = getBuildingScopePolicies(buildingCode, 'all', ctx, policies);
  return (
    buildingPolicies.find(
      (p) => typeof p.shortBadge === 'string' && p.shortBadge.trim().length > 0,
    ) ?? null
  );
}

export function getCampusWideInfoPolicies(
  ctx: PolicyEvalContext,
  policies: RoomAccessPolicy[] = ROOM_ACCESS_POLICIES,
): RoomAccessPolicy[] {
  return policies.filter((p) => {
    if (p.level !== 'INFO') return false;
    const { scope } = p;
    const isCampusWide =
      !scope.buildingCode &&
      (!scope.buildingCodes || scope.buildingCodes.length === 0) &&
      (!scope.floors || scope.floors.length === 0) &&
      (!scope.roomIds || scope.roomIds.length === 0);
    return isCampusWide && isPolicyConditionActive(p.condition, ctx);
  });
}
