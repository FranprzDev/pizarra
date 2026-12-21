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
      // The model is a helper, not the judge: retry twice, then let the client
      // carry on with the exact engine and the kernel.
      let lastError = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const result = await env.AI.run(model, {
            messages,
            max_tokens: 400,
            temperature: 0,
            response_format: { type: 'json_object' },
          });
          const raw = typeof result === 'string' ? result : result?.response ?? '';
          const text = typeof raw === 'string' ? raw : JSON.stringify(raw);
          return json({ text, model, attempt: attempt + 1 });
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
