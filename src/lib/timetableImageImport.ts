import type { CourseSection, CoursesDataset, CustomTimeBlock, DayKey } from '../types/timetable';
import { generateId, isSupabaseConfigured } from './communityStore';

export interface RawExtractedBlock {
  day: DayKey;
  startTime: string;
  endTime: string;
  titleText: string;
  roomText: string;
  professorText: string;
}

export interface NormalizedExtractedBlock {
  day: DayKey;
  startMin: number;
  endMin: number;
  titleText: string;
  roomText: string;
  professorText: string;
}

export interface TimetableImageParseResponse {
  isTimetable: boolean;
  blocks: RawExtractedBlock[];
}

export interface CourseMatchCandidate {
  course: CourseSection;
  score: number;
}

export type RecognizedItemStatus = 'MATCHED' | 'AMBIGUOUS' | 'CUSTOM';

export interface RecognizedTimetableItem {
  id: string;
  status: RecognizedItemStatus;
  selected: boolean;
  extractedTitle: string;
  extractedBlocks: NormalizedExtractedBlock[];
  candidates: CourseMatchCandidate[];
  selectedCourseId: string | null;
  customTitle: string;
  customSlots: CustomTimeBlock[];
}

const VALID_DAYS = new Set<DayKey>(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);

function parseTimeStringToMin(raw: string): number | null {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 24 || min < 0 || min >= 60) return null;
  return h * 60 + min;
}

/**
 * 에브리타임 시간표 축은 12시 이후를 1, 2, 3...으로 표기하므로
 * 오후 시간이 01:00~07:59로 추출된 경우 24시간제(+12시간)로 자동 보정합니다.
 */
export function normalizeEverytimeMinutes(
  startTime: string,
  endTime: string,
): { startMin: number; endMin: number } | null {
  const sRaw = parseTimeStringToMin(startTime);
  const eRaw = parseTimeStringToMin(endTime);
  if (sRaw === null || eRaw === null) return null;

  let startMin = sRaw;
  let endMin = eRaw;

  if (startMin > 0 && startMin < 8 * 60) {
    startMin += 12 * 60;
  }
  if (endMin > 0 && endMin <= 8 * 60) {
    endMin += 12 * 60;
  }
  if (startMin >= 11 * 60 && endMin < startMin && endMin < 12 * 60) {
    endMin += 12 * 60;
  }

  if (startMin < 7 * 60 || endMin > 24 * 60 || endMin - startMin < 25) {
    return null;
  }
  return { startMin, endMin };
}

function normalizeTitleText(raw: string): string {
  return raw
    .replace(/\.{2,}|…/g, '')
    .toLowerCase()
    .replace(/[\s\-_·:()[\],]/g, '');
}

function normalizeRoomText(raw: string): string {
  return raw
    .replace(/\.{2,}|…/g, '')
    .toLowerCase()
    .replace(/[\s\-_관호]/g, '');
}

function normalizePersonText(raw: string): string {
  return raw
    .replace(/\.{2,}|…/g, '')
    .toLowerCase()
    .replace(/[\s\-_]/g, '');
}

function diceBigrams(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) {
    return a.includes(b) || b.includes(a) ? 0.5 : 0;
  }
  const mapA = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    mapA.set(bg, (mapA.get(bg) ?? 0) + 1);
  }
  let intersection = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const cnt = mapA.get(bg) ?? 0;
    if (cnt > 0) {
      intersection += 1;
      mapA.set(bg, cnt - 1);
    }
  }
  return (2 * intersection) / (a.length - 1 + (b.length - 1));
}

function titlesCanMerge(a: string, b: string): boolean {
  const na = normalizeTitleText(a);
  const nb = normalizeTitleText(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const shorter = na.length <= nb.length ? na : nb;
  const longer = na.length <= nb.length ? nb : na;
  return shorter.length >= 4 && longer.startsWith(shorter);
}

interface ExtractedBlockGroup {
  titleText: string;
  blocks: NormalizedExtractedBlock[];
}

function groupExtractedBlocks(blocks: readonly NormalizedExtractedBlock[]): ExtractedBlockGroup[] {
  const groups: ExtractedBlockGroup[] = [];

  for (const block of blocks) {
    let targetGroup: ExtractedBlockGroup | null = null;
    for (const g of groups) {
      if (!titlesCanMerge(g.titleText, block.titleText)) continue;

      // 같은 요일·겹치는 시간대라면 별도 블록으로 유지
      const overlapsSameDay = g.blocks.some(
        (existing) =>
          existing.day === block.day &&
          existing.startMin < block.endMin &&
          block.startMin < existing.endMin,
      );
      if (overlapsSameDay) continue;

      // 교수명이 둘 다 있는데 다르면 별도 그룹
      const gProf = g.blocks.find((x) => x.professorText)?.professorText ?? '';
      const npA = normalizePersonText(gProf);
      const npB = normalizePersonText(block.professorText);
      if (npA && npB && !npA.includes(npB) && !npB.includes(npA)) continue;

      targetGroup = g;
      break;
    }

    if (targetGroup) {
      targetGroup.blocks.push(block);
      if (
        normalizeTitleText(block.titleText).length >
        normalizeTitleText(targetGroup.titleText).length
      ) {
        targetGroup.titleText = block.titleText;
      }
    } else {
      groups.push({
        titleText: block.titleText,
        blocks: [block],
      });
    }
  }

  return groups;
}

function scoreRoomSimilarity(
  extractedRoom: string,
  slotRoomShort?: string,
  slotRoomDisplay?: string,
): number {
  const er = normalizeRoomText(extractedRoom);
  if (!er) return 0;
  const srShort = normalizeRoomText(slotRoomShort ?? '');
  const srDisp = normalizeRoomText(slotRoomDisplay ?? '');
  if (!srShort && !srDisp) return -20;

  if (
    er === srShort ||
    er === srDisp ||
    (er.length >= 2 && (srShort.startsWith(er) || srDisp.startsWith(er)))
  ) {
    return 65;
  }
  if (srShort.includes(er) || srDisp.includes(er)) {
    return 50;
  }
  return -55;
}

function scoreCourseAgainstGroup(group: ExtractedBlockGroup, course: CourseSection): number | null {
  if (course.slots.length === 0) return null;

  let matchedBlockCount = 0;
  let totalEdgeDiff = 0;
  let roomScoreSum = 0;
  let roomComparedCount = 0;
  const matchedSlotIndices = new Set<number>();

  for (const b of group.blocks) {
    let bestSlotIdx = -1;
    let bestOverlap = 0;
    let bestEdgeDiff = 9999;

    course.slots.forEach((s, idx) => {
      if (s.day !== b.day) return;
      const overlap = Math.max(0, Math.min(b.endMin, s.endMin) - Math.max(b.startMin, s.startMin));
      const edgeDiff = Math.abs(b.startMin - s.startMin) + Math.abs(b.endMin - s.endMin);
      if (overlap > bestOverlap || (overlap === bestOverlap && edgeDiff < bestEdgeDiff)) {
        bestOverlap = overlap;
        bestEdgeDiff = edgeDiff;
        bestSlotIdx = idx;
      }
    });

    if (bestSlotIdx !== -1 && (bestOverlap >= 30 || bestEdgeDiff <= 35)) {
      matchedBlockCount += 1;
      totalEdgeDiff += bestEdgeDiff;
      matchedSlotIndices.add(bestSlotIdx);

      if (b.roomText.trim()) {
        const slot = course.slots[bestSlotIdx];
        roomScoreSum += scoreRoomSimilarity(b.roomText, slot.roomShortCode, slot.roomDisplayName);
        roomComparedCount += 1;
      }
    }
  }

  const matchRatio = matchedBlockCount / group.blocks.length;
  if (matchRatio < 0.5 || matchedBlockCount === 0) {
    return null;
  }

  const avgEdgeDiff = totalEdgeDiff / matchedBlockCount;
  const timeScore =
    matchRatio * 45 +
    Math.max(0, 30 - avgEdgeDiff) -
    (course.slots.length > matchedSlotIndices.size ? 6 : 0);

  // 제목 유사도
  const blockTitleNorm = normalizeTitleText(group.titleText);
  const courseTitleNorm = normalizeTitleText(course.title);
  let titleScore = 0;
  if (blockTitleNorm && courseTitleNorm) {
    if (blockTitleNorm === courseTitleNorm) {
      titleScore = 100;
    } else if (blockTitleNorm.length >= 2 && courseTitleNorm.startsWith(blockTitleNorm)) {
      titleScore = 85;
    } else if (courseTitleNorm.length >= 2 && blockTitleNorm.startsWith(courseTitleNorm)) {
      titleScore = 75;
    } else {
      const dice = diceBigrams(blockTitleNorm, courseTitleNorm);
      if (dice >= 0.45) {
        titleScore = Math.round(dice * 70);
      }
    }
  }

  const avgRoomScore = roomComparedCount > 0 ? roomScoreSum / roomComparedCount : 0;

  if (titleScore === 0) {
    // 극단적으로 제목이 1글자 이하로 잘렸는데 강의실+시간이 완벽히 일치하는 경우만 예외 허용
    const extremeTruncate = blockTitleNorm.length <= 1 && avgRoomScore >= 50 && avgEdgeDiff <= 15;
    if (!extremeTruncate) return null;
  }

  // 교수명 점수
  let profScore = 0;
  const extractedProf = group.blocks.find((b) => b.professorText.trim())?.professorText ?? '';
  const ep = normalizePersonText(extractedProf);
  const cp = normalizePersonText(course.professor);
  if (ep && cp) {
    if (ep === cp || cp.includes(ep) || ep.includes(cp)) {
      profScore = 50;
    } else {
      profScore = -25;
    }
  }

  return Math.round(timeScore + titleScore + avgRoomScore + profScore);
}

export function matchExtractedBlocksToCatalog(
  rawBlocks: readonly RawExtractedBlock[],
  catalog: CoursesDataset,
): RecognizedTimetableItem[] {
  const normalized: NormalizedExtractedBlock[] = [];
  for (const b of rawBlocks) {
    if (!VALID_DAYS.has(b.day)) continue;
    const title = b.titleText.trim();
    if (!title) continue;
    const interval = normalizeEverytimeMinutes(b.startTime, b.endTime);
    if (!interval) continue;
    normalized.push({
      day: b.day,
      startMin: interval.startMin,
      endMin: interval.endMin,
      titleText: title,
      roomText: b.roomText.trim(),
      professorText: b.professorText.trim(),
    });
  }

  const groups = groupExtractedBlocks(normalized);
  const results: RecognizedTimetableItem[] = [];

  for (const group of groups) {
    const scoredCandidates: CourseMatchCandidate[] = [];
    for (const course of catalog.courses) {
      const score = scoreCourseAgainstGroup(group, course);
      if (score !== null && score >= 105) {
        scoredCandidates.push({ course, score });
      }
    }

    scoredCandidates.sort(
      (a, b) =>
        b.score - a.score ||
        a.course.classNo.localeCompare(b.course.classNo, 'ko') ||
        a.course.id.localeCompare(b.course.id),
    );

    const top = scoredCandidates[0];
    const second = scoredCandidates[1];

    const customSlots: CustomTimeBlock[] = group.blocks.map((b, idx) => ({
      id: generateId(`imp-${idx}`),
      title: group.titleText,
      day: b.day,
      startMin: b.startMin,
      endMin: b.endMin,
      locationLabel: b.roomText || undefined,
    }));

    if (top && top.score >= 120 && (!second || top.score - second.score >= 18)) {
      results.push({
        id: generateId('rec'),
        status: 'MATCHED',
        selected: true,
        extractedTitle: group.titleText,
        extractedBlocks: group.blocks,
        candidates: scoredCandidates.slice(0, 5),
        selectedCourseId: top.course.id,
        customTitle: group.titleText,
        customSlots,
      });
    } else if (top) {
      results.push({
        id: generateId('rec'),
        status: 'AMBIGUOUS',
        selected: true,
        extractedTitle: group.titleText,
        extractedBlocks: group.blocks,
        candidates: scoredCandidates.slice(0, 6),
        selectedCourseId: top.course.id,
        customTitle: group.titleText,
        customSlots,
      });
    } else {
      results.push({
        id: generateId('rec'),
        status: 'CUSTOM',
        selected: true,
        extractedTitle: group.titleText,
        extractedBlocks: group.blocks,
        candidates: [],
        selectedCourseId: null,
        customTitle: group.titleText,
        customSlots,
      });
    }
  }

  return results;
}

export interface PreparedImagePayload {
  imageBase64: string;
  mimeType: 'image/jpeg';
  previewUrl: string;
}

const MAX_IMAGE_DIMENSION = 1600;

export async function prepareImageForUpload(file: File): Promise<PreparedImagePayload> {
  if (!file.type.startsWith('image/')) {
    throw new Error('이미지 파일(JPG, PNG, WEBP)만 올릴 수 있어요.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('이미지를 읽을 수 없습니다. 다른 파일을 선택해 주세요.'));
      el.src = objectUrl;
    });

    const maxSide = Math.max(img.naturalWidth, img.naturalHeight);
    const scale = maxSide > MAX_IMAGE_DIMENSION ? MAX_IMAGE_DIMENSION / maxSide : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('브라우저 이미지 처리 컨텍스트를 생성하지 못했습니다.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
    return {
      imageBase64: base64,
      mimeType: 'image/jpeg',
      previewUrl: dataUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function requestTimetableImageParse(params: {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  clientToken: string;
}): Promise<TimetableImageParseResponse> {
  const bodyJson = JSON.stringify(params);

  const primaryRes = await fetch('/api/parse-timetable-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: bodyJson,
  });

  if (primaryRes.ok) {
    return (await primaryRes.json()) as TimetableImageParseResponse;
  }

  let primaryErr: { code?: string; error?: string } = {};
  try {
    primaryErr = (await primaryRes.json()) as { code?: string; error?: string };
  } catch {
    // ignore non-JSON body
  }

  const shouldTrySupabase =
    isSupabaseConfigured() &&
    (primaryRes.status === 404 ||
      (primaryRes.status === 503 && primaryErr.code === 'MISSING_API_KEY'));

  if (shouldTrySupabase) {
    const supaUrl = (import.meta.env.VITE_SUPABASE_URL as string).replace(/\/$/, '');
    const supaAnon = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
    const edgeRes = await fetch(`${supaUrl}/functions/v1/parse-timetable-image`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supaAnon,
        Authorization: `Bearer ${supaAnon}`,
      },
      body: bodyJson,
    });
    if (edgeRes.ok) {
      return (await edgeRes.json()) as TimetableImageParseResponse;
    }
    try {
      const edgeErr = (await edgeRes.json()) as { error?: string };
      if (edgeErr.error) throw new Error(edgeErr.error);
    } catch (e) {
      if (e instanceof Error && e.message) throw e;
    }
  }

  throw new Error(
    primaryErr.error || `시간표 이미지를 분석하지 못했습니다 (HTTP ${primaryRes.status}).`,
  );
}
