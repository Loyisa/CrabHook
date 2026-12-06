// Appended inside the patched game ES module scope; accesses live game locals directly.
(() => {
  let wasClean = false;
  const prio = cr => (cr.skin.tier === 4 ? 1e6 : cr.skin.mult);
  const angTo = (tx, ty) => h(Math.atan2(Math.min(ty, X.y - 40) - X.y, tx - X.x), -Math.PI + 0.12, -0.12);
  const ensurePlay = () => {
    if (x === 'loading') { __H._autoPlay = true; return; }
    b.unlock();
    if (x === 'title') x = 'play';
  };
  const isVis = cr => {
    const hw = cr.skin.size * cr.scale * 0.45;
    return cr.x + hw >= 0 && cr.x - hw <= c && cr.y >= -40 && cr.y <= X.y - 40;
  };

  function predictPos(tgt, cCfg, tip = Ce()) {
    const spd = 1150 * (cCfg.hookSpeed || 1);
    const mv = cCfg.freezeCrabs ? 0 : 1;
    const sc = cCfg.hitboxScale || 1;
    const sz = tgt.skin.size * tgt.scale;
    const padI = 10 + Math.min(g.betIdx, 10) * 2;
    const rx = (sz * 0.36 + padI) * sc;
    const ry = (sz * 0.25 + padI) * sc;
    let rawX = tgt.x, rawY = tgt.y;
    let aimX = h(rawX, 2, c - 2), aimY = h(rawY, 2, X.y - 70);
    for (let i = 0; i < 3; i++) {
      const lt = Math.min(1.5, Math.hypot(aimX - tip.x, aimY - tip.y) / spd) * mv;
      const tf = Math.min(lt, tgt.flee / 1.6);
      rawX = tgt.x + tgt.vx * (lt + 2.2 * (tgt.flee * tf - 0.8 * tf * tf));
      rawY = tgt.baseY + Math.sin((tgt.t + lt) * tgt.freq + tgt.ph) * tgt.amp;
      aimX = h(rawX, 2, c - 2);
      aimY = h(rawY, 2, X.y - 70);
    }
    const gone = (tgt.vx > 0 && rawX > c + tgt.skin.size) || (tgt.vx < 0 && rawX < -tgt.skin.size);
    const ex = (aimX - rawX) / (rx * 0.78);
    const ey = (aimY - rawY) / (ry * 0.78);
    return { x: aimX, y: aimY, inBounds: !gone && ex * ex + ey * ey <= 1 };
  }

  function predictAim(tgt, cCfg, rotate) {
    if (!rotate) return predictPos(tgt, cCfg);
    let ang = angTo(tgt.x, tgt.y), pos;
    for (let i = 0; i < 2; i++) {
      pos = predictPos(tgt, cCfg, { x: X.x + Math.cos(ang) * Se, y: X.y + Math.sin(ang) * Se });
      ang = angTo(pos.x, pos.y);
    }
    return { ...pos, ang };
  }

  function pickTarget(cCfg, rotate) {
    const vis = C.filter(cr => cr.state === 'swim' && cr.skin.tier !== 5 && isVis(cr));
    const list = vis.filter(cr => !w.some(hk => hk.state === 'out' && hk._aim === cr));
    list.sort((a0, b0) => prio(b0) - prio(a0));
    for (const cr of list) {
      const aim = predictAim(cr, cCfg, rotate);
      if (aim.inBounds) return { crab: cr, aim, vis };
    }
    return { crab: null, aim: null, vis };
  }

  __H._bind({
    getState: () => ({
      coins: g.coins,
      caught: g.caught,
      bossActive: !!M,
      bossCountdown: M ? 0 : Math.max(0, Math.ceil(j)),
      dexCount: Object.keys(g.dex).filter(k => g.dex[k] > 0).length,
      dexTotal: t.length,
    }),
    getSkins: () => t.map(({ id, mult, tier }) => ({ id, mult, tier })),
    unlockAudio: () => { if (x !== 'loading') b.unlock(); },
    setCoins(v) { g.coins = Math.max(0, Math.floor(Number(v) || 0)); W = 1; _(); },
    addCoins(d0) {
      d0 = Math.floor(Number(d0) || 0);
      g.coins = Math.max(0, g.coins + d0); W = 1;
      if (d0 > 0) { Ee(c / 2, l / 2, 16); Q('+' + d0, c / 2, 340, { size: 46, fill: '#ff0' }); }
      _();
    },
    welfare() { ensurePlay(); Ne(); },
    setBets(list) { n.splice(0, n.length, ...list); g.betIdx = h(g.betIdx, 0, n.length - 1); _(); },
    spawnBoss(cnt = 1) {
      ensurePlay();
      cnt = Math.max(1, Math.min(20, Math.floor(cnt) || 1));
      const sk = t.find(it => it.tier === 4);
      for (let i = 0; i < cnt; i++) {
        const dir = i === 0 ? (Math.random() < 0.5 ? 1 : -1) : (i % 2 ? -1 : 1);
        const boss = Ae(sk, cnt === 1 ? 290 : 170 + (i % 5) * 65, dir);
        Object.assign(boss, { amp: 30, freq: 0.6, scale: 1, vx: dir * sk.speed });
        boss.x = dir > 0 ? 20 - Math.floor(i / 2) * 200 : c - 20 + Math.floor(i / 2) * 200;
        if (i === 0) M = boss;
      }
      we(cnt > 1 ? '[BOSS] ' + cnt + 'x UNSAFE CRAB' : '[BOSS] UNSAFE CRAB');
      b.play('godzilla');
      if (!__H.cfg.cleanMode) P = 1;
    },
    spawn(id, cnt = 1) {
      ensurePlay();
      const sk = t.find(it => it.id === id);
      if (!sk) return;
      if (sk.tier === 4) { this.spawnBoss(cnt); return; }
      cnt = Math.max(1, Math.min(30, Math.floor(cnt) || 1));
      const dir = Math.random() < 0.5 ? 1 : -1, by = p(140, 460);
      for (let i = 0; i < cnt; i++) {
        const cr = Ae(sk, cnt === 1 ? by : h(by + p(-55, 55), 110, 500), dir);
        cr.x = dir > 0 ? -20 - i * 80 : c + 20 + i * 80;
      }
      Q('SPAWN: ' + sk.id + (cnt > 1 ? ' x' + cnt : ''), c / 2, 165, { size: 30, fill: '#4296fa', font: ue });
    },
    spawnRare() {
      ensurePlay();
      t.filter(it => it.tier === 3).forEach((sk, i) => {
        const dir = i % 2 ? -1 : 1, cr = Ae(sk, 130 + i * 48, dir);
        cr.x = dir > 0 ? -20 - (i % 3) * 90 : c + 20 + (i % 3) * 90;
      });
      Q('SPAWN: Tier3 Rare Pack', c / 2, 165, { size: 36, fill: '#ffd700', font: ue });
    },
    catchAll() {
      ensurePlay();
      const list = C.filter(cr => cr.state === 'swim' && cr.skin.tier !== 5);
      if (!list.length) { Q('No valid targets', c / 2, 260, { size: 26, fill: '#ccc', font: ue }); return; }
      const bet = n[g.betIdx];
      for (const cr of list) Re({ bet, x: cr.x, y: cr.y }, cr);
    },
    unlockDex() {
      for (const sk of t) if (!g.dex[sk.id]) g.dex[sk.id] = 1;
      _();
      Q('UNLOCK ALL (' + t.length + '/' + t.length + ')', c / 2, 240, { size: 34, fill: '#4ade80', font: ue });
    },
    nextBg() { B = (xe + 1) % e.bgs.length; V = 0; },
    resetSave() {
      __H.cfg.autoFish = false; __H.cfg.autoFire = false;
      for (const hk of w) if (hk.crab) hk.crab.state = 'gone';
      w.length = 0; H = 0; U = 0;
      Object.assign(g, { coins: 500, betIdx: Math.min(3, n.length - 1), caught: 0, welfare: 0, dex: {} });
      try { localStorage.removeItem(de); } catch {}
      _();
      Q('PROFILE RESET', c / 2, 260, { size: 32, fill: '#ff0', font: ue });
    },
    drawOverlay(cCfg) {
      if (!cCfg.espBox && !cCfg.espInfo && !cCfg.espLines) return;
      const tip = Ce(), colors = ['#4ade80', '#4ade80', '#4296fa', '#ffd700', '#ff3b3b', '#e040fb'];
      d.save(); d.font = 'bold 12px Consolas,"Courier New",monospace'; d.textAlign = 'center';
      for (const cr of C) {
        if (cr.state !== 'swim') continue;
        const sk = cr.skin, sz = sk.size * cr.scale, hw = sz * 0.42, hh = sz * 0.3;
        const bx = cr.x - hw, by = cr.y - hh, col = colors[sk.tier] || '#4ade80';
        if (cCfg.espLines && (sk.tier === 4 || sk.tier === 3)) {
          d.strokeStyle = col; d.lineWidth = sk.tier === 4 ? 1.8 : 1.1; d.globalAlpha = 0.72;
          d.beginPath(); d.moveTo(tip.x, tip.y); d.lineTo(cr.x, cr.y); d.stroke(); d.globalAlpha = 1;
        }
        if (cCfg.espBox) {
          d.lineWidth = 3; d.strokeStyle = 'rgba(0,0,0,.75)'; d.strokeRect(bx, by, hw * 2, hh * 2);
          d.lineWidth = 1.25; d.strokeStyle = col; d.strokeRect(bx, by, hw * 2, hh * 2);
        }
        if (cCfg.espInfo) {
          const tag = sk.id + (sk.mult > 0 ? ' [x' + sk.mult + ']' : ' [-x' + (-sk.mult) + ']');
          d.lineWidth = 3; d.strokeStyle = 'rgba(0,0,0,.88)'; d.strokeText(tag, cr.x, by - 5);
          d.fillStyle = col; d.fillText(tag, cr.x, by - 5);
        }
      }
      d.restore();
    },
    resolveManualShot(cx, cy, cCfg) {
      if (!cCfg.autoFish) return null;
      const rot = !cCfg.silentAim, { crab, aim } = pickTarget(cCfg, rot);
      return crab ? { x: aim.x, y: aim.y, crab, ang: rot ? aim.ang : undefined } : null;
    },
    preRender(cCfg) {
      if (cCfg.cleanMode) {
        P = F = I = L = R = z = N = 0;
        if (B >= 0) { xe = B; B = -1; V = 0; }
        Object.assign(Y, { x: -200, y: -200, tx: -200, ty: -200, wait: 9, click: 0 });
        wasClean = true;
      } else if (wasClean) {
        Y.wait = 0;
        wasClean = false;
      }
    },
    tick(dt, cCfg) {
      if (x !== 'play' || G || !cCfg.autoFish) return;

      const rot = !cCfg.silentAim, { crab, aim, vis } = pickTarget(cCfg, rot);
      if (crab) {
        if (rot) O = aim.ang;
        if (cCfg.autoFire && A <= 0 && w.length < (cCfg.rapidFire ? 24 : 4)) {
          __H._inAuto = true;
          try { const hk = Pe(aim.x, aim.y); if (hk) hk._aim = crab; } finally { __H._inAuto = false; }
        }
      } else if (rot && vis.length) {
        vis.sort((a0, b0) => prio(b0) - prio(a0));
        O = predictAim(vis[0], cCfg, true).ang;
      }
    },
  });
})();
