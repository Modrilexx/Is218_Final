(() => {
  const gallery = document.querySelector('.mine-strip');
  const cards = [...gallery.querySelectorAll('.phone')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const hoverInput = matchMedia('(any-hover: hover)');
  let pinned = null;
  let hover = null;
  let focused = null;

  function showCard() {
    const current = hover || focused || pinned;
    for (const card of cards) {
      card.classList.toggle('is-open', card === current);
      const video = card.querySelector('video[data-rarity-motion]');
      if (video) {
        const showMotion = card === current && (card === pinned || (card === hover && !reduced.matches));
        if (showMotion) video.play().catch(() => {});
        else video.pause();
      }
      card.querySelector('button').setAttribute('aria-pressed', String(card === pinned));
    }
  }

  for (const card of cards) {
    const caption = card.querySelector('figcaption');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = caption.textContent;
    button.setAttribute('aria-label', 'Enlarge preview: ' + caption.textContent);
    button.setAttribute('aria-pressed', 'false');
    caption.replaceChildren(button);
    card.addEventListener('pointerenter', event => {
      if (hoverInput.matches && event.pointerType === 'mouse') { hover = card; showCard(); }
    });
    card.addEventListener('pointerleave', () => {
      if (hover === card) { hover = null; showCard(); }
    });
    button.addEventListener('focus', () => {
      if (button.matches(':focus-visible')) { focused = card; showCard(); }
    });
    button.addEventListener('blur', () => { focused = null; showCard(); });
    button.addEventListener('click', () => {
      pinned = pinned === card ? null : card;
      focused = hover = null;
      showCard();
      if (pinned && gallery.scrollWidth > gallery.clientWidth) {
        const center = card.offsetLeft + card.offsetWidth / 2 - gallery.clientWidth / 2;
        gallery.scrollTo({ left: center, behavior: reduced.matches ? 'instant' : 'smooth' });
      }
    });
  }
  function clearSelection() { pinned = hover = focused = null; showCard(); }
  gallery.addEventListener('keydown', event => { if (event.key === 'Escape') clearSelection(); });
  document.addEventListener('pointerdown', event => {
    if (pinned && !gallery.contains(event.target)) clearSelection();
  });

  // Build the timber, rock strata and ore once at game-pixel resolution. Only the
  // lantern light, spider and short cart pass need to be redrawn while in view.
  const canvas = document.querySelector('.mine-tunnel');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const tunnel = document.createElement('canvas');
  const art = tunnel.getContext('2d');
  let w = 0, h = 0, rail = 0, lamps = [], spiderX = 0;
  let visible = false, frame = 0, elapsed = 0, last = 0;

  function rect(g, color, x, y, width, height) {
    g.fillStyle = color;
    g.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height));
  }
  function sprite(g, x, y, rows, colors) {
    rows.forEach((row, dy) => {
      for (let dx = 0; dx < row.length; dx++) {
        const color = colors[row[dx]];
        if (color) rect(g, color, x + dx, y + dy, 1, 1);
      }
    });
  }
  const crystal = ['..hh....', '.hbl....', 'mbbl..h.', 'mbbd.hl.', '.mddhbl.', '..mdmd..'];
  const amethyst = { h: '#fbd1fb', l: '#c582e9', b: '#9259c6', d: '#634372', m: '#433145' };
  const amber = { h: '#fff0aa', l: '#efbf64', b: '#cb914b', d: '#8a633d', m: '#65482e' };
  const lantern = ['..bb..', '.b..b.', 'bbbbbb', '.dyyb.', '.ywyl.', '.lylb.', 'bbbbbb', '.bllb.'];
  const brass = { b: '#69442e', d: '#885f36', y: '#f3ae49', w: '#ffe9a6', l: '#bc833d' };
  const cart = [
    '.......pp.....yy......', '.....pvvvp..ayyaa.....', '...ppvddvp.aayaady....',
    '.mmmmmmmmmmmmmmmmmmmm.', '.hrrrrrrrrrrrrrrrrrrd.', '..hcdcccccccccccdccd..',
    '..hcdhhhhhhhhhhcdccd..', '...hdccccccccccdccd...', '...hdbbbbbbbbbbdbbd...',
    '....dddddddddddddd....', '.....dhhd....dhhd.....', '.....hbbh....hbbh.....',
    '.....dhhd....dhhd.....'
  ];
  const iron = { p: '#bb75d9', v: '#8a4eac', y: '#ffe2a3', a: '#d69a48',
    m: '#d0b693', h: '#8f8177', r: '#655b5a', d: '#282125', c: '#514849', b: '#3c3237' };

  function rebuild() {
    const box = canvas.getBoundingClientRect();
    const px = box.width < 720 ? 2 : 3;
    w = canvas.width = tunnel.width = Math.max(1, Math.round(box.width / px));
    h = canvas.height = tunnel.height = Math.max(1, Math.round(box.height / px));
    rail = h - 9;
    let state = 67121;
    function random() { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; }
    let ceiling = 6;
    for (let x = 0; x < w; x += 3) {
      ceiling = Math.min(10, Math.max(3, ceiling + Math.floor(random() * 3) - 1));
      const floor = rail + 4 + Math.floor(random() * 4);
      rect(art, '#392a24', x, ceiling - 2, 3, floor - ceiling + 4);
      rect(art, '#100f16', x, ceiling, 3, floor - ceiling);
      rect(art, '#19141a', x, ceiling + 4, 3, Math.max(0, rail - ceiling - 3));
      rect(art, '#211a1c', x, rail - 9 + Math.floor(random() * 4), 3, 7);
      rect(art, '#4d3729', x, floor, 2, 1);
      if (random() < .13) rect(art, '#302429', x, 14 + random() * (rail - 17), 2 + random() * 5, 1);
    }
    for (let x = -30; x < w + 80; x += 78) {
      // Distant passages recede behind a closer set of timber portals.
      rect(art, '#211a1d', x + 14, 16, 31, rail - 16);
      rect(art, '#0f1016', x + 17, 19, 25, rail - 19);
      rect(art, '#443027', x + 16, 16, 28, 2);
      rect(art, '#3a2926', x + 16, 18, 2, rail - 18);
      rect(art, '#392921', x, 9, 5, rail - 8);
      rect(art, '#654530', x, 9, 2, rail - 9);
      rect(art, '#78513a', x - 4, 7, 82, 2);
      rect(art, '#473026', x - 4, 9, 82, 2);
      for (let i = 0; i < 6; i++) {
        rect(art, '#53392c', x + 3 + i, 16 - i, 2, 2);
        rect(art, '#4c3228', x - 1 - i, 16 - i, 2, 2);
      }
      rect(art, '#927053', x + 1, 12, 1, 1);
    }
    // A pair of exposed veins on separate ledges.
    sprite(art, Math.round(w * .22), rail - 7, crystal, amethyst);
    sprite(art, Math.round(w * .72), rail - 6, crystal, amber);
    for (let x = -2; x < w; x += 9) {
      rect(art, '#674836', x, rail + 1, 5, 3);
      rect(art, '#443127', x, rail + 3, 6, 1);
    }
    rect(art, '#8b7770', 0, rail, w, 1);
    rect(art, '#443b39', 0, rail + 1, w, 1);
    lamps = w < 250 ? [w * .14, w * .82] : [w * .12, w * .54, w * .89];
    for (const x of lamps) rect(art, '#8f7058', x + 2, 10, 1, 5);
    spiderX = Math.floor(w * .39);
    render();
  }
  function render() {
    const t = reduced.matches ? 0 : elapsed;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(tunnel, 0, 0);
    for (const x of lamps) {
      const size = 22 + 1.4 * Math.sin(t * 3 + x);
      const glow = ctx.createRadialGradient(x + 3, 19, 0, x + 3, 19, size);
      glow.addColorStop(0, '#e6944960'); glow.addColorStop(.55, '#ce80352b'); glow.addColorStop(1, '#b0733900');
      ctx.fillStyle = glow; ctx.fillRect(x - size, 5, size * 2 + 4, rail - 4);
      sprite(ctx, Math.round(x), 14, lantern, brass);
    }
    const thread = 8 + Math.round(3 * Math.sin(t * .85));
    rect(ctx, '#8a78704d', spiderX, 10, 1, thread);
    sprite(ctx, spiderX - 3, 10 + thread, ['z..d..z', '.zdddz.', '..dsd..', '.zdddz.', 'z.....z'],
      { z: '#746468', d: '#4e434c', s: '#ae7a70' });
    // Passing the seam on the way down advances the trolley a little farther.
    const bounds = canvas.getBoundingClientRect();
    const scrollPhase = Math.max(0, Math.min(1, (innerHeight - bounds.top) / (innerHeight + bounds.height)));
    const phase = (t + .9 + scrollPhase * 1.8) % 18;
    if (reduced.matches || phase < 7.6) {
      const x = reduced.matches ? w * .63 : -26 + (w + 54) * phase / 7.6;
      sprite(ctx, Math.round(x), rail - cart.length, cart, iron);
      const spoke = Math.floor(x / 3) % 2 === 0;
      for (const axle of [7, 15]) rect(ctx, '#c5a783', Math.round(x) + axle - Number(spoke), rail - 2, 1, 1);
    }
  }
  function tick(now) {
    frame = 0;
    if (!last || now - last >= 1000 / 30) {
      if (last) elapsed += Math.min(now - last, 100) / 1000;
      last = now;
      render();
    }
    if (visible && !document.hidden && !reduced.matches) frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    last = frame = 0;
    if (visible && !document.hidden && !reduced.matches) frame = requestAnimationFrame(tick);
    else render();
  }
  new ResizeObserver(rebuild).observe(canvas);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(canvas);
  reduced.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
})();
