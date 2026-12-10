'use strict';
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
// Seeded random, so every scene looks the same on every visit.
const rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const once = (el, fn, opts) => new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); fn(); } }, opts).observe(el);
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
// Document position that ignores transforms, so drifting elements don't chase themselves.
const docTop = el => { let y = 0; for (let n = el; n; n = n.offsetParent) y += n.offsetTop; return y; };
function fit(c, maxDpr) {
  const r = c.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, maxDpr), g = c.getContext('2d');
  c.width = Math.max(1, Math.round(r.width * d)); c.height = Math.max(1, Math.round(r.height * d));
  g.setTransform(d, 0, 0, d, 0, 0);
  return { g, w: r.width, h: r.height, d };
}
// Runs frame(seconds) every animation frame, but only while el (or any of several) is on screen; stop() runs when none is.
function whileVisible(els, frame, stop) {
  const seen = new Set();
  let id = 0;
  const tick = now => { frame(now / 1000); id = requestAnimationFrame(tick); };
  const io = new IntersectionObserver(es => {
    for (const e of es) e.isIntersecting ? seen.add(e.target) : seen.delete(e.target);
    cancelAnimationFrame(id);
    if (seen.size) id = requestAnimationFrame(tick); else stop?.();
  });
  [].concat(els).forEach(el => el && io.observe(el));
}
// Repeatable noise in 0–1 from two integers: lets thousands of numbers flicker on their own clocks with no state.
const hash = (a, b) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 12)) >>> 0) / 4294967296;
};
const wait = ms => new Promise(r => setTimeout(r, ms));
function sprite(size, paint) { const c = document.createElement('canvas'); c.width = c.height = size; paint(c.getContext('2d'), size); return c; }
// Digits 0–9 pre-drawn at a few brightnesses, so a screen full of them costs one drawImage each.
// levels: [[colour, glow colour or nothing], ...] from dim to bright; box: the glyph's square, in CSS px.
function atlas(box, levels) {
  const d = Math.min(devicePixelRatio || 1, 2), s = Math.ceil(box * d), c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = s * 10; c.height = s * levels.length;
  g.font = `600 ${Math.round(box * .76 * d)}px "JetBrains Mono", monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
  levels.forEach(([col, glow], L) => {
    g.fillStyle = col; g.shadowColor = glow || 'transparent'; g.shadowBlur = glow ? s * .3 : 0;
    for (let i = 0; i < 10; i++) g.fillText(i, i * s + s / 2, L * s + s / 2 + d);
  });
  return { c, s };
}

// The opening scene starts once the fonts are in (the inline head script starts it anyway after 0.7 s).
(document.fonts ? document.fonts.ready : Promise.resolve()).then(() => document.documentElement.classList.add('go'));

/* ── Hero: pointing at GitHub or LinkedIn turns the name and the caption into its words, tile by tile ── */
// Widths of each character as set in host's font, kerning included, in em.
function advances(host, text) {
  const probe = document.createElement('span'), range = document.createRange(), xs = [];
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
  probe.textContent = text;
  host.append(probe);
  for (let i = 0; i < text.length; i++) {
    range.setStart(probe.firstChild, i); range.setEnd(probe.firstChild, i + 1);
    xs.push(range.getBoundingClientRect().left);
  }
  xs.push(probe.getBoundingClientRect().right);
  const em = parseFloat(getComputedStyle(probe).fontSize);
  probe.remove();
  return xs.slice(1).map((x, i) => (x - xs[i]) / em);
}
// Each text on a board is its own row of tiles, laid over the original. Changing text turns the old tiles away
// into the background and the new ones in, in one left-to-right wave: at any spot the old letter is gone before
// the new one shows, so two texts never overlap. Returns show(key).
const GONE_MS = 600; // longest turn-away (styles.css: 320 ms wave + 240 ms turn), plus a margin
function board(el) {
  const orig = el.textContent, memo = {}, layers = {};
  const widths = s => (memo[s] ||= advances(el, s));
  const W = widths(orig).reduce((a, b) => a + b, 0) || 1;
  const make = (text, over) => {
    const row = document.createElement('span'), w = widths(text);
    row.className = over ? 'tiles over off' : 'tiles';
    row.setAttribute('aria-hidden', 'true');
    let x = 0;
    for (let i = 0; i < text.length; i++) {
      const t = document.createElement('span');
      t.textContent = text[i] === ' ' ? '\u00a0' : text[i];
      t.style.width = w[i].toFixed(4) + 'em';
      t.style.setProperty('--x', ((x + w[i] / 2) / W).toFixed(3)); // where it sits in the wave
      x += w[i];
      row.append(t);
    }
    return row;
  };
  const sr = document.createElement('span');
  sr.className = 'sr'; sr.textContent = orig;
  layers[orig] = make(orig, false);
  el.textContent = '';
  el.append(sr, layers[orig]);
  for (const key of ['github', 'linkedin']) {
    const s = el.dataset[key];
    if (s && !layers[s]) el.append(layers[s] = make(s, true));
  }
  let shown = orig;
  return key => {
    const text = key ? el.dataset[key] ?? orig : orig;
    if (text === shown) return;
    const prev = layers[shown], next = layers[text]; // "" has no tiles: the old text just turns away, or nothing does
    if (prev) { prev.classList.add('gone'); prev.goneAt = performance.now(); }
    if (next) {
      // Fully turned away: jump round to the near side so it turns in the same way as the others.
      if (next.classList.contains('gone') && performance.now() - next.goneAt > GONE_MS) {
        next.classList.add('snap', 'off'); next.classList.remove('gone');
        void next.offsetWidth;
        next.classList.remove('snap');
      }
      next.classList.remove('gone', 'off');
    }
    shown = text;
  };
}
const links = $('.hero-links');
let boards = [], returnFrame = 0;
// key: 'github', 'linkedin', or nothing for the name. The pair swings, the chosen circle comes forward.
const say = key => {
  cancelAnimationFrame(returnFrame);
  links.closest('.hero-inner').classList.toggle('profiles-returning', !key);
  if (key) links.dataset.on = key; else delete links.dataset.on;
  $$('.orb', links).forEach(o => o.classList.toggle('on', o.dataset.key === key));
  boards.forEach(show => show(key));
};
// Coalesce a leave and enter between the two links in the same frame.
const unsay = () => { cancelAnimationFrame(returnFrame); returnFrame = requestAnimationFrame(() => say()); };
// Measure only once the real fonts are in, or the tiles would keep the fallback font's widths.
Promise.all(['850 100px Archivo', 'italic 400 40px "Instrument Serif"'].map(f => document.fonts?.load(f)))
  .catch(() => {})
  .then(() => {
    boards = $$('[data-board]').map(board);
    const name = $('.hero-name');
    const fitName = () => {
      const row = name.querySelector('.line:last-child .tiles');
      const naturalEm = row.getBoundingClientRect().width / parseFloat(getComputedStyle(name).fontSize);
      // Keep room for the last glyph's ink even with tight tracking or a wide fallback font.
      const available = Math.floor(name.clientWidth / (naturalEm + .12));
      if (available > 0 && name.style.getPropertyValue('--name-fit') !== available + 'px')
        name.style.setProperty('--name-fit', available + 'px');
    };
    fitName();
    new ResizeObserver(fitName).observe($('.hero-top'));
  });
$$('.orb', links).forEach(o => {
  o.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') say(o.dataset.key); });
  o.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') unsay(); });
  o.addEventListener('focus', () => { if (o.matches(':focus-visible')) say(o.dataset.key); });
  o.addEventListener('blur', unsay);
});

/* ── Low-poly forests and mountains ── */
const PAL = {
  mtn:   { lit: '#3b3c5a', shade: '#2c2d45' },
  far:   { lit: '#2b3c38', shade: '#22312e', ground: '#22312e' },
  near:  { lit: '#1c2a24', shade: '#16211c', ground: '#141d19' },
  floor: { lit: '#1a2721', shade: '#17221d', ground: '#141d19' },
  dmtn:  { lit: '#4b3f66', shade: '#2c2544' },
  dfar:  { lit: '#22352e', shade: '#1a2924', ground: '#1f2d26' },
};
const poly = (pts, fill) => `<polygon points="${pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="${fill}"/>`;

// Tree layers take the shape of their own box, so a wide strip gets more trees instead of
// bigger ones cut flat at the top. Mountains keep a 1000-wide box. Re-planted when the window size changes.
function plant(svg) {
  const H = 300, P = PAL[svg.dataset.tone], r = rng(+svg.dataset.seed), box = svg.getBoundingClientRect();
  const W = P.ground && box.height ? Math.max(1000, Math.round(H * box.width / box.height)) : 1000, n = Math.round(svg.dataset.trees * W / 1000);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMax slice');
  let out = '';
  if (!P.ground) {
    for (let i = 0; i < n; i++) {
      const x = (i + r() * .7) * W / (n - 1) - 50, h = H * (.42 + r() * .5), w = h * (.8 + r() * .5);
      const top = [x, H - h], foot = [x + w * (r() * .3 - .1), H];
      out += poly([[x - w, H], top, foot], P.lit) + poly([top, [x + w, H], foot], P.shade);
    }
    // The finale's ridge carries a beacon above the highest summit.
    if (svg.dataset.summit) {
      const sx = W * svg.dataset.summit, top = [sx, H * .03], foot = [sx + 12, H];
      out += poly([[sx - H * 1.05, H], top, foot], P.lit) + poly([top, [sx + H * 1.1, H], foot], P.shade) +
        '<defs><radialGradient id="beacon-glow"><stop offset="0" stop-color="#fff3cf"/><stop offset=".2" stop-color="#ffcf7a" stop-opacity=".8"/><stop offset="1" stop-color="#ffb547" stop-opacity="0"/></radialGradient></defs>' +
        `<g class="beacon"><circle cx="${sx}" cy="${top[1]}" r="74" fill="url(#beacon-glow)"/><circle cx="${sx}" cy="${top[1]}" r="3.5" fill="#fffaf0"/></g>`;
    }
  } else {
    const trees = Array.from({ length: n }, () => ({ x: r() * (W + 80) - 40, h: H * (.42 + r() * .5) })), rs = rng(+svg.dataset.seed + 500);
    for (const { x, h } of trees) {
      const base = H - 14, w = h * .5;
      // --sw, --sd: this tree's sway period and phase; --gx: where it stands, so a gust reaches it in turn (styles.css)
      out += `<g class="tree" style="--sw:${(3.6 + rs() * 3).toFixed(2)}s;--sd:${(-rs() * 7).toFixed(2)}s;--gx:${clamp01(x / W).toFixed(3)}">`;
      for (let t = 0; t < 3; t++) {
        const top = base - h + t * h * .24, bot = top + h * .42, hw = w * (.28 + t * .12), mid = [x, bot - h * .05];
        out += poly([[x, top], [x - hw, bot], mid], P.lit) + poly([[x, top], mid, [x + hw, bot]], P.shade);
      }
      out += '</g>';
    }
    const g = [[0, H]];
    for (let x = 0; x < W + 125; x += 125) g.push([Math.min(x, W), H - 18 - r() * 22]);
    out += poly([...g, [W, H]], P.ground);
  }
  svg.innerHTML = out;
}

/* ── The finale's ground: Rarity's pixel mine, with gems in the colours of its logo ── */
const GEMS = ['#fef4c0', '#facf43', '#fea348', '#fd729d', '#ee54bc', '#bd50fc', '#8f43fe', '#6e34ed'];
$$('svg.dawn-mine').forEach(svg => {
  const C = 160, R = 18, r = rng(+svg.dataset.seed), paths = {};
  const cell = (x, y, c) => { paths[c] = (paths[c] || '') + `M${x} ${y}h1v1h-1z`; };
  let gems = '';
  for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) {
    const v = r();
    if (y === 0 || (y === 1 && v < .35)) cell(x, y, v < .5 ? '#1f2d26' : '#24352d'); // grass line, same green as the forest's ground
    else if (y > 2 && v < .012) gems += `<rect class="gem" x="${x}" y="${y}" width="1" height="1" fill="${GEMS[(r() * GEMS.length) | 0]}" style="animation-delay:${(-r() * 3.4).toFixed(2)}s"/>`;
    else if (v < .3) cell(x, y, '#2e2622');
    else if (v < .48) cell(x, y, '#231d1a');
  }
  svg.setAttribute('viewBox', `0 0 ${C} ${R}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMin slice');
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.innerHTML = `<rect width="${C}" height="${R}" fill="#1a1411"/>` + Object.entries(paths).map(([c, d]) => `<path fill="${c}" d="${d}"/>`).join('') + gems;
});

/* ── Flowers bloom around the game window ── */
const PETALS = ['#f2c49b', '#e79aa6', '#e4eda2', '#f1ece0', '#c7a8e6'];
function flower(r) {
  const c = PETALS[Math.floor(r() * PETALS.length)];
  const pt = (a, rad) => `${(20 + Math.cos(a) * rad).toFixed(1)},${(20 + Math.sin(a) * rad).toFixed(1)}`;
  let s = '<svg viewBox="0 0 40 60"><path d="M20 60V26" stroke="#4d6b45" stroke-width="2.2"/>' +
    '<polygon points="20,48 7,39 20,41" fill="#5f8452"/><polygon points="20,42 33,33 20,37" fill="#4d6b45"/>';
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 - Math.PI / 2;
    s += `<polygon points="20,20 ${pt(a - .72, 10)} ${pt(a, 16)}" fill="${c}"/>` +
         `<polygon points="20,20 ${pt(a, 16)} ${pt(a + .72, 10)}" fill="${c}" opacity=".7"/>`;
  }
  const hex = Array.from({ length: 6 }, (_, i) => pt(i / 6 * Math.PI * 2, 4.2)).join(' ');
  return s + `<polygon points="${hex}" fill="#3a2a1d"/></svg>`;
}
$$('[data-bloom]').forEach(stage => {
  const box = $('.flowers', stage), r = rng(7), spots = [], k = Math.max(.55, Math.min(1, stage.clientWidth / 900));
  // Two staggered rows along the bottom edge, then vines climbing both sides.
  for (let i = 0; i < 30; i++) spots.push({ x: -4 + i * 108 / 29 + (r() - .5) * 4, y: 100, side: 0, lift: .62 + r() * .38 });
  for (let i = 0; i < 7; i++) for (const side of [-1, 1]) spots.push({ x: side < 0 ? 0 : 100, y: 100 - i * 9 - r() * 4, side });
  for (const s of spots) {
    const w = ((s.side ? 30 : 36) + r() * 34) * k, h = w * 1.5, el = document.createElement('span');
    const delay = Math.abs(s.x - 50) * 14 + (s.side ? 450 + (100 - s.y) * 14 : 0) + r() * 120;
    el.className = 'flower';
    el.style.cssText = `left:calc(${s.x}% + ${s.side * w * .38}px);top:calc(${s.y}% + ${s.side ? 0 : h * s.lift}px);width:${w}px;--d:${delay | 0}ms;--rot:${(r() * 60 - 30) | 0}deg`;
    el.innerHTML = flower(r);
    box.append(el);
  }
  once(stage, () => stage.classList.add('bloomed'), { threshold: .35 });
});

/* ── Night in the forest: fireflies, a gust now and then, a shy fox, a cricket ── */
const hero = $('.hero'), climb = $('.climb');
const GLOW = sprite(64, (g, s) => {
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, 'rgba(246,252,196,1)'); gr.addColorStop(.2, 'rgba(228,237,162,.5)'); gr.addColorStop(1, 'rgba(228,237,162,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
});
// Fireflies drift on slow sine paths and blink on their own clocks. data-flies = count, then the band they keep to.
const swarms = $$('canvas.flies').map((c, k) => {
  const [n, y0, y1] = c.dataset.flies.split(' ').map(Number), r = rng(61 + k * 17);
  return {
    c, box: null, leaves: [],
    flies: Array.from({ length: n }, () => ({ x: r(), y: y0 + r() * (y1 - y0), ax: 16 + r() * 40, ay: 8 + r() * 24, fx: .03 + r() * .07, fy: .04 + r() * .09, ph: r() * 6.3, cyc: 2.2 + r() * 3.8, off: r() * 9, s: .65 + r() * .7 })),
  };
});
let gustAt = -99;
// How far the gust has carried something standing at x (0–1 across), in px: quickly there, slowly back.
const gustPush = (t, x) => { const u = (t - gustAt - x * 1.3) / 3.4; return u > 0 && u < 1 ? 70 * Math.sin(Math.PI * Math.sqrt(u)) ** 2 : 0; };
function drawSwarm(o, t) {
  if (!o.box) return;
  const { g, w, h } = o.box, n = o.flies.length * (w < 700 ? .6 : 1);
  g.clearRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const f = o.flies[i], q = ((t + f.off) % f.cyc) / f.cyc, glow = q < .34 ? Math.sin(q / .34 * Math.PI) : 0, push = gustPush(t, f.x);
    const x = f.x * w + f.ax * Math.sin(t * f.fx * 6.283 + f.ph) + push * f.s, y = f.y * h + f.ay * Math.sin(t * f.fy * 6.283 + f.ph * 1.7) - push * .15;
    const sz = 30 * f.s * (.55 + .45 * glow);
    g.globalAlpha = .1 + .85 * glow;
    g.drawImage(GLOW, x - sz / 2, y - sz / 2, sz, sz);
  }
  // Leaves the gust carries across
  g.fillStyle = '#5b6d42';
  o.leaves = o.leaves.filter(l => {
    const a = t - l.t0;
    if (a < 0) return true;
    const x = l.x + l.vx * a, y = l.y * h + l.vy * a + 14 * Math.sin(a * 5 + l.ph);
    if (x > w + 30) return false;
    g.globalAlpha = .8;
    g.save(); g.translate(x, y); g.rotate(l.ph + a * l.spin);
    g.beginPath(); g.moveTo(-5, 0); g.lineTo(0, -2); g.lineTo(5, 0); g.lineTo(0, 2); g.fill();
    g.restore();
    return true;
  });
  g.globalAlpha = 1;
}
function gust() {
  gustAt = performance.now() / 1000;
  // Restarting the class restarts the trees' lean (styles.css .gust .tree)
  for (const el of [hero, climb]) { el.classList.remove('gust'); void el.offsetWidth; el.classList.add('gust'); }
  for (const o of swarms) for (let i = 0; i < 9; i++) {
    const r = Math.random;
    o.leaves.push({ t0: gustAt + r() * 1.2, x: -20 - r() * 60, y: .25 + r() * .6, vx: 300 + r() * 320, vy: -18 + r() * 36, ph: r() * 6, spin: 3 + r() * 6 });
  }
  setTimeout(gust, 12000 + Math.random() * 14000);
}

let heroOn = true;
new IntersectionObserver(([e]) => { heroOn = e.isIntersecting; }).observe(hero);
// The fox trots out from one side, stops to look around, then bolts for the other side.
const fox = $('.fox');
// Percentages are shared by the drawn hillside and the fox's foot position. Resizing
// the window mid-run scales both together, even on the steeper parts of the bank.
const trail = [[0,60],[12,46],[24,51],[39,33],[52,43],[63,37],[78,54],[90,42],[100,48]];
$('#trail-ground').setAttribute('d', 'M' + trail.map(([x, y]) => x + ',' + y).join('L') + 'V100H0Z');
function trailHeight(x) {
  const i = trail.findIndex(point => point[0] >= x);
  if (i <= 0) return i === 0 ? trail[0][1] : trail[trail.length - 1][1];
  const [x0,y0] = trail[i-1], [x1,y1] = trail[i];
  return y0 + (y1-y0) * (x-x0) / (x1-x0);
}
async function foxTrip() {
  const dir = Math.random() < .5 ? 1 : -1;
  const from = dir > 0 ? -8 : 108, to = 100 - from, stop = 20 + Math.random() * 60;
  const speed = Math.max(8, 8000 / hero.clientWidth);
  const go = (a, b, v, ease) => {
    const corners = trail.map(([x]) => x).filter(x => x > Math.min(a,b) && x < Math.max(a,b));
    if (a > b) corners.reverse();
    const frames = [a, ...corners, b].map(x => ({
      left: x + '%', bottom: (100 - trailHeight(x)) + '%', offset: (x - a) / (b - a)
    }));
    return fox.animate(frames, { duration: Math.abs(b-a) / v * 1000, easing: ease, fill: 'forwards' });
  };
  fox.style.scale = dir > 0 ? '' : '-1 1';
  fox.classList.add('out', 'run');
  const trot = go(from, stop, speed, 'cubic-bezier(.3,.2,.6,1)');
  await trot.finished;
  fox.classList.replace('run', 'look');
  await wait(1100 + Math.random() * 1400);
  fox.classList.replace('look', 'dash');
  const bolt = go(stop, to, speed * 3.6, 'cubic-bezier(.6,0,.9,.5)');
  await bolt.finished;
  fox.classList.remove('out', 'dash');
  trot.cancel(); bolt.cancel();
}
async function foxLoop() {
  await wait(4500);
  for (;;) {
    while (!heroOn || document.hidden) await wait(2500);
    await foxTrip();
    await wait(20000 + Math.random() * 22000);
  }
}
// The cricket hops along the line above the index: short arcs, a pause, sometimes a turn.
const cricket = $('.cricket'), indexNav = $('.index');
async function cricketLoop() {
  await wait(3500);
  let x = indexNav.clientWidth * (.15 + Math.random() * .3), dir = 1;
  cricket.style.translate = `${x}px 0`;
  cricket.classList.add('out');
  for (;;) {
    await wait(1400 + Math.random() * 4200);
    if (!heroOn || document.hidden) continue;
    const W = indexNav.clientWidth, step = () => x + dir * (26 + Math.random() * 64);
    if (Math.random() < .18) dir = -dir;
    let x1 = step();
    if (x1 < 8 || x1 > W - 26) { dir = -dir; x1 = step(); }
    const up = 12 + Math.random() * 16, ms = 380 + Math.random() * 120;
    cricket.style.scale = dir > 0 ? '' : '-1 1';
    cricket.style.translate = `${x1}px 0`;
    cricket.animate([{ translate: `${x}px 0` }, { translate: `${x1}px 0` }], { duration: ms });
    await cricket.animate([
      { transform: 'none', easing: 'cubic-bezier(.2,.7,.4,1)' }, { transform: `translateY(${-up}px)`, easing: 'cubic-bezier(.6,0,.8,.3)' }, { transform: 'none' },
    ], { duration: ms }).finished;
    x = x1;
  }
}

/* ── Rarity's ground: the game's own dirt, with gems glinting in it ── */
const GP = () => innerWidth <= 700 ? 3 : 4; // CSS px per game pixel; styles.css .dirt --gp says the same
// 1 px per game pixel, 160 square, repeats without a seam; styles.css .dirt shows the same file
const DIRT = new Image(), DIRT_SIZE = 160;
DIRT.src = 'assets/rarity-dirt.png';
const dirt = $('.dirt');
if (dirt) {
  // A few gems in the dirt, on the game-pixel grid, glinting on their own clocks (styles.css .dirt i)
  const r = rng(808);
  for (let i = 0; i < 26; i++) {
    const gem = document.createElement('i');
    gem.style.cssText = `left:round(${(2 + r() * 96).toFixed(2)}%, var(--gp));top:round(${(1 + r() * 98).toFixed(2)}%, var(--gp));color:${GEMS[(r() * GEMS.length) | 0]};animation-delay:${(-r() * 4.8).toFixed(2)}s`;
    dirt.append(gem);
  }
}

/* ── The sky: colour and light follow the scroll from world to world ── */
const sky = $('.sky');
const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
let skyKeys = [], lastSky = '';
function cacheSky() {
  const vh = innerHeight;
  skyKeys = $$('[data-sky]').flatMap(sec => {
    const [a, b] = sec.dataset.sky.split(' ').map(hex), v = [...a, ...b, ...sec.dataset.glow.split(' ').map(Number)];
    const top = docTop(sec), h = sec.offsetHeight, m = Math.min(h / 2, vh * .45);
    // data-sky-at: where this colour is reached and where it starts to go, in screen heights (see index.html)
    const [i, o] = (sec.dataset.skyAt || '').split(' ').map(parseFloat);
    return [{ y: top + (isNaN(i) ? m : i * vh), v }, { y: top + h - (isNaN(o) ? m : o * vh), v }];
  }).sort((p, q) => p.y - q.y);
}
function updateSky() {
  if (!skyKeys.length) return;
  const y = scrollY + innerHeight / 2, i = skyKeys.findIndex(k => k.y > y);
  let v;
  if (i === 0) v = skyKeys[0].v;
  else if (i < 0) v = skyKeys[skyKeys.length - 1].v;
  else {
    const A = skyKeys[i - 1], B = skyKeys[i], t = smooth(0, 1, (y - A.y) / (B.y - A.y));
    v = A.v.map((n, k) => n + (B.v[k] - n) * t);
  }
  const css = `radial-gradient(${v[12].toFixed(1)}% ${v[13].toFixed(1)}% at ${v[10].toFixed(1)}% ${v[11].toFixed(1)}%, rgba(${v[6] | 0},${v[7] | 0},${v[8] | 0},${v[9].toFixed(3)}), transparent), ` +
    `linear-gradient(rgb(${v[0] | 0},${v[1] | 0},${v[2] | 0}), rgb(${v[3] | 0},${v[4] | 0},${v[5] | 0}))`;
  if (css !== lastSky) sky.style.background = lastSky = css;
}

/* ── Reveal: each showcase fades up into its world as it comes on screen, like a slide coming in — tied to the scroll ── */
const reveals = $$('[data-reveal]').map(el => ({ el, y: 0, k: -1 }));
function cacheReveal() { for (const r of reveals) r.y = docTop(r.el); }
function updateReveal() {
  const vh = innerHeight;
  for (const r of reveals) {
    const k = smooth(vh * 1.02, vh * .6, r.y - scrollY);
    if (Math.abs(k - r.k) < .002) continue;
    r.k = k;
    r.el.style.opacity = k.toFixed(3);
    r.el.style.translate = k > .999 ? '' : `0 ${((1 - k) * 56).toFixed(1)}px`;
  }
}

/* ── Drift: titles slide, frames settle, tiles move at different speeds — all tied to the scroll ── */
const drifts = $$('[data-drift]').map(el => { const [kind, amt] = el.dataset.drift.split(' '); return { el, kind, amt: +amt, y: 0 }; });
function cacheDrift() { for (const d of drifts) d.y = docTop(d.el) + d.el.offsetHeight / 2; }
function updateDrift() {
  const vh = innerHeight, mid = scrollY + vh / 2, k = innerWidth <= 700 ? .6 : 1, strip = innerWidth <= 820;
  for (const d of drifts) {
    const p = (d.y - mid) / vh;
    if (p < -1.7 || p > 1.7) continue;
    const q = Math.max(-1.2, Math.min(1.2, p));
    // A frame holding a running game stays put; phone tiles sit in a swipe strip on small screens.
    if ((d.kind === 's' && d.el.querySelector('.playing')) || (d.kind === 'y' && strip && d.el.classList.contains('phone'))) { d.el.style.transform = ''; continue; }
    d.el.style.transform =
      d.kind === 'x' ? `translate3d(${(q * d.amt * k).toFixed(2)}vw,0,0)` :
      d.kind === 'y' ? `translate3d(0,${(q * d.amt * k).toFixed(2)}vh,0)` :
      `scale(${(1 - Math.max(0, q) * d.amt).toFixed(4)})`;
  }
}

/* ── Transition bands. pixelate: the forest breaks into pixels and the game's dirt fills in from below.
   digits: the dirt thins out cell by cell while numbers light up in it, more and more, flickering like a terminal. ── */
const FOREST_PX = ['#1d2b25', '#24352d'], BAND_GEMS = ['#ffb547', '#6fe0e8', '#fd729d', '#bd50fc'];
// Amber terminal figures: dim, lit, and now and then a bright one with a glow
const NUM_LEVELS = [['rgba(170,118,52,.6)'], ['#e9a94a'], ['#fff1cc', 'rgba(255,184,80,.95)']];
const rarity = $('.rarity'), bands = $$('.band canvas').map(c => ({ el: c.parentNode, c, mode: c.parentNode.dataset.band }));
let numAtlas = null;
function sizeBands() {
  const px = GP();
  for (const b of bands) {
    Object.assign(b, fit(b.c, 2));
    b.px = px; b.cell = px * 5;
    b.cols = Math.ceil(b.w / b.cell); b.rows = Math.ceil(b.h / b.cell);
    const r = rng(b.mode.length * 97 + 13), n = b.cols * b.rows;
    b.thr = Float32Array.from({ length: n }, r); b.hash = Float32Array.from({ length: n }, r); b.num = Float32Array.from({ length: n }, r);
    b.pat = DIRT.complete && DIRT.naturalWidth ? b.g.createPattern(DIRT, 'repeat') : null;
  }
  numAtlas = atlas(px * 5, NUM_LEVELS);
  alignDirt();
}
// The bands' dirt lines up with the Rarity section's own, game pixel for game pixel.
function alignDirt() {
  const px = GP(), S = DIRT_SIZE * px, top = docTop(rarity);
  for (const b of bands) b.pat?.setTransform(new DOMMatrix([px, 0, 0, px, 0, (((top - docTop(b.el)) % S) + S) % S]));
}
// The dirt may arrive after the bands are first drawn: fill them with it then
DIRT.onload = () => {
  if (!bands[0]?.g) return;
  for (const b of bands) b.pat = b.g.createPattern(DIRT, 'repeat');
  alignDirt(); drawBands(false); drawBands(true);
};
function drawBand(b, p, t) {
  const { g, cell, cols, rows, px } = b, top = b.el.getBoundingClientRect().top, dig = b.mode === 'digits';
  // Only the rows on screen (all of them when nothing moves)
  const ya = reduce ? 0 : Math.max(0, Math.floor(-top / cell)), yb = reduce ? rows : Math.min(rows, Math.ceil((innerHeight - top) / cell));
  g.clearRect(0, 0, b.w, b.h);
  if (ya >= yb) return;
  const front = y => dig ? (y + .5) / rows + (p - .5) * .3 : (y + .5) / rows * 1.3 - .15 + (p - .5) * .45;
  // The dirt: one path of cells, filled with the game's tile
  g.beginPath();
  for (let y = ya; y < yb; y++) {
    const v = front(y);
    for (let x = 0; x < cols; x++) if (dig ? v < .12 + b.thr[y * cols + x] * .82 : v > b.thr[y * cols + x]) g.rect(x * cell, y * cell, cell, cell);
  }
  g.imageSmoothingEnabled = false; g.fillStyle = b.pat || '#211710'; g.fill();
  for (let y = ya; y < yb; y++) {
    const v = front(y);
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x, h = b.hash[i];
      if (dig) {
        // A few numbers near the top, more and more further down; each one changes and blinks on its own clock
        if (v < b.num[i] * .96 - .04) continue;
        const s = hash(i, Math.floor(t * (.8 + h * 5) + h * 97));
        if (s < .3) continue;
        g.drawImage(numAtlas.c, ((s * 1e4) % 10 | 0) * numAtlas.s, (s > .93 ? 2 : s > .62 ? 1 : 0) * numAtlas.s, numAtlas.s, numAtlas.s, x * cell, y * cell, cell, cell);
        continue;
      }
      const d = v - b.thr[i];
      if (d <= 0 && d > -.22) { g.globalAlpha = 1 + d / .22; g.fillStyle = FOREST_PX[h < .5 ? 0 : 1]; g.fillRect(x * cell, y * cell, cell, cell); }
      else if (d > 0 && d < .5 && h > .975) {
        // A gem in the dirt: a plus of five game pixels
        g.globalAlpha = 1; g.fillStyle = BAND_GEMS[Math.floor(h * 4000) % 4];
        g.fillRect(x * cell + px, y * cell + px * 2, px * 3, px); g.fillRect(x * cell + px * 2, y * cell + px, px, px * 3);
      }
    }
  }
  g.globalAlpha = 1;
}
// moving: the digits band, which flickers on its own clock; the pixel band only changes with the scroll.
function drawBands(moving, t = 0) {
  for (const b of bands) {
    if ((b.mode === 'digits') !== moving) continue;
    const r = b.el.getBoundingClientRect();
    if (!reduce && (r.bottom < 0 || r.top > innerHeight)) continue;
    drawBand(b, reduce ? .5 : clamp01((innerHeight - r.top) / (innerHeight + r.height)), t);
  }
}

/* ── The lower worlds' backdrop: one fixed canvas over the sky. The JackFish lobby fades in out of the numbers;
   then TikTok's waves and hearts rise; then, as night falls, the waves thin into the aurora and numbers come out as stars.
   It is all placed on the screen, not the page, so nothing on it lags the scroll; how much of each shows follows the scroll. ── */
const scene = $('.scene'), jack = $('.jackfish'), live = $('.live'), finSec = $('.finale');
let sc = null, lobby = null, boardAtlas = null, Y = { jt: 0, jb: 0, lt: 0, lb: 0, ft: 0 }, sceneBlank = true;
const BOARD_LEVELS = [['rgba(150,100,45,.5)'], ['rgba(233,169,74,.78)'], ['#fff1cc', 'rgba(255,184,80,.9)']];
const GOLD = a => `rgba(214,176,104,${a})`;
const WARM = sprite(128, (g, s) => {
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, 'rgba(255,216,154,.95)'); gr.addColorStop(.18, 'rgba(255,180,92,.4)'); gr.addColorStop(1, 'rgba(255,150,60,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
});
function measureScene() {
  Y = { jt: docTop(jack), jb: docTop(jack) + jack.offsetHeight, lt: docTop(live), lb: docTop(live) + live.offsetHeight, ft: docTop(finSec) };
}
function sizeScene() {
  sc = fit(scene, 1.5);
  boardAtlas = atlas(sc.w < 700 ? 11 : 13, BOARD_LEVELS);
  buildLobby();
  sceneBlank = false;
}

// The lobby's walls, drawn once per size: walnut panelling, brass trim, dark boards for the figures, sconces.
function buildLobby() {
  const { w, h, d } = sc, narrow = w < 700, c = document.createElement('canvas');
  c.width = Math.round(w * d); c.height = Math.round(h * d);
  const g = c.getContext('2d');
  g.scale(d, d);
  const hz = Math.round(h * (narrow ? .8 : .72)), top = Math.round(h * .06), n = Math.max(3, Math.round(w / (narrow ? 170 : 260))), pw = w / n;
  const ln = (x0, y0, x1, y1, st, lw = 1) => { g.strokeStyle = st; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const gr = g.createLinearGradient(0, 0, 0, hz);
  gr.addColorStop(0, '#0e0705'); gr.addColorStop(.6, '#1c100a'); gr.addColorStop(1, '#2b170e');
  g.fillStyle = gr; g.fillRect(0, 0, w, hz);
  const r = rng(51);
  for (let i = 0; i < w / 4; i++) { // wood grain
    g.fillStyle = r() < .5 ? `rgba(255,214,170,${(.012 + r() * .02).toFixed(3)})` : `rgba(0,0,0,${(.05 + r() * .08).toFixed(3)})`;
    g.fillRect(r() * w, top, 1 + r() * 2, hz - top);
  }
  g.fillStyle = '#0a0503'; g.fillRect(0, 0, w, top);
  ln(0, top + .5, w, top + .5, GOLD(.6), 1.5); ln(0, top + 7.5, w, top + 7.5, GOLD(.2));
  const boards = [], sconces = [];
  for (let i = 0; i < n; i++) {
    const x0 = i * pw, m = Math.max(14, pw * .1), a = x0 + m, b = x0 + pw - m, py0 = top + Math.max(26, h * .05), py1 = hz - Math.max(26, h * .05);
    g.fillStyle = 'rgba(255,222,176,.03)'; g.fillRect(a, py0, b - a, py1 - py0);
    g.lineWidth = 1;
    g.strokeStyle = GOLD(.42); g.strokeRect(a + .5, py0 + .5, b - a - 1, py1 - py0 - 1);
    g.strokeStyle = GOLD(.14); g.strokeRect(a + 6.5, py0 + 6.5, b - a - 13, py1 - py0 - 13);
    const bx0 = a + 16, bx1 = b - 16, by0 = py0 + 20, by1 = py0 + (py1 - py0) * .56;
    g.fillStyle = 'rgba(3,2,1,.82)'; g.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
    g.strokeStyle = GOLD(.32); g.strokeRect(bx0 + .5, by0 + .5, bx1 - bx0 - 1, by1 - by0 - 1);
    boards.push({ x0: bx0 + 9, y0: by0 + 9, x1: bx1 - 9, y1: by1 - 9, seed: i * 977 });
    if (i) { // a brass pilaster and a sconce between panels
      ln(x0 - 3, top + 8, x0 - 3, hz - 10, GOLD(.16)); ln(x0, top + 8, x0, hz - 10, GOLD(.38)); ln(x0 + 3, top + 8, x0 + 3, hz - 10, GOLD(.16));
      const sy = py0 + (py1 - py0) * .74;
      g.fillStyle = GOLD(.85); g.beginPath(); g.moveTo(x0 - 7, sy); g.lineTo(x0 + 7, sy); g.lineTo(x0 + 4, sy + 9); g.lineTo(x0 - 4, sy + 9); g.fill();
      sconces.push({ x: x0, y: sy - 2 });
    }
  }
  g.fillStyle = '#0b0604'; g.fillRect(0, hz - 10, w, 10); ln(0, hz - 9.5, w, hz - 9.5, GOLD(.55));
  lobby = { c, hz, boards, sconces, narrow, roulette: tableSprite(true), blackjack: tableSprite(false) };
}

// The furniture is built in table coordinates and lit once. The wheel and cards use the
// same projection as the felt, so they stay attached as the camera advances.
function feltPlane(g, roulette) {
  g.transform(1, roulette ? .055 : -.055, roulette ? -.27 : .27, .52, 0, 0);
}
function tableCard(g, x, y, angle, red) {
  g.save();
  g.translate(x, y); g.rotate(angle);
  g.fillStyle = '#ede4d4'; g.fillRect(-4, -6, 8, 12);
  g.fillStyle = red ? '#9d3541' : '#292629';
  g.fillRect(-3, -5, 1.5, 2); g.rotate(Math.PI / 4); g.fillRect(-1.2, -1.2, 2.4, 2.4);
  g.restore();
}
function tableSprite(roulette) {
  const c = document.createElement('canvas'), d = 2;
  c.width = 264 * d; c.height = 154 * d;
  const g = c.getContext('2d');
  g.scale(d, d); g.translate(132, 55);
  const shadow = g.createRadialGradient(0, 0, .05, 0, 0, 1);
  shadow.addColorStop(0, 'rgba(0,0,0,.72)'); shadow.addColorStop(.78, 'rgba(0,0,0,.34)'); shadow.addColorStop(1, 'transparent');
  g.save(); g.translate(3, 73); g.scale(128, 20); g.fillStyle = shadow; g.fillRect(-1,-1,2,2); g.restore();
  // Foot rail, two veneered pedestals and brass shoes.
  for (const x of [-66, 61]) {
    const y = 67 + (roulette ? x : -x) * .055;
    g.fillStyle = '#513923'; g.beginPath(); g.ellipse(x, y + 4, 15, 4, 0, 0, 2*Math.PI); g.fill();
    g.fillStyle = '#aa8354'; g.fillRect(x-10, y, 20, 3);
    const wood = g.createLinearGradient(x-9,0,x+9,0);
    wood.addColorStop(0,'#21130e'); wood.addColorStop(.35,'#5c3623'); wood.addColorStop(.58,'#44291c'); wood.addColorStop(1,'#24170f');
    g.fillStyle = wood; g.beginPath(); g.moveTo(x-11,7); g.lineTo(x+11,7); g.lineTo(x+6,y); g.lineTo(x-6,y); g.fill();
  }
  const edge = new Path2D();
  if (roulette) edge.roundRect(-110,-41,220,82,25);
  else {
    edge.moveTo(-88,-46); edge.quadraticCurveTo(0,-30,88,-46);
    edge.bezierCurveTo(118,-52,119,-13,101,9); edge.bezierCurveTo(61,74,-62,74,-101,9);
    edge.bezierCurveTo(-119,-13,-118,-52,-88,-46); edge.closePath();
  }
  g.save(); g.translate(0,8); feltPlane(g, roulette);
  g.fillStyle = '#3a211b'; g.fill(edge); g.lineWidth=1.4; g.strokeStyle='#9d784c'; g.stroke(edge); g.restore();
  g.save(); feltPlane(g, roulette);
  g.fillStyle = '#1a1515'; g.fill(edge); g.strokeStyle='#ad875b'; g.lineWidth=1.7; g.stroke(edge);
  g.scale(.94,.83);
  const cloth = g.createLinearGradient(0,-50,0,55);
  cloth.addColorStop(0,roulette?'#265049':'#29584e'); cloth.addColorStop(1,roulette?'#143630':'#173933');
  g.fillStyle=cloth; g.fill(edge); g.lineWidth=.9; g.strokeStyle='#c1a174'; g.stroke(edge);
  if (roulette) {
    const x = -15, y = -22, cw = 8, ch = 11;
    for (let col=0; col<12; col++) for(let row=0; row<3; row++) {
      g.fillStyle=(col+row)%2?'#222b29':'#743d39'; g.fillRect(x+col*cw,y+row*ch,cw,ch);
      g.strokeStyle='#bc9e78'; g.lineWidth=.75; g.strokeRect(x+col*cw,y+row*ch,cw,ch);
    }
    for(let col=0; col<3; col++) g.strokeRect(x+col*32,11,32,9);
    // A few stacked chips break up the quiet grid. Ivory edge inserts catch the light.
    for (const [chipX,chipY,color,count] of [[37,-14,'#b08556',2],[68,2,'#813e3a',3],[-10,23,'#526b68',4]]) {
      for (let i=0; i<count; i++) {
        g.beginPath(); g.arc(chipX,chipY-i*1.7,3.65,0,2*Math.PI);
        g.fillStyle=color; g.fill(); g.lineWidth=.7; g.strokeStyle='#271d17'; g.stroke();
      }
      g.setLineDash([1.7,2.2]); g.strokeStyle='#e1ccb0'; g.stroke(); g.setLineDash([]);
    }
  } else {
    // The characteristic semicircular line of bets leaves a clear dealer side.
    g.beginPath(); g.ellipse(0,-28,84,68,0,.46,Math.PI-.46); g.stroke();
    for (let i=0; i<5; i++) {
      const theta=.56+i*(Math.PI-1.12)/4;
      g.save(); g.translate(82*Math.cos(theta),-33+68*Math.sin(theta)); g.rotate(theta-Math.PI/2);
      g.strokeRect(-7,-7,14,12); g.restore();
    }
    g.fillStyle='#1a1a19'; g.fillRect(-25,-29,45,12);
    for(let col=0;col<8;col++) {
      g.fillStyle=['#b78656','#c9ba92','#75433f','#83908b'][col%4]; g.fillRect(-23+col*5,-27,3.5,8);
    }
    tableCard(g, -15, -3, -.19, true); tableCard(g,-6, -2,.08,false);
    tableCard(g,52,-18,.1,false); tableCard(g,55,-19,.14,true);
  }
  g.restore();
  return c;
}
const wheelDisk = sprite(180,(g,size)=>{
  g.translate(size/2,size/2);
  for(let i=0;i<37;i++){
    const from = -Math.PI/2 + i*2*Math.PI/37;
    g.fillStyle=i===0?'#517864':i%2?'#913f37':'#232327';
    g.beginPath(); g.moveTo(0,0); g.arc(0,0,85,from,from+2*Math.PI/37); g.fill();
    g.strokeStyle='#c0a16c'; g.lineWidth=1; g.stroke();
  }
  g.fillStyle='#5f3022'; g.beginPath(); g.arc(0,0,61,0,Math.PI*2); g.fill();
  for(const r of [83,63,41]){
    g.strokeStyle='#d2ae77'; g.lineWidth=2; g.beginPath(); g.arc(0,0,r,0,Math.PI*2); g.stroke();
  }
  g.strokeStyle='#dfc594'; g.lineWidth=6; g.beginPath();
  g.moveTo(-29,0); g.lineTo(29,0); g.moveTo(0,-29); g.lineTo(0,29); g.stroke();
  g.fillStyle='#f5deb1'; g.beginPath(); g.arc(0,0,7,0,2*Math.PI); g.fill();
});
function floorTables(g,w,h,hz,t,walk) {
  const floor = h-hz;
  const advance = reduce ? 0 : smooth(-.6,1.2,walk);
  const scale = Math.min(w*.40/264, floor*.93/120, 1.9)*(1+.045*advance);
  for (const roulette of [true,false]) {
    g.save();
    const x = w * (roulette ? .235 - advance*.008 : .775 + advance*.008);
    const ground = hz + floor*((roulette ? .57 : .77) + .065*advance);
    g.translate(x, ground - 73*scale); g.scale(scale,scale);
    g.drawImage(roulette?lobby.roulette:lobby.blackjack,-132,-55,264,154);
    if (roulette) {
      feltPlane(g,true); g.translate(-60,0);
      g.fillStyle='#2c1b15'; g.strokeStyle='#ba9663'; g.lineWidth=1.5;
      g.beginPath(); g.arc(0,0,34,0,2*Math.PI); g.fill(); g.stroke();
      const cycle = Math.floor(t/14), spin = smooth(0,5.5,t%14);
      g.rotate((cycle+spin)*Math.PI*3.4); g.drawImage(wheelDisk,-30,-30,60,60);
      g.rotate(-spin*2*Math.PI); g.fillStyle='#fff2da'; g.beginPath(); g.arc(26,0,1.7,0,2*Math.PI); g.fill();
    } else if (!reduce) {
      for(let i=0;i<3;i++) {
        const p=((t+3)/10%1 - i*.045)*3.5;
        if(p<=0 || p>=1) continue;
        g.save(); g.globalAlpha *= 1-smooth(.68,1,p);
        g.translate(47-106*p, -11-53*Math.sin(Math.PI*p)+12*p);
        g.scale(1,.45+.55*Math.abs(Math.cos(p*Math.PI*2))); tableCard(g,0,0,.2+p*(2+i)*Math.PI,i!==1);
        g.restore();
      }
    }
    g.restore();
  }
}
// walk: screens scrolled since the section's top. The floor slides towards you as you go, so you walk into the room.
function drawLobby(g, w, h, t, a, walk) {
  const L = lobby, hz = L.hz, cx = w / 2, fh = h - hz, vy = hz - fh * 1.1, q = (h - vy) / (hz - vy), sp = L.narrow ? 46 : 64;
  g.save();
  // Like a presentation dissolve, the room settles into place as it fades in
  const z = 1.05 - .05 * a;
  g.translate(cx, h * .45); g.scale(z, z); g.translate(-cx, -h * .45);
  g.globalAlpha = a;
  g.drawImage(L.c, 0, 0, w, h);
  // Polished floor with brass inlay, running away from you and across
  const fl = g.createLinearGradient(0, hz, 0, h);
  fl.addColorStop(0, '#1a0f0a'); fl.addColorStop(1, '#070403');
  g.fillStyle = fl; g.fillRect(0, hz, w, fh);
  g.lineWidth = 1; g.strokeStyle = GOLD(.18); g.beginPath();
  for (let j = -Math.ceil(cx / sp) - 1; j <= Math.ceil(cx / sp) + 1; j++) { g.moveTo(cx + j * sp, hz); g.lineTo(cx + j * sp * q, h); }
  const ph = ((walk * 3) % 1 + 1) % 1, zn = 1 / q;
  for (let k = 0; k < 9; k++) { const zz = 1 - (k + ph) * (1 - zn) / 9, yy = vy + (hz - vy) / zz; g.moveTo(0, yy); g.lineTo(w, yy); }
  g.stroke();
  // A red runner down the middle, edged in brass
  const rw = sp * 1.15;
  g.fillStyle = '#3d0a10'; g.beginPath(); g.moveTo(cx - rw, hz); g.lineTo(cx + rw, hz); g.lineTo(cx + rw * q, h); g.lineTo(cx - rw * q, h); g.fill();
  g.strokeStyle = GOLD(.5); g.beginPath();
  g.moveTo(cx - rw + 5, hz); g.lineTo(cx - (rw - 5) * q, h); g.moveTo(cx + rw - 5, hz); g.lineTo(cx + (rw - 5) * q, h); g.stroke();
  // The boards: figures that change, blink and light up on their own clocks, like the lobby's screens
  const fs = L.narrow ? 11 : 13, cw = fs * .68, lh = fs * 1.4, B = boardAtlas;
  g.globalAlpha = a * .9;
  for (const bd of L.boards) {
    const cols = Math.floor((bd.x1 - bd.x0 - fs) / cw) + 1, rows = Math.floor((bd.y1 - bd.y0 - fs) / lh) + 1;
    for (let rr = 0; rr < rows; rr++) for (let cc = 0; cc < cols; cc++) {
      if (cc % 7 === 6 || (rr % 4 === 3 && cc % 7 > 2)) continue; // gaps, so the figures read as columns
      const i = bd.seed + rr * 61 + cc, hh = hash(i, 1), s = hash(i, Math.floor(t * (.4 + hh * 3.6) + hh * 50));
      if (s < .24) continue;
      g.drawImage(B.c, ((s * 1e4) % 10 | 0) * B.s, (s > .95 ? 2 : s > .6 ? 1 : 0) * B.s, B.s, B.s, bd.x0 + cc * cw, bd.y0 + rr * lh, fs, fs);
    }
  }
  // Sconces flicker; their light pools on the wall and streaks across the polished floor
  L.sconces.forEach((s, i) => {
    const f = .55 + .07 * Math.sin(t * 6.3 + i * 2.1) + .05 * Math.sin(t * 13.1 + i);
    g.globalAlpha = a * f; g.drawImage(WARM, s.x - 120, s.y - 120, 240, 240);
    g.globalAlpha = a * f * .4; g.drawImage(WARM, s.x - 36, hz - 4, 72, fh * .95);
    g.globalAlpha = a; g.fillStyle = '#fff4dc'; g.fillRect(s.x - 2, s.y - 3, 4, 3);
  });
  g.globalAlpha = a;
  floorTables(g,w,h,hz,t,walk);
  // The chandelier: a warm bloom up top and crystals catching the light
  g.globalAlpha = a * .36; g.drawImage(WARM, cx - w * .3, -h * .22, w * .6, h * .5);
  const span = Math.min(w * .3, 380);
  for (let k = 0; k < 28; k++) {
    const u = k / 27 - .5, x = cx + u * span, y = h * .015 + Math.cos(u * Math.PI) * h * .05 + (k % 2) * 6, s = hash(k + 5000, Math.floor(t * 2.2 + k * .37));
    g.globalAlpha = a * (s > .7 ? 1 : .35); g.fillStyle = s > .9 ? '#ffffff' : '#ffe2a8'; g.fillRect(x - 1, y - 1, 2, 2);
  }
  const vg = g.createRadialGradient(cx, h * .5, h * .3, cx, h * .5, Math.max(w, h) * .78);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)');
  g.globalAlpha = a; g.fillStyle = vg; g.fillRect(0, 0, w, h);
  g.restore();
}

/* TikTok LIVE: pink and white waves that never stop moving */
const WAVES = [
  { y: .6, a: 44, l: 1700, s: .2, c: '255,45,111', o: .13 },
  { y: .67, a: 48, l: 1300, s: -.28, c: '255,255,255', o: .62, e: 1 },
  { y: .76, a: 36, l: 1000, s: .36, c: '255,128,170', o: .26 },
  { y: .86, a: 28, l: 800, s: -.46, c: '255,255,255', o: .9, e: 1 },
  { y: .12, a: 22, l: 900, s: .55, c: '255,255,255', o: 1, w: 3 },
  { y: .19, a: 32, l: 1300, s: -.32, c: '255,45,111', o: .55, w: 1.5 },
  { y: .25, a: 18, l: 700, s: .65, c: '255,156,191', o: .85, w: 2 },
  { y: .31, a: 26, l: 1100, s: -.42, c: '255,255,255', o: .95, w: 1.5 },
];
function drawWaves(g, w, h, t, sea, lines, night) {
  const lift = clamp01((scrollY - Y.lt + innerHeight) / (Y.lb - Y.lt + innerHeight));
  WAVES.forEach((v, i) => {
    const k = v.w ? lines : sea;
    if (k < .003) return;
    // Waves swell, bob and rise as you scroll; the phase follows the scroll as well as the clock.
    // As night falls the lines climb and glow like the aurora.
    const a = v.a * (1.1 + .45 * Math.sin(t * .8 + i)), kx = 2 * Math.PI / v.l, ph = t * v.s * 1.6 + lift * v.s * 8;
    const y0 = h * v.y - lift * (v.w ? 60 : 120) + 16 * Math.sin(t * .55 + i * 1.9) - (v.w ? night * h * .12 : 0);
    g.beginPath();
    for (let x = -12; x <= w + 12; x += 12) {
      const y = y0 + a * Math.sin(x * kx + ph) + a * .35 * Math.sin(x * kx * 2.3 - ph * 1.3) + a * .15 * Math.sin(x * kx * 4.1 + ph * 2.1);
      x === -12 ? g.moveTo(x, y) : g.lineTo(x, y);
    }
    if (v.w) {
      if (night > .01) for (const [lw, al] of [[48, .05], [20, .09], [8, .16]]) { g.lineWidth = lw; g.strokeStyle = `rgba(${v.c},${(al * night * k).toFixed(3)})`; g.stroke(); }
      g.lineWidth = v.w; g.strokeStyle = `rgba(${v.c},${(v.o * k).toFixed(3)})`; g.stroke();
      return;
    }
    g.lineTo(w + 12, h + 2); g.lineTo(-12, h + 2); g.closePath();
    g.fillStyle = `rgba(${v.c},${(v.o * k).toFixed(3)})`; g.fill();
    if (v.e) { g.strokeStyle = `rgba(255,45,111,${(.32 * k).toFixed(3)})`; g.lineWidth = 1.5; g.stroke(); }
  });
}
// Hearts float up like LIVE likes: thick in the change from the lobby, now and then through the section
const HEARTS = ['#ff2d6f', '#ffffff', '#ff9cbf'].map(c => sprite(48, g => {
  g.fillStyle = c; g.beginPath(); g.moveTo(24, 42);
  g.bezierCurveTo(4, 28, 2, 12, 14, 8); g.bezierCurveTo(20, 6, 24, 10, 24, 15); g.bezierCurveTo(24, 10, 28, 6, 34, 8); g.bezierCurveTo(46, 12, 44, 28, 24, 42);
  g.fill();
}));
const LIKES = ((r = rng(9001)) => Array.from({ length: 32 }, () => ({ x: .04 + r() * .92, sp: .05 + r() * .06, ph: r(), sz: 12 + r() * 18, sw: 8 + r() * 26, c: (r() * 3) | 0 })))();
function drawHearts(g, w, h, t, k) {
  for (const L of LIKES) {
    const q = (t * L.sp + L.ph) % 1, y = h * (1.06 - q * 1.18), x = L.x * w + Math.sin(t * 1.4 + L.ph * 9) * L.sw, s = L.sz * (.8 + .3 * Math.min(1, q * 4));
    g.globalAlpha = k * Math.min(1, q * 5) * (1 - q) ** .7;
    g.drawImage(HEARTS[L.c], x - s / 2, y - s / 2, s, s);
  }
}
// As night falls: numbers come out as stars, the way they will over the finale
const NIGHT = ((r = rng(4242)) => Array.from({ length: 90 }, () => ({ x: r(), y: r() * .62, d: String((r() * 10) | 0), s: 9 + ((r() * 6) | 0), ph: r() * 6.3, sp: .5 + r() * 1.5, gold: r() < .12 })))().sort((a, b) => a.s - b.s);
function drawStars(g, w, h, t, k) {
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let size = 0;
  for (const s of NIGHT) {
    if (s.s !== size) g.font = `600 ${(size = s.s)}px "JetBrains Mono", monospace`;
    g.globalAlpha = k * (s.gold ? 1 : .75) * (.35 + .65 * (.5 + .5 * Math.sin(t * s.sp + s.ph)));
    g.fillStyle = s.gold ? '#ffd166' : '#cfe2ff';
    g.fillText(s.d, s.x * w, s.y * h);
  }
}
function drawScene(t) {
  if (!sc || !lobby) return;
  const { g, w, h } = sc, vh = innerHeight, y = scrollY + vh / 2;
  // How much of each layer shows, from where the middle of the screen is on the page
  const lob = smooth(Y.jt - .45 * vh, Y.jt + .05 * vh, y) * (1 - smooth(Y.jb - .55 * vh, Y.jb + .1 * vh, y));
  const rise = smooth(Y.jb - .15 * vh, Y.lt + .1 * vh, y), night = smooth(Y.lb - .35 * vh, Y.ft + .05 * vh, y);
  const sea = rise * (1 - night), lines = rise * (1 - smooth(Y.ft - .6 * vh, Y.ft, y));
  const likes = smooth(Y.jb - .3 * vh, Y.jb + .35 * vh, y) * (1 - .7 * smooth(Y.lt, Y.lt + .5 * vh, y)) * (1 - smooth(Y.lb - .7 * vh, Y.lb - .2 * vh, y));
  const stars = smooth(Y.lb, Y.ft, y) * (1 - smooth(Y.ft + .6 * vh, Y.ft + 1.3 * vh, y));
  const any = lob + sea + lines + likes + stars > .003;
  if (!any && sceneBlank) return;
  g.clearRect(0, 0, w, h);
  sceneBlank = !any;
  if (lob > .003) drawLobby(g, w, h, t, lob, (scrollY - Y.jt) / vh);
  if (stars > .003) drawStars(g, w, h, t, stars);
  if (sea > .003 || lines > .003) drawWaves(g, w, h, t, sea, lines, night);
  if (likes > .003) drawHearts(g, w, h, t, likes);
  g.globalAlpha = 1;
}
function clearScene() { if (sc) sc.g.clearRect(0, 0, sc.w, sc.h); sceneBlank = true; }

/* ── Finale: the old site cracks, breaks apart and opens onto one landscape made of every world ── */
const fin = $('[data-finale]'), finStage = $('.finale-stage'), shardCanvas = $('.shards'), thenStack = $('.then-stack');
const SHEETS = [
  { img: $('.then-front img'), hit:[.68,.48], rays:13, seed:9, lag:0 },
  { img: $('.then-back img'), hit:[.26,.53], rays:10, seed:5, lag:.045 },
];
function crackSheet(w, h, s) {
  const r = rng(s.seed), ix = s.hit[0] * w, iy = s.hit[1] * h, n = s.rays, D = Math.hypot(w, h), TAU = Math.PI * 2;
  const toEdge = a => {
    const dx = Math.cos(a), dy = Math.sin(a);
    return Math.min(dx > 1e-6 ? (w - ix) / dx : Infinity, dx < -1e-6 ? -ix / dx : Infinity, dy > 1e-6 ? (h - iy) / dy : Infinity, dy < -1e-6 ? -iy / dy : Infinity);
  };
  const ang = Array.from({ length: n }, (_, i) => (i + .15 + r() * .7) / n * TAU);
  const at = (a, d) => [ix + Math.cos(a) * d, iy + Math.sin(a) * d];
  const len = ang.map(toEdge);
  // A little angular drift gives the larger pane irregular, connected fracture lines.
  const bend = () => s.backdrop ? (r() - .5) * TAU / n * .47 : 0;
  const r1 = ang.map((a, i) => at(a + bend(), Math.min(D * (.09 + r() * .05), len[i] * .4)));
  const r2 = ang.map((a, i) => at(a + bend(), Math.min(D * (.24 + r() * .1), len[i] * .75)));
  const edge = ang.map((a, i) => at(a, len[i]));
  const corners = [[0, 0], [w, 0], [w, h], [0, h]].map(c => ({ c, a: (Math.atan2(c[1] - iy, c[0] - ix) + TAU) % TAU }));
  const pieces = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a0 = ang[i], a1 = j ? ang[j] : ang[0] + TAU;
    const between = corners.map(k => ({ c: k.c, a: k.a < a0 ? k.a + TAU : k.a })).filter(k => k.a > a0 && k.a < a1).sort((p, q) => p.a - q.a).map(k => k.c);
    for (const pts of [[[ix, iy], r1[i], r1[j]], [r1[i], r2[i], r2[j], r1[j]], [r2[i], edge[i], ...between, edge[j], r2[j]]]) {
      const cx = pts.reduce((sum, q) => sum + q[0], 0) / pts.length, cy = pts.reduce((sum, q) => sum + q[1], 0) / pts.length;
      const dx = cx - ix, dy = cy - iy, d = Math.hypot(dx, dy) || 1;
      pieces.push({ pts, cx, cy, ux: dx / d, uy: dy / d, far: d / D, spin: (r() - .5) * 1.6, kick: .5 + r() * .7 });
    }
  }
  return { pieces, rays: ang.map((a, i) => [[ix, iy], r1[i], r2[i], edge[i]]), rings: [r1, r2] };
}
// Keep the old blue pane on its own layer. Its cutouts reveal the live dawn
// underneath, while the original title and both page sheets stay in front.
let glassCanvas;
function makeBackdrop(w, h, front) {
  if (!glassCanvas) {
    glassCanvas = document.createElement('canvas');
    glassCanvas.className = 'blue-glass shards';
    glassCanvas.setAttribute('aria-hidden', 'true');
    glassCanvas.style.zIndex = '1';
    const landscape = $('.dawn', finStage);
    landscape.style.zIndex = '0';
    landscape.after(glassCanvas);
  }
  const layer = fit(glassCanvas, 1.25);
  // Match the stage's elliptical radial gradient once, at a resolution suited
  // to its smooth colour field. Each fragment samples this same resting surface.
  const img = document.createElement('canvas');
  img.width = Math.max(2, Math.round(384 * w / Math.max(w, h)));
  img.height = Math.max(2, Math.round(384 * h / Math.max(w, h)));
  const paint = img.getContext('2d');
  paint.fillStyle = '#09111e';
  paint.fillRect(0, 0, img.width, img.height);
  const cx = img.width * .5, cy = img.height * .73;
  paint.translate(cx, cy);
  paint.scale(cx * Math.SQRT2, cy * Math.SQRT2);
  const gradient = paint.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, '#27303c');
  gradient.addColorStop(.68, '#09111e');
  paint.fillStyle = gradient;
  paint.fillRect(-2, -2, 4, 4);

  // The first page's impact continues through the material behind it.
  const hit = [(front.x + front.hit[0] * front.w) / w, (front.y + front.hit[1] * front.h) / h];
  const pane = { backdrop: true, img, x: 0, y: 0, w, h, hit, seed: 37,
    rays: w < 580 ? 13 : 17, lag: .008 };
  return { ...pane, ...crackSheet(w, h, pane), layer };
}
let shard = null, finP = 0, lastP = -1;
function sizeShards() {
  if (reduce || !SHEETS.every(s => s.img.complete && s.img.naturalWidth)) return;
  const st = finStage.getBoundingClientRect();
  shard = { ...fit(shardCanvas, 1.75), sheets: SHEETS.map(s => {
    const box = s.img.getBoundingClientRect();
    return { ...s, x: box.left - st.left, y: box.top - st.top, w: box.width, h: box.height, ...crackSheet(box.width, box.height, s) };
  }) };
  shard.backdrop = makeBackdrop(shard.w, shard.h, shard.sheets[0]);
  finStage.classList.add('shatter-on');
  lastP = -1;
}
const path = (g, pts) => { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); };
function drawCracks(g, s, c) {
  g.save();
  g.lineCap = g.lineJoin = 'round';
  const strokes = s.backdrop
    ? [[3.2, 'rgba(89,146,182,.26)'], [1.15, 'rgba(194,222,236,.81)']]
    : [[4, 'rgba(255,255,255,.22)'], [1.2, 'rgba(255,255,255,.95)']];
  for (const [lw, col] of strokes) {
    g.lineWidth = lw; g.strokeStyle = col; g.beginPath();
    for (const ray of s.rays) {
      g.moveTo(ray[0][0], ray[0][1]);
      for (let k = 1, left = c * 3; k < 4 && left > 0; k++, left--) {
        const [ax, ay] = ray[k - 1], [bx, by] = ray[k], f = Math.min(1, left);
        g.lineTo(ax + (bx - ax) * f, ay + (by - ay) * f);
      }
    }
    s.rings.forEach((ring, k) => {
      const f = clamp01(c * 3 - k - 1);
      if (f) ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; g.moveTo(a[0], a[1]); g.lineTo(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f); });
    });
    g.stroke();
  }
  if (!s.backdrop) {
    const [ix, iy] = s.rays[0][0];
    g.fillStyle = `rgba(255,255,255,${(.85 * (1 - c)).toFixed(3)})`;
    g.beginPath(); g.arc(ix, iy, 5 + 26 * c, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}
function drawShards(p) {
  if (!shard) return;
  const { w: W, h: H, backdrop } = shard;
  shard.g.clearRect(0, 0, W, H);
  backdrop.layer.g.clearRect(0, 0, W, H);
  if (p >= .85) return;
  for (const s of [backdrop, ...shard.sheets]) {
    const g = s.backdrop ? s.layer.g : shard.g;
    const crack = clamp01((p - .035 - s.lag) / (s.backdrop ? .119 : .14));
    const burst = clamp01((p - .16 - s.lag) / (s.backdrop ? .53 : .60));
    if (burst === 1) continue;
    g.save();
    g.translate(s.x, s.y);
    if (!burst) {
      g.drawImage(s.img, 0, 0, s.w, s.h);
      if (crack) drawCracks(g, s, crack);
    } else for (const pc of s.pieces) {
      // Start at the fracture, kick away from the point of impact, then settle on the floor.
      const t = clamp01((burst - pc.far * .09) / .92);
      const flight = 1 - (1 - t) ** 2;
      const floor = H * (.92 + .04 * pc.far) - s.y;
      const dx = pc.ux * pc.kick * flight * Math.min(W * .23, 360);
      const dy = pc.uy * pc.kick * flight * H * .24 - Math.sin(t * Math.PI) * H * .14;
      const land = clamp01((t - .62) / .27);
      const cy = Math.min(floor, pc.cy + dy + t * t * (floor - pc.cy + H * .3));
      g.save();
      g.globalAlpha = 1 - smooth(.64, .97, t);
      g.translate(pc.cx + dx, cy);
      g.rotate(pc.spin * flight * 1.7);
      g.scale(1 + Math.sin(Math.PI * t) * .3, (1 - land * .75) * (.28 + .72 * Math.abs(Math.cos(pc.spin * t * 2.3))));
      g.translate(-pc.cx, -pc.cy);
      path(g, pc.pts);
      g.save(); g.clip(); g.drawImage(s.img, 0, 0, s.w, s.h); g.restore();
      g.strokeStyle = s.backdrop ? 'rgba(167,204,225,.57)' : 'rgba(226,247,255,.78)';
      g.lineWidth = s.backdrop ? 1 : 1.2; g.stroke();
      g.restore();
    }
    g.restore();
  }
}

const FIGURES = [
  { d:'34s', x:.11, y:.31 }, { d:'46s', x:.23, y:.20 }, { d:'99%', x:.81, y:.18 }, { d:'21', x:.91, y:.29 }
];
let dawnSky = null, stars = [];
function sizeDawn() {
  dawnSky = fit($('.dawn-sky'), 1.5);
  const { w, h } = dawnSky, r = rng(77);
  stars = Array.from({length:Math.min(100, Math.round(w*h/7600))}, () => ({
    x:r()*w, y:r()*h*.66, digit:String(Math.floor(r()*10)), phase:r()*6.28, size:r()*1.1+.4
  }));
}
function drawDawn(t) {
  if (!dawnSky || finP <= .1) return;
  const {g,w,h} = dawnSky;
  g.clearRect(0,0,w,h);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '500 10px monospace';
  for (const [i,s] of stars.entries()) {
    g.globalAlpha = .24 + .30 * (.5 + .5 * Math.sin(t*.7+s.phase));
    g.fillStyle = i%5 ? '#c4d5de' : '#f6d198';
    if (i%6 === 0) g.fillText(s.digit,s.x,s.y);
    else { g.beginPath(); g.arc(s.x,s.y,s.size,0,Math.PI*2); g.fill(); }
  }
  g.globalAlpha = .6; g.fillStyle = '#e7d3ad'; g.font = '600 11px monospace';
  const [a,b] = FIGURES;
  g.beginPath();g.moveTo(a.x*w,a.y*h);g.lineTo(b.x*w,b.y*h);
  g.strokeStyle='rgba(218,225,231,.45)';g.lineWidth=.65;g.stroke();
  for (const f of FIGURES) g.fillText(f.d, f.x*w, f.y*h-8);
  // Wind carries a few amber seeds across the foothills.
  for (let i=0;i<12;i++) {
    const x = ((i*83.5 + t*(13+i%4*4)) % (w+20))-10;
    const y = h*(.55 + .14*Math.sin(i*7.2)) + 6*Math.sin(t+i);
    g.globalAlpha=.24+.16*Math.sin(t*.6+i);g.fillStyle='#e8c99b';
    g.beginPath();g.ellipse(x,y,2.8,1,Math.sin(i+t),0,Math.PI*2);g.fill();
  }
  g.globalAlpha=1;
}
const dawnCopy = $('.dawn-copy'), cycle = $('.loop', dawnCopy);
cycle.addEventListener('click', () => {
  cycle.setAttribute('aria-pressed', String(cycle.getAttribute('aria-pressed') !== 'true'));
});
function renderFinale(p) {
  if (Math.abs(p - lastP) < .0003) return;
  lastP = finP = p;
  const vars = {
    '--burst': smooth(.12,.58,p), '--head':1-smooth(.06,.3,p),
    '--rise':smooth(.17,.72,p), '--dawn':shard ? smooth(.09,.26,p) : smooth(.14,.73,p), '--beacon':smooth(.37,.78,p),
    '--copy':smooth(.48,.91,p)
  };
  for (const k in vars) finStage.style.setProperty(k, vars[k].toFixed(4));
  const hidden = p < .76;
  if (hidden !== dawnCopy.inert) {
    dawnCopy.inert = hidden;
    if (hidden) cycle.setAttribute('aria-pressed','false');
  }
  if (reduce) drawDawn(0); else drawShards(p);
}
// A small scroll strikes the pane. The burst finishes in real time even if the wheel stops.
let strikeFrame = 0, struck = false;
function updateFinale() {
  const r = fin.getBoundingClientRect();
  const travel = clamp01(-r.top / Math.max(1,r.height-finStage.offsetHeight));
  if (travel < .016) {
    cancelAnimationFrame(strikeFrame); strikeFrame=0; struck=false; renderFinale(0); return;
  }
  if (travel < .06 && !struck) { renderFinale(travel*.4); return; }
  if (reduce || travel > .87) {
    cancelAnimationFrame(strikeFrame); strikeFrame=0; struck=true;
    renderFinale(reduce ? smooth(.03,.24,travel) : 1); return;
  }
  if (struck) { renderFinale(finP); return; }
  struck=true;
  const start=performance.now();
  function advance(now) {
    const p = clamp01((now-start)/1580);
    renderFinale(p);
    strikeFrame = p<1 ? requestAnimationFrame(advance) : 0;
  }
  strikeFrame=requestAnimationFrame(advance);
}
SHEETS.forEach(s => s.img.addEventListener('load', () => { sizeShards(); updateFinale(); }));

/* ── Hero parallax (desktop only) ── */
const layers = !reduce && matchMedia('(min-width: 821px)').matches ? $$('.hero [data-depth]') : [];
const approach = $('.ridge-approach');
function updateApproach() {
  if (reduce) return;
  const bounds = approach.getBoundingClientRect();
  const amount = clamp01((innerHeight - bounds.top) / (innerHeight + bounds.height));
  const value = amount.toFixed(3);
  if (approach.style.getPropertyValue('--approach') !== value) approach.style.setProperty('--approach', value);
}

/* ── One scroll handler, one frame at a time ── */
let ticking = false;
addEventListener('scroll', () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    if (scrollY < innerHeight * 1.2) for (const l of layers) l.style.transform = `translateY(${scrollY * l.dataset.depth}px)`;
    updateApproach();
    updateSky();
    if (!reduce) { drawBands(false); updateDrift(); updateReveal(); } else drawScene(0);
    updateFinale();
  });
}, { passive: true });

function measure() {
  updateApproach();
  cacheSky(); cacheDrift(); cacheReveal(); measureScene(); alignDirt();
  lastSky = '';
  updateSky(); if (!reduce) { updateDrift(); updateReveal(); }
}
let lastW = 0, lastH = 0;
function layout() {
  // Phone toolbars resize the window as they slide; only a real size change redraws the canvases.
  const big = innerWidth !== lastW || Math.abs(innerHeight - lastH) > 150;
  lastW = innerWidth; lastH = innerHeight;
  measure();
  if (big) {
    $$('svg.forest').forEach(plant); sizeBands(); sizeScene(); sizeDawn(); sizeShards(); lastP = -1;
    for (const o of swarms) o.box = fit(o.c, 1.5);
  }
  drawBands(false); drawBands(true); updateFinale(); drawScene(0); drawDawn(0);
  if (reduce) for (const o of swarms) drawSwarm(o, 1.2);
}
let resizeTimer = 0;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(layout, 120); });
// Images arriving late shift everything below them; keep the stored positions honest.
new ResizeObserver(measure).observe($('main'));
layout();
// The number boards are drawn from pre-set digits, so they wait for the mono font before being drawn again
document.fonts?.load('600 16px "JetBrains Mono"').then(() => {
  numAtlas = atlas(GP() * 5, NUM_LEVELS); boardAtlas = atlas(sc.w < 700 ? 11 : 13, BOARD_LEVELS);
  drawBands(false); drawBands(true); drawScene(0); drawDawn(0);
});

if (!reduce) {
  whileVisible(fin, drawDawn);
  whileVisible($$('.band-long, .jackfish, .band-likes, .live, .band-dusk, .finale'), drawScene, clearScene);
  whileVisible($('.band-long'), t => drawBands(true, t));
  for (const o of swarms) whileVisible(o.c, t => drawSwarm(o, t));
  setTimeout(gust, 7000);
  foxLoop(); cricketLoop();
}

/* ── Games: nothing loads until Play ── */
async function openJackFish(frame, token, posterHeight) {
  const curtain = document.createElement('div');
  curtain.className = 'sim-intro';
  curtain.setAttribute('role', 'status');
  curtain.innerHTML = '<span class="sim-intro-title">JackFish <em>Light</em></span>';
  const title = curtain.firstElementChild;
  const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const current = () => frame.launchToken === token;
  const animations = [];
  function animate(node, keyframes, options) {
    if (!motion) return Promise.resolve();
    const animation = node.animate(keyframes, { fill: 'both', ...options });
    animations.push(animation);
    return animation.finished.catch(() => {});
  }
  // A tall mobile table can exceed the viewport. Center the wordmark on the visible black screen.
  function centerTitle() {
    const rect = frame.getBoundingClientRect();
    const middle = (Math.max(0, rect.top) + Math.min(innerHeight, rect.bottom)) / 2 - rect.top;
    curtain.style.setProperty('--title-y', Math.max(0, Math.min(rect.height, middle)) + 'px');
  }
  frame.classList.add('opening');
  frame.style.height = posterHeight + 'px';
  frame.append(curtain);
  centerTitle();
  const observer = new ResizeObserver(centerTitle);
  observer.observe(frame);
  addEventListener('scroll', centerTitle, { passive: true });
  frame.endIntro = () => {
    observer.disconnect();
    removeEventListener('scroll', centerTitle);
    animations.forEach(animation => animation.cancel());
    curtain.remove();
    frame.style.removeProperty('height');
    frame.classList.remove('opening', 'unveiling');
    delete frame.endIntro;
  };
  const roll = animate(curtain, [{clipPath:'inset(0 0 100% 0)'}, {clipPath:'inset(0)'}],
    { duration: 460, easing: 'cubic-bezier(.23,.72,.25,1)' });
  const wordmark = animate(title, [{opacity:0}, {opacity:1, offset:.55}, {opacity:1}],
    { delay: 260, duration: 850, easing: 'ease-out' });
  const { mount } = await import('./JackFish-Lite/jackfish.js?v=table-intro');
  if (!current()) return;
  const host = document.createElement('div');
  host.className = 'mount';
  host.inert = true;
  frame.append(host);
  const sim = mount(host, { onExit: () => close(frame) });
  frame.api = sim;
  await Promise.all([roll, sim.stylesReady]);
  if (!current()) return;
  const tableHeight = host.offsetHeight;
  const unfold = animate(frame, [{height: posterHeight + 'px'}, {height: tableHeight + 'px'}],
    { duration: 450, easing: 'cubic-bezier(.25,.8,.3,1)', fill: 'none' });
  frame.style.height = tableHeight + 'px';
  await Promise.all([unfold, wordmark, sim.ready]);
  if (!current()) return;
  frame.style.removeProperty('height');
  frame.classList.add('unveiling');
  await animate(curtain, [{opacity:1}, {opacity:0}], { duration: 380, easing:'ease-in-out' });
  if (!current()) return;
  frame.endIntro();
  host.inert = false;
}

async function launch(btn) {
  const frame = btn.closest('.game-frame'), tools = frame.nextElementSibling;
  if (frame.classList.contains('playing')) return;
  const posterHeight = frame.offsetHeight;
  const launchToken = Symbol();
  frame.launchToken = launchToken;
  frame.classList.add('playing');
  tools.hidden = false;
  frame.focus({ preventScroll: true });
  updateDrift();
  try {
    if (btn.dataset.launch === 'climb') {
      if (!(await fetch('climb/index.html', { method: 'HEAD' })).ok) throw new Error('missing');
      if (frame.launchToken !== launchToken) return;
      const f = document.createElement('iframe');
      f.title = 'Glimmer, a playable forest adventure';
      f.allow = 'fullscreen';
      f.addEventListener('load', () => {
        const d = f.contentDocument;
        f.focus();
        $('.lc-play', d)?.click();
      });
      f.src = 'climb/index.html';
      frame.append(f);
    } else {
      await openJackFish(frame, launchToken, posterHeight);
    }
  } catch {
    if (frame.launchToken !== launchToken) return;
    frame.endIntro?.();
    frame.api?.destroy();
    frame.querySelector('.mount')?.remove();
    frame.insertAdjacentHTML('beforeend', '<p class="frame-msg" role="status">This build isn’t installed yet.</p>');
  }
}
function close(frame) {
  frame.launchToken = null;
  frame.endIntro?.();
  frame.api?.destroy();
  frame.api = null;
  $$('iframe, .mount, .frame-msg', frame).forEach(n => n.remove());
  frame.classList.remove('playing');
  frame.nextElementSibling.hidden = true;
  $('.play-big', frame).focus({ preventScroll: true });
}
$$('[data-launch]').forEach(b => b.addEventListener('click', () => launch(b)));
$$('[data-close]').forEach(b => b.addEventListener('click', () => close(b.closest('.stage').querySelector('.game-frame'))));
$$('[data-fullscreen]').forEach(b => {
  b.hidden = !document.fullscreenEnabled;
  b.addEventListener('click', () => b.closest('.stage').querySelector('.game-frame').requestFullscreen());
});

/* ── Rarity clip plays only while on screen ── */
const vids = $$('video:not([data-rarity-motion])');
if (reduce) vids.forEach(v => { v.controls = true; });
else {
  const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? e.target.play().catch(() => {}) : e.target.pause()), { threshold: .3 });
  vids.forEach(v => io.observe(v));
}
