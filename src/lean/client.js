// Lean 4 in the browser, as a persistent Web Worker.
//
// The runtime is the wasm32 build of Lean 4 (no Mathlib) served from this
// origin. It boots once, loads a baked Init snapshot so the multi-minute import
// disappears, and then answers checks through `lean_wasm_compile`.
//
// The worker protocol lives in public/lean-worker.js; this file is the page side.

export const LEAN_ASSETS = '/lean/cauli-slim';

const ERROR_LINE = /^(?:.*?):(\d+):(\d+): (error|warning): ([\s\S]*)$/;

export class LeanKernel {
  constructor(assets = LEAN_ASSETS) {
    this.assets = assets;
    this.worker = null;
    this.ready = null;
    this.state = 'cold';
    this.progress = null;
    this.pending = null;
    this.log = [];
  }

  boot(onProgress) {
    if (this.ready) return this.ready;
    this.state = 'booting';
    this.progress = onProgress || null;
    this.ready = new Promise((resolve, reject) => {
      // The worker is created from a blob: a same-origin worker script never
      // finishes Emscripten's init here, while the same code as a blob does.
      // `wv` busts the cache of the worker script itself; it must not leak into
      // the asset URLs, or the 100 MB wasm would be re-downloaded every load.
      // The worker is created from a blob, so its own `location.search` is the
      // blob URL and not the script's; the settings travel in `__pizarraCfg`.
      const workerUrl = `/lean-worker.js?wv=${Date.now().toString(36)}`;
      const boot = `self.__pizarraCfg=${JSON.stringify({ assetBase: this.assets })};importScripts(${JSON.stringify(new URL(workerUrl, location.href).href)});`;
      const worker = new Worker(URL.createObjectURL(new Blob([boot], { type: 'text/javascript' })));
      this.worker = worker;
      let snapshotTried = false;

      // A blob worker's first importScripts can lose a race with the page load;
      // one retry is enough and it keeps a slow network from killing the board.
      let retried = false;
      worker.onerror = (event) => {
        if (!retried) {
          retried = true;
          this.progress?.({ fraction: 0.05, text: 'reintentando el kernel' });
          try { worker.terminate(); } catch (e) { /* ignore */ }
          this.ready = null;
          this.worker = null;
          setTimeout(() => this.boot(onProgress).then(resolve, reject), 600);
          return;
        }
        this.state = 'failed';
        reject(new Error(event.message || 'el worker de Lean no arrancó'));
      };

      worker.onmessage = (event) => {
        const msg = event.data || {};
        switch (msg.type) {
          case 'worker_boot':
            worker.postMessage({ type: 'start_worker' });
            break;
          case 'worker_ready':
            this.progress?.({ fraction: 0.5, text: 'kernel de Lean listo, cargando Init' });
            if (!snapshotTried) {
              snapshotTried = true;
              worker.postMessage({ type: 'load_snapshot', name: 'init.snap', url: `${this.assets}/init.snap` });
            } else {
              this.#markReady(resolve);
            }
            break;
          case 'snapshot_progress':
            this.progress?.({ fraction: 0.5 + 0.4 * (msg.received / (msg.total || msg.received || 1)), text: 'cargando Init' });
            break;
          case 'snapshot_loaded':
            if (msg.success) {
              this.progress?.({ fraction: 0.95, text: 'kernel listo' });
              this.#markReady(resolve);
            } else {
              // Without the snapshot Lean still works, it just imports Init the
              // slow way; keep going instead of failing the check.
              this.progress?.({ fraction: 0.6, text: 'Init sin snapshot: importando' });
              this.#markReady(resolve);
            }
            break;
          case 'progress':
            this.progress?.({ fraction: 0.6, text: String(msg.data || '') });
            break;
          case 'stdout':
          case 'stderr':
            if (this.pending) this.pending.output.push(String(msg.data || ''));
            break;
          case 'compile_result':
            if (this.pending) this.pending.finish(msg);
            break;
          case 'error':
            this.state = 'failed';
            if (this.pending) this.pending.fail(new Error(msg.data || 'Lean falló'));
            else reject(new Error(msg.data || 'Lean falló'));
            break;
          default:
            break;
        }
      };
    });
    return this.ready;
  }

  /** Stop the worker; the page is going away or the exercise changed. */
  destroy() {
    try { this.worker?.terminate(); } catch (e) { /* ignore */ }
    this.worker = null;
    this.ready = null;
    this.state = 'cold';
    this.pending = null;
  }

  #markReady(resolve) {
    this.state = 'ready';
    resolve(this);
  }

  /** Compile one Lean file and return the diagnostics as structured messages. */
  async check(code, { timeoutMs = 180000 } = {}) {
    await this.boot();
    if (this.state !== 'ready') throw new Error('el kernel no está listo');
    if (this.pending) throw new Error('ya hay un chequeo en curso');
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending = null;
        reject(new Error('Lean tardó demasiado'));
      }, timeoutMs);
      this.pending = {
        output: [],
        finish: (msg) => {
          clearTimeout(timer);
          const output = this.pending ? this.pending.output : [];
          this.pending = null;
          resolve({ messages: parseDiagnostics(output), exitCode: msg.success ? 0 : 1, error: msg.error || null, elapsed: msg.elapsed || 0 });
        },
        fail: (err) => {
          clearTimeout(timer);
          this.pending = null;
          reject(err);
        },
      };
      this.worker.postMessage({ type: 'compile', code, path: '/workspace/paso.lean' });
    });
  }
}

/** Turn Lean's text output into {severity, line, column, message} rows. */
export function parseDiagnostics(lines) {
  const messages = [];
  for (const raw of lines) {
    for (const line of String(raw).split('\n')) {
      const match = ERROR_LINE.exec(line.trim());
      if (match) messages.push({ line: Number(match[1]), column: Number(match[2]), severity: match[3], message: match[4].trim() });
    }
  }
  return messages;
}
