import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Camera, Check, Loader2 } from 'lucide-react';
import {
  DAY_LABELS,
  type CourseSection,
  type CoursesDataset,
  type CustomTimeBlock,
  type DayKey,
} from '../types/timetable';
import { formatMinutes } from '../lib/availability';
import { getClientToken } from '../lib/communityStore';
import {
  matchExtractedBlocksToCatalog,
  prepareImageForUpload,
  requestTimetableImageParse,
  type RecognizedTimetableItem,
} from '../lib/timetableImageImport';

interface TimetableImageImportViewProps {
  catalog: CoursesDataset | null;
  catalogLoading: boolean;
  hasExistingTimetable: boolean;
  initialFile?: File | null;
  onApply: (
    courses: CourseSection[],
    customBlocks: CustomTimeBlock[],
    mode: 'replace' | 'merge',
  ) => void;
}

export function TimetableImageImportView({
  catalog,
  catalogLoading,
  hasExistingTimetable,
  initialFile,
  onApply,
}: TimetableImageImportViewProps) {
  const [step, setStep] = useState<'upload' | 'analyzing' | 'review'>('upload');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [items, setItems] = useState<RecognizedTimetableItem[]>([]);
  const [applyMode, setApplyMode] = useState<'replace' | 'merge'>('replace');
  const [isDragOver, setIsDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const clientToken = useMemo(() => getClientToken(), []);
  const handledInitialRef = useRef<File | null>(null);

  const analyzeFile = useCallback(
    async (file: File) => {
      if (!catalog) {
        setErrorMsg('개설강좌 목록을 불러오는 중입니다. 잠시 후 다시 시도해 주세요.');
        return;
      }
      setErrorMsg(null);
      setStep('analyzing');

      try {
        const prepared = await prepareImageForUpload(file);
        setPreviewUrl(prepared.previewUrl);

        const parsed = await requestTimetableImageParse({
          imageBase64: prepared.imageBase64,
          mimeType: prepared.mimeType,
          clientToken,
        });

        if (!parsed.isTimetable || parsed.blocks.length === 0) {
          setStep('upload');
          setErrorMsg(
            '시간표 격자를 찾지 못했습니다. 에브리타임 주간 시간표 전체가 보이도록 캡처해 올려 주세요.',
          );
          return;
        }

        const matched = matchExtractedBlocksToCatalog(parsed.blocks, catalog);
        if (matched.length === 0) {
          setStep('upload');
          setErrorMsg('인식 가능한 수업 블록을 추출하지 못했습니다. 다른 캡처로 시도해 주세요.');
          return;
        }

        setItems(matched);
        setStep('review');
      } catch (err) {
        setStep('upload');
        setErrorMsg(err instanceof Error ? err.message : '시간표 분석 중 오류가 발생했습니다.');
      }
    },
    [catalog, clientToken],
  );

  useEffect(() => {
    if (initialFile && catalog && handledInitialRef.current !== initialFile) {
      handledInitialRef.current = initialFile;
      void analyzeFile(initialFile);
    }
  }, [initialFile, catalog, analyzeFile]);

  // 업로드 대기 화면에서 Ctrl+V 이미지 붙여넣기 지원
  useEffect(() => {
    if (step !== 'upload') return;
    const onPaste = (e: ClipboardEvent) => {
      const file = Array.from(e.clipboardData?.files ?? []).find((f) =>
        f.type.startsWith('image/'),
      );
      if (file) {
        e.preventDefault();
        void analyzeFile(file);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [step, analyzeFile]);

  const toggleItemSelected = (id: string) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, selected: !it.selected } : it)));
  };

  const changeSelectedCandidate = (itemId: string, courseId: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? {
              ...it,
              selectedCourseId: courseId,
              selected: true,
            }
          : it,
      ),
    );
  };

  const changeCustomTitle = (itemId: string, title: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? {
              ...it,
              customTitle: title,
              customSlots: it.customSlots.map((s) => ({ ...s, title })),
            }
          : it,
      ),
    );
  };

  const summary = useMemo(() => {
    let matchedCount = 0;
    let ambiguousCount = 0;
    let customCount = 0;
    let selectedCount = 0;
    for (const it of items) {
      if (it.status === 'MATCHED') matchedCount += 1;
      else if (it.status === 'AMBIGUOUS') ambiguousCount += 1;
      else customCount += 1;
      if (it.selected) selectedCount += 1;
    }
    return { matchedCount, ambiguousCount, customCount, selectedCount };
  }, [items]);

  // 선택된 항목 간 시간 겹침 감지
  const overlappingItemIds = useMemo(() => {
    const slots: { itemId: string; day: DayKey; startMin: number; endMin: number }[] = [];
    for (const it of items) {
      if (!it.selected) continue;
      if (it.status !== 'CUSTOM' && it.selectedCourseId) {
        const cand = it.candidates.find((c) => c.course.id === it.selectedCourseId);
        if (cand) {
          for (const s of cand.course.slots) {
            slots.push({ itemId: it.id, day: s.day, startMin: s.startMin, endMin: s.endMin });
          }
          continue;
        }
      }
      for (const s of it.customSlots) {
        slots.push({ itemId: it.id, day: s.day, startMin: s.startMin, endMin: s.endMin });
      }
    }

    const overlaps = new Set<string>();
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        const a = slots[i];
        const b = slots[j];
        if (a.itemId === b.itemId) continue;
        if (a.day === b.day && a.startMin < b.endMin && b.startMin < a.endMin) {
          overlaps.add(a.itemId);
          overlaps.add(b.itemId);
        }
      }
    }
    return overlaps;
  }, [items]);

  const handleApplyClick = () => {
    const selectedCourses: CourseSection[] = [];
    const seenCourseIds = new Set<string>();
    const selectedCustomBlocks: CustomTimeBlock[] = [];

    for (const it of items) {
      if (!it.selected) continue;
      if (it.status !== 'CUSTOM' && it.selectedCourseId) {
        const cand = it.candidates.find((c) => c.course.id === it.selectedCourseId);
        if (cand && !seenCourseIds.has(cand.course.id)) {
          seenCourseIds.add(cand.course.id);
          selectedCourses.push(cand.course);
          continue;
        }
      }
      for (const s of it.customSlots) {
        selectedCustomBlocks.push({
          ...s,
          title: it.customTitle.trim() || s.title,
        });
      }
    }

    onApply(selectedCourses, selectedCustomBlocks, hasExistingTimetable ? applyMode : 'replace');
  };

  const stepIndex = step === 'upload' ? 0 : step === 'analyzing' ? 1 : 2;
  const confirmedCount = summary.matchedCount + summary.customCount;
  const restart = () => {
    setStep('upload');
    setErrorMsg(null);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Steps */}
      <ol className="flex items-center gap-2 border-b border-white/60 px-5 py-3 text-[13px] font-semibold sm:px-6">
        {IMPORT_STEPS.map((label, i) => {
          const done = i < stepIndex;
          const current = i === stepIndex;
          return (
            <li key={label} className="flex items-center gap-2">
              {i > 0 && <span className="h-px w-5 bg-grey-200 sm:w-8" aria-hidden="true" />}
              <span
                className={`inline-flex items-center gap-1.5 ${
                  current ? 'text-grey-900' : done ? 'text-grey-500' : 'text-grey-300'
                }`}
              >
                <span
                  className={`inline-flex h-[22px] w-[22px] items-center justify-center rounded-full text-[12px] ${
                    current
                      ? 'bg-brand text-on-color'
                      : done
                        ? 'bg-brand-soft text-brand'
                        : 'bg-grey-100 text-grey-400'
                  }`}
                >
                  {done ? <Check className="h-3 w-3" strokeWidth={3} /> : i + 1}
                </span>
                <span className={current ? '' : 'hidden sm:inline'}>{label}</span>
              </span>
            </li>
          );
        })}
      </ol>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {errorMsg && (
          <div className="mx-5 mt-4 flex items-start gap-2 rounded-[12px] bg-vermilion-soft px-4 py-3 text-[13.5px] text-vermilion sm:mx-6">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {step === 'upload' && (
          <div className="mx-auto max-w-[540px] px-4 py-6 sm:px-5 sm:py-8">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                const file = Array.from(e.dataTransfer.files).find((f) =>
                  f.type.startsWith('image/'),
                );
                if (file) void analyzeFile(file);
              }}
              className={`rounded-[22px] glass-card p-6 text-center transition-colors ${
                isDragOver ? 'ring-2 ring-brand bg-brand-soft/60' : ''
              }`}
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                <Camera className="h-6 w-6" strokeWidth={1.85} />
              </div>
              <h3 className="mt-3 text-[17px] font-extrabold text-grey-900">
                에브리타임 시간표 화면을 올려 주세요
              </h3>
              <p className="mt-1 text-[13px] text-grey-600">
                월~금 주간 시간표 전체가 보이게 캡처하면 과목과 공강을 자동으로 채워 드려요.
              </p>
              <div className="mt-5 rounded-[16px] border-2 border-dashed border-brand/30 bg-white/60 p-5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={catalogLoading}
                  className="tactile-press inline-flex h-11 items-center gap-2 rounded-full bg-brand px-6 text-[14.5px] font-bold text-on-color shadow-sm hover:bg-brand-hover disabled:opacity-60"
                >
                  <Camera className="h-4 w-4" strokeWidth={2} />
                  이미지 고르기
                </button>
                <p className="mt-2.5 text-[12.5px] text-grey-500">
                  여기로 끌어다 놓거나 <b className="font-semibold text-grey-700">Ctrl+V</b>로 붙여
                  넣어도 돼요 · 분석 후 즉시 삭제
                </p>
              </div>
              {catalogLoading && (
                <p className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] text-grey-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
                  개설 강좌 목록을 준비하고 있어요
                </p>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void analyzeFile(file);
                }}
              />
            </div>
          </div>
        )}

        {step === 'analyzing' && (
          <div
            role="status"
            className="mx-auto flex max-w-md flex-col items-center px-5 py-12 text-center"
          >
            <img
              src={`${import.meta.env.BASE_URL}illustrations/loading.webp`}
              alt=""
              width={360}
              height={360}
              className="animate-float h-32 w-32 select-none"
              draggable={false}
            />
            <p className="mt-4 text-[16px] font-bold text-grey-900">캡처에서 과목을 찾고 있어요</p>
            <p className="mt-1 text-[13.5px] text-grey-500">
              잘린 과목명과 강의실을 개설 강좌 목록과 맞춰 보는 중이에요.
            </p>
          </div>
        )}

        {step === 'review' && (
          <div className="grid min-h-full lg:grid-cols-[400px_1fr]">
            {/* Uploaded screenshot */}
            <div className="border-b border-grey-100 bg-grey-50 p-5 lg:border-r lg:border-b-0">
              <p className="text-[12.5px] text-grey-500">올린 캡처 · 분석 후 바로 지워져요</p>
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="올린 시간표 캡처"
                  className="mt-3 max-h-[220px] w-full rounded-[12px] border border-grey-200 bg-white object-contain lg:max-h-none"
                />
              ) : null}
            </div>

            {/* Recognized items */}
            <div className="px-5 py-4 sm:px-6">
              <h3 className="text-[16px] font-extrabold text-grey-900">
                찾은 과목
                <span className="ml-2 text-[14px] font-medium text-grey-500">
                  {items.length}개 중 {confirmedCount}개 확인됨
                  {summary.ambiguousCount > 0 ? ` · 분반 확인 ${summary.ambiguousCount}개` : ''}
                </span>
              </h3>

              <ul className="mt-2">
                {items.map((item) => {
                  const selectedCourse =
                    item.status !== 'CUSTOM' && item.selectedCourseId
                      ? (item.candidates.find((c) => c.course.id === item.selectedCourseId)
                          ?.course ?? null)
                      : null;
                  const hasOverlap = overlappingItemIds.has(item.id);
                  const status = hasOverlap
                    ? { text: '시간 겹침', cls: 'text-vermilion' }
                    : item.status === 'MATCHED'
                      ? { text: '찾음', cls: 'text-sage' }
                      : item.status === 'AMBIGUOUS'
                        ? { text: '분반 확인', cls: 'text-ochre' }
                        : { text: '개인 일정', cls: 'text-grey-500' };

                  return (
                    <li
                      key={item.id}
                      className={`flex items-start gap-3 border-t border-grey-100 py-3.5 first:border-t-0 ${
                        item.selected ? '' : 'opacity-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={item.selected}
                        onChange={() => toggleItemSelected(item.id)}
                        aria-label={`${item.extractedTitle} 담기`}
                        className="mt-0.5 h-[18px] w-[18px] shrink-0 rounded accent-brand"
                      />

                      <div className="min-w-0 flex-1">
                        {item.status !== 'CUSTOM' && selectedCourse ? (
                          <>
                            <p className="text-[14.5px] font-bold text-grey-900">
                              {selectedCourse.title}
                              <span className="ml-1.5 text-[12.5px] font-medium text-grey-400">
                                {selectedCourse.tlsnNo}
                              </span>
                            </p>
                            <p className="mt-0.5 text-[12.5px] text-grey-500">
                              {[
                                formatCourseSlots(selectedCourse),
                                selectedCourse.slots.find((s) => s.roomShortCode)?.roomShortCode,
                                selectedCourse.professor,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                            {item.candidates.length > 1 && (
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {item.candidates.slice(0, 4).map((cand) => {
                                  const on = cand.course.id === item.selectedCourseId;
                                  return (
                                    <button
                                      key={cand.course.id}
                                      type="button"
                                      onClick={() =>
                                        changeSelectedCandidate(item.id, cand.course.id)
                                      }
                                      className={`h-8 rounded-[8px] border px-2.5 text-[12.5px] ${
                                        on
                                          ? 'border-brand bg-brand-soft font-bold text-brand'
                                          : 'border-grey-200 text-grey-600 hover:bg-grey-50'
                                      }`}
                                    >
                                      {cand.course.classNo}분반 ·{' '}
                                      {cand.course.professor || '교수 미정'}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                            {item.extractedTitle &&
                              item.extractedTitle !== selectedCourse.title && (
                                <p className="mt-1 text-[12px] text-grey-400">
                                  캡처에서 읽은 글자: {item.extractedTitle}
                                </p>
                              )}
                          </>
                        ) : (
                          <>
                            <input
                              type="text"
                              value={item.customTitle}
                              onChange={(e) => changeCustomTitle(item.id, e.target.value)}
                              aria-label="일정 이름"
                              className="h-9 w-full max-w-xs rounded-[10px] border border-grey-200 bg-white px-3 text-[14px] font-semibold text-grey-900 focus:border-brand focus:outline-none"
                            />
                            <p className="mt-1 text-[12.5px] text-grey-500">
                              {item.customSlots
                                .map(
                                  (s) =>
                                    `${DAY_LABELS[s.day]} ${formatMinutes(s.startMin)}~${formatMinutes(s.endMin)}`,
                                )
                                .join(', ')}{' '}
                              · 개설 강좌에서 찾지 못해 개인 일정으로 담아요
                            </p>
                          </>
                        )}
                      </div>

                      <span className={`shrink-0 text-[12.5px] font-bold ${status.cls}`}>
                        {status.text}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      {step === 'review' && (
        <div className="flex flex-wrap items-center gap-3 border-t border-grey-100 px-5 py-3.5 sm:px-6">
          {hasExistingTimetable ? (
            <div className="inline-flex rounded-[10px] bg-grey-100 p-1 text-[13px]">
              {(
                [
                  ['replace', '기존 시간표 바꾸기'],
                  ['merge', '기존 시간표에 더하기'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setApplyMode(mode)}
                  className={`h-8 rounded-[8px] px-3 font-semibold ${
                    applyMode === mode
                      ? 'bg-white text-grey-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                      : 'text-grey-500'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-grey-500">체크한 과목만 내 시간표에 담겨요.</p>
          )}
          <span className="flex-1" />
          <button
            type="button"
            onClick={restart}
            className="h-11 rounded-[12px] bg-grey-100 px-4 text-[14.5px] font-bold text-grey-700 hover:bg-grey-200"
          >
            다시 올리기
          </button>
          <button
            type="button"
            disabled={summary.selectedCount === 0}
            onClick={handleApplyClick}
            className="h-11 rounded-[12px] bg-brand px-5 text-[14.5px] font-bold text-on-color hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {summary.selectedCount}개 담기
          </button>
        </div>
      )}
    </div>
  );
}

const IMPORT_STEPS = ['캡처 올리기', '과목 찾기', '확인하고 담기'] as const;

function formatCourseSlots(course: CourseSection): string {
  return course.slots.map((s) => `${DAY_LABELS[s.day]} ${formatMinutes(s.startMin)}`).join(', ');
}
