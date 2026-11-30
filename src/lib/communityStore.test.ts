import { describe, expect, it } from 'vitest';
import { hashClientToken } from './communityStore';

describe('hashClientToken', () => {
  it("matches PostgreSQL encode(sha256(convert_to(token, 'UTF8')), 'hex')", async () => {
    // select encode(sha256(convert_to('abc', 'UTF8')), 'hex');
    expect(await hashClientToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('produces a 64-char lowercase hex digest for a UUID token', async () => {
    const hash = await hashClientToken('123e4567-e89b-12d3-a456-426614174000');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });
});
