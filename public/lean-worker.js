// Lean 4 WebAssembly host, as a persistent Web Worker.
//
// Boots the wasm32 build of Lean 4 once, loads the baked Init snapshot so the
// multi-minute Init import disappears, and answers checks through
// `lean_wasm_compile`. The page side lives in src/lean/client.js.

// A worker created from a blob keeps the blob URL as its location, so the
// query string of the script it imports is not visible here. The page passes
// its settings through `self.__pizarraCfg`; the query string still works when
// the worker is loaded directly.
const params = new URLSearchParams(location.search);
const cfg = self.__pizarraCfg || {};
const assetBase = (cfg.assetBase || params.get('assetBase') || '/lean/cauli').replace(/\/$/, '');
const origin = (self.location.origin && self.location.origin !== 'null') ? self.location.origin : new URL(self.location.href).origin;
const base = assetBase.startsWith('/') ? origin + assetBase + '/' : new URL(assetBase + '/', self.location.href).href;
const assetQ = params.get('v') ? '?v=' + encodeURIComponent(params.get('v')) : '';
// Diagnostics and knobs for the boot: probe=1 logs every step of the runtime
// start-up, pool=N overrides Emscripten's pthread pool size, main=<url> gives
// Emscripten a real script URL for its pthread workers instead of the blob.
const PROBE = (cfg.probe || params.get('probe')) === '1';
const POOL = cfg.pool !== undefined ? cfg.pool : params.get('pool');
const MAIN = cfg.main || params.get('main');

let moduleReady = false;
let compileBusy = false;
let captured = null;

function post(type, data) { self.postMessage(Object.assign({ type }, data)); }

function mkLeanString(str) {
  const ptr = self.Module.stringToNewUTF8(str);
  const obj = self.Module._lean_mk_string(ptr);
  self.Module._free(ptr);
  return obj;
}

function compileCode(code, fileName) {
  if (!moduleReady) return { success: false, error: 'module not ready' };
  if (compileBusy) return { success: false, error: 'compile in progress' };
  compileBusy = true;
  const t0 = performance.now();
  try {
    const codeObj = mkLeanString(code);
    const nameObj = mkLeanString(fileName || '/workspace/paso.lean');
    const resObj = self.Module._lean_wasm_compile(codeObj, nameObj);
    const elapsed = performance.now() - t0;
    const tag = self.Module.getValue(resObj + 7, 'i8') & 0xff;
    if (tag !== 0) {
      try { self.Module._lean_io_result_show_error(resObj); } catch (e) { /* ignore */ }
      return { success: false, error: 'compile error', elapsed };
    }
    return { success: true, elapsed };
  } catch (e) {
    return { success: false, error: (e && e.message) || String(e) };
  } finally {
    compileBusy = false;
  }
}

function checkCode(code, fileName) {
  captured = [];
  try {
    const result = compileCode(code, fileName);
    const messages = [];
    for (const line of captured) {
      if (line.startsWith('{')) { try { messages.push(JSON.parse(line)); } catch (e) { /* not json */ } }
    }
    return Object.assign({}, result, { messages, text: captured.join('\n') });
  } finally {
    captured = null;
  }
}

async function loadSnapshot(name, url) {
  if (!moduleReady) return { success: false, error: 'module not ready' };
  const FS = self.Module.FS;
  const path = '/snapshots/' + (name || 'init.snap');
  try {
    const response = await fetch(url);
    if (!response.ok || !response.body) return { success: false, error: 'snapshot fetch: ' + response.status };
    try { FS.mkdir('/snapshots'); } catch (e) { /* exists */ }
    const buf = new Uint8Array(await response.arrayBuffer());
    if (buf.length < 5 || buf[0] !== 0x6f || buf[1] !== 0x6c || buf[2] !== 0x65 || buf[3] !== 0x61) {
      return { success: false, error: 'snapshot is not an olean' };
    }
    FS.writeFile(path, buf);
    FS.writeFile(path + '.deps', new Uint8Array([0x5b, 0x5d]));
    const resObj = self.Module._lean_wasm_load_snapshot(mkLeanString(path));
    const tag = self.Module.getValue(resObj + 7, 'i8') & 0xff;
    const boxPtr = self.Module.getValue(resObj + 8, 'i32');
    const ret = self.Module.getValue(boxPtr + 8, 'i32');
    try { FS.unlink(path); FS.unlink(path + '.deps'); } catch (e) { /* ignore */ }
    return { success: tag === 0 && ret === 0, error: tag === 0 && ret === 0 ? null : 'load failed' };
  } catch (e) {
    return { success: false, error: (e && e.message) || String(e) };
  }
}

self.onmessage = async (event) => {
  const msg = event.data || {};
  if (msg.type === 'start_worker') {
    start();
  } else if (msg.type === 'compile') {
    post('compile_result', checkCode(msg.code, msg.path));
  } else if (msg.type === 'load_snapshot') {
    const result = await loadSnapshot(msg.name, msg.url);
    post('snapshot_loaded', result);
  } else if (msg.type === 'add_files') {
    let written = 0;
    for (const file of (msg.files || [])) {
      try {
        const name = String(file.name).replace(/^(library|lean-lib|lib\/lean|lean)\//, '');
        const path = '/lib/lean/' + name;
        const dir = path.substring(0, path.lastIndexOf('/'));
        let cur = '';
        for (const part of dir.split('/').filter(Boolean)) { cur += '/' + part; try { self.Module.FS.mkdir(cur); } catch (e) { /* exists */ } }
        self.Module.FS.writeFile(path, new Uint8Array(file.data));
        written++;
      } catch (e) { /* keep going */ }
    }
    post('files_added', { count: written });
  }
};

// Emscripten streams the 100 MB wasm itself. In this worker that stream has
// hung with no progress and no error, so the binary is fetched here first, with
// visible progress, and handed to the module as `wasmBinary`.
async function fetchWasm(url) {
  const started = performance.now();
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error('wasm fetch: ' + response.status);
  const total = Number(response.headers.get('content-length') || 0);
  if (!response.body) return await response.arrayBuffer();
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  let lastPost = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    const now = performance.now();
    if (now - lastPost > 400) {
      lastPost = now;
      const mb = (received / 1048576).toFixed(0);
      const of = total ? ' / ' + (total / 1048576).toFixed(0) + ' MB' : ' MB';
      post('progress', { data: 'bajando el kernel ' + mb + of });
    }
  }
  if (total && received !== total) {
    throw new Error('descarga incompleta: ' + received + ' de ' + total + ' bytes');
  }
  const buffer = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) { buffer.set(chunk, offset); offset += chunk.length; }
  post('progress', { data: 'kernel descargado en ' + Math.round((performance.now() - started) / 1000) + ' s, compilando' });
  return buffer.buffer;
}

// Start with the largest shared memory this device will grant. The runtime's
// memory is shared (the build is threaded), and Emscripten's own default has
// been the difference between a 7 s boot and a hang.
function pickWasmMemory() {
  const PAGE = 65536;
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const candidates = isIOS ? [1024, 768, 512] : [2048, 1536, 1024, 768];
  for (const mb of candidates) {
    try {
      const memory = new WebAssembly.Memory({ initial: (mb * 1024 * 1024) / PAGE, maximum: isIOS ? 32768 : 65536, shared: true });
      return { memory, bytes: mb * 1024 * 1024 };
    } catch (e) { /* try smaller */ }
  }
  return null;
}

let starting = false;

function probeWasmb() {
  const wrap = (obj, name) => {
    const orig = obj[name];
    if (typeof orig !== 'function') return;
    obj[name] = function (...args) {
      const t0 = performance.now();
      post('debug', { data: name + ' called' });
      let out;
      try {
        out = orig.apply(obj, args);
      } catch (e) {
        post('debug', { data: name + ' threw ' + ((e && e.message) || e) });
        throw e;
      }
      if (out && typeof out.then === 'function') {
        return out.then((r) => {
          post('debug', { data: name + ' done in ' + Math.round(performance.now() - t0) + 'ms' });
          return r;
        }, (e) => {
          post('debug', { data: name + ' rejected: ' + ((e && e.message) || e) });
          throw e;
        });
      }
      post('debug', { data: name + ' done in ' + Math.round(performance.now() - t0) + 'ms' });
      return out;
    };
  };
  const OrigWorker = self.Worker;
  self.Worker = function (url, opts) {
    post('debug', { data: 'spawn Worker ' + String(url).slice(0, 80) });
    const w = new OrigWorker(url, opts);
    w.addEventListener('error', (e) => post('debug', { data: 'subworker error ' + (e.message || '') }));
    return w;
  };
  self.Worker.prototype = OrigWorker.prototype;
  self.addEventListener('unhandledrejection', (e) => {
    post('debug', { data: 'unhandledrejection ' + ((e.reason && e.reason.message) || String(e.reason)) });
  });
  wrap(WebAssembly, 'compile');
  wrap(WebAssembly, 'instantiate');
  wrap(WebAssembly, 'instantiateStreaming');
  // If the ticks stop, the worker thread is blocked synchronously (an Atomics
  // wait on the pthread pool does exactly that).
  let ticks = 0;
  setInterval(() => { ticks++; post('debug', { data: 'tick ' + ticks }); }, 2000);
}

async function start() {
  if (starting) return;
  starting = true;
  if (PROBE) probeWasmb();
  post('debug', { data: 'start base=' + base });
  const memPick = pickWasmMemory();
  self.Module = {
    ...(memPick ? { wasmMemory: memPick.memory, INITIAL_MEMORY: memPick.bytes } : {}),
    locateFile: (path) => base + path + assetQ,
    // Emscripten spawns its pthread workers from the script it was loaded from;
    // inside a blob worker that URL is the blob, so it is told where the real
    // script lives.
    mainScriptUrlOrBlob: base + 'lean.js' + assetQ,
    print: (text) => { if (captured) { captured.push(text); return; } post('stdout', { data: text }); },
    printErr: (text) => { if (captured) { captured.push(text); return; } post('stderr', { data: text }); },
    setStatus: (text) => { if (text) post('progress', { data: text }); },
    noInitialRun: true,
    preRun: [function () {
      const FS = self.Module.FS;
      self.Module.ENV['LEAN_PATH'] = '/lib/lean';
      for (const dir of ['/lib', '/lib/lean', '/workspace', '/bin']) { try { FS.mkdir(dir); } catch (e) { /* exists */ } }
      try { FS.chdir('/workspace'); } catch (e) { /* ignore */ }
    }],
    onRuntimeInitialized: () => {
      try {
        self.Module._lean_initialize_runtime_module();
        self.Module._lean_initialize();
        self.Module._lean_io_mark_end_initialization();
        if (self.Module._lean_init_task_manager) self.Module._lean_init_task_manager();
        if (self.Module._lean_enable_initializer_execution) self.Module._lean_enable_initializer_execution();
        // With an empty /lib/lean this returns an error; the snapshot supplies
        // Init, so it is a warning, not a reason to give up.
        try {
          const spRes = self.Module._lean_init_search_path();
          if ((self.Module.getValue(spRes + 7, 'i8') & 0xff) !== 0) post('stderr', { data: 'search path sin oleans' });
        } catch (e) { /* ignore */ }
        if (self.Module._emscripten_runtime_keepalive_push) self.Module._emscripten_runtime_keepalive_push();
        moduleReady = true;
        post('worker_ready', {});
      } catch (e) {
        post('error', { data: 'Lean init failed: ' + ((e && e.message) || e) });
      }
    },
    onAbort: (what) => { moduleReady = false; post('error', { data: 'Aborted: ' + (what || 'unknown') }); },
  };
  if (POOL !== null) self.Module.pthreadPoolSize = Number(POOL);
  if (MAIN) self.Module.mainScriptUrlOrBlob = MAIN.startsWith('/') ? origin + MAIN : MAIN;
  if (PROBE) post('debug', { data: 'cfg pool=' + POOL + ' main=' + MAIN + ' sab=' + (typeof SharedArrayBuffer) + ' isolated=' + self.crossOriginIsolated });
  // The pthread workers Emscripten spawns load the runtime script themselves.
  // Pointing them at the proxied asset URL failed to load; a blob URL of the
  // same bytes does load, so the module is handed one.
  try {
    const jsText = await (await fetch(base + 'lean.js' + assetQ)).text();
    if (jsText.length > 1000) {
      self.Module.mainScriptUrlOrBlob = URL.createObjectURL(new Blob([jsText], { type: 'text/javascript' }));
      post('debug', { data: 'pthread script blob ready (' + jsText.length + ' bytes)' });
    }
  } catch (e) {
    post('debug', { data: 'pthread script blob failed: ' + ((e && e.message) || e) });
  }
  try {
    post('debug', { data: 'downloading ' + base + 'lean.wasm' + assetQ });
    self.Module.wasmBinary = await fetchWasm(base + 'lean.wasm' + assetQ);
    post('debug', { data: 'importing ' + base + 'lean.js' });
    importScripts(base + 'lean.js' + assetQ);
    post('debug', { data: 'imported keys=' + Object.keys(self.Module).length });
  } catch (e) {
    starting = false;
    post('error', { data: 'Failed to load lean.js: ' + ((e && e.message) || e) });
  }
}

// Boot at script evaluation, like any Emscripten worker: when the import was
// deferred to the first message the module never started initialising.
start();
