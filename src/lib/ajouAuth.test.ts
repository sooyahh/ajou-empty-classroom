import { describe, expect, it } from 'vitest';
import { isAjouEmail, maskAjouEmail } from './ajouAuth';

describe('isAjouEmail', () => {
  it('accepts valid @ajou.ac.kr email addresses regardless of case or surrounding whitespace', () => {
    expect(isAjouEmail('student123@ajou.ac.kr')).toBe(true);
    expect(isAjouEmail('  Student.Name@AJOU.AC.KR  ')).toBe(true);
  });

  it('rejects non-ajou domains and malformed addresses', () => {
    expect(isAjouEmail('student@gmail.com')).toBe(false);
    expect(isAjouEmail('student@ajou.ac.kr.evil.com')).toBe(false);
    expect(isAjouEmail('not-an-email')).toBe(false);
    expect(isAjouEmail('@ajou.ac.kr')).toBe(false);
  });
});

describe('maskAjouEmail', () => {
  it('masks local part while preserving @ajou.ac.kr domain', () => {
    expect(maskAjouEmail('abcdef@ajou.ac.kr')).toBe('ab***@ajou.ac.kr');
    expect(maskAjouEmail('ab@ajou.ac.kr')).toBe('a*@ajou.ac.kr');
  });
});
