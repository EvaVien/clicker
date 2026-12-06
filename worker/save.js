// Облачный сейв «Пепельного Круга»: воркер clicker-save + KV-пространство SAVES.
// Ключ — 32 hex-символа и одновременно секрет: кто знает ключ, читает и меняет сейв.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, If-Match',
  'Access-Control-Expose-Headers': 'X-Rev',
  'Access-Control-Max-Age': '86400',
};
const MAX_SIZE = 20000; // сейв-код весит пару килобайт; 20 КБ — с большим запасом
const TTL_SECONDS = 180 * 24 * 3600; // запись, в которую не писали полгода, удаляется сама
const PAYLOAD = /^CLK1:[A-Za-z0-9+/=]+$/;

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra },
  });
}

function revOf(metadata) {
  return metadata && typeof metadata.rev === 'number' ? metadata.rev : 0;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/save\/([0-9a-f]{32})$/);
    if (!match) return json({ error: 'bad key' }, 400);
    const key = 'save:' + match[1];

    if (request.method === 'PUT') {
      // Явно огромные тела отсекаем до чтения
      const declared = Number(request.headers.get('Content-Length') || 0);
      if (declared > MAX_SIZE) return json({ error: 'too big' }, 413);
      const text = await request.text();
      if (text.length > MAX_SIZE) return json({ error: 'too big' }, 413);
      if (!PAYLOAD.test(text)) return json({ error: 'bad save' }, 400);

      // Ревизия: клиент присылает ту, на которую опирался. Не совпала — в облаке уже что-то новее.
      const { metadata } = await env.SAVES.getWithMetadata(key);
      const current = revOf(metadata);
      const expected = request.headers.get('If-Match');
      if (expected !== null && Number(expected) !== current) {
        return json({ error: 'conflict', rev: current }, 409, { 'X-Rev': String(current) });
      }

      const rev = current + 1;
      await env.SAVES.put(key, text, {
        expirationTtl: TTL_SECONDS,
        metadata: { rev, at: Date.now() },
      });
      return json({ ok: true, rev }, 200, { 'X-Rev': String(rev) });
    }

    if (request.method === 'GET') {
      const { value, metadata } = await env.SAVES.getWithMetadata(key);
      if (value === null) return json({ error: 'not found' }, 404);
      return new Response(value, {
        headers: {
          ...CORS,
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Rev': String(revOf(metadata)),
        },
      });
    }

    if (request.method === 'DELETE') {
      await env.SAVES.delete(key); // удалить может только тот, кто знает ключ
      return json({ ok: true });
    }

    return json({ error: 'method' }, 405);
  },
};