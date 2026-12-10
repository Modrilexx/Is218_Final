import { newSession, deal, hit, stand, doubleDown, split, canDouble, canSplit, stats, value, ranks, batch } from './engine.js';
import { estimate } from './estimate.js';
import { createTable } from './table.js';
import { setupTelemetry } from './telemetry.js';

const defaultSeed = 'estuary';
const actions = { deal, hit, stand, split, double: doubleDown };
const actionText = { deal: 'Dealing the opening hand', hit: 'Drawing a card', stand: 'Resolving the hand', double: 'Drawing one card', split: 'Separating the pair' };
const tabs = [['cards', 'Card log'], ['rank', 'Rank tracker'], ['history', 'Hand history'], ['batch', 'Batch lab']];
const outcomes = { win: 'Win', loss: 'Loss', push: 'Push', mixed: 'Split result' };

function loadStyles(root) {
  const sheet = root.ownerDocument.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = new URL('./jackfish.css', import.meta.url).href;
  const ready = new Promise(resolve => {
    sheet.onload = sheet.onerror = resolve;
  });
  root.append(sheet);
  return ready;
}

const markup = `
<article class="app" aria-labelledby="title">
  <header class="mast">
    <div class="brand"><span class="fish" aria-hidden="true"></span><div><h1 id="title">JackFish <em>Light</em></h1><p>Blackjack table &amp; shoe analytics</p></div></div>
    <div class="header-right"><span class="session-label">Simulated table</span><button type="button" class="exit">Exit</button></div>
  </header>
  <div class="workspace">
    <section class="play-column" aria-label="Blackjack table">
      <div class="round-meta"><span class="shoe-tag">Shoe 01</span><span class="hand-tag">Hand 01</span>
        <label class="tracer-toggle"><input id="tracers" type="checkbox" checked> Card tracers</label></div>
      <div class="table-host"></div>
      <div class="gamebar">
        <div class="table-state" role="status"><strong>Preparing the shoe</strong><p></p></div>
        <div class="actions" aria-label="Hand actions">
          <button type="button" data-action="hit" aria-label="Hit" aria-describedby="rate-hit" disabled>Hit<small id="rate-hit" class="action-odds"></small></button><button type="button" data-action="stand" aria-label="Stand" aria-describedby="rate-stand" disabled>Stand<small id="rate-stand" class="action-odds"></small></button>
          <button type="button" data-action="split" aria-label="Split" aria-describedby="rate-split" disabled>Split<small id="rate-split" class="action-odds"></small></button><button type="button" data-action="double" aria-label="Double" aria-describedby="rate-double" disabled>Double<small id="rate-double" class="action-odds"></small></button>
          <button type="button" class="primary" data-action="deal" hidden>Deal hand</button>
        </div>
      </div>
    </section>
    <aside class="side-column" aria-label="Current shoe and action probabilities"><section id="count-panel"></section><section id="odds-panel"></section></aside>
  <section class="lab" aria-label="Shoe records and simulations">
    <div class="tabbar" role="tablist" aria-label="Shoe analysis">${tabs.map(([key, name], i) => `<button type="button" role="tab" id="tab-${key}" aria-controls="${key}-panel" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${name}</button>`).join('')}</div>
    <div class="tabpanels">
      ${tabs.slice(0,3).map(([key],i) => `<section role="tabpanel" id="${key}-panel" aria-labelledby="tab-${key}" ${i ? 'hidden' : ''}></section>`).join('')}
      <section role="tabpanel" id="batch-panel" aria-labelledby="tab-batch" hidden>
        <h2>Batch outcomes</h2><p class="note">Both sides draw below 17 and stand on all 17s. Each sample begins with an independent, seeded shoe.</p>
        <div class="batch-tools"><label>Hands <select><option>100</option><option>500</option><option>1000</option></select></label><button type="button" class="run">Run batch</button></div>
        <div class="batch-results">${[['win','Wins'],['loss','Losses'],['push','Pushes']].map(([key,label]) => `<div class="batch-stat" data-kind="${key}"><span>${label}</span><strong>—</strong><small></small></div>`).join('')}</div>
        <p class="batch-summary jf-mini-note" role="status"></p>
      </section>
    </div>
  </section>
  </div>
  <footer class="settings">
    <div class="seed-field"><label>Seed <input id="seed" type="text" maxlength="64" spellcheck="false" autocomplete="off" autocapitalize="none" value="estuary"></label>
    <button type="button" class="reset" title="Restart the session with this seed">Reset</button></div>
    <details class="rules"><summary>Table rules &amp; methods</summary>
      <p>Six decks, shuffled at 75% penetration before the next round. The dealer peeks for blackjack with an ace or ten-value upcard, and stands on soft 17. Naturals resolve on the opening deal.</p>
      <p>Split one matching-rank pair. Each split ace receives one more card. Double takes one card and stands on an opening unsplit hand. An ordinary 21 stands automatically. Play has no wagers.</p>
      <p>Each tracer follows a generated card from the shoe. Its ID records the shoe and draw number. Its face changes the Hi-Lo count when revealed: 2–6 add one, 7–9 add zero, and tens, face cards and aces subtract one.</p>
      <p>Decision estimates sample the publicly unseen ranks without replacement, accounting for the dealer’s peek. Hit draws at least once and then draws below 17. Stand keeps the current total. Split uses the same below-17 rule for both hands and reports outcomes per resulting hand. Double takes exactly one card.</p>
      <p>Reset replays the entered seed from the first hand and clears the session’s log. Batch lab uses a separate shoe with the entered seed. All data stays in this browser session.</p>
    </details>
  </footer>
</article>
<section class="paused" aria-label="Paused table" hidden><h2>JackFish <em>Light</em></h2><p>The current shoe and hand are paused.</p><button type="button" class="resume">Resume</button></section>`;

// Deliver the public log and counts in the same order that the cards land on the felt.
function cueTracker(state, before, previousEventCount, previousHistoryCount, update) {
  const metrics = { ...before, unseenRanks: before.unseenRanks.slice() };
  let cursor = previousEventCount;
  return cue => {
    let index = cursor;
    while (index < state.events.length) {
      const event = state.events[index];
      if (cue.hidden ? event.type === 'conceal' && event.id === cue.id
        : event.type === 'identify' && event.card.id === cue.id) break;
      index++;
    }
    if (index === state.events.length) return;
    cursor = index + 1;
    const event = state.events[index];
    if (cue.kind === 'deal') metrics.remaining--;
    if (!cue.hidden) {
      metrics.unseenRanks[ranks.indexOf(event.card.rank)]--;
      metrics.exposed++;
      metrics.running = event.runningCount;
    }
    metrics.decksLeft = metrics.remaining / 52;
    metrics.trueCount = metrics.decksLeft ? metrics.running / metrics.decksLeft : 0;
    metrics.penetration = 1 - metrics.remaining / 312;
    update({ ...state, phase: 'dealing', events: state.events.slice(0, cursor),
      history: state.history.slice(0, previousHistoryCount) }, metrics, null);
  };
}

function mount(container, { onExit, onComplete } = {}) {
  const doc = container.ownerDocument;
  const host = doc.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = markup;
  const stylesReady = loadStyles(root);
  container.append(host);
  const get = selector => root.querySelector(selector);
  const app = get('.app'), pauseView = get('.paused'), resume = get('.resume');
  const trace = get('#tracers'), seedInput = get('#seed');
  const labels = { title: get('.table-state strong'), detail: get('.table-state p'), hand: get('.hand-tag'), shoe: get('.shoe-tag') };
  const buttons = Object.fromEntries([...root.querySelectorAll('[data-action]')].map(button => [button.dataset.action, button]));
  const table = createTable(get('.table-host'));
  const dashboard = setupTelemetry(root);
  const listeners = new AbortController();
  const listen = (node, event, handler) => node.addEventListener(event, handler, { signal: listeners.signal });
  let state = newSession(defaultSeed);
  let paused = false, busy = false, destroyed = false, revision = 0, reportedHand = 0;

  function selectedSeed() { return seedInput.value.trim() || defaultSeed; }
  function showActionOdds(odds) {
    for (const key of ['hit', 'stand', 'split', 'double']) {
      const rate = get('#rate-' + key);
      const action = odds?.[key];
      rate.textContent = action ? (action.win * 100).toFixed(1) + '% win' : '';
    }
  }
  function setActions() {
    const playing = !busy && state.phase === 'player';
    buttons.hit.disabled = buttons.stand.disabled = !playing;
    buttons.split.disabled = !playing || !canSplit(state);
    buttons.double.disabled = !playing || !canDouble(state);
    buttons.deal.hidden = state.phase !== 'settled' || busy;
    buttons.deal.disabled = busy;
    buttons.split.title = canSplit(state) ? 'Play this pair as two hands' : 'Requires an opening pair of the same rank';
    buttons.double.title = canDouble(state) ? 'Take one card, then stand' : 'Available on two opening cards before splitting';
    trace.disabled = busy;
  }
  function updateRoundLabel() {
    labels.hand.textContent = 'Hand ' + String(state.handNumber).padStart(2, '0');
    labels.shoe.textContent = 'Shoe ' + String(state.shoeNumber).padStart(2, '0');
  }
  function readyDisplay() {
    updateRoundLabel();
    const metrics = stats(state);
    const odds = state.phase === 'player' ? estimate({
      playerRanks: state.player.map(card => card.rank), upRank: state.dealer[0].rank,
      unseenRanks: metrics.unseenRanks, canSplit: canSplit(state), canDouble: canDouble(state)
    }) : null;
    dashboard.render(state, metrics, odds);
    showActionOdds(odds);
    const settled = state.phase === 'settled';
    labels.title.textContent = settled ? outcomes[state.outcome] : state.hands.length > 1
      ? 'Your move · hand ' + (state.activeIndex + 1) : 'Your move';
    labels.detail.textContent = settled ? state.reason : 'Your total ' + value(state.player) + ' · Dealer shows ' + value([state.dealer[0]]);
    setActions();
  }
  function reportRound() {
    if (state.phase !== 'settled' || reportedHand === state.handNumber) return;
    reportedHand = state.handNumber;
    const record = state.history.at(-1);
    onComplete?.({ kind: 'hand', seed: state.seed, handNumber: state.handNumber,
      outcome: record.outcome, playerTotal: record.playerTotal, dealerTotal: record.dealerTotal,
      results: record.results.map(item => ({ ...item })) });
  }
  async function move(name, focus = false) {
    if (busy || paused || destroyed) return;
    busy = true;
    const ticket = ++revision;
    const previousShoe = state.shoeNumber;
    const previousEventCount = state.events.length, previousHistoryCount = state.history.length;
    let metrics = stats(state);
    const cues = actions[name](state);
    if (previousShoe !== state.shoeNumber) {
      metrics = { running: 0, trueCount: 0, decksLeft: 6, remaining: 312, exposed: 0, penetration: 0, unseenRanks: Array(13).fill(24) };
    }
    setActions();
    showActionOdds(null);
    updateRoundLabel();
    labels.title.textContent = actionText[name];
    labels.detail.textContent = '';
    const pendingState = { ...state, phase: 'dealing', events: state.events.slice(0, previousEventCount), history: state.history.slice(0, previousHistoryCount) };
    dashboard.render(pendingState, metrics, null);
    const onLand = cueTracker(state, metrics, previousEventCount, previousHistoryCount, (view, current, odds) => {
      if (ticket === revision) dashboard.render(view, current, odds);
    });
    await stylesReady;
    if (ticket !== revision) return;
    await table.render(state, cues, { tracers: trace.checked, onLand });
    if (ticket !== revision) return;
    busy = false;
    readyDisplay();
    if (focus && !root.activeElement) (state.phase === 'settled' ? buttons.deal : buttons.hit).focus({ preventScroll: true });
    reportRound();
  }
  function stopPlayback() {
    revision++;
    table.cancel();
    busy = false;
  }
  function pause() {
    if (paused || destroyed) return;
    const focused = app.contains(root.activeElement);
    paused = true;
    stopPlayback();
    app.hidden = true;
    pauseView.hidden = false;
    if (focused) resume.focus({ preventScroll: true });
  }
  function sample(notify) {
    const seed = selectedSeed(), count = Number(get('#batch-panel select').value);
    const counts = batch(seed, count);
    for (const kind of ['win','loss','push']) {
      const box = get('.batch-stat[data-kind="' + kind + '"]');
      box.querySelector('strong').textContent = String(counts[kind]);
      box.querySelector('small').textContent = (100 * counts[kind] / count).toFixed(1) + '%';
    }
    get('.batch-summary').textContent = count + ' generated hands · Seed “' + seed + '”';
    if (notify) onComplete?.({ kind: 'batch', seed, hands: count, ...counts });
  }
  const tabButtons = tabs.map(([key]) => get('#tab-' + key));
  function selectTab(index, focus) {
    tabButtons.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      get('#' + tab.getAttribute('aria-controls')).hidden = i !== index;
    });
    if (focus) tabButtons[index].focus({ preventScroll: true });
  }
  tabButtons.forEach((tab, i) => {
    listen(tab, 'click', () => selectTab(i, false));
    listen(tab, 'keydown', event => {
      const destinations = { ArrowLeft: (i + tabs.length - 1) % tabs.length, ArrowRight: (i + 1) % tabs.length, Home: 0, End: tabs.length - 1 };
      if (!(event.key in destinations)) return;
      event.preventDefault();
      selectTab(destinations[event.key], true);
    });
  });
  for (const [name, button] of Object.entries(buttons)) listen(button, 'click', () => {
    if (!button.disabled && !button.hidden) void move(name, true);
  });
  listen(get('.exit'), 'click', () => { pause(); onExit?.(); });
  listen(resume, 'click', async () => {
    if (!paused || destroyed) return;
    paused = false;
    const ticket = ++revision;
    busy = true;
    pauseView.hidden = true;
    app.hidden = false;
    await stylesReady;
    if (ticket !== revision) return;
    await table.render(state, [], { tracers: trace.checked });
    if (ticket !== revision) return;
    busy = false;
    readyDisplay();
    (state.phase === 'settled' ? buttons.deal : buttons.hit).focus({ preventScroll: true });
    reportRound();
  });
  listen(trace, 'change', () => { if (!busy && !paused) void table.render(state, [], { tracers: trace.checked }); });
  listen(get('.reset'), 'click', () => {
    if (paused || destroyed) return;
    stopPlayback();
    state = newSession(seedInput.value = selectedSeed());
    reportedHand = 0;
    void move('deal');
  });
  listen(get('.run'), 'click', () => { if (!paused && !destroyed) sample(true); });
  sample(false);
  const ready = move('deal');
  return {
    ready,
    stylesReady,
    pause,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopPlayback();
      listeners.abort();
      table.destroy();
      dashboard.destroy();
      host.remove();
    }
  };
}

export { mount };
