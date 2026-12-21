// Lean 4 in the browser. The kernel is real: the same Lean 4 compiled to
// WebAssembly, running in an iframe we keep warm, checking the theorems that
// src/lean/codegen.js generated from the student's steps.

export const LEAN_ASSETS = 'https://lean4-wasm.timqian.com/v0.0.0';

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
      iframe.srcdoc = hostDocument(this.assets, this.id);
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

/** The iframe document: loads the Lean WASM build and runs one file per message. */
function hostDocument(assets, kernelId) {
  return `<!doctype html><meta charset="utf-8"><body><script>
const KERNEL = ${JSON.stringify(kernelId)};
let library = [];
let running = false;
function post(type, data) { parent.postMessage(Object.assign({ type, kernel: KERNEL }, data), '*'); }
function parseTar(data) {
  const files = []; const dec = new TextDecoder(); let off = 0;
  while (off + 512 <= data.length) {
    const h = data.subarray(off, off + 512);
    if (h.every((b) => b === 0)) break;
    const ne = h.subarray(0, 100).indexOf(0);
    let name = dec.decode(h.subarray(0, ne < 0 ? 100 : ne));
    const pe = h.subarray(345, 500).indexOf(0);
    const prefix = dec.decode(h.subarray(345, pe < 0 ? 500 : pe));
    if (prefix) name = prefix + '/' + name;
    if (name.startsWith('./')) name = name.slice(2);
    const size = parseInt(dec.decode(h.subarray(124, 136)).replace(/\\0/g, '').trim(), 8) || 0;
    const type = h[156];
    off += 512;
    if ((type === 0x30 || type === 0) && size > 0 && name) files.push({ name, data: data.slice(off, off + size) });
    off += Math.ceil(size / 512) * 512;
  }
  return files;
}
function mkdirp(FS, path) {
  const parts = path.split('/').filter(Boolean); let cur = '';
  for (const p of parts) { cur += '/' + p; try { FS.mkdir(cur); } catch (e) {} }
}
async function loadLibrary() {
  post('stage', { fraction: 0.05, text: 'bajando la librería de Lean' });
  const res = await fetch('${assets}/lean-lib.tar.gz');
  if (!res.ok) throw new Error('no pude bajar la librería de Lean (' + res.status + ')');
  const total = Number(res.headers.get('content-length')) || 98000000;
  const reader = res.body.getReader(); const chunks = []; let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length;
    post('stage', { fraction: 0.05 + 0.6 * got / total, text: 'librería de Lean ' + (got / 1e6).toFixed(0) + ' de ' + (total / 1e6).toFixed(0) + ' MB' });
  }
  const buf = new Uint8Array(got); let o = 0;
  for (const c of chunks) { buf.set(c, o); o += c.length; }
  post('stage', { fraction: 0.68, text: 'descomprimiendo Lean' });
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  const raw = new Uint8Array(await new Response(stream).arrayBuffer());
  library = parseTar(raw);
  post('stage', { fraction: 0.75, text: 'arrancando el kernel' });
}
function startModule(job) {
  window.Module = {
    locateFile: (p) => (p.endsWith('.wasm') ? '${assets}/lean.wasm' : p),
    print: (t) => post('stdout', { data: t }),
    printErr: (t) => post('stderr', { data: t }),
    setStatus: (t) => { if (t) post('progress', { data: t }); },
    noInitialRun: true,
    preRun: [() => {
      const FS = Module.FS; Module.ENV.LEAN_PATH = '/lib/lean';
      for (const dir of ['/lib', '/lib/lean', '/work']) { try { FS.mkdir(dir); } catch (e) {} }
      for (const f of library) {
        const path = '/lib/lean/' + f.name;
        mkdirp(FS, path.substring(0, path.lastIndexOf('/')));
        FS.writeFile(path, new Uint8Array(f.data));
      }
      FS.writeFile(job.path, job.code);
      try { FS.chdir('/work'); } catch (e) {}
    }],
    onRuntimeInitialized: () => {
      let code = 0;
      try {
        const full = ['lean'].concat(job.args);
        const ptrs = full.map((a) => Module.stringToNewUTF8(a));
        const argv = Module._malloc(4 * (full.length + 1));
        for (let i = 0; i < full.length; i++) Module.setValue(argv + i * 4, ptrs[i], 'i32');
        Module.setValue(argv + full.length * 4, 0, 'i32');
        code = Module.ccall('main', 'number', ['number', 'number'], [full.length, argv]);
      } catch (e) {
        code = e && typeof e.status === 'number' ? e.status : 1;
        if (!(e && typeof e.status === 'number')) post('stderr', { data: String(e) });
      }
      running = false;
      post('done', { exitCode: code });
    },
    onAbort: (what) => { running = false; post('stderr', { data: 'abort: ' + what }); post('done', { exitCode: 1 }); },
  };
  const script = document.createElement('script');
  script.src = '${assets}/lean.js';
  script.crossOrigin = 'anonymous';
  script.onerror = () => { running = false; post('error', { data: 'no pude cargar lean.js' }); };
  document.body.appendChild(script);
}
const libReady = loadLibrary().catch((e) => { post('error', { data: String((e && e.message) || e) }); throw e; });
window.addEventListener('message', async (event) => {
  const job = event.data || {};
  if (job.type !== 'run' || running) return;
  running = true;
  try {
    await libReady;
    startModule(job);
  } catch (e) {
    running = false;
    post('error', { data: String((e && e.message) || e) });
  }
});
post('iframe_ready', {});
<\/script></body>`;
}
