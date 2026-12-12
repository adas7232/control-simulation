/* Animation player for simulate(..., { animate: { world, draw } }).
   draw(g, s, t) is called each frame: s holds every state and output at time t,
   g draws in world units (metres, radians …) with y pointing up. */
(function (G) {
  'use strict';
  const INK = '#1f2937', BLUE = '#2563eb';

  function makeG(ctx, W, H, world) {
    const [x0, x1, y0, y1] = world;
    const sc = Math.min(W / (x1 - x0), H / (y1 - y0));
    const ox = (W - (x1 - x0) * sc) / 2, oy = (H - (y1 - y0) * sc) / 2;
    const X = (x) => ox + (x - x0) * sc, Y = (y) => H - oy - (y - y0) * sc;
    const st = (o = {}, defStroke = INK) => { ctx.strokeStyle = o.color || o.stroke || defStroke; ctx.lineWidth = o.width || 2; ctx.fillStyle = o.fill || 'transparent'; ctx.setLineDash(o.dash || []); };
    const g = {
      scale: sc, world,
      line(xa, ya, xb, yb, o) { st(o); ctx.beginPath(); ctx.moveTo(X(xa), Y(ya)); ctx.lineTo(X(xb), Y(yb)); ctx.stroke(); },
      poly(pts, o = {}) { st(o); ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1])))); if (o.close || o.fill) ctx.closePath(); if (o.fill) ctx.fill(); ctx.stroke(); },
      rect(x, y, w, h, o = {}) { st(o); ctx.beginPath(); ctx.rect(X(x), Y(y + h), w * sc, h * sc); ctx.fillStyle = o.fill || '#dbeafe'; ctx.fill(); ctx.stroke(); },
      circle(x, y, r, o = {}) { st(o); ctx.beginPath(); ctx.arc(X(x), Y(y), Math.max(1, r * sc), 0, 2 * Math.PI); ctx.fillStyle = o.fill || BLUE; ctx.fill(); ctx.stroke(); },
      text(x, y, str, o = {}) { ctx.fillStyle = o.color || INK; ctx.font = (o.bold ? '600 ' : '') + (o.size || 12) + 'px system-ui, sans-serif'; ctx.textAlign = o.align || 'center'; ctx.textBaseline = 'middle'; ctx.fillText(str, X(x), Y(y)); },
      arrow(xa, ya, xb, yb, o = {}) {
        const L = Math.hypot(xb - xa, yb - ya) * sc; if (L < 2) return;
        st(o, o.color || '#dc2626'); ctx.strokeStyle = o.color || '#dc2626';
        ctx.beginPath(); ctx.moveTo(X(xa), Y(ya)); ctx.lineTo(X(xb), Y(yb)); ctx.stroke();
        const a = Math.atan2(Y(yb) - Y(ya), X(xb) - X(xa)), h = Math.min(10, L / 2);
        ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.moveTo(X(xb), Y(yb));
        ctx.lineTo(X(xb) - h * Math.cos(a - 0.4), Y(yb) - h * Math.sin(a - 0.4)); ctx.lineTo(X(xb) - h * Math.cos(a + 0.4), Y(yb) - h * Math.sin(a + 0.4)); ctx.fill();
      },
      spring(xa, ya, xb, yb, o = {}) {
        const n = o.coils || 8, w = o.amp || 0.05, dx = xb - xa, dy = yb - ya, L = Math.hypot(dx, dy) || 1e-9;
        const ux = dx / L, uy = dy / L, px = -uy, py = ux, pts = [[xa, ya]], lead = 0.12;
        pts.push([xa + ux * L * lead, ya + uy * L * lead]);
        for (let i = 0; i < 2 * n; i++) {
          const f = lead + (1 - 2 * lead) * (i + 0.5) / (2 * n), sgn = i % 2 ? -1 : 1;
          pts.push([xa + ux * L * f + px * w * sgn, ya + uy * L * f + py * w * sgn]);
        }
        pts.push([xb - ux * L * lead, yb - uy * L * lead], [xb, yb]);
        g.poly(pts, Object.assign({ width: 1.6 }, o));
      },
      damper(xa, ya, xb, yb, o = {}) { // horizontal or tilted dashpot
        const dx = xb - xa, dy = yb - ya, L = Math.hypot(dx, dy) || 1e-9, ux = dx / L, uy = dy / L, px = -uy, py = ux, w = o.amp || 0.04;
        const c0 = 0.35, c1 = 0.75, p = 0.6;
        g.line(xa, ya, xa + ux * L * c0, ya + uy * L * c0, o);
        g.poly([[xa + ux * L * c1 + px * w, ya + uy * L * c1 + py * w], [xa + ux * L * c0 + px * w, ya + uy * L * c0 + py * w], [xa + ux * L * c0 - px * w, ya + uy * L * c0 - py * w], [xa + ux * L * c1 - px * w, ya + uy * L * c1 - py * w]], o);
        g.line(xa + ux * L * p + px * w * 0.8, ya + uy * L * p + py * w * 0.8, xa + ux * L * p - px * w * 0.8, ya + uy * L * p - py * w * 0.8, Object.assign({}, o, { width: 3 }));
        g.line(xa + ux * L * p, ya + uy * L * p, xb, yb, o);
      },
      ground(xa, xb, y, o = {}) {
        g.line(xa, y, xb, y, Object.assign({ color: '#6b7280' }, o));
        const step = 12 / sc; ctx.strokeStyle = '#9ca3af'; ctx.lineWidth = 1;
        for (let x = Math.ceil(xa / step) * step; x < xb; x += step) { ctx.beginPath(); ctx.moveTo(X(x), Y(y)); ctx.lineTo(X(x) - 6, Y(y) + 6); ctx.stroke(); }
      },
      wall(x, ya, yb, o = {}) {
        g.line(x, ya, x, yb, Object.assign({ color: '#6b7280' }, o));
        const step = 12 / sc; ctx.strokeStyle = '#9ca3af'; ctx.lineWidth = 1;
        for (let y = ya; y < yb; y += step) { ctx.beginPath(); ctx.moveTo(X(x), Y(y)); ctx.lineTo(X(x) - 6, Y(y) - 6); ctx.stroke(); }
      },
    };
    return g;
  }

  class Player {
    constructor(host, r, spec, memory) {
      this.r = r; this.spec = spec; this.mem = memory;
      this.N = r.t.length; this.k = Math.min(memory.k || 0, this.N - 1); this.playing = memory.playing !== false; this.speed = memory.speed || 1;
      host.innerHTML = `<div class="anim-stage"><canvas></canvas></div>
        <div class="anim-ctl"><button class="ab play"></button><input type="range" min="0" max="${this.N - 1}" value="${this.k}">
        <span class="at"></span><select>${[0.1, 0.25, 0.5, 1, 2].map((v) => `<option value="${v}" ${v === this.speed ? 'selected' : ''}>${v}×</option>`).join('')}</select>
        <label><input type="checkbox" class="aloop" ${memory.loop !== false ? 'checked' : ''}> loop</label></div><div class="anim-err"></div>`;
      this.stage = host.querySelector('.anim-stage'); this.c = host.querySelector('canvas');
      this.btn = host.querySelector('.play'); this.rng = host.querySelector('input[type=range]'); this.lab = host.querySelector('.at');
      this.sel = host.querySelector('select'); this.lp = host.querySelector('.aloop'); this.err = host.querySelector('.anim-err');
      this.btn.onclick = () => { if (!this.playing && this.k >= this.N - 1) this.k = 0; this.playing = !this.playing; this.sync(); };
      this.rng.oninput = () => { this.k = +this.rng.value; this.playing = false; this.sync(); };
      this.sel.onchange = () => { this.speed = +this.sel.value; this.mem.speed = this.speed; };
      this.lp.onchange = () => (this.mem.loop = this.lp.checked);
      this.ro = new ResizeObserver(() => this.draw()); this.ro.observe(this.stage);
      this.last = null; this.sync();
      const tick = (ts) => {
        if (this.dead) return;
        if (this.playing && this.last !== null) {
          const tNow = this.r.t[this.k] + (ts - this.last) / 1000 * this.speed;
          let k = this.k; while (k < this.N - 1 && this.r.t[k + 1] <= tNow) k++;
          if (k >= this.N - 1) { if (this.lp.checked) k = 0; else { k = this.N - 1; this.playing = false; } }
          if (k !== this.k) { this.k = k; this.sync(); }
        }
        this.last = ts; this.raf = requestAnimationFrame(tick);
      };
      this.raf = requestAnimationFrame(tick);
    }
    frame(k) {
      const s = {}, r = this.r;
      for (const nm in r.states) s[nm] = r.states[nm][k];
      for (const nm in r) if (nm !== 't' && Array.isArray(r[nm])) s[nm] = r[nm][k];
      return s;
    }
    sync() {
      this.mem.k = this.k; this.mem.playing = this.playing;
      this.btn.textContent = this.playing ? '❚❚' : '▶'; this.rng.value = this.k;
      this.lab.textContent = 't = ' + this.r.t[this.k].toFixed(2) + ' s';
      this.draw();
    }
    draw() {
      const W = this.stage.clientWidth, H = this.stage.clientHeight; if (W < 10 || H < 10) return;
      const dpr = window.devicePixelRatio || 1, ctx = this.c.getContext('2d');
      this.c.width = W * dpr; this.c.height = H * dpr; this.c.style.width = W + 'px'; this.c.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      const s = this.frame(this.k), t = this.r.t[this.k];
      try {
        const world = typeof this.spec.world === 'function' ? this.spec.world(s, t) : (this.spec.world || [-1, 1, -1, 1]);
        this.spec.draw(makeG(ctx, W, H, world), s, t);
        this.err.textContent = '';
      } catch (e) { this.err.textContent = 'animate.draw error: ' + e.message; this.playing = false; }
    }
    destroy() { this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); }
  }
  G.AnimPlayer = Player;
})(window);
