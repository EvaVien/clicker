// Облачный сейв «Пепельного Круга»: воркер clicker-save + KV-пространство SAVES.
// Ключ — 32 hex-символа и одновременно секрет: кто знает ключ, читает сейв.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};
const MAX_SIZE = 20000; // сейв-код весит пару килобайт; 20 КБ — с большим запасом

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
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
      const text = await request.text();
      if (text.length > MAX_SIZE) return json({ error: 'too big' }, 413);
      if (!text.startsWith('CLK1:')) return json({ error: 'bad save' }, 400);
      await env.SAVES.put(key, text);
      return json({ ok: true });
    }
    if (request.method === 'GET') {
      const text = await env.SAVES.get(key);
      if (text === null) return json({ error: 'not found' }, 404);
      return new Response(text, {
        headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
    return json({ error: 'method' }, 405);
  },
};