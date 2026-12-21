// Cloudflare Worker: serves the built canvas and proxies the agent's model calls.
// The model runs on Workers AI, so there is no API key in the repo and none in
// the browser: the binding is the credential.

const MODELS = {
  default: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  qwen: '@cf/qwen/qwen2.5-coder-32b-instruct',
  llama: '@cf/meta/llama-3.1-8b-instruct',
};
const MODEL = MODELS.default;

// Workers AI vision models, in the order they are tried. Free tier only.
const VISION_MODELS = [
  '@cf/meta/llama-4-scout-17b-16e-instruct',
  '@cf/google/gemma-3-12b-it',
];

// Requests one client may make to the model in a minute.
const RATE_LIMIT_PER_MINUTE = 30;

async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Lean's runtime is served from this origin. The public mirrors either send
    // no CORS headers or redirect to a CDN that does not, and a page cannot load
    // the wasm from there; proxying it through the Worker also puts it on
    // Cloudflare's edge cache.
    if (url.pathname.startsWith('/lean/')) {
      const file = url.pathname.slice('/lean/'.length);
      const allowed = {
        'lean.js': 'text/javascript',
        'lean.wasm': 'application/wasm',
        'lean-lib.tar.gz': 'application/gzip',
        'cauli/lean.js': 'text/javascript',
        'cauli/lean.wasm': 'application/wasm',
        'cauli/init.snap': 'application/octet-stream',
        // Single-threaded runtime: no pthread pool, so it boots without the
        // COOP/COEP dance and the wasm is 67 MiB instead of 96 MiB.
        'cauli-slim/lean.js': 'text/javascript',
        'cauli-slim/lean.wasm': 'application/wasm',
        'cauli-slim/init.snap': 'application/octet-stream',
        'cauli-slim/snapshots/init.snap': 'application/octet-stream',
      };
      if (!allowed[file]) return new Response('not found', { status: 404 });
      const upstream = await fetch(`https://huggingface.co/datasets/FranMC23/pizarra-lean-assets/resolve/main/${file}`, {
        cf: { cacheEverything: true, cacheTtl: 604800 },
      });
      if (!upstream.ok) return new Response('upstream error', { status: 502 });
      return new Response(upstream.body, {
        status: 200,
        headers: {
          'content-type': allowed[file],
          'cache-control': 'public, max-age=604800, immutable',
          'access-control-allow-origin': '*',
        },
      });
    }

    // Handwriting to notation: the student draws the step, the page rasterises
    // the strokes and sends the PNG here. The model reads it; it never decides
    // whether the step is right, that stays with the exact engine and the kernel.
    if (url.pathname === '/api/recognize') {
      if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405);
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'invalid json' }, 400);
      }
      const dataUrl = typeof body?.image === 'string' ? body.image : '';
      const match = /^data:image\/png;base64,(.+)$/.exec(dataUrl);
      if (!match) return json({ error: 'image required as a png data url' }, 400);
      let bytes;
      try {
        bytes = Uint8Array.from(atob(match[1]), (c) => c.charCodeAt(0));
      } catch {
        return json({ error: 'image is not valid base64' }, 400);
      }
      if (bytes.length > 4 * 1024 * 1024) return json({ error: 'image too large' }, 413);
      const image = Array.from(bytes);
      // The image travels inside the message, as a content part: these models
      // ignore a top-level image field and answer that they got no picture.
      const instruction = 'You transcribe one handwritten line of mathematics. Transcribe exactly what is written, character by character, and change nothing else. Notation: ^ for powers, / for fractions, a space on both sides of = and of ->, * only between a number and a letter. Do not solve it, do not simplify it, do not add steps. This is finger or mouse handwriting, not print: a small curve on a baseline is a digit 2, not Z or a sigma; variables are lowercase (x, y, n) unless the letter is clearly capital; never output a Greek letter unless it is unmistakable. If a part is unreadable, write ? for that part and set confianza to baja. Answer with one JSON object and nothing else: {"paso": "<what is written>", "confianza": "alta"|"media"|"baja"}.';
      const messages = [
        { role: 'user', content: [{ type: 'image_url', image_url: { url: dataUrl } }, { type: 'text', text: instruction }] },
      ];
      let lastError = null;
      const failures = [];
      // A caller may name a model to try first; it still falls back to the list.
      const requested = typeof body?.model === 'string' && body.model.startsWith('@cf/') ? body.model : null;
      const candidates = requested ? [requested, ...VISION_MODELS] : VISION_MODELS;
      for (const model of candidates) {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const result = await env.AI.run(model, { image, messages, max_tokens: 200, temperature: 0 });
            const raw = typeof result === 'string' ? result : result?.response ?? '';
            const text = typeof raw === 'string' ? raw : JSON.stringify(raw);
            // The model sometimes wraps the object in prose; take the first one.
            let parsed = null;
            const brace = text.indexOf('{');
            if (brace >= 0) {
              for (let end = text.lastIndexOf('}'); end > brace; end = text.lastIndexOf('}', end - 1)) {
                try {
                  parsed = JSON.parse(text.slice(brace, end + 1));
                  break;
                } catch { /* try a shorter slice */ }
              }
            }
            const paso = typeof parsed?.paso === 'string' ? parsed.paso.trim() : '';
            const confianza = ['alta', 'media', 'baja'].includes(parsed?.confianza) ? parsed.confianza : 'baja';
            return json({ paso, confianza, model, attempt: attempt + 1, raw: text.slice(0, 400) });
          } catch (err) {
            lastError = err;
            failures.push(model + ': ' + (err?.message || String(err)));
            await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
          }
        }
      }
      return json({ error: `vision model unavailable: ${lastError?.message || 'unknown'}`, failures }, 503);
    }

    if (url.pathname === '/api/health') {
      return json({ ok: true, model: MODEL, models: Object.keys(MODELS) });
    }

    if (url.pathname === '/api/agent') {
      if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405);
      // Every judge and every crawler shares one free daily quota, so the same
      // step is answered from cache and one client cannot drain it.
      const ip = request.headers.get('cf-connecting-ip') || 'anon';
      const minute = Math.floor(Date.now() / 60000);
      const limitKey = new Request(`${url.origin}/__cache/rate/${encodeURIComponent(ip)}/${minute}`);
      const used = await caches.default.match(limitKey);
      const count = used ? Number(await used.text()) || 0 : 0;
      if (count >= RATE_LIMIT_PER_MINUTE) {
        return json({ error: 'too many requests, try again in a minute' }, 429);
      }
      ctx.waitUntil(caches.default.put(limitKey, new Response(String(count + 1), { headers: { 'cache-control': 'max-age=120' } })));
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
      // Tool calling: the page sends the tool schemas it can execute, the model
      // picks which one to run. The tools themselves run in the page, where the
      // exact engine and the kernel live.
      const tools = Array.isArray(body.tools) ? body.tools.slice(0, 8) : null;
      const fingerprint = await sha256(JSON.stringify({ model, messages, tools }));
      const cacheKey = new Request(`${url.origin}/__cache/agent/${fingerprint}`);
      const cached = await caches.default.match(cacheKey);
      if (cached) {
        const stored = await cached.text();
        // Entries hold both the prose and the tool calls; a hit must return both.
        try {
          const parsed = JSON.parse(stored);
          return json({ text: parsed.text || '', tool_calls: parsed.tool_calls || null, model, cached: true });
        } catch {
          return json({ text: stored, tool_calls: null, model, cached: true });
        }
      }
      // The model is a helper, not the judge: retry twice, then let the client
      // carry on with the exact engine and the kernel.
      let lastError = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const payload = {
            messages,
            max_tokens: 500,
            temperature: 0,
          };
          if (tools?.length) { payload.tools = tools; payload.tool_choice = body.tool_choice || 'auto'; }
          else payload.response_format = { type: 'json_object' };
          const result = await env.AI.run(model, payload);
          const raw = typeof result === 'string' ? result : result?.response ?? '';
          const text = typeof raw === 'string' ? raw : JSON.stringify(raw);
          const toolCalls = Array.isArray(result?.tool_calls) ? result.tool_calls : null;
          const bodyOut = JSON.stringify({ text, tool_calls: toolCalls });
          ctx.waitUntil(caches.default.put(cacheKey, new Response(bodyOut, { headers: { 'cache-control': 'max-age=86400' } })));
          return json({ text, tool_calls: toolCalls, model, attempt: attempt + 1 });
        } catch (err) {
          lastError = err;
          await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
        }
      }
      return json({ error: `model unavailable: ${lastError?.message || 'unknown'}`, model }, 503);
    }

    const asset = await env.ASSETS.fetch(request);
    // Lean's WebAssembly build is threaded: it needs SharedArrayBuffer, and the
    // browser only exposes that to a cross-origin isolated page. `credentialless`
    // keeps the cross-origin CDN assets loading without asking them for CORP.
    const headers = new Headers(asset.headers);
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
    return new Response(asset.body, { status: asset.status, headers });
  },
};
