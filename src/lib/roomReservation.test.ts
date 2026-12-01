import { describe, expect, it } from 'vitest';
import { CAMPUS_MAP_NODES } from '../data/campusMapNodes';
import { DEFAULT_RESERVATION_GUIDE } from '../data/roomReservationGuides';
import { getStudyAlternativeLink, resolveRoomReservationGuide } from './roomReservation';

describe('resolveRoomReservationGuide', () => {
  it('prefers room-specific guides over building-level guides', () => {
    const seongho135 = resolveRoomReservationGuide({
      id: 'seongho-135',
      buildingCode: 'seongho',
    });
    expect(seongho135.channelType).toBe('ONLINE_PORTAL');
    expect(seongho135.primaryLink?.url).toBe('https://datasecurity.ajou.ac.kr');

    const yeonam101 = resolveRoomReservationGuide({
      id: 'yeonam-101',
      buildingCode: 'yeonam',
    });
    expect(yeonam101.badge).toBe('총무팀 대관');

    const shinhakB103 = resolveRoomReservationGuide({
      id: 'shinhak-B103',
      buildingCode: 'shinhak',
    });
    expect(shinhakB103.channelType).toBe('RESTRICTED');
  });

  it('resolves building-level guides accurately', () => {
    expect(resolveRoomReservationGuide({ id: 'paldal-409', buildingCode: 'paldal' }).badge).toBe(
      '교학팀 신청',
    );
    expect(
      resolveRoomReservationGuide({ id: 'woncheon-201', buildingCode: 'woncheon' }).officePhone,
    ).toBe('031-219-2552');
    expect(resolveRoomReservationGuide({ id: 'dasan-101', buildingCode: 'dasan' }).officeName).toBe(
      '인문대(국문·영문·불문·사학·문콘) · 경영대 교학팀',
    );
    const hyegang = resolveRoomReservationGuide({ id: 'hyegang-103', buildingCode: 'hyegang' });
    expect(hyegang.officeName).toContain('응화생');
    expect(hyegang.officeName).toContain('지반공');
    expect(
      resolveRoomReservationGuide({ id: 'songjae-101', buildingCode: 'songjae' }).channelType,
    ).toBe('RESTRICTED');
    expect(resolveRoomReservationGuide({ id: 'gym-101', buildingCode: 'gym' }).badge).toBe(
      '총무팀 대관',
    );
  });

  it('uses concrete department or office names instead of vague placeholders', () => {
    for (const node of CAMPUS_MAP_NODES) {
      const guide = resolveRoomReservationGuide({
        id: `${node.code}-101`,
        buildingCode: node.code,
      });
      expect(guide.officeName).not.toContain('입주 학과');
      expect(guide.officeName).not.toContain('관리 부서');
    }
  });

  it('covers every building in CAMPUS_MAP_NODES without falling back to default', () => {
    for (const node of CAMPUS_MAP_NODES) {
      const guide = resolveRoomReservationGuide({
        id: `${node.code}-101`,
        buildingCode: node.code,
      });
      expect(guide.id).not.toBe(DEFAULT_RESERVATION_GUIDE.id);
    }
  });

  it('falls back to DEFAULT_RESERVATION_GUIDE for unknown building codes', () => {
    const fallback = resolveRoomReservationGuide({
      id: 'unknown-101',
      buildingCode: 'unknown',
    });
    expect(fallback).toEqual(DEFAULT_RESERVATION_GUIDE);
  });

  it('provides central library study room as alternative link', () => {
    expect(getStudyAlternativeLink().url).toBe('https://library.ajou.ac.kr');
  });
});
