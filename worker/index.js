// Cloudflare Worker: serves the built canvas and proxies the agent's model calls.
// The model runs on Workers AI, so there is no API key in the repo and none in
// the browser: the binding is the credential.

const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return json({ ok: true, model: MODEL });
    }

    if (url.pathname === '/api/agent') {
      if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405);
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'invalid json' }, 400);
      }
      const messages = Array.isArray(body.messages) ? body.messages.slice(-8) : null;
      if (!messages || !messages.length) return json({ error: 'messages required' }, 400);
      if (messages.some((m) => typeof m?.content !== 'string' || m.content.length > 4000)) {
        return json({ error: 'invalid message' }, 400);
      }
      try {
        const result = await env.AI.run(MODEL, {
          messages,
          max_tokens: 400,
          temperature: 0,
        });
        const text = typeof result === 'string' ? result : result?.response ?? '';
        return json({ text, model: MODEL });
      } catch (err) {
        return json({ error: `model error: ${err.message}` }, 502);
      }
    }

    return env.ASSETS.fetch(request);
  },
};
