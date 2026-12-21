// Cloudflare Worker: serves the built canvas and proxies the agent's model calls.
// The model runs on Workers AI, so there is no API key in the repo and none in
// the browser: the binding is the credential.

const MODELS = {
  default: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  qwen: '@cf/qwen/qwen2.5-coder-32b-instruct',
  llama: '@cf/meta/llama-3.1-8b-instruct',
};
const MODEL = MODELS.default;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return json({ ok: true, model: MODEL, models: Object.keys(MODELS) });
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
      const model = MODELS[body.model] || MODEL;
      try {
        const result = await env.AI.run(model, {
          messages,
          max_tokens: 400,
          temperature: 0,
          response_format: { type: 'json_object' },
        });
        const raw = typeof result === 'string' ? result : result?.response ?? '';
        const text = typeof raw === 'string' ? raw : JSON.stringify(raw);
        return json({ text, model });
      } catch (err) {
        return json({ error: `model error: ${err.message}` }, 502);
      }
    }

    return env.ASSETS.fetch(request);
  },
};
