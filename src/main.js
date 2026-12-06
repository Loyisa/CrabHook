/*
 * CrabHook - ImGui trainer for Fishing Crab Master (https://cubk.cn/rust/)
 * Desktop: press INS to toggle menu | Mobile: tap "Menu" next to Dex in HUD
 */
(async function CrabHook() {
  'use strict';

  const SAVE_KEY = 'fishing-crab-master-v1';
  const CFG_KEY = 'crabhook-cfg-v1';
  const BASE_BETS = [1, 2, 5, 10, 20, 50, 100];
  const HIGH_BETS = [1, 2, 5, 10, 20, 50, 100, 500, 1000, 5000, 10000, 50000];

  if (window.__CRAB_HACK__?._mounted) {
    window.__CRAB_HACK__.toggleUI(true);
    console.log('[CrabHook] Already injected. Menu opened.');
    return;
  }

  // Wait briefly for canvas/script when auto-loaded via Userscript
  const waitDom = async () => {
    for (let i = 0; i < 40; i++) {
      const c0 = document.getElementById('c');
      const s0 = [...document.scripts].find(s => /assets\/index-[^/]+\.js/.test(s.src))
        || document.querySelector('script[type="module"][src]');
      if (c0 && s0?.src) return [c0, s0];
      await new Promise(r => setTimeout(r, 50));
    }
    return [null, null];
  };

  const [canvas, scriptEl] = await waitDom();
  if (!canvas || !scriptEl?.src) {
    console.error('[CrabHook] Game canvas or bundle not found on this page.');
    return;
  }

  const DEFAULT_CFG = {
    // Aimbot
    autoFish: false, autoFire: false, silentAim: false, noCorro: true,
    sureCatch: true, rapidFire: false, freeShot: false, hitboxScale: 1, hookSpeed: 1,
    // Visuals
    espBox: false, espInfo: false, espLines: false, cleanMode: false, cleanHud: false, watermark: false,
    // Exploits
    spawnRate: 1, freezeCrabs: false,
    // Misc
    highBets: false, rewardMul: 1, vipText: '',
    // UI state (persisted)
    menuOpen: true, menuCollapsed: false, activeTab: 'aimbot',
  };

  const loadCfg = () => {
    const out = { ...DEFAULT_CFG };
    try {
      const saved = JSON.parse(localStorage.getItem(CFG_KEY) || '{}');
      if (saved && typeof saved === 'object') {
        for (const k of Object.keys(DEFAULT_CFG)) {
          if (typeof saved[k] === typeof DEFAULT_CFG[k]) out[k] = saved[k];
        }
      }
    } catch {}
    return out;
  };

  const cfg = loadCfg();
  const saveCfg = () => {
    try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch {}
  };

  // 1. Isolate old module storage writes and animation loop
  const origSetItem = Storage.prototype.setItem;
  let allowSave = false;
  Storage.prototype.setItem = function (k, v) {
    if (this === localStorage && k === SAVE_KEY && !allowSave) return;
    return origSetItem.call(this, k, v);
  };

  const origRAF = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = cb => {
    if (cb && !cb.__crabHack) {
      try {
        const s = Function.prototype.toString.call(cb);
        if (s.includes('saturate(') && s.includes('loading')) return 0;
      } catch {}
    }
    return origRAF(cb);
  };

  const detectMobile = () => {
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const small = Math.min(window.innerWidth || 9999, window.innerHeight || 9999) <= 700;
    const ua = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(nav?.userAgent || '');
    return !!(coarse || ua || (small && ((nav?.maxTouchPoints || 0) > 0 || 'ontouchstart' in window)));
  };
  const detectMac = () => {
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    return /Mac/i.test(nav?.platform || nav?.userAgent || '');
  };

  let isMobile = detectMobile();
  let isMac = !isMobile && detectMac();
  const isToggleKey = e => {
    if (e.repeat) return false;
    if (e.key === 'Insert' || e.code === 'Insert' || e.key === 'Help' || e.code === 'Help') return true;
    return isMac && e.code === 'ShiftRight' && !/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || '');
  };
  const wasPlaying = !!document.getElementById('copy')?.hidden;
  canvas.replaceWith(canvas.cloneNode(true));

  let rtApi = null, uiSync = null, menuWin = null;
  let fpsVal = 60, fpsFrames = 0, fpsLast = performance.now();

  const applyBets = () => rtApi?.setBets(cfg.highBets ? HIGH_BETS : BASE_BETS);
  const syncUI = (full = true) => uiSync?.(full);

  const hack = {
    _mounted: false,
    _autoPlay: wasPlaying,
    _inAuto: false,
    cfg,
    _save(k, v) {
      allowSave = true;
      try { origSetItem.call(localStorage, k, v); } finally { allowSave = false; }
    },
    _bind(api) { rtApi = api; hack._mounted = true; applyBets(); syncUI(); },
    _onReady() { syncUI(); },
    _resolveManualShot(cx, cy) { return rtApi?.resolveManualShot(cx, cy, cfg) || null; },
    _preRender() { rtApi?.preRender(cfg); },
    _draw() { rtApi?.drawOverlay(cfg); },
    _isMobile() { return isMobile; },
    _tick(dt) {
      fpsFrames++;
      const now = performance.now();
      if (now - fpsLast >= 500) {
        fpsVal = Math.round((fpsFrames * 1000) / (now - fpsLast));
        fpsFrames = 0; fpsLast = now;
      }
      rtApi?.tick(dt, cfg);
    },
    toggleUI(show) {
      if (!menuWin) return;
      cfg.menuOpen = typeof show === 'boolean' ? show : !cfg.menuOpen;
      if (show === true) cfg.menuCollapsed = false;
      menuWin.style.display = cfg.menuOpen ? 'block' : 'none';
      saveCfg();
      syncUI();
    },
  };
  window.__CRAB_HACK__ = hack;

  // 2. Fetch bundle and apply surgical patches
  const [rawCode] = await Promise.all([
    fetch(scriptEl.src, { cache: 'force-cache' }).then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.text();
    }),
    Promise.race([new Promise(r => origRAF(() => origRAF(r))), new Promise(r => setTimeout(r, 80))]),
  ]);

  const PATCHES = [
    ['safe-save', 'localStorage.setItem(de,JSON.stringify(g))', '__H._save(de,JSON.stringify(g))'],
    ['Pe-head',
      'function Pe(e,t){if(w.length>=4||A>0)return;let r=n[g.betIdx];',
      'function Pe(e,t){let h0=__H.cfg;if(w.length>=(h0.rapidFire?24:4)||A>0)return;let aim=null;if(!__H._inAuto&&h0.autoFish){let st=__H._resolveManualShot(e,t);if(!st)return;if(st.ang!==void 0)O=st.ang;e=st.x,t=st.y,aim=st.crab}let r=n[g.betIdx];'],
    ['Pe-free-open', 'if(g.coins<r){', 'if(!__H.cfg.freeShot){if(g.coins<r){'],
    ['Pe-free-close', 'g.coins-=r,t=Math.min(t,X.y-70);', 'g.coins-=r}t=Math.min(t,X.y-70);'],
    ['Pe-tail',
      'w.push({x:i.x,y:i.y,dx:(e-i.x)/a,dy:(t-i.y)/a,left:a,bet:r,tier:g.betIdx,state:`out`,crab:null,done:!1}),A=.2}',
      'let hk={x:i.x,y:i.y,dx:(e-i.x)/a,dy:(t-i.y)/a,left:a,bet:r,tier:g.betIdx,state:`out`,crab:null,done:!1};if(aim)hk._aim=aim;w.push(hk),A=__H.cfg.rapidFire?.035:.2;return hk}'],
    ['Fe-hitbox',
      'if(n.state!==`swim`)continue;let r=n.skin.size*n.scale,i=10+e.tier*2,a=(e.x-n.x)/(r*.36+i),o=(e.y-n.y)/(r*.25+i);',
      'if(n.state!==`swim`||__H.cfg.noCorro&&n.skin.tier===5)continue;let r=n.skin.size*n.scale,i=10+Math.min(e.tier,10)*2,s=__H.cfg.hitboxScale||1,a=(e.x-n.x)/((r*.36+i)*s),o=(e.y-n.y)/((r*.25+i)*s);'],
    ['Le-oneshot', 'Math.random()<ee?(', '(__H.cfg.sureCatch||Math.random()<ee)?('],
    ['Re-corro',
      'if(g.dex[n.id]=(g.dex[n.id]||0)+1,n.tier===5){',
      'if(g.dex[n.id]=(g.dex[n.id]||0)+1,n.tier===5){if(__H.cfg.noCorro){Q(`CORRO IMMUNE`,X.x,520,{size:30,fill:`#0f0`,font:ue}),_();return}'],
    ['Re-reward', 'let r=e.bet*n.mult;', 'let r=Math.round(e.bet*n.mult*(__H.cfg.rewardMul||1));'],
    ['ze-spawn',
      'ge-=e,ge<=0&&C.length<14){',
      'ge-=e*(__H.cfg.spawnRate??1),(__H.cfg.spawnRate??1)>0&&ge<=0&&C.length<Math.min(80,Math.round(14*Math.max(1,__H.cfg.spawnRate??1)))){'],
    ['ze-freeze',
      't.state===`swim`&&(t.t+=e,t.x+=t.vx*e*(1+t.flee*2.2),',
      't.state===`swim`&&(t.t+=e*(__H.cfg.freezeCrabs?0:1),t.x+=t.vx*e*(__H.cfg.freezeCrabs?0:1)*(1+t.flee*2.2),'],
    ['ze-tick', 'he&&Pe(k.x,k.y);', 'he&&Pe(k.x,k.y),__H._tick(e);'],
    ['ze-out',
      'let t=Math.min(n.left,1150*e);n.x+=n.dx*t,n.y+=n.dy*t,n.left-=t;let r=Fe(n);',
      'let rem=Math.min(n.left,1150*e*(__H.cfg.hookSpeed||1)),r=null;while(rem>0&&!r){let st=Math.min(rem,28);n.x+=n.dx*st,n.y+=n.dy*st,n.left-=st,rem-=st,r=Fe(n)}'],
    ['ze-back', 'i=1500*e*(n.crab?.7:1);', 'i=1500*e*(__H.cfg.hookSpeed||1)*(n.crab?.7:1);'],
    ['He-size', 'let r=46+n.tier*5,', 'let r=46+Math.min(n.tier,9)*5,'],
    ['Ze-esp', 'if(x===`play`){He();', 'if(x===`play`){!G&&__H._draw();He();'],
    ['Je-ticker',
      'd.fillStyle=`rgba(0,0,0,.5)`,d.fillRect(0,0,c,28),d.font=`bold 18px `+f,(!K||q<-d.measureText(K).width)&&(K=m(ie).replace(`{n}`,m(re)),q=c),Z(K,q,20,{size:18,font:f,fill:`#ff0`});',
      '!__H.cfg.cleanHud&&(d.fillStyle=`rgba(0,0,0,.5)`,d.fillRect(0,0,c,28),d.font=`bold 18px `+f,(!K||q<-d.measureText(K).width)&&(K=m(ie).replace(`{n}`,m(re)),q=c),Z(K,q,20,{size:18,font:f,fill:`#ff0`}));'],
    ['Je-vip',
      'Z(`VIP0`,96+d.measureText(t).width,72,',
      'Z(__H.cfg.vipText||`VIP0`,96+d.measureText(t).width,72,'],
    ['Je-warn',
      'Z("warning: unused variable: `coins`",16,108,{size:14,font:ue,fill:`#ff0`,bold:!1}),',
      '!__H.cfg.cleanHud&&Z("warning: unused variable: `coins`",16,108,{size:14,font:ue,fill:`#ff0`,bold:!1}),'],
    ['Je-mobile-btn',
      'Ge(`图鉴`,1094,40,72,28,()=>{G=!0},16),',
      '(__H._isMobile()&&Ge(`Menu`,1016,40,72,28,()=>__H.toggleUI(),16)),Ge(`图鉴`,1094,40,72,28,()=>{G=!0},16),'],
    ['Je-gag-open', 'let r=v.crab_ferris;if(', 'if(!__H.cfg.cleanHud){let r=v.crab_ferris;if('],
    ['Je-gag-close',
      'Z(`嗯？`,1132,502,{align:`center`,size:26,font:f,fill:`#000`})),Ge(`减`,726,672,',
      'Z(`嗯？`,1132,502,{align:`center`,size:26,font:f,fill:`#000`}))}Ge(`减`,726,672,'],
    ['Je-default-txt',
      'd.fillStyle=`rgba(0,0,0,.55)`,d.fillRect(470,676,86,20),Z(`Default Text`,513,691,{align:`center`,size:13,font:`Arial`,fill:`#fff`,bold:!1}),',
      '!__H.cfg.cleanHud&&(d.fillStyle=`rgba(0,0,0,.55)`,d.fillRect(470,676,86,20),Z(`Default Text`,513,691,{align:`center`,size:13,font:`Arial`,fill:`#fff`,bold:!1})),'],
    ['Je-of0',
      'Z(`已钓 `+g.caught+` of 0`,1264,704,{align:`right`,size:36}),',
      'Z(`已钓 `+g.caught+(__H.cfg.cleanHud?``:` of 0`),1264,704,{align:`right`,size:36}),'],
    ['Je-stray-box',
      'd.fillStyle=`#fff`,d.fillRect(980,708,34,12),',
      '!__H.cfg.cleanHud&&(d.fillStyle=`#fff`,d.fillRect(980,708,34,12)),'],
    ['Ze-fake-cursor', 'G&&Xe(),Ye())}', 'G&&Xe(),!__H.cfg.cleanHud&&Ye())}'],
    ['Qe-watermark',
      'Z(`未注册版 抠图大师 UNREGISTERED`,c/2,150,{align:`center`,size:30,font:f,fill:`#fff`,alpha:.3}),',
      '!__H.cfg.cleanHud&&Z(`未注册版 抠图大师 UNREGISTERED`,c/2,150,{align:`center`,size:30,font:f,fill:`#fff`,alpha:.3}),'],
    ['keydown-guard',
      'addEventListener(`keydown`,e=>{x===`play`&&(',
      'addEventListener(`keydown`,e=>{if(/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName))return;x===`play`&&('],
    ['rt-prerender', 'else{ze(t),x===`title`?Qe():Ze();', 'else{ze(t),__H._preRender(),x===`title`?Qe():Ze();'],
    ['rt-tag',
      'addEventListener(`pagehide`,_),requestAnimationFrame(rt);',
      'addEventListener(`pagehide`,_),rt.__crabHack=!0,requestAnimationFrame(rt);'],
    ['auto-play', 'x=`title`});', 'x=__H._autoPlay?`play`:`title`;__H._onReady()});'],
  ];

  let patched = 'const __H=window.__CRAB_HACK__;' + rawCode;
  for (const [label, search, repl] of PATCHES) {
    const parts = patched.split(search);
    if (parts.length !== 2) throw new Error(`[CrabHook] Patch "${label}" mismatch (${parts.length - 1})`);
    patched = parts.join(repl);
  }

  // 3. Append in-module bridge (injected at build time)
  patched += '\n;' + __BRIDGE_CODE__;

  const blobUrl = URL.createObjectURL(new Blob([patched], { type: 'text/javascript' }));
  try { await import(blobUrl); } finally { URL.revokeObjectURL(blobUrl); }

  // 4. Dear ImGui Default Dark UI (Shadow DOM)
  const chk = (id, label) => `<label class="chk"><input type="checkbox" id="chk-${id}"><span>${label}</span></label>`;
  const sld = (id, min, max, label) =>
    `<div class="sline"><div class="swrap"><input type="range" id="rng-${id}" min="${min}" max="${max}" step="0.5" value="1"><span class="sval" id="val-${id}">1.0x</span></div><span>${label}</span></div>`;

  function buildUI() {
    document.getElementById('crab-trainer-host')?.remove();
    const host = document.createElement('div');
    host.id = 'crab-trainer-host';
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${__STYLE_CSS__}</style>
      <div class="wm" id="wm"><b>CrabHook</b><span class="dim">|</span><span id="wm-fps">60 fps</span><span class="dim">|</span>Coins: <span id="wm-coins">0</span><span class="dim">|</span>Caught: <span id="wm-caught">0</span><span class="dim">|</span>Boss: <span id="wm-boss">70s</span><span class="dim">|</span>Dex: <span id="wm-dex">0/52</span></div>
      <div class="win" id="win">
        <div class="tb" id="drag">
          <button class="ib" id="btn-collapse" title="Collapse"><span class="tri"></span></button>
          <span class="tt" id="title-text">CrabHook [INS]</span>
          <button class="ib" id="btn-hide" title="Hide">×</button>
        </div>
        <div class="content">
          <div class="tabs">
            <button class="tab active" data-tab="aimbot">Aimbot</button>
            <button class="tab" data-tab="visuals">Visuals</button>
            <button class="tab" data-tab="exploits">Exploits</button>
            <button class="tab" data-tab="misc">Misc</button>
          </div>
          <div class="pane active" data-pane="aimbot">
            <div class="sep">Aim</div>
            ${chk('autoFish', 'Ragebot')}
            <div class="sub-group" id="rage-sub">
              ${chk('autoFire', 'Auto Fire')}
              ${chk('silentAim', 'Silent Aim')}
            </div>
            ${chk('noCorro', 'Ignore Corro')}
            <div class="sep">Weapon</div>
            ${chk('sureCatch', 'OneShot')}
            ${chk('rapidFire', 'Rapid Fire')}
            ${chk('freeShot', 'Infinite Ammo')}
            ${sld('hitbox', 1, 5, 'Hitbox Scale')}
            ${sld('speed', 1, 5, 'Hook Speed')}
          </div>
          <div class="pane" data-pane="visuals">
            <div class="sep">ESP</div>
            ${chk('espBox', 'Box ESP')}
            ${chk('espInfo', 'Name ESP')}
            ${chk('espLines', 'Snaplines')}
            <div class="sep">Removals & HUD</div>
            ${chk('cleanMode', 'No Visual FX')}
            ${chk('cleanHud', 'Clean HUD')}
            ${chk('watermark', 'Watermark')}
            <div class="sep">World</div>
            <button class="btn" id="btn-bg">Change Skybox</button>
          </div>
          <div class="pane" data-pane="exploits">
            <div class="sep">Spawner</div>
            ${sld('spawnRate', 0, 10, 'Spawn Rate')}
            <div class="grid2">
              <button class="btn" id="btn-boss1">Force Boss</button>
              <button class="btn" id="btn-boss5">Boss Wave x5</button>
            </div>
            <button class="btn" id="btn-rare">Spawn Tier3 Pack</button>
            <div class="row">
              <select id="sel-skin"></select>
              <button class="btn" id="btn-sp1">x1</button>
              <button class="btn" id="btn-sp5">x5</button>
            </div>
            <div class="sep">Entities</div>
            ${chk('freezeCrabs', 'Freeze Entities')}
            <button class="btn" id="btn-catchall">Kill All</button>
          </div>
          <div class="pane" data-pane="misc">
            <div class="sep">Economy</div>
            <div class="row">
              <input type="number" id="in-coins" value="999999" min="0" />
              <button class="btn" id="btn-set-coins">Set</button>
            </div>
            <div class="grid4">
              <button class="btn" id="btn-add-1w">+10K</button>
              <button class="btn" id="btn-add-100w">+1M</button>
              <button class="btn" id="btn-set-max">99.9M</button>
              <button class="btn" id="btn-welfare">Welfare</button>
            </div>
            ${chk('highBets', 'High Stakes (50K)')}
            <div class="row">
              <span style="flex-shrink:0">Multiplier:</span>
              <div class="grid4" style="flex:1">
                <button class="btn" data-rmul="1">1x</button>
                <button class="btn" data-rmul="5">5x</button>
                <button class="btn" data-rmul="10">10x</button>
                <button class="btn" data-rmul="100">100x</button>
              </div>
            </div>
            <div class="sep">Profile</div>
            <div class="row">
              <input type="text" id="in-vip" placeholder="VIP Spoofer (VIP0)" maxlength="20" />
              <button class="btn" id="btn-vip-max">VIP999</button>
            </div>
            <button class="btn" id="btn-dex">Unlock All</button>
            <button class="btn warn" id="btn-reset">Reset Profile</button>
          </div>
        </div>
      </div>`;

    const $ = id => shadow.getElementById(id);
    menuWin = $('win');
    const wmEl = $('wm'), titleEl = $('title-text'), selSkin = $('sel-skin');

    const clampPos = () => {
      const w0 = menuWin.getBoundingClientRect().width || (isMobile ? 262 : 316);
      const cx = parseFloat(menuWin.style.left), cy = parseFloat(menuWin.style.top);
      if (Number.isFinite(cx)) menuWin.style.left = Math.max(0, Math.min(Math.max(0, window.innerWidth - Math.min(w0, 80)), cx)) + 'px';
      if (Number.isFinite(cy)) menuWin.style.top = Math.max(0, Math.min(Math.max(0, window.innerHeight - 28), cy)) + 'px';
    };
    const applyLayout = () => {
      isMobile = detectMobile();
      isMac = !isMobile && detectMac();
      menuWin.classList.toggle('mobile', isMobile);
      wmEl.classList.toggle('mobile', isMobile);
      titleEl.textContent = isMobile ? 'CrabHook' : isMac ? 'CrabHook [RSHIFT]' : 'CrabHook [INS]';
      if (isMobile && !menuWin.style.left) { menuWin.style.top = '6px'; menuWin.style.left = '6px'; }
      clampPos();
    };
    applyLayout();
    window.addEventListener('resize', applyLayout);
    window.addEventListener('orientationchange', applyLayout);

    ['pointerdown', 'pointermove', 'mousedown', 'click'].forEach(ev =>
      menuWin.addEventListener(ev, e => { e.stopPropagation(); if (ev === 'pointerdown') rtApi?.unlockAudio(); })
    );
    menuWin.addEventListener('keydown', e => { if (!isToggleKey(e)) e.stopPropagation(); });

    const tabBtns = [...shadow.querySelectorAll('.tab')], panes = [...shadow.querySelectorAll('.pane')];
    const setTab = name => {
      const valid = tabBtns.some(b => b.dataset.tab === name) ? name : 'aimbot';
      cfg.activeTab = valid;
      tabBtns.forEach(b => b.classList.toggle('active', b.dataset.tab === valid));
      panes.forEach(p => p.classList.toggle('active', p.dataset.pane === valid));
    };
    tabBtns.forEach(btn => btn.onclick = () => { setTab(btn.dataset.tab); saveCfg(); });
    setTab(cfg.activeTab);

    (rtApi?.getSkins() || []).slice()
      .sort((a, b) => (a.tier === 5) - (b.tier === 5) || b.mult - a.mult)
      .forEach(sk => {
        const opt = document.createElement('option');
        opt.value = sk.id;
        opt.textContent = `${sk.id} (${sk.mult > 0 ? 'x' + sk.mult : '-x' + (-sk.mult)})`;
        selSkin.appendChild(opt);
      });

    // Titlebar drag
    const dragBar = $('drag');
    let drag = null;
    dragBar.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      const r = menuWin.getBoundingClientRect();
      drag = { sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top };
      try { dragBar.setPointerCapture(e.pointerId); } catch {}
    });
    dragBar.addEventListener('pointermove', e => {
      if (!drag) return;
      menuWin.style.left = Math.max(0, Math.min(window.innerWidth - 80, drag.ox + e.clientX - drag.sx)) + 'px';
      menuWin.style.top = Math.max(0, Math.min(window.innerHeight - 28, drag.oy + e.clientY - drag.sy)) + 'px';
    });
    dragBar.addEventListener('pointerup', () => { drag = null; });
    dragBar.addEventListener('pointercancel', () => { drag = null; });

    $('btn-collapse').onclick = () => {
      cfg.menuCollapsed = !cfg.menuCollapsed;
      menuWin.classList.toggle('collapsed', cfg.menuCollapsed);
      saveCfg();
    };
    $('btn-hide').onclick = () => hack.toggleUI(false);

    // Declarative bindings
    const ACTIONS = {
      'btn-set-coins': () => rtApi?.setCoins($('in-coins').value),
      'btn-add-1w': () => rtApi?.addCoins(10000),
      'btn-add-100w': () => rtApi?.addCoins(1000000),
      'btn-set-max': () => { $('in-coins').value = 99999999; rtApi?.setCoins(99999999); },
      'btn-welfare': () => rtApi?.welfare(),
      'btn-boss1': () => rtApi?.spawnBoss(1),
      'btn-boss5': () => rtApi?.spawnBoss(5),
      'btn-rare': () => rtApi?.spawnRare(),
      'btn-catchall': () => rtApi?.catchAll(),
      'btn-sp1': () => rtApi?.spawn(selSkin.value, 1),
      'btn-sp5': () => rtApi?.spawn(selSkin.value, 5),
      'btn-dex': () => rtApi?.unlockDex(),
      'btn-bg': () => rtApi?.nextBg(),
      'btn-vip-max': () => { cfg.vipText = 'VIP999'; saveCfg(); },
    };
    for (const [id, fn] of Object.entries(ACTIONS)) $(id).onclick = () => { fn(); syncUI(); };
    $('in-coins').addEventListener('keydown', e => { if (e.key === 'Enter') { rtApi?.setCoins($('in-coins').value); syncUI(); } });
    $('in-vip').oninput = e => { cfg.vipText = e.target.value; saveCfg(); };

    let resetArmed = false, resetTimer = null;
    $('btn-reset').onclick = () => {
      clearTimeout(resetTimer);
      if (!resetArmed) {
        resetArmed = true;
        $('btn-reset').textContent = 'Confirm Reset?';
        resetTimer = setTimeout(() => { resetArmed = false; $('btn-reset').textContent = 'Reset Profile'; }, 3000);
      } else {
        resetArmed = false;
        $('btn-reset').textContent = 'Reset Profile';
        rtApi?.resetSave();
        saveCfg();
        syncUI();
      }
    };

    const CHECKS = [
      'autoFish', 'autoFire', 'silentAim', 'noCorro', 'sureCatch', 'rapidFire', 'freeShot',
      'espBox', 'espInfo', 'espLines', 'cleanMode', 'cleanHud', 'watermark', 'freezeCrabs', 'highBets',
    ];
    for (const key of CHECKS) {
      const el = $('chk-' + key);
      el.onchange = () => {
        cfg[key] = el.checked;
        if (key === 'highBets') applyBets();
        saveCfg();
        syncUI();
      };
    }

    const mulBtns = [...shadow.querySelectorAll('[data-rmul]')];
    mulBtns.forEach(btn => btn.onclick = () => { cfg.rewardMul = Number(btn.dataset.rmul); saveCfg(); syncUI(); });

    const SLIDERS = [
      ['hitbox', 'hitboxScale', v => v.toFixed(1) + 'x'],
      ['speed', 'hookSpeed', v => v.toFixed(1) + 'x'],
      ['spawnRate', 'spawnRate', v => (v === 0 ? 'OFF' : v.toFixed(1) + 'x')],
    ];
    for (const [id, key] of SLIDERS) {
      $('rng-' + id).oninput = e => { cfg[key] = Number(e.target.value); saveCfg(); syncUI(); };
    }

    const fmtCoins = v => (isMobile && v >= 1e6 ? (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : v.toLocaleString());

    uiSync = (full = false) => {
      if (!rtApi) return;
      wmEl.style.display = cfg.watermark ? 'block' : 'none';
      if (cfg.watermark) {
        const st = rtApi.getState();
        $('wm-fps').textContent = fpsVal + ' fps';
        $('wm-coins').textContent = fmtCoins(st.coins);
        $('wm-caught').textContent = String(st.caught);
        const bossEl = $('wm-boss');
        bossEl.textContent = st.bossActive ? 'ACTIVE' : st.bossCountdown + 's';
        bossEl.className = st.bossActive ? 'boss-on' : '';
        $('wm-dex').textContent = `${st.dexCount}/${st.dexTotal}`;
      }
      if (!full) return;
      menuWin.style.display = cfg.menuOpen ? 'block' : 'none';
      menuWin.classList.toggle('collapsed', !!cfg.menuCollapsed);
      $('rage-sub').classList.toggle('open', !!cfg.autoFish);
      for (const key of CHECKS) $('chk-' + key).checked = !!cfg[key];
      mulBtns.forEach(b => b.classList.toggle('active', Number(b.dataset.rmul) === cfg.rewardMul));
      for (const [id, key, fmt] of SLIDERS) {
        $('rng-' + id).value = cfg[key];
        $('val-' + id).textContent = fmt(Number(cfg[key]));
      }
      if ($('in-vip').value !== cfg.vipText) $('in-vip').value = cfg.vipText;
    };

    document.body.appendChild(host);
    syncUI();
    setInterval(() => syncUI(false), 250);
    window.addEventListener('keydown', e => {
      if (isToggleKey(e)) { e.preventDefault(); hack.toggleUI(); }
    });
  }

  buildUI();
  console.log(
    isMobile
      ? '[CrabHook] Loaded (Mobile). Tap "Menu" in top-right HUD.'
      : isMac
        ? '[CrabHook] Loaded (macOS). Press Right Shift (or Insert/Help) to toggle menu.'
        : '[CrabHook] Loaded. Press INS to toggle menu.'
  );
})();
