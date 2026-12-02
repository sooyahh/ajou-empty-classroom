import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it } from 'vitest';
import handler from '../../api/verify-schedule-proof';

async function invoke(method: string): Promise<{ statusCode: number; error: string }> {
  let raw = '';
  const req = { method, headers: {} } as IncomingMessage;
  const res = {
    statusCode: 0,
    setHeader() {},
    end(body?: string) {
      raw = body ?? '';
    },
  } as unknown as ServerResponse;

  await handler(req, res);
  const parsed = JSON.parse(raw) as { error?: string };
  return { statusCode: res.statusCode, error: parsed.error ?? '' };
}

describe('AI 증빙 검수 서버', () => {
  it('주소만 열면 서버가 죽지 않고 안내를 돌려준다', async () => {
    const result = await invoke('GET');
    expect(result.statusCode).toBe(405);
    expect(result.error).toContain('POST');
  });

  it('로그인 없이 사진을 보내면 검수를 시작하지 않는다', async () => {
    const result = await invoke('POST');
    expect(result.statusCode).toBe(401);
    expect(result.error).toContain('이메일');
  });
});
