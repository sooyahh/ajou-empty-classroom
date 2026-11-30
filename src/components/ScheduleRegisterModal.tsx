import { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Search, X } from 'lucide-react';
import {
  DAY_KEYS,
  DAY_LABELS,
  type Classroom,
  type CommunitySchedule,
  type CommunityScheduleCategory,
  type CommunityScheduleScope,
  type DayKey,
} from '../types/timetable';
import { matchesRoomSearch } from '../lib/availability';
import { generateId } from '../lib/communityStore';

interface ScheduleRegisterModalProps {
  rooms: Classroom[];
  initialRoom?: Classroom | null;
  defaultDate: string;
  defaultDay: DayKey;
  clientToken: string;
  onSubmit: (schedule: CommunitySchedule) => Promise<void>;
  onClose: () => void;
}

export function ScheduleRegisterModal({
  rooms,
  initialRoom,
  defaultDate,
  defaultDay,
  clientToken,
  onSubmit,
  onClose,
}: ScheduleRegisterModalProps) {
  const [roomSearch, setRoomSearch] = useState(initialRoom?.displayName ?? '');
  const [selectedRoom, setSelectedRoom] = useState<Classroom | null>(initialRoom ?? null);
  const [category, setCategory] = useState<CommunityScheduleCategory>('CLUB');
  const [scope, setScope] = useState<CommunityScheduleScope>('ONCE');
  const [date, setDate] = useState(defaultDate);
  const [day, setDay] = useState<DayKey>(defaultDay);
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('20:00');
  const [organization, setOrganization] = useState('');
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const suggestions = useMemo(() => {
    const q = roomSearch.trim();
    if (!q || (selectedRoom && q === selectedRoom.displayName)) return [];
    return rooms.filter((r) => matchesRoomSearch(r, q)).slice(0, 6);
  }, [rooms, roomSearch, selectedRoom]);

  const parseTimeToMin = (t: string): number => {
    const [h, m] = t.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedRoom) {
      setErrorMsg('강의실을 목록에서 선택해 주세요.');
      return;
    }
    if (!organization.trim() || !title.trim()) {
      setErrorMsg('단체/수업명과 일정 제목을 입력해 주세요.');
      return;
    }

    const startMin = parseTimeToMin(startTime);
    const endMin = parseTimeToMin(endTime);
    if (endMin <= startMin) {
      setErrorMsg('종료 시각은 시작 시각보다 늦어야 합니다.');
      return;
    }

    const schedule: CommunitySchedule = {
      id: generateId('sch'),
      roomId: selectedRoom.id,
      roomSnapshot: {
        id: selectedRoom.id,
        buildingCode: selectedRoom.buildingCode,
        buildingName: selectedRoom.buildingName,
        shortName: selectedRoom.shortName,
        roomNumber: selectedRoom.roomNumber,
        shortCode: selectedRoom.shortCode,
        displayName: selectedRoom.displayName,
        floor: selectedRoom.floor,
        floorLabel: selectedRoom.floorLabel,
      },
      category,
      organization: organization.trim(),
      title: title.trim(),
      scope,
      date: scope === 'ONCE' ? date : undefined,
      day: scope === 'WEEKLY' ? day : undefined,
      startMin,
      endMin,
      createdAt: new Date().toISOString(),
      creatorToken: clientToken,
    };

    try {
      setSaving(true);
      await onSubmit(schedule);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '등록 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="animate-overlay fixed inset-0 z-50 flex items-end justify-center bg-ink/30 backdrop-blur-[1px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-t-[16px] border border-line bg-surface shadow-xl sm:rounded-[12px]"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="flex items-center gap-2 text-[15px] font-bold tracking-tight text-ink">
            <CalendarPlus className="h-4 w-4 text-brand" strokeWidth={1.75} />
            동아리 · 보강 · 대관 일정 등록
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="rounded-[6px] p-1.5 text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="max-h-[80vh] space-y-4 overflow-y-auto px-5 py-4">
          {/* Room Search */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              강의실 선택
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                strokeWidth={1.75}
              />
              <input
                type="text"
                value={roomSearch}
                onChange={(e) => {
                  setRoomSearch(e.target.value);
                  setSelectedRoom(null);
                }}
                placeholder="예: 팔409, 다B106, 성203"
                className="w-full rounded-[8px] border border-line bg-surface py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
              />
            </div>
            {suggestions.length > 0 && (
              <div className="mt-1 divide-y divide-line/60 overflow-hidden rounded-[8px] border border-line bg-surface shadow-sm">
                {suggestions.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setSelectedRoom(r);
                      setRoomSearch(r.displayName);
                    }}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-xs transition-colors hover:bg-brand-soft/60"
                  >
                    <span className="font-semibold text-ink">{r.displayName}</span>
                    <span className="font-num text-ink-muted">{r.shortCode}</span>
                  </button>
                ))}
              </div>
            )}
            {selectedRoom && (
              <p className="mt-1.5 text-[11px] font-medium text-sage">
                선택됨: {selectedRoom.displayName} ({selectedRoom.shortCode})
              </p>
            )}
          </div>

          {/* Category */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              일정 유형
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['CLUB', '동아리·소학회'],
                  ['MAKEUP', '보강·시험'],
                  ['SEMINAR', '세미나·학생회'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setCategory(val)}
                  className={`rounded-[8px] border py-2 text-xs font-medium transition-colors ${
                    category === val
                      ? 'border-brand bg-brand text-white'
                      : 'border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Scope */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              반복 여부
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setScope('ONCE')}
                className={`rounded-[8px] border py-2 text-xs font-medium transition-colors ${
                  scope === 'ONCE'
                    ? 'border-ink bg-ink text-white'
                    : 'border-line bg-surface text-ink-secondary hover:border-line-strong'
                }`}
              >
                특정 날짜 (1회성)
              </button>
              <button
                type="button"
                onClick={() => setScope('WEEKLY')}
                className={`rounded-[8px] border py-2 text-xs font-medium transition-colors ${
                  scope === 'WEEKLY'
                    ? 'border-ink bg-ink text-white'
                    : 'border-line bg-surface text-ink-secondary hover:border-line-strong'
                }`}
              >
                매주 반복 (정기모임)
              </button>
            </div>
          </div>

          {/* Date or Weekday + Time */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {scope === 'ONCE' ? (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">날짜</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="font-num w-full rounded-[8px] border border-line bg-surface px-3 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
                />
              </div>
            ) : (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                  매주 요일
                </label>
                <div className="flex gap-1">
                  {DAY_KEYS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDay(d)}
                      className={`h-8 flex-1 rounded-[6px] text-xs font-medium transition-colors ${
                        day === d
                          ? 'bg-brand text-white'
                          : 'bg-surface-muted text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {DAY_LABELS[d]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                사용 시간
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="font-num w-full rounded-[8px] border border-line bg-surface px-2 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
                />
                <span className="text-ink-muted">–</span>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="font-num w-full rounded-[8px] border border-line bg-surface px-2 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Organization & Title */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                단체 / 과목명
              </label>
              <input
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="예: 수학과 소학회 MiC"
                maxLength={40}
                className="w-full rounded-[8px] border border-line bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                일정 제목
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="예: 정기 세미나 / 기말 보강"
                maxLength={50}
                className="w-full rounded-[8px] border border-line bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
              />
            </div>
          </div>

          {errorMsg && (
            <p className="rounded-[8px] border border-vermilion-border bg-vermilion-soft px-3 py-2 text-xs font-medium text-vermilion">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-[8px] bg-brand py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
          >
            {saving ? '등록 중...' : '일정 등록하기'}
          </button>
        </form>
      </div>
    </div>
  );
}
