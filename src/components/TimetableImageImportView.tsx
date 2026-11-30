import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardPaste,
  ImagePlus,
  Loader2,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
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
  onCancel: () => void;
}

export function TimetableImageImportView({
  catalog,
  catalogLoading,
  hasExistingTimetable,
  initialFile,
  onApply,
  onCancel,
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

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Subheader */}
      <div className="flex items-center justify-between border-b border-grey-100 bg-grey-50/70 px-5 py-2.5">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1 text-[13px] font-medium text-grey-600 hover:text-grey-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
          시간표 격자로 돌아가기
        </button>
        {step === 'review' && (
          <button
            type="button"
            onClick={() => {
              setStep('upload');
              setErrorMsg(null);
            }}
            className="inline-flex items-center gap-1 text-[12.5px] font-medium text-brand hover:underline"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            다른 사진 올리기
          </button>
        )}
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        {errorMsg && (
          <div className="mb-4 flex items-start gap-2 rounded-[12px] bg-vermilion-soft px-4 py-3 text-[13px] text-vermilion">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {step === 'upload' && (
          <div className="mx-auto max-w-xl py-4">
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
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-[16px] border-2 border-dashed px-6 py-12 text-center transition-colors ${
                isDragOver
                  ? 'border-brand bg-brand-soft/60'
                  : 'border-grey-300 bg-grey-50/70 hover:border-brand/60 hover:bg-brand-soft/30'
              }`}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-brand">
                <ImagePlus className="h-6 w-6" strokeWidth={1.75} />
              </div>
              <p className="mt-3.5 text-[15px] font-bold text-grey-900">
                에브리타임 시간표 캡처를 올려 주세요
              </p>
              <p className="mt-1 text-[13px] text-grey-600">
                클릭해서 이미지를 고르거나, 파일을 끌어다 놓거나,{' '}
                <span className="font-semibold text-grey-800">Ctrl+V</span>로 바로 붙여넣기 하세요
              </p>

              <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[12px] font-medium text-grey-600 ring-1 ring-grey-200">
                <ClipboardPaste className="h-3.5 w-3.5 text-brand" />
                다크모드 · 전체화면 캡처 지원 · 이미지는 분석 후 즉시 폐기
              </div>

              {catalogLoading && (
                <p className="mt-3 inline-flex items-center gap-1.5 text-[12px] text-grey-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
                  강좌 DB를 준비하고 있어요...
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
          <div className="mx-auto flex max-w-md flex-col items-center py-10 text-center">
            {previewUrl && (
              <img
                src={previewUrl}
                alt="업로드된 시간표 미리보기"
                className="mb-5 max-h-56 rounded-[12px] border border-grey-200 object-contain shadow-sm"
              />
            )}
            <Loader2 className="h-7 w-7 animate-spin text-brand" strokeWidth={2} />
            <p className="mt-3 text-[15px] font-bold text-grey-900">
              시간표 블록을 읽고 개설강좌 DB와 대조하는 중...
            </p>
            <p className="mt-1 text-[12.5px] text-grey-500">
              잘린 과목명과 강의실을 아주대 정규 분반으로 자동 보정하고 있어요
            </p>
          </div>
        )}

        {step === 'review' && (
          <div className="mx-auto max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-grey-50 px-4 py-3">
              <div className="text-[14px] font-bold text-grey-900">
                총 {items.length}개 일정을 찾았어요
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium">
                {summary.matchedCount > 0 && (
                  <span className="rounded-full bg-sage-soft px-2.5 py-0.5 text-sage">
                    자동 매칭 {summary.matchedCount}
                  </span>
                )}
                {summary.ambiguousCount > 0 && (
                  <span className="rounded-full bg-ochre-soft px-2.5 py-0.5 text-ochre">
                    분반 확인 필요 {summary.ambiguousCount}
                  </span>
                )}
                {summary.customCount > 0 && (
                  <span className="rounded-full bg-grey-200/80 px-2.5 py-0.5 text-grey-700">
                    개인 일정 {summary.customCount}
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-2.5">
              {items.map((item) => {
                const selectedCourse =
                  item.status !== 'CUSTOM' && item.selectedCourseId
                    ? (item.candidates.find((c) => c.course.id === item.selectedCourseId)?.course ??
                      null)
                    : null;
                const hasOverlap = overlappingItemIds.has(item.id);

                return (
                  <div
                    key={item.id}
                    className={`rounded-[13px] border p-3.5 transition-colors ${
                      item.selected
                        ? item.status === 'AMBIGUOUS'
                          ? 'border-ochre-border bg-ochre-soft/25'
                          : 'border-grey-200 bg-white'
                        : 'border-grey-200/60 bg-grey-50/50 opacity-60'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={item.selected}
                        onChange={() => toggleItemSelected(item.id)}
                        aria-label={`${item.extractedTitle} 선택`}
                        className="mt-1 h-4 w-4 shrink-0 rounded accent-brand"
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {item.status === 'MATCHED' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-2 py-0.5 text-[11px] font-semibold text-sage">
                              <CheckCircle2 className="h-3 w-3" />
                              자동 매칭
                            </span>
                          )}
                          {item.status === 'AMBIGUOUS' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-ochre-soft px-2 py-0.5 text-[11px] font-semibold text-ochre">
                              <AlertTriangle className="h-3 w-3" />
                              분반 확인 필요
                            </span>
                          )}
                          {item.status === 'CUSTOM' && (
                            <span className="rounded-full bg-grey-200/80 px-2 py-0.5 text-[11px] font-semibold text-grey-700">
                              개인 일정
                            </span>
                          )}
                          {hasOverlap && (
                            <span className="rounded-full bg-vermilion-soft px-2 py-0.5 text-[11px] font-semibold text-vermilion">
                              시간 겹침 주의
                            </span>
                          )}
                          <span className="text-[11.5px] text-grey-400">
                            인식 텍스트: {item.extractedTitle}
                          </span>
                        </div>

                        {item.status !== 'CUSTOM' && selectedCourse ? (
                          <div className="mt-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[14px] font-bold text-grey-900">
                                {selectedCourse.title}
                              </span>
                              {selectedCourse.classNo && (
                                <span className="text-[12px] text-grey-500">
                                  {selectedCourse.classNo}분반
                                </span>
                              )}
                              {selectedCourse.tlsnNo && (
                                <span className="rounded bg-grey-100 px-1.5 py-0.5 text-[11px] font-semibold text-grey-700">
                                  {selectedCourse.tlsnNo}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[12.5px] text-grey-600">
                              {[
                                selectedCourse.professor,
                                selectedCourse.department,
                                selectedCourse.rawSchedule,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>

                            {(item.status === 'AMBIGUOUS' || item.candidates.length > 1) && (
                              <div className="mt-2">
                                <select
                                  value={item.selectedCourseId ?? ''}
                                  onChange={(e) => changeSelectedCandidate(item.id, e.target.value)}
                                  className="h-8 w-full max-w-md rounded-[8px] border border-grey-200 bg-white px-2.5 text-[12.5px] text-grey-800 focus:border-brand focus:outline-none"
                                >
                                  {item.candidates.map((cand) => (
                                    <option key={cand.course.id} value={cand.course.id}>
                                      [{cand.course.tlsnNo || cand.course.id}] {cand.course.classNo}
                                      분반 · {cand.course.professor || '교수 미상'} ·{' '}
                                      {cand.course.rawSchedule}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="mt-1.5 space-y-1.5">
                            <input
                              type="text"
                              value={item.customTitle}
                              onChange={(e) => changeCustomTitle(item.id, e.target.value)}
                              className="h-8 w-full max-w-xs rounded-[8px] border border-grey-200 bg-white px-2.5 text-[13px] font-semibold text-grey-900 focus:border-brand focus:outline-none"
                            />
                            <p className="text-[12px] text-grey-500">
                              {item.customSlots
                                .map(
                                  (s) =>
                                    `${DAY_LABELS[s.day]} ${formatMinutes(s.startMin)}~${formatMinutes(s.endMin)}`,
                                )
                                .join(', ')}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Footer Actions in Review */}
      {step === 'review' && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-grey-100 bg-white px-5 py-3.5">
          {hasExistingTimetable ? (
            <div className="inline-flex rounded-[10px] bg-grey-100 p-0.5 text-[12px]">
              <button
                type="button"
                onClick={() => setApplyMode('replace')}
                className={`rounded-[8px] px-2.5 py-1 font-medium ${
                  applyMode === 'replace' ? 'bg-white text-grey-900 shadow-xs' : 'text-grey-600'
                }`}
              >
                기존 시간표 덮어쓰기
              </button>
              <button
                type="button"
                onClick={() => setApplyMode('merge')}
                className={`rounded-[8px] px-2.5 py-1 font-medium ${
                  applyMode === 'merge' ? 'bg-white text-grey-900 shadow-xs' : 'text-grey-600'
                }`}
              >
                기존 시간표에 합치기
              </button>
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="h-9 rounded-full px-4 text-[13px] font-medium text-grey-600 hover:bg-grey-100"
            >
              취소
            </button>
            <button
              type="button"
              disabled={summary.selectedCount === 0}
              onClick={handleApplyClick}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand px-4 text-[13px] font-semibold text-on-color transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              선택한 {summary.selectedCount}개 일정 반영하기
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
