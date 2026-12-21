// Lean 4 in the browser. The kernel is real: the same Lean 4 compiled to
// WebAssembly, running in an iframe we keep warm, checking the theorems that
// src/lean/codegen.js generated from the student's steps.

// Self-hosted mirror of the Lean 4 WebAssembly build (Apache-2.0, built by
// Tim Qian). The upstream CDN does not send CORS headers, so a page cannot load
// it; ours does, and it keeps the app independent of someone else's uptime.
export const LEAN_ASSETS = '/lean';

export class LeanKernel {
  constructor(assets = LEAN_ASSETS) {
    this.assets = assets;
    this.frame = null;
    this.ready = null;
    this.busy = Promise.resolve();
    this.state = 'cold'; // cold | booting | ready | failed
    this.progress = null;
    // Every message from the kernel carries this id. Comparing contentWindow
    // identities is unreliable for srcdoc iframes: the window object the parent
    // stored can be replaced when the document loads, and then every message
    // looks like it came from a stranger.
    this.id = `kernel-${Math.random().toString(36).slice(2, 10)}`;
  }

  /** Boot Lean ahead of the first check, so the first step does not wait. */
  boot(onProgress) {
    if (this.ready) return this.ready;
    this.state = 'booting';
    this.progress = onProgress || null;
    this.ready = new Promise((resolve, reject) => {
      const iframe = document.createElement('iframe');
      iframe.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none';
      iframe.setAttribute('aria-hidden', 'true');
      document.body.appendChild(iframe);
      this.frame = iframe;

      const onMessage = (ev) => {
        const msg = ev.data || {};
        if (msg.kernel !== this.id) return;
        if (msg.type === 'iframe_ready') {
          this.state = 'ready';
          resolve(this);
        } else if (msg.type === 'error') {
          this.state = 'failed';
          reject(new Error(msg.data || 'Lean no arrancó'));
        }
      };
      window.addEventListener('message', onMessage);
      iframe.src = `${this.assets === '/lean' ? '' : ''}/lean-host.html?kernel=${encodeURIComponent(this.id)}&assets=${encodeURIComponent(this.assets)}`;
    });
    return this.ready;
  }

  /**
   * Compile a Lean file and return the diagnostics.
   * Runs are serialised: one Lean process, one file at a time.
   */
  check(code, { timeoutMs = 180000 } = {}) {
    const run = () => this.#runOnce(code, timeoutMs);
    const next = this.busy.then(run, run);
    this.busy = next.catch(() => {});
    return next;
  }

  #runOnce(code, timeoutMs) {
    return this.boot().then(() => new Promise((resolve, reject) => {
      const iframe = this.frame;
      const messages = [];
      let settled = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        window.removeEventListener('message', onMessage);
        clearTimeout(timer);
        fn(value);
      };
      const timer = setTimeout(() => finish(reject, new Error('Lean tardó demasiado')), timeoutMs);
      const onMessage = (ev) => {
        const msg = ev.data || {};
        if (msg.kernel !== this.id) return;
        if (msg.type === 'stage') this.progress?.(msg);
        else if (msg.type === 'stdout') {
          const line = String(msg.data || '').trim();
          if (line.startsWith('{')) {
            try {
              const parsed = JSON.parse(line);
              if (parsed.severity) messages.push({ severity: parsed.severity, line: parsed.pos?.line ?? 0, column: parsed.pos?.column ?? 0, message: parsed.data || '' });
            } catch { /* not a diagnostic */ }
          }
        } else if (msg.type === 'stderr') {
          const text = String(msg.data || '').trim();
          if (text) messages.push({ severity: 'error', line: 0, column: 0, message: text });
        } else if (msg.type === 'done') {
          finish(resolve, { messages, exitCode: msg.exitCode ?? 1 });
        } else if (msg.type === 'error') {
          finish(reject, new Error(msg.data || 'Lean falló'));
        }
      };
      window.addEventListener('message', onMessage);
      iframe.contentWindow.postMessage({ type: 'run', args: ['-j1', '--json', '/work/Main.lean'], code, path: '/work/Main.lean' }, '*');
    }));
  }
}
