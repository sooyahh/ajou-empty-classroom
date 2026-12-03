import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, ImageUp, Search, ShieldAlert, Sparkles, X } from 'lucide-react';
import {
  DAY_KEYS,
  DAY_LABELS,
  type Classroom,
  type CommunitySchedule,
  type CommunityScheduleCategory,
  type CommunityScheduleScope,
  type DayKey,
} from '../types/timetable';
import {
  computeScheduleExpiresAt,
  formatDateYmd,
  getMinutesFromDate,
  matchesRoomSearch,
} from '../lib/availability';
import { generateId } from '../lib/communityStore';
import type { AjouAuthSession } from '../lib/ajouAuth';
import { AjouAuthInlineBox } from './AjouAuthInlineBox';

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
    localStorage.setItem(SUBMIT_LOG_STORAGE_KEY, JSON.stringify({ date: todayYmd, timestamps }));
  } catch {
    // ignore storage errors
  }
}

interface ProofVerificationResult {
  claimSignature: string;
  verified: boolean;
  proofToken: string;
  verdict: 'APPROVED' | 'NEEDS_REVIEW' | 'REJECTED';
  reason: string;
  proofSummary: string;
}

async function compressProofImageToBase64(file: File): Promise<{
  imageBase64: string;
  mimeType: 'image/jpeg';
}> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('이미지 파일을 읽지 못했어요.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('이미지를 불러오지 못했어요.'));
    el.src = dataUrl;
  });

  const maxDim = 1600;
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { imageBase64: dataUrl, mimeType: 'image/jpeg' };
  }
  ctx.drawImage(img, 0, 0, width, height);
  return {
    imageBase64: canvas.toDataURL('image/jpeg', 0.85),
    mimeType: 'image/jpeg',
  };
}

interface ScheduleRegisterModalProps {
  rooms: Classroom[];
  initialRoom?: Classroom | null;
  defaultDate: string;
  defaultDay: DayKey;
  clientToken: string;
  ajouSession: AjouAuthSession | null;
  onAuthChange: (session: AjouAuthSession | null) => void;
  onSubmit: (schedule: CommunitySchedule) => Promise<void>;
  onClose: () => void;
}

export function ScheduleRegisterModal({
  rooms,
  initialRoom,
  defaultDate,
  defaultDay,
  clientToken,
  ajouSession,
  onAuthChange,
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

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [verifyingProof, setVerifyingProof] = useState(false);
  const [proofResult, setProofResult] = useState<ProofVerificationResult | null>(null);
  const [showAiProof, setShowAiProof] = useState(false);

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

  const claimSignature = useMemo(
    () =>
      JSON.stringify([
        selectedRoom?.id ?? '',
        category,
        scope,
        scope === 'ONCE' ? date : day,
        startTime,
        endTime,
        organization.trim(),
        title.trim(),
      ]),
    [selectedRoom?.id, category, scope, date, day, startTime, endTime, organization, title],
  );

  const activeProofResult =
    proofResult && proofResult.claimSignature === claimSignature ? proofResult : null;

  const handleVerifyProof = async () => {
    setErrorMsg(null);
    if (!ajouSession) {
      setErrorMsg('먼저 위에서 @ajou.ac.kr 이메일 인증을 완료해 주세요.');
      return;
    }
    if (!selectedRoom) {
      setErrorMsg('강의실을 먼저 선택해 주세요.');
      return;
    }
    const orgTrimmed = organization.trim();
    const titleTrimmed = title.trim();
    if (!orgTrimmed || !titleTrimmed) {
      setErrorMsg('단체·과목명과 일정 제목을 입력한 뒤 증빙을 확인해 주세요.');
      return;
    }
    const startMin = parseTimeToMin(startTime);
    const endMin = parseTimeToMin(endTime);
    if (endMin <= startMin) {
      setErrorMsg('종료 시각은 시작 시각보다 늦어야 해요.');
      return;
    }
    if (!proofFile) {
      setErrorMsg('대관 승인 내역이나 보강 공지 캡처 이미지를 선택해 주세요.');
      return;
    }

    try {
      setVerifyingProof(true);
      const { imageBase64, mimeType } = await compressProofImageToBase64(proofFile);
      const res = await fetch('/api/verify-schedule-proof', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ajouSession.accessToken}`,
        },
        body: JSON.stringify({
          imageBase64,
          mimeType,
          schedule: {
            roomId: selectedRoom.id,
            roomDisplayName: selectedRoom.displayName,
            roomShortCode: selectedRoom.shortCode,
            buildingName: selectedRoom.buildingName,
            category,
            scope,
            date: scope === 'ONCE' ? date : undefined,
            day: scope === 'WEEKLY' ? day : undefined,
            startMin,
            endMin,
            organization: orgTrimmed,
            title: titleTrimmed,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        verified?: boolean;
        proofToken?: string;
        verdict?: 'APPROVED' | 'NEEDS_REVIEW' | 'REJECTED';
        reason?: string;
        proofSummary?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'AI 증빙 검수에 실패했어요.');
      }
      setProofResult({
        claimSignature,
        verified: Boolean(data.verified),
        proofToken: data.proofToken || '',
        verdict: data.verdict ?? 'NEEDS_REVIEW',
        reason: data.reason || '',
        proofSummary: data.proofSummary || '',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI 증빙 검수 중 오류가 발생했어요.');
    } finally {
      setVerifyingProof(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!ajouSession) {
      setErrorMsg('아주대학교 이메일(@ajou.ac.kr) 인증 후 일정을 등록할 수 있어요.');
      return;
    }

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

    const isAiApproved = Boolean(activeProofResult?.verified && activeProofResult.proofToken);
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
      status: isAiApproved ? 'APPROVED' : 'PENDING',
      verificationMethod: isAiApproved ? 'AI_PROOF' : 'PEER_CONFIRM',
      proofSummary: isAiApproved ? activeProofResult?.proofSummary : undefined,
      proofToken: isAiApproved ? activeProofResult?.proofToken : undefined,
      reportCount: 0,
      expiresAt: computeScheduleExpiresAt(scope, scope === 'ONCE' ? date : undefined, nowDate),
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
      className="animate-overlay fixed inset-0 z-50 flex items-end justify-center bg-scrim/20 backdrop-blur-[3px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="동아리 및 보강 일정 등록"
        onClick={(e) => e.stopPropagation()}
        className="glass-sheet animate-sheet w-full max-w-md overflow-hidden rounded-t-[26px] sm:rounded-[24px]"
      >
        {/* Mobile Handle */}
        <div
          className="mx-auto mt-2.5 h-1 w-9 rounded-full bg-grey-400/60 sm:hidden"
          aria-hidden="true"
        />

        <div className="flex items-center justify-between border-b border-white/60 px-5 pt-4 pb-3">
          <h2 className="text-[18px] font-extrabold tracking-tight text-grey-900">
            동아리 · 보강 일정 등록
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/65 text-grey-600 transition-colors hover:bg-white hover:text-grey-900"
          >
            <X className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="max-h-[82vh] space-y-3 overflow-y-auto px-4 pt-3 pb-5 sm:px-5 no-scrollbar"
        >
          {/* Ajou Email OTP Auth */}
          <AjouAuthInlineBox session={ajouSession} onAuthChange={onAuthChange} />

          {/* Card 1: Where & When */}
          <div className="space-y-3 rounded-[18px] glass-card p-3.5">
            <div className="text-[13px] font-extrabold text-grey-900">1. 어디서 · 언제 쓰나요?</div>

            <div>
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
                  placeholder="강의실 검색 (예: 팔409, 다B106)"
                  className="glass-well h-10 w-full rounded-[12px] pl-10 pr-3 text-[13.5px] text-grey-900 placeholder:text-grey-500 focus:bg-white/95 focus:outline-none focus:ring-2 focus:ring-brand/30"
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
                <p className="mt-1.5 text-[12px] font-semibold text-sage">
                  ✓ {selectedRoom.displayName} ({selectedRoom.shortCode})
                </p>
              )}
            </div>

            <div className="flex rounded-[10px] glass-well p-1">
              <button
                type="button"
                onClick={() => setScope('ONCE')}
                className={`h-8 flex-1 rounded-[8px] text-[12.5px] font-semibold ${
                  scope === 'ONCE'
                    ? 'bg-white text-grey-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                    : 'text-grey-600'
                }`}
              >
                특정 날짜 (1회성)
              </button>
              <button
                type="button"
                onClick={() => setScope('WEEKLY')}
                className={`h-8 flex-1 rounded-[8px] text-[12.5px] font-semibold ${
                  scope === 'WEEKLY'
                    ? 'bg-white text-grey-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                    : 'text-grey-600'
                }`}
              >
                매주 반복 (정기모임)
              </button>
            </div>

            {scope === 'ONCE' ? (
              <input
                type="date"
                aria-label="날짜"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-10 w-full rounded-[10px] bg-white/80 px-3 text-[13px] font-semibold text-grey-900 ring-1 ring-white focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/30"
              />
            ) : (
              <div className="flex gap-1">
                {DAY_KEYS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDay(d)}
                    className={`h-9 flex-1 rounded-[8px] text-[12px] font-bold ${
                      day === d
                        ? 'bg-brand text-on-color'
                        : 'bg-white/75 text-grey-600 hover:bg-white'
                    }`}
                  >
                    {DAY_LABELS[d]}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <input
                type="time"
                aria-label="시작 시각"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="h-10 min-w-0 w-full rounded-[10px] bg-white/80 px-2.5 text-[13px] font-semibold text-grey-900 ring-1 ring-white focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/30"
              />
              <span className="text-grey-400">–</span>
              <input
                type="time"
                aria-label="종료 시각"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="h-10 min-w-0 w-full rounded-[10px] bg-white/80 px-2.5 text-[13px] font-semibold text-grey-900 ring-1 ring-white focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/30"
              />
            </div>
          </div>

          {/* Card 2: What */}
          <div className="space-y-3 rounded-[18px] glass-card p-3.5">
            <div className="text-[13px] font-extrabold text-grey-900">2. 어떤 일정인가요?</div>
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
                  className={`h-9 rounded-[10px] text-[12.5px] font-bold ${
                    category === val
                      ? 'bg-brand text-on-color'
                      : 'bg-white/75 text-grey-700 hover:bg-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                aria-label="단체 · 과목명"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="단체·과목명 (예: FEPSI)"
                maxLength={40}
                className="glass-well h-10 w-full rounded-[10px] px-3 text-[13px] text-grey-900 placeholder:text-grey-500 focus:bg-white/95 focus:outline-none focus:ring-2 focus:ring-brand/30"
              />
              <input
                type="text"
                aria-label="일정 제목"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="제목 (예: 정기 세미나)"
                maxLength={50}
                className="glass-well h-10 w-full rounded-[10px] px-3 text-[13px] text-grey-900 placeholder:text-grey-500 focus:bg-white/95 focus:outline-none focus:ring-2 focus:ring-brand/30"
              />
            </div>
          </div>

          {/* Collapsible AI Proof Screenshot Verification */}
          <div className="rounded-[16px] glass-card px-3.5 py-2.5">
            <button
              type="button"
              onClick={() => setShowAiProof((v) => !v)}
              aria-expanded={showAiProof || Boolean(proofFile)}
              className="flex w-full items-center justify-between gap-2 text-left"
            >
              <span className="flex items-center gap-1.5 text-[12.5px] font-bold text-grey-900">
                <Sparkles className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.85} />
                <span>
                  대관·보강 캡처가 있나요? <span className="text-brand">즉시 반영</span>
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-0.5 text-[12px] font-semibold text-grey-500">
                {showAiProof || proofFile ? '접기' : '펼치기'}
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    showAiProof || proofFile ? 'rotate-180' : ''
                  }`}
                  strokeWidth={2}
                />
              </span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setProofFile(f);
                setProofResult(null);
                if (f) setShowAiProof(true);
              }}
              className="hidden"
            />

            {(showAiProof || proofFile) && (
              <div className="mt-2.5 space-y-2 border-t border-white/60 pt-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11.5px] leading-relaxed text-grey-600">
                    승인·공지 캡처를 올리면 AI가 즉시 확인하고 이미지는 바로 폐기됩니다.
                  </p>
                  {proofFile && (
                    <button
                      type="button"
                      onClick={() => {
                        setProofFile(null);
                        setProofResult(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="shrink-0 text-[11.5px] font-medium text-grey-500 hover:text-grey-800"
                    >
                      해제
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-[10px] bg-white/85 px-3 py-1.5 text-[12.5px] font-semibold text-grey-800 ring-1 ring-white hover:bg-white"
                  >
                    <ImageUp className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {proofFile ? proofFile.name : '증빙 캡처 선택'}
                  </button>
                  {proofFile && (
                    <button
                      type="button"
                      disabled={verifyingProof || !ajouSession}
                      onClick={() => void handleVerifyProof()}
                      className="inline-flex items-center gap-1 rounded-[10px] bg-grey-900 px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-grey-800 disabled:opacity-50"
                    >
                      {verifyingProof ? 'AI 검수 중...' : 'AI 증빙 확인'}
                    </button>
                  )}
                </div>

                {activeProofResult && (
                  <div
                    className={`rounded-[10px] px-3 py-2 text-[12px] leading-relaxed ${
                      activeProofResult.verdict === 'APPROVED'
                        ? 'bg-sage-soft text-sage'
                        : activeProofResult.verdict === 'NEEDS_REVIEW'
                          ? 'bg-ochre-soft text-ochre'
                          : 'bg-vermilion-soft text-vermilion'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      {activeProofResult.verdict === 'APPROVED' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
                      ) : (
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
                      )}
                      <span>
                        {activeProofResult.verdict === 'APPROVED'
                          ? '증빙 확인 완료 — 등록 즉시 전체 시간표에 반영돼요.'
                          : activeProofResult.verdict === 'NEEDS_REVIEW'
                            ? '추가 확인 필요 — 확인 대기 상태로 등록할 수 있어요.'
                            : '증빙 불일치 — 다시 확인하거나 다른 캡처를 올려 주세요.'}
                      </span>
                    </div>
                    {activeProofResult.reason && (
                      <p className="mt-1 text-[11.5px] opacity-90">{activeProofResult.reason}</p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <p className="px-1 text-[11.5px] text-grey-600">
            · 증빙 없이 올리면 다른 아주대 인증 학생 2명(정기모임 3명) 확인 후 반영됩니다.
          </p>

          <label className="flex cursor-pointer items-start gap-2.5 px-1 text-[13px] font-medium text-grey-800">
            <input
              type="checkbox"
              checked={confirmedTruth}
              onChange={(e) => setConfirmedTruth(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-grey-300 text-brand focus:ring-brand"
            />
            <span>실제 확정된 교내 일정임을 확인합니다 (허위 등록 방지)</span>
          </label>

          {errorMsg && (
            <p className="rounded-[12px] bg-vermilion-soft px-3.5 py-2.5 text-[13px] font-medium text-vermilion">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="tactile-press w-full rounded-[14px] bg-brand py-3 text-[15px] font-bold text-on-color shadow-sm transition-colors hover:bg-brand-hover disabled:opacity-60"
          >
            {saving ? '등록 중...' : '일정 등록하기'}
          </button>
        </form>
      </div>
    </div>
  );
}
