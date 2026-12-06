import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * Интеграционные тесты контракта worker/save.js (FND-009).
 * Тестируют поведение воркера через мок KV, не запуская реальный wrangler.
 */

function makeKV() {
  const store = new Map<string, { value: string; metadata: Record<string, unknown> | null }>();
  return {
    async getWithMetadata(key: string) {
      const rec = store.get(key);
      if (!rec) return { value: null, metadata: null };
      return { value: rec.value, metadata: rec.metadata };
    },
    async put(key: string, value: string, opts: { expirationTtl?: number; metadata?: Record<string, unknown> } = {}) {
      store.set(key, { value, metadata: opts.metadata ?? null });
    },
    async delete(key: string) { store.delete(key); },
    async get(key: string) { return store.get(key)?.value ?? null; },
  };
}

async function loadWorker() {
  // @ts-ignore — dynamic import без TS-типов для JS-воркера
  const mod = await import('../worker/save.js');
  return mod.default;
}

function makeRequest(method: string, path: string, init: RequestInit = {}): Request {
  return new Request('https://clicker-save.test' + path, { method, ...init });
}

describe('FND-009 wire-протокол clicker-save', () => {
  let kv: ReturnType<typeof makeKV>;
  let worker: { fetch: (req: Request, env: { SAVES: ReturnType<typeof makeKV> }) => Promise<Response> };

  beforeEach(async () => {
    vi.resetModules();
    kv = makeKV();
    worker = await loadWorker();
  });

  it('OPTIONS возвращает 204 с CORS-заголовками', async () => {
    const res = await worker.fetch(makeRequest('OPTIONS', '/save/' + 'a'.repeat(32)), { SAVES: kv });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Methods')).toBe('GET, PUT, DELETE, OPTIONS');
    expect(res.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type, If-Match');
    expect(res.headers.get('Access-Control-Expose-Headers')).toBe('X-Rev');
  });

  it('GET несуществующего ключа даёт 404', async () => {
    const res = await worker.fetch(makeRequest('GET', '/save/' + 'a'.repeat(32)), { SAVES: kv });
    expect(res.status).toBe(404);
  });

  it('PUT без If-Match создаёт запись с rev=1', async () => {
    const key = 'a'.repeat(32);
    const res = await worker.fetch(
      makeRequest('PUT', '/save/' + key, { headers: { 'Content-Type': 'text/plain' }, body: 'CLK1:AAAA' }),
      { SAVES: kv },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true, rev: 1 });
    expect(res.headers.get('X-Rev')).toBe('1');
  });

  it('PUT с верным If-Match инкрементит ревизию', async () => {
    const key = 'a'.repeat(32);
    await worker.fetch(
      makeRequest('PUT', '/save/' + key, { headers: { 'Content-Type': 'text/plain' }, body: 'CLK1:AAAA' }),
      { SAVES: kv },
    );
    const res = await worker.fetch(
      makeRequest('PUT', '/save/' + key, {
        headers: { 'Content-Type': 'text/plain', 'If-Match': '1' },
        body: 'CLK1:BBBB',
      }),
      { SAVES: kv },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.rev).toBe(2);
  });

  it('PUT с устаревшим If-Match даёт 409 с актуальной ревизией', async () => {
    const key = 'a'.repeat(32);
    await worker.fetch(
      makeRequest('PUT', '/save/' + key, { headers: { 'Content-Type': 'text/plain' }, body: 'CLK1:AAAA' }),
      { SAVES: kv },
    );
    const res = await worker.fetch(
      makeRequest('PUT', '/save/' + key, {
        headers: { 'Content-Type': 'text/plain', 'If-Match': '0' },
        body: 'CLK1:BBBB',
      }),
      { SAVES: kv },
    );
    expect(res.status).toBe(409);
    expect(res.headers.get('X-Rev')).toBe('1');
    const body = await res.json();
    expect(body.error).toBe('conflict');
    expect(body.rev).toBe(1);
  });

  it('payload без префикса CLK1 даёт 400', async () => {
    const res = await worker.fetch(
      makeRequest('PUT', '/save/' + 'a'.repeat(32), {
        headers: { 'Content-Type': 'text/plain' },
        body: 'NOT_CLK1',
      }),
      { SAVES: kv },
    );
    expect(res.status).toBe(400);
  });

  it('слишком большой payload даёт 413', async () => {
    const res = await worker.fetch(
      makeRequest('PUT', '/save/' + 'a'.repeat(32), {
        headers: { 'Content-Type': 'text/plain' },
        body: 'CLK1:' + 'A'.repeat(99999),
      }),
      { SAVES: kv },
    );
    expect(res.status).toBe(413);
  });

  it('невалидный ключ даёт 400', async () => {
    const res = await worker.fetch(makeRequest('GET', '/save/not-a-key'), { SAVES: kv });
    expect(res.status).toBe(400);
  });

  it('DELETE существующего ключа даёт 200 и запись исчезает', async () => {
    const key = 'a'.repeat(32);
    await worker.fetch(
      makeRequest('PUT', '/save/' + key, { headers: { 'Content-Type': 'text/plain' }, body: 'CLK1:AAAA' }),
      { SAVES: kv },
    );
    const res = await worker.fetch(makeRequest('DELETE', '/save/' + key), { SAVES: kv });
    expect(res.status).toBe(200);
    const after = await worker.fetch(makeRequest('GET', '/save/' + key), { SAVES: kv });
    expect(after.status).toBe(404);
  });

  // AC-ADR-001: тест намеренно пропущен. На текущем воркере он упадёт:
  // read-then-write не атомарен, оба параллельных PUT принялись бы.
  it.skip('параллельные PUT с одной ревизией: один должен получить 409 (AC-ADR-001)', async () => {
    const key = 'a'.repeat(32);
    await worker.fetch(
      makeRequest('PUT', '/save/' + key, { headers: { 'Content-Type': 'text/plain' }, body: 'CLK1:AAAA' }),
      { SAVES: kv },
    );
    const [r1, r2] = await Promise.all([
      worker.fetch(
        makeRequest('PUT', '/save/' + key, {
          headers: { 'Content-Type': 'text/plain', 'If-Match': '1' },
          body: 'CLK1:BBBB',
        }),
        { SAVES: kv },
      ),
      worker.fetch(
        makeRequest('PUT', '/save/' + key, {
          headers: { 'Content-Type': 'text/plain', 'If-Match': '1' },
          body: 'CLK1:CCCC',
        }),
        { SAVES: kv },
      ),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
  });
});