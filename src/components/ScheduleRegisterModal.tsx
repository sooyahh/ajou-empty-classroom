import { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import {
  DAY_KEYS,
  DAY_LABELS,
  type Classroom,
  type CommunitySchedule,
  type CommunityScheduleCategory,
  type CommunityScheduleScope,
  type DayKey,
} from '../types/timetable';
import { formatDateYmd, getMinutesFromDate, matchesRoomSearch } from '../lib/availability';
import { generateId } from '../lib/communityStore';

const SUBMIT_LOG_STORAGE_KEY = 'ajou_schedule_submit_log_v1';
const SUBMIT_COOLDOWN_MS = 60_000;
const SUBMIT_DAILY_LIMIT = 3;
const SPAM_PATTERNS = [
  /^테스트+$/i,
  /^test\d*$/i,
  /^asdf+$/i,
  /^qwer+$/i,
  /^[ㄱ-ㅎㅏ-ㅣ]{2,}$/,
  /^1234+$/,
  /^(임시|아무거나|연습|장난)$/,
];

function isSuspiciousText(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 2) return true;
  return SPAM_PATTERNS.some((re) => re.test(trimmed));
}

function checkLocalSubmitRateLimit(nowDate: Date): string | null {
  try {
    const todayYmd = formatDateYmd(nowDate);
    const raw = localStorage.getItem(SUBMIT_LOG_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as { date?: string; timestamps?: number[] }) : {};
    const timestamps =
      parsed.date === todayYmd && Array.isArray(parsed.timestamps)
        ? parsed.timestamps.filter((ts) => typeof ts === 'number')
        : [];
    if (timestamps.length >= SUBMIT_DAILY_LIMIT) {
      return `하루 최대 ${SUBMIT_DAILY_LIMIT}건까지만 등록할 수 있어요.`;
    }
    const lastTs = timestamps[timestamps.length - 1];
    if (lastTs && nowDate.getTime() - lastTs < SUBMIT_COOLDOWN_MS) {
      const waitSec = Math.ceil((SUBMIT_COOLDOWN_MS - (nowDate.getTime() - lastTs)) / 1000);
      return `잠시 후 다시 시도해 주세요 (${waitSec}초 뒤 등록 가능).`;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function recordLocalSubmit(nowDate: Date): void {
  try {
    const todayYmd = formatDateYmd(nowDate);
    const raw = localStorage.getItem(SUBMIT_LOG_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as { date?: string; timestamps?: number[] }) : {};
    const timestamps =
      parsed.date === todayYmd && Array.isArray(parsed.timestamps)
        ? parsed.timestamps.filter((ts) => typeof ts === 'number')
        : [];
    timestamps.push(nowDate.getTime());
    localStorage.setItem(
      SUBMIT_LOG_STORAGE_KEY,
      JSON.stringify({ date: todayYmd, timestamps }),
    );
  } catch {
    // ignore storage errors
  }
}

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
  const [confirmedTruth, setConfirmedTruth] = useState(false);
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
    const orgTrimmed = organization.trim();
    const titleTrimmed = title.trim();
    if (!orgTrimmed || !titleTrimmed) {
      setErrorMsg('단체·과목명과 일정 제목을 입력해 주세요.');
      return;
    }
    if (isSuspiciousText(orgTrimmed) || isSuspiciousText(titleTrimmed)) {
      setErrorMsg('단체·과목명과 일정 제목은 2글자 이상의 실제 일정 내용으로 입력해 주세요.');
      return;
    }

    const startMin = parseTimeToMin(startTime);
    const endMin = parseTimeToMin(endTime);
    if (endMin <= startMin) {
      setErrorMsg('종료 시각은 시작 시각보다 늦어야 해요.');
      return;
    }

    const nowDate = new Date();
    const todayYmd = formatDateYmd(nowDate);
    const nowMin = getMinutesFromDate(nowDate);
    if (scope === 'ONCE' && (date < todayYmd || (date === todayYmd && endMin <= nowMin))) {
      setErrorMsg('이미 지난 날짜나 시간의 일정은 등록할 수 없어요.');
      return;
    }

    if (!confirmedTruth) {
      setErrorMsg('실제 확정된 교내 일정임을 확인 체크해 주세요.');
      return;
    }

    const rateError = checkLocalSubmitRateLimit(nowDate);
    if (rateError) {
      setErrorMsg(rateError);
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
      organization: orgTrimmed,
      title: titleTrimmed,
      scope,
      date: scope === 'ONCE' ? date : undefined,
      day: scope === 'WEEKLY' ? day : undefined,
      startMin,
      endMin,
      createdAt: nowDate.toISOString(),
      creatorToken: clientToken,
      confirmations: 1,
      status: 'PENDING',
    };

    try {
      setSaving(true);
      await onSubmit(schedule);
      recordLocalSubmit(nowDate);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '등록 중 오류가 발생했어요.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="animate-overlay fixed inset-0 z-50 flex items-end justify-center bg-scrim/35 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="동아리 및 보강 일정 등록"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-t-[20px] bg-white shadow-2xl sm:rounded-[18px]"
      >
        {/* Mobile Handle */}
        <div
          className="mx-auto mt-2.5 h-1 w-9 rounded-full bg-grey-200 sm:hidden"
          aria-hidden="true"
        />

        <div className="flex items-center justify-between px-5 pt-4 pb-3">
          <h2 className="text-[18px] font-bold tracking-tight text-grey-900">
            동아리 · 보강 일정 등록
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="rounded-full p-2 text-grey-400 transition-colors hover:bg-grey-100 hover:text-grey-800"
          >
            <X className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="max-h-[82vh] space-y-4 overflow-y-auto px-5 pb-5">
          {/* Room Search */}
          <div>
            <label className="mb-1.5 block text-[13px] font-semibold text-grey-700">
              강의실 선택
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-grey-500"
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
                className="h-11 w-full rounded-[12px] bg-grey-100 pl-10 pr-3 text-[14px] text-grey-900 placeholder:text-grey-500 focus:bg-grey-50 focus:outline-none focus:ring-2 focus:ring-brand/30"
              />
            </div>
            {suggestions.length > 0 && (
              <div className="mt-1.5 divide-y divide-grey-100 overflow-hidden rounded-[12px] border border-grey-200 bg-white shadow-sm">
                {suggestions.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setSelectedRoom(r);
                      setRoomSearch(r.displayName);
                    }}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-[13px] hover:bg-grey-50"
                  >
                    <span className="font-semibold text-grey-900">{r.displayName}</span>
                    <span className="text-grey-400">{r.shortCode}</span>
                  </button>
                ))}
              </div>
            )}
            {selectedRoom && (
              <p className="mt-1.5 text-[12px] font-medium text-sage">
                선택됨: {selectedRoom.displayName} ({selectedRoom.shortCode})
              </p>
            )}
          </div>

          {/* Category */}
          <div>
            <label className="mb-1.5 block text-[13px] font-semibold text-grey-700">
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
                  className={`h-9 rounded-[10px] text-[13px] font-medium ${
                    category === val
                      ? 'bg-brand-soft text-brand ring-1 ring-brand-border'
                      : 'bg-grey-100 text-grey-700 hover:bg-grey-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Scope */}
          <div>
            <label className="mb-1.5 block text-[13px] font-semibold text-grey-700">
              반복 여부
            </label>
            <div className="flex rounded-[10px] bg-grey-100 p-1">
              <button
                type="button"
                onClick={() => setScope('ONCE')}
                className={`h-8 flex-1 rounded-[8px] text-[13px] ${
                  scope === 'ONCE'
                    ? 'bg-white font-semibold text-grey-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                    : 'text-grey-600'
                }`}
              >
                특정 날짜 (1회성)
              </button>
              <button
                type="button"
                onClick={() => setScope('WEEKLY')}
                className={`h-8 flex-1 rounded-[8px] text-[13px] ${
                  scope === 'WEEKLY'
                    ? 'bg-white font-semibold text-grey-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                    : 'text-grey-600'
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
                <label className="mb-1.5 block text-[13px] font-semibold text-grey-700">날짜</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="h-10 w-full rounded-[10px] bg-grey-100 px-3 text-[13px] font-medium text-grey-900 focus:bg-grey-50 focus:outline-none focus:ring-2 focus:ring-brand/30"
                />
              </div>
            ) : (
              <div>
                <label className="mb-1.5 block text-[13px] font-semibold text-grey-700">
                  매주 요일
                </label>
                <div className="flex gap-1">
                  {DAY_KEYS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDay(d)}
                      className={`h-9 flex-1 rounded-[8px] text-[12px] font-medium ${
                        day === d
                          ? 'bg-brand-soft text-brand ring-1 ring-brand-border'
                          : 'bg-grey-100 text-grey-600 hover:bg-grey-200'
                      }`}
                    >
                      {DAY_LABELS[d]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-[13px] font-semibold text-grey-700">
                사용 시간
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="h-10 w-full rounded-[10px] bg-grey-100 px-2.5 text-[13px] font-medium text-grey-900 focus:bg-grey-50 focus:outline-none focus:ring-2 focus:ring-brand/30"
                />
                <span className="text-grey-400">–</span>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="h-10 w-full rounded-[10px] bg-grey-100 px-2.5 text-[13px] font-medium text-grey-900 focus:bg-grey-50 focus:outline-none focus:ring-2 focus:ring-brand/30"
                />
              </div>
            </div>
          </div>

          {/* Organization & Title */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-[13px] font-semibold text-grey-700">
                단체 · 과목명
              </label>
              <input
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="예: 금융공학과 소학회 FEPSI"
                maxLength={40}
                className="h-10 w-full rounded-[10px] bg-grey-100 px-3 text-[13px] text-grey-900 placeholder:text-grey-500 focus:bg-grey-50 focus:outline-none focus:ring-2 focus:ring-brand/30"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[13px] font-semibold text-grey-700">
                일정 제목
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="예: 정기 세미나 / 기말 보강"
                maxLength={50}
                className="h-10 w-full rounded-[10px] bg-grey-100 px-3 text-[13px] text-grey-900 placeholder:text-grey-500 focus:bg-grey-50 focus:outline-none focus:ring-2 focus:ring-brand/30"
              />
            </div>
          </div>

          <div className="rounded-[12px] bg-grey-50 px-3.5 py-2.5 text-[12px] leading-relaxed text-grey-600">
            허위·장난 등록을 막기 위해, 등록 직후에는{' '}
            <strong className="font-semibold text-grey-800">확인 대기 상태</strong>로 올라가며 다른
            학생 1명 이상이 확인하면 전체 빈 강의실 시간표에 반영됩니다.
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 text-[13px] text-grey-700">
            <input
              type="checkbox"
              checked={confirmedTruth}
              onChange={(e) => setConfirmedTruth(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-grey-300 text-brand focus:ring-brand"
            />
            <span>실제 확정된 교내 일정임을 확인합니다 (허위 등록 방지)</span>
          </label>

          {errorMsg && (
            <p className="rounded-[10px] bg-vermilion-soft px-3.5 py-2.5 text-[13px] font-medium text-vermilion">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-[12px] bg-brand py-3 text-[15px] font-semibold text-on-color transition-colors hover:bg-brand-hover disabled:opacity-60"
          >
            {saving ? '등록 중...' : '일정 등록하기'}
          </button>
        </form>
      </div>
    </div>
  );
}
