/**
 * Automated verification suite for all CrabHook build outputs:
 *   - dist/CrabHook.js
 *   - dist/CrabHook.min.js
 *   - dist/CrabHook.user.js
 *   - dist/CrabHook.bookmarklet.txt
 * Runs against the real cubk.cn/rust game bundle in a simulated DOM/Canvas/rAF VM.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const GAME_JS_PATH = process.env.GAME_JS ? path.resolve(process.env.GAME_JS) : null;
const realGameCode = GAME_JS_PATH && fs.existsSync(GAME_JS_PATH)
  ? fs.readFileSync(GAME_JS_PATH, 'utf8')
  : await (async () => {
      const html = await (await fetch('https://cubk.cn/rust/')).text();
      const m = html.match(/src="(\.\/assets\/index-[^"]+\.js)"/);
      assert.ok(m, 'Could not find game bundle URL in index.html');
      return (await fetch(new URL(m[1], 'https://cubk.cn/rust/'))).text();
    })();

class MockEventTarget {
  constructor() { this._listeners = new Map(); }
  addEventListener(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, []);
    this._listeners.get(type).push(fn);
  }
  dispatchEvent(ev) {
    for (const fn of this._listeners.get(ev.type) || []) fn(ev);
  }
}

class MockElement extends MockEventTarget {
  constructor(tag, id = '') {
    super();
    this.tagName = tag.toUpperCase();
    this.id = id;
    this.style = { cssText: '' };
    this.children = [];
    this.hidden = false;
    this.dataset = {};
    this.classList = {
      _set: new Set(),
      toggle(c, force) { force ? this._set.add(c) : this._set.delete(c); },
      contains(c) { return this._set.has(c); }
    };
    this.textContent = '';
    this.value = '';
    this.checked = false;
    this.className = '';
  }
  appendChild(el) { this.children.push(el); el.parentNode = this; return el; }
  remove() { this._removed = true; }
  cloneNode() {
    const c = new MockElement(this.tagName, this.id);
    c.width = this.width;
    c.height = this.height;
    return c;
  }
  replaceWith(other) {
    this._replacedBy = other;
    if (this._onReplace) this._onReplace(other);
  }
  getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 720 }; }
  setPointerCapture() {}
  closest() { return null; }
  getContext() {
    const noop = () => {};
    if (!this._drawnTexts) this._drawnTexts = [];
    return {
      save: noop, restore: noop, translate: noop, rotate: noop, scale: noop, transform: noop, setTransform: noop,
      fillRect: noop, strokeRect: noop, strokeText: noop,
      fillText: s => { this._drawnTexts.push(String(s)); },
      drawImage: noop,
      beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, quadraticCurveTo: noop, arc: noop,
      stroke: noop, fill: noop, clip: noop,
      measureText: s => ({ width: String(s).length * 10 }),
      createLinearGradient: () => ({ addColorStop: noop }),
      globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', lineJoin: '',
    };
  }
  attachShadow() {
    const byId = new Map(), byAttr = [], tabs = [], panes = [];
    const shadow = {
      _innerHTML: '',
      set innerHTML(v) {
        this._innerHTML = v;
        for (const m of v.matchAll(/<([a-z]+)[^>]*\bid="([^"]+)"/gi)) byId.set(m[2], new MockElement(m[1], m[2]));
        for (const m of v.matchAll(/data-rmul="(\d+)"/gi)) { const b = new MockElement('button'); b.dataset.rmul = m[1]; byAttr.push(b); }
        for (const m of v.matchAll(/data-tab="([^"]+)"/gi)) { const b = new MockElement('button'); b.dataset.tab = m[1]; tabs.push(b); }
        for (const m of v.matchAll(/data-pane="([^"]+)"/gi)) { const d = new MockElement('div'); d.dataset.pane = m[1]; panes.push(d); }
      },
      getElementById: id => byId.get(id) || new MockElement('div', id),
      querySelectorAll: sel => sel === '[data-rmul]' ? byAttr : sel === '.tab' ? tabs : sel === '.pane' ? panes : [],
    };
    this.shadowRoot = shadow;
    return shadow;
  }
}

class MockStorage {
  constructor() { this._m = new Map(); }
  getItem(k) { return this._m.has(k) ? this._m.get(k) : null; }
  setItem(k, v) { this._m.set(k, String(v)); }
  removeItem(k) { this._m.delete(k); }
}

function createEnv(initialCfg = null) {
  const localStorage = new MockStorage();
  localStorage.setItem('fishing-crab-master-v1', JSON.stringify({
    coins: 500, betIdx: 3, caught: 2, welfare: 0, dex: { ferris: 2 }, muted: false
  }));
  if (initialCfg) {
    localStorage.setItem('crabhook-cfg-v1', JSON.stringify(initialCfg));
  }

  let activeCanvas = new MockElement('canvas', 'c');
  activeCanvas.width = 1280;
  activeCanvas.height = 720;
  activeCanvas._onReplace = next => {
    activeCanvas = next;
    activeCanvas._onReplace = n2 => { activeCanvas = n2; };
  };

  const copyEl = new MockElement('a', 'copy');
  copyEl.hidden = true;
  const body = new MockElement('body');
  const rafQueue = [];
  const intervals = [];
  let rafIdSeq = 1, nowMs = 1000, blobSeq = 1;
  const blobs = new Map();
  const winTarget = new MockEventTarget();

  const sandbox = {
    console, Math, Date, Number, String, Boolean, Array, Object, Map, Set, Promise, Error, RegExp, JSON, Function,
    Uint8Array, atob, Response, DecompressionStream,
    setTimeout, clearTimeout,
    setInterval: fn => { intervals.push(fn); return intervals.length; },
    clearInterval: () => {},
    performance: { now: () => nowMs },
    Storage: { prototype: MockStorage.prototype },
    localStorage,
    innerWidth: 1280,
    innerHeight: 720,
    navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', maxTouchPoints: 0 },
    matchMedia: () => ({ matches: false }),
    AudioContext: class {
      constructor() { this.currentTime = 0; this.destination = {}; }
      createGain() { return { gain: { value: 1 }, connect(x) { return x; } }; }
      createBufferSource() { return { connect(x) { return x; }, start() {} }; }
      decodeAudioData() { return Promise.resolve({}); }
    },
    Image: class {
      constructor() { this.width = 100; this.height = 100; }
      set src(v) { this._src = v; queueMicrotask(() => this.onload && this.onload()); }
    },
    MutationObserver: class { observe() {} },
    Blob: class extends globalThis.Blob {
      constructor(parts, opts) {
        super(parts, opts);
        this.textStr = parts.every(p => typeof p === 'string') ? parts.join('') : '';
      }
    },
    URL: {
      createObjectURL(blob) { const u = 'blob:mock/' + (blobSeq++); blobs.set(u, blob.textStr); return u; },
      revokeObjectURL(u) { blobs.delete(u); }
    },
    fetch: async url => {
      if (String(url).includes('index-ZTdEGA-6.js')) return { ok: true, status: 200, text: async () => realGameCode };
      return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) };
    },
    requestAnimationFrame(cb) { const id = rafIdSeq++; rafQueue.push({ id, cb }); return id; },
    document: {
      body,
      scripts: [{ src: 'https://cubk.cn/rust/assets/index-ZTdEGA-6.js' }],
      getElementById(id) {
        if (id === 'c') return activeCanvas;
        if (id === 'copy') return copyEl;
        return body.children.find(el => el.id === id) || null;
      },
      querySelector(sel) { return sel.includes('script') ? this.scripts[0] : null; },
      querySelectorAll() { return []; },
      createElement(tag) { return new MockElement(tag); },
    },
    addEventListener: (t, fn) => winTarget.addEventListener(t, fn),
    dispatchEvent: ev => winTarget.dispatchEvent(ev),
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);

  const stepFrames = (count, dtMs = 40) => {
    for (let i = 0; i < count; i++) {
      nowMs += dtMs;
      const batch = rafQueue.splice(0, rafQueue.length);
      for (const item of batch) item.cb(nowMs);
    }
  };

  const bootOriginal = async () => {
    const origMod = new vm.SourceTextModule(realGameCode, { context: ctx, identifier: 'orig-game.js' });
    await origMod.link(() => { throw new Error('Unexpected import'); });
    await origMod.evaluate();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(rafQueue.length, 1, 'Original game should schedule 1 rAF loop');
  };

  const runScript = async (code, filename) => {
    const script = new vm.Script(code, {
      filename,
      importModuleDynamically: async specifier => {
        const modSrc = blobs.get(specifier);
        assert.ok(modSrc, `Expected blob URL in map: ${specifier}`);
        const mod = new vm.SourceTextModule(modSrc, { context: ctx, identifier: specifier });
        await mod.link(() => { throw new Error('Unexpected static import'); });
        await mod.evaluate();
        return mod;
      }
    });
    return script.runInContext(ctx);
  };

  return {
    sandbox, localStorage, body, rafQueue, intervals, winTarget,
    getCanvas: () => activeCanvas,
    stepFrames, bootOriginal, runScript,
    getSaved: () => JSON.parse(localStorage.getItem('fishing-crab-master-v1')),
    getCfg: () => JSON.parse(localStorage.getItem('crabhook-cfg-v1') || '{}'),
  };
}

// ============================================================================
// Suite A: Full end-to-end verification on dist/CrabHook.js
// ============================================================================
console.log('=== Suite A: dist/CrabHook.js full end-to-end ===');
{
  const code = fs.readFileSync(path.resolve('./dist/CrabHook.js'), 'utf8');
  const env = createEnv();
  await env.bootOriginal();

  const oldCanvas = env.getCanvas();
  await env.runScript(code, 'dist/CrabHook.js');
  await new Promise(r => setTimeout(r, 30));

  assert.notEqual(env.getCanvas(), oldCanvas, 'Canvas should be cloned & replaced');
  assert.equal(env.sandbox.window.crab, undefined, 'No window.crab CLI exposed');
  assert.ok(env.sandbox.window.__CRAB_HACK__._mounted, 'CrabHook should be mounted');

  env.stepFrames(3, 30);
  assert.equal(env.rafQueue.length, 1, 'Exactly 1 rAF loop (patched) should remain');
  assert.equal(env.rafQueue[0].cb.__crabHack, true);

  const host = env.body.children.find(el => el.id === 'crab-trainer-host');
  assert.ok(host?.shadowRoot);
  const ui = id => host.shadowRoot.getElementById(id);
  const setCheck = (id, val) => { const el = ui(id); el.checked = val; el.onchange(); };
  const setRange = (id, val) => { const el = ui(id); el.value = String(val); el.oninput({ target: el }); };

  // Verify zero Chinese inside rendered Shadow DOM HTML
  const cjk = host.shadowRoot._innerHTML.match(/[\u4e00-\u9fff]+/g) || [];
  assert.equal(cjk.length, 0, `Menu HTML must contain zero Chinese, found: ${cjk}`);

  // Coins + pagehide save protection
  ui('in-coins').value = '888888';
  ui('btn-set-coins').onclick();
  assert.equal(env.getSaved().coins, 888888);
  env.winTarget.dispatchEvent({ type: 'pagehide' });
  assert.equal(env.getSaved().coins, 888888, 'Old pagehide must not overwrite save');
  ui('btn-add-1w').onclick();
  assert.equal(env.getSaved().coins, 898888);

  // Instant Boss + OneShot (worst-case RNG) + Ragebot + Auto Fire
  setCheck('chk-watermark', true);
  const origRand = env.sandbox.Math.random;
  env.sandbox.Math.random = () => 0.9999;
  try {
    ui('btn-boss1').onclick();
    assert.equal(ui('wm-boss').textContent, 'ACTIVE');
    setCheck('chk-sureCatch', true);
    setCheck('chk-noCorro', true);
    setCheck('chk-freeShot', true);
    setCheck('chk-rapidFire', true);
    setRange('rng-speed', 5);
    setCheck('chk-autoFish', true);
    setCheck('chk-autoFire', true);
    const beforeCoins = env.getSaved().coins, beforeCaught = env.getSaved().caught;
    env.stepFrames(60, 40);
    env.intervals.forEach(fn => fn());
    assert.ok(env.getSaved().caught > beforeCaught);
    assert.ok(env.getSaved().coins > beforeCoins);
    assert.notEqual(ui('wm-boss').textContent, 'ACTIVE');
    setCheck('chk-autoFire', false);
  } finally {
    env.sandbox.Math.random = origRand;
  }
  setCheck('chk-watermark', false);

  // Corro immunity
  setCheck('chk-autoFish', false);
  setCheck('chk-freeShot', false);
  setCheck('chk-rapidFire', false);
  setCheck('chk-noCorro', true);
  ui('in-coins').value = '10000';
  ui('btn-set-coins').onclick();
  ui('sel-skin').value = 'corro';
  ui('btn-sp5').onclick();
  env.getCanvas().dispatchEvent({ type: 'pointerdown', preventDefault() {}, clientX: 640, clientY: 280, pointerId: 1 });
  env.getCanvas().dispatchEvent({ type: 'pointerup', pointerId: 1 });
  env.stepFrames(25, 40);
  assert.ok(env.getSaved().coins >= 9990);
  const preCatchAll = env.getSaved().coins;
  ui('btn-catchall').onclick();
  assert.ok(env.getSaved().coins >= preCatchAll);
  assert.equal(env.getSaved().dex.corro || 0, 0);

  // Ragebot sub-options visibility + Silent Aim
  assert.equal(ui('rage-sub').classList.contains('open'), false);
  setCheck('chk-autoFish', true);
  assert.equal(ui('rage-sub').classList.contains('open'), true);
  setCheck('chk-silentAim', true);
  setRange('rng-speed', 1);
  ui('btn-boss1').onclick();
  env.stepFrames(5, 40);
  const preSilent = env.getSaved().caught;
  env.getCanvas().dispatchEvent({ type: 'pointerdown', preventDefault() {}, clientX: 100, clientY: 600, pointerId: 2 });
  env.getCanvas().dispatchEvent({ type: 'pointerup', pointerId: 2 });
  env.stepFrames(60, 40);
  assert.ok(env.getSaved().caught > preSilent, 'Ragebot + Silent Aim should hit off-target click');
  setCheck('chk-silentAim', false);

  // Ragebot with Auto Fire=OFF: does not auto-shoot; hold-LMB shoots cleanly without duplicate/empty whiffs
  ui('btn-catchall').onclick();
  env.stepFrames(3, 40);
  setCheck('chk-rapidFire', true);
  setCheck('chk-autoFire', false);
  ui('in-coins').value = '10000';
  ui('btn-set-coins').onclick();
  ui('btn-boss1').onclick();
  const holdCaught = env.getSaved().caught;
  env.stepFrames(20, 40);
  assert.equal(env.getSaved().caught, holdCaught, 'Must not auto-fire when Auto Fire=OFF');
  assert.equal(env.getSaved().coins, 10000);
  env.getCanvas().dispatchEvent({ type: 'pointerdown', preventDefault() {}, clientX: 100, clientY: 600, pointerId: 3 });
  env.stepFrames(45, 40);
  env.getCanvas().dispatchEvent({ type: 'pointerup', pointerId: 3 });
  assert.ok(env.getSaved().coins >= 11450, `Hold-LMB should not whiff spam, coins=${env.getSaved().coins}`);
  setCheck('chk-autoFish', false);
  setCheck('chk-rapidFire', false);

  // Edge targeting
  ui('btn-catchall').onclick();
  env.stepFrames(2, 40);
  setCheck('chk-autoFish', true);
  setCheck('chk-autoFire', true);
  setCheck('chk-rapidFire', true);
  setRange('rng-speed', 3);
  const preEdge = env.getSaved().caught;
  ui('sel-skin').value = 'archlinux';
  ui('btn-sp1').onclick();
  env.stepFrames(18, 40);
  setCheck('chk-autoFish', false);
  setCheck('chk-autoFire', false);
  setCheck('chk-rapidFire', false);
  assert.ok(env.getSaved().caught > preEdge, 'Ragebot should catch edge crabs');

  // Spawn Rate 0x pause & 8x frenzy
  setRange('rng-spawnRate', 0);
  assert.equal(ui('val-spawnRate').textContent, 'OFF');
  env.stepFrames(30, 40);
  ui('btn-boss1').onclick();
  ui('btn-catchall').onclick();
  env.stepFrames(2, 40);
  const zeroCaught = env.getSaved().caught;
  env.stepFrames(40, 40);
  ui('btn-catchall').onclick();
  assert.equal(env.getSaved().caught, zeroCaught);
  setRange('rng-spawnRate', 8);
  env.stepFrames(90, 40);
  const preFrenzy = env.getSaved().caught;
  ui('btn-catchall').onclick();
  assert.ok(env.getSaved().caught - preFrenzy > 14);
  setRange('rng-spawnRate', 1);

  // ESP, Watermark, INS toggle + config persistence
  setCheck('chk-espBox', true);
  setCheck('chk-espInfo', true);
  setCheck('chk-espLines', true);
  setCheck('chk-watermark', true);
  assert.equal(ui('wm').style.display, 'block');
  env.stepFrames(5, 40);
  assert.equal(env.getCfg().espBox, true, 'espBox should be persisted in cfg');
  assert.equal(env.getCfg().watermark, true);

  // INS hides menu AND persists menuOpen=false
  env.winTarget.dispatchEvent({ type: 'keydown', key: 'Insert', code: 'Insert', preventDefault() {} });
  assert.equal(ui('win').style.display, 'none');
  assert.equal(env.getCfg().menuOpen, false, 'menuOpen=false must be persisted');
  env.winTarget.dispatchEvent({ type: 'keydown', key: 'Insert', code: 'Insert', preventDefault() {} });
  assert.equal(ui('win').style.display, 'block');
  assert.equal(env.getCfg().menuOpen, true, 'menuOpen=true must be persisted');

  // Collapse persists menuCollapsed=true
  ui('btn-collapse').onclick();
  assert.equal(env.getCfg().menuCollapsed, true, 'menuCollapsed=true must be persisted');
  ui('btn-collapse').onclick();
  assert.equal(env.getCfg().menuCollapsed, false);

  // No Visual FX: zero-frame leak test (spawning & catching Boss must produce ZERO flash/filter/GPU bar/strobe/error rain)
  setCheck('chk-cleanMode', true);
  setRange('rng-spawnRate', 0);
  ui('btn-catchall').onclick(); // Clear any existing Tier3 crabs first so floating catch text doesn't confound black-flash check
  env.stepFrames(60, 40); // Let old floating texts fade out without spawning new Tier3 crabs
  env.getCanvas()._drawnTexts.length = 0;
  ui('btn-boss1').onclick();
  ui('btn-catchall').onclick(); // Sets I=1, F=3.5, L=3.5, P=1, R=4, N=3, B=nextBg
  env.stepFrames(2, 40);
  assert.equal(env.getCanvas().style.filter, 'saturate(1.3)', 'No Visual FX must prevent hue-rotate/contrast flash even on catch frame');
  assert.equal(
    env.getCanvas()._drawnTexts.some(s => s.includes('GPU acceleration') || s.includes('我中意钓蟹') || s.includes('error[E') || s.includes('UNSAFE CRAB')),
    false,
    'No Visual FX must suppress GPU bar, black flash, strobe Boss banner, and error rain'
  );
  setRange('rng-spawnRate', 1);
  setCheck('chk-cleanMode', false);

  // Clean HUD: removes 抠图大师, Rust ad, 在线客服 cat + click blocker, Default Text, warning, ticker, of 0
  setCheck('chk-cleanHud', true);
  env.getCanvas()._drawnTexts.length = 0;
  env.stepFrames(2, 40);
  const clutterKeywords = ['抠图大师', 'Rewrite it', 'in Rust!!', '在线客服', 'Default Text', 'unused variable', ' of 0'];
  assert.equal(
    env.getCanvas()._drawnTexts.some(s => clutterKeywords.some(k => s.includes(k))),
    false,
    `Clean HUD must suppress all gag HUD elements, drew: ${env.getCanvas()._drawnTexts.filter(s => clutterKeywords.some(k => s.includes(k)))}`
  );
  // Clicking the old 在线客服 cat position (1216, 560) should fire a hook instead of being blocked by the cat
  setCheck('chk-freeShot', false);
  ui('in-coins').value = '5000';
  ui('btn-set-coins').onclick();
  env.getCanvas().dispatchEvent({ type: 'pointerdown', preventDefault() {}, clientX: 1216, clientY: 560, pointerId: 12 });
  env.getCanvas().dispatchEvent({ type: 'pointerup', pointerId: 12 });
  env.winTarget.dispatchEvent({ type: 'pagehide' });
  assert.ok(env.getSaved().coins < 5000, 'Clicking old cat spot with Clean HUD ON should fire a hook (not hit cat)');
  setCheck('chk-cleanHud', false);
  env.getCanvas()._drawnTexts.length = 0;
  env.stepFrames(2, 40);
  assert.ok(env.getCanvas()._drawnTexts.some(s => s.includes('抠图大师')), 'Disabling Clean HUD should restore gag HUD');

  // VIP Spoofer (replaces hardcoded VIP0 on canvas + persists in cfg)
  ui('btn-vip-max').onclick();
  assert.equal(ui('in-vip').value, 'VIP999');
  assert.equal(env.getCfg().vipText, 'VIP999');
  env.getCanvas()._drawnTexts.length = 0;
  env.stepFrames(2, 40);
  assert.ok(env.getCanvas()._drawnTexts.includes('VIP999'), 'Canvas HUD should render spoofed VIP999');
  ui('in-vip').oninput({ target: { value: 'SVIP MAX' } });
  env.getCanvas()._drawnTexts.length = 0;
  env.stepFrames(2, 40);
  assert.ok(env.getCanvas()._drawnTexts.includes('SVIP MAX'), 'Canvas HUD should render custom VIP text');
  ui('in-vip').oninput({ target: { value: '' } });

  // Unlock All + Reset Profile (verify via Watermark & storage)
  setCheck('chk-watermark', true);
  ui('btn-dex').onclick();
  assert.equal(ui('wm-dex').textContent, '52/52');
  setCheck('chk-autoFish', true);
  setCheck('chk-autoFire', true);
  env.stepFrames(3, 40);
  ui('btn-reset').onclick();
  ui('btn-reset').onclick();
  env.stepFrames(15, 40);
  env.intervals.forEach(fn => fn());
  assert.equal(env.getSaved().coins, 500);
  assert.equal(Object.keys(env.getSaved().dex).length, 0);
  assert.equal(ui('wm-dex').textContent, '0/52');
  assert.equal(env.getCfg().autoFish, false);
  assert.equal(env.getCfg().autoFire, false);
  setCheck('chk-watermark', false);

  // Mobile adaptation + native Menu button next to 图鉴
  assert.equal(ui('title-text').textContent, 'CrabHook [INS]');
  env.sandbox.innerWidth = 844;
  env.sandbox.innerHeight = 390;
  env.sandbox.matchMedia = q => ({ matches: q.includes('coarse') });
  env.winTarget.dispatchEvent({ type: 'resize' });
  assert.equal(ui('title-text').textContent, 'CrabHook');
  env.stepFrames(2, 40);
  const preTapCoins = env.getSaved().coins;
  env.getCanvas().dispatchEvent({ type: 'pointerdown', preventDefault() {}, clientX: 1052, clientY: 54, pointerId: 9 });
  env.getCanvas().dispatchEvent({ type: 'pointerup', pointerId: 9 });
  assert.equal(ui('win').style.display, 'none');
  assert.equal(env.getCfg().menuOpen, false, 'Mobile Menu button hide must persist menuOpen=false');
  assert.equal(env.getSaved().coins, preTapCoins);
  env.getCanvas().dispatchEvent({ type: 'pointerdown', preventDefault() {}, clientX: 1052, clientY: 54, pointerId: 10 });
  env.getCanvas().dispatchEvent({ type: 'pointerup', pointerId: 10 });
  assert.equal(ui('win').style.display, 'block');
  assert.equal(env.getCfg().menuOpen, true);

  // macOS adaptation: title shows [RSHIFT], Right Shift and Help (macOS Insert) both toggle menu
  env.sandbox.innerWidth = 1440;
  env.sandbox.innerHeight = 900;
  env.sandbox.matchMedia = () => ({ matches: false });
  env.sandbox.navigator = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 };
  env.winTarget.dispatchEvent({ type: 'resize' });
  assert.equal(ui('title-text').textContent, 'CrabHook [RSHIFT]', 'macOS title should show [RSHIFT]');
  env.winTarget.dispatchEvent({ type: 'keydown', key: 'Shift', code: 'ShiftRight', preventDefault() {} });
  assert.equal(ui('win').style.display, 'none', 'macOS Right Shift should hide menu');
  env.winTarget.dispatchEvent({ type: 'keydown', key: 'Help', code: 'Help', preventDefault() {} });
  assert.equal(ui('win').style.display, 'block', 'macOS Help (external Insert) should show menu');

  // Idempotent re-run
  const curCanvas = env.getCanvas();
  await env.runScript(code, 'dist/CrabHook.js');
  assert.equal(env.getCanvas(), curCanvas);
  console.log('  Suite A passed ✓');
}

// ============================================================================
// Suite B: dist/CrabHook.min.js + persisted menuOpen=false restore on startup
// ============================================================================
console.log('=== Suite B: dist/CrabHook.min.js & persisted UI state restore ===');
{
  const minCode = fs.readFileSync(path.resolve('./dist/CrabHook.min.js'), 'utf8');
  const env = createEnv({ menuOpen: false, menuCollapsed: true, espBox: true, activeTab: 'exploits', spawnRate: 4 });
  await env.bootOriginal();
  await env.runScript(minCode, 'dist/CrabHook.min.js');
  await new Promise(r => setTimeout(r, 30));
  env.stepFrames(3, 30);

  const host = env.body.children.find(el => el.id === 'crab-trainer-host');
  const ui = id => host.shadowRoot.getElementById(id);
  assert.equal(ui('win').style.display, 'none', 'Persisted menuOpen=false must keep menu hidden on boot');
  assert.ok(ui('win').classList.contains('collapsed'), 'Persisted menuCollapsed=true must restore');
  assert.equal(ui('chk-espBox').checked, true, 'Persisted espBox=true must restore');
  assert.equal(ui('val-spawnRate').textContent, '4.0x', 'Persisted spawnRate=4 must restore');
  const exploitsTab = host.shadowRoot.querySelectorAll('.tab').find(t => t.dataset.tab === 'exploits');
  assert.ok(exploitsTab.classList.contains('active'), 'Persisted activeTab=exploits must restore');

  // Press INS to re-open
  env.winTarget.dispatchEvent({ type: 'keydown', key: 'Insert', code: 'Insert', preventDefault() {} });
  assert.equal(ui('win').style.display, 'block');
  assert.equal(env.getCfg().menuOpen, true);
  console.log('  Suite B passed ✓');
}

// ============================================================================
// Suite C: dist/CrabHook.user.js (Userscript metadata + runtime)
// ============================================================================
console.log('=== Suite C: dist/CrabHook.user.js ===');
{
  const userCode = fs.readFileSync(path.resolve('./dist/CrabHook.user.js'), 'utf8');
  assert.ok(userCode.includes('// ==UserScript=='));
  assert.ok(userCode.includes('@match        https://cubk.cn/rust/*'));
  assert.ok(userCode.includes('@run-at       document-idle'));
  assert.ok(userCode.includes('@grant        none'));

  const env = createEnv();
  await env.bootOriginal();
  await env.runScript(userCode, 'dist/CrabHook.user.js');
  await new Promise(r => setTimeout(r, 30));
  env.stepFrames(3, 30);
  assert.ok(env.sandbox.window.__CRAB_HACK__._mounted, 'Userscript must mount cleanly');
  console.log('  Suite C passed ✓');
}

// ============================================================================
// Suite D: dist/CrabHook.bookmarklet.txt (gzip + Base64 self-extracting + runtime)
// ============================================================================
console.log('=== Suite D: dist/CrabHook.bookmarklet.txt ===');
{
  const bmRaw = fs.readFileSync(path.resolve('./dist/CrabHook.bookmarklet.txt'), 'utf8').trim();
  assert.ok(bmRaw.startsWith('javascript:'), 'Bookmarklet must start with javascript:');
  assert.equal(/[\r\n\s]/.test(bmRaw), false, 'Bookmarklet must not contain raw whitespace/newlines');
  assert.ok(bmRaw.length < 16000, `Compressed bookmarklet should be <16KB, got ${bmRaw.length}`);

  const decoded = decodeURIComponent(bmRaw.slice('javascript:'.length));
  const env = createEnv();
  await env.bootOriginal();

  // Route Function(s) inside VM through env.runScript so dynamic import(blobUrl) uses VM's module loader
  const origFn = env.sandbox.Function;
  let capturedDecompressed = null;
  env.sandbox.Function = function (...args) {
    if (args.length === 1 && typeof args[0] === 'string' && args[0].includes('crabhook-cfg-v1')) {
      capturedDecompressed = args[0];
      return () => env.runScript(args[0], 'decompressed-bookmarklet.js');
    }
    return origFn(...args);
  };
  env.sandbox.Function.prototype = origFn.prototype;

  const retVal = await env.runScript(decoded, 'dist/CrabHook.bookmarklet.txt');
  assert.equal(retVal, undefined, 'Bookmarklet MUST return undefined so browser never navigates away');
  await new Promise(r => setTimeout(r, 140));
  env.stepFrames(4, 30);
  assert.ok(capturedDecompressed, 'DecompressionStream(gzip) should decompress payload');
  assert.equal(capturedDecompressed.trim(), fs.readFileSync(path.resolve('./dist/CrabHook.min.js'), 'utf8').trim(), 'Decompressed code must match CrabHook.min.js exactly');
  assert.ok(env.sandbox.window.__CRAB_HACK__._mounted, 'Bookmarklet must mount cleanly');
  console.log('  Suite D passed ✓');
}

console.log('\nALL 4 BUILD SUITES PASSED! ✓');
