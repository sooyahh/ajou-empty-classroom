import { describe, expect, it } from 'vitest';
import { hashClientToken, isUsableSupabaseConfig } from './communityStore';

describe('hashClientToken', () => {
  it("matches PostgreSQL encode(sha256(convert_to(token, 'UTF8')), 'hex')", async () => {
    // select encode(sha256(convert_to('abc', 'UTF8')), 'hex');
    expect(await hashClientToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('예시 주소는 서버가 연결된 것으로 보지 않는다', () => {
    expect(
      isUsableSupabaseConfig('https://your-project-id.supabase.co', 'your-supabase-anon-key'),
    ).toBe(false);
    expect(isUsableSupabaseConfig('https://abcd.supabase.co', 'real-key')).toBe(true);
    expect(isUsableSupabaseConfig(undefined, undefined)).toBe(false);
  });

  it('produces a 64-char lowercase hex digest for a UUID token', async () => {
    const hash = await hashClientToken('123e4567-e89b-12d3-a456-426614174000');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });
});
