import { ranks, canSplit, canDouble } from './engine.js';

const actions = ['Hit', 'Stand', 'Split', 'Double'];
const outcomes = ['win', 'loss', 'push'];
const pct = value => (100 * value).toFixed(1) + '%';
const signed = (value, places = 0) =>
  (value > 0 ? '+' : value < 0 ? '−' : '') + Math.abs(value).toFixed(places);
const titleCase = text => text.charAt(0).toUpperCase() + text.slice(1);
const symbols = { hearts: '♥', clubs: '♣', diamonds: '♦', spades: '♠' };

function recentCards(events, limit, shoe) {
  const found = [];
  for (let i = events.length - 1; i >= 0 && found.length < limit; i--) {
    const event = events[i];
    if (shoe !== undefined && event.shoe !== shoe) break;
    if (event.type === 'identify') found.push(event);
  }
  return found;
}

function seatName(event) {
  return event.seat === 'dealer' ? 'Dealer' : 'Player ' + (event.handIndex + 1);
}

function drawTrace(canvas, events) {
  const values = events.map(event => event.runningCount);
  const range = Math.max(2, ...values.map(Math.abs));
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  canvas.setAttribute('aria-label', values.length
    ? 'Running count after the latest ' + values.length + ' exposed cards: ' + values.map(n => signed(n)).join(', ')
    : 'Count trace begins with the first exposed card.');
  if (!ctx) return;
  ctx.clearRect(0, 0, w, h);
  const y = value => h / 2 - value / range * (h / 2 - 7);
  ctx.strokeStyle = '#506469';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();
  ctx.setLineDash([]);
  if (!values.length) return;
  const x = i => 5 + i * (w - 10) / Math.max(1, values.length - 1);
  ctx.strokeStyle = '#64daca';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x(0), y(values[0]));
  for (let i = 1; i < values.length; i++) ctx.lineTo(x(i), y(values[i]));
  ctx.stroke();
  const last = values.length - 1;
  ctx.fillStyle = '#64daca';
  ctx.beginPath();
  ctx.arc(x(last), y(values[last]), 4, 0, 2 * Math.PI);
  ctx.fill();
}

function setupTelemetry(root) {
  const doc = root.ownerDocument;
  const listeners = new AbortController();
  const panel = name => root.getElementById(name + '-panel');
  const count = panel('count');
  const oddsPanel = panel('odds');
  const rankPanel = panel('rank');
  const cards = panel('cards');
  const history = panel('history');
  const el = (tag, cls, content) => {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (content !== undefined) node.textContent = content;
    return node;
  };

  count.innerHTML = `
    <h3 class="jf-panel-heading">Hi-Lo count</h3>
    <dl class="jf-count-grid">
      <div class="jf-count-stat"><dt>Running count</dt><dd data-value="rc">0</dd></div>
      <div class="jf-count-stat"><dt>True count</dt><dd data-value="tc">0.0</dd></div>
      <div class="jf-count-stat"><dt>Decks left</dt><dd data-value="decks">6.00</dd></div>
      <div class="jf-count-stat"><dt>Cards remaining</dt><dd data-value="cards">312</dd></div>
    </dl>
    <label class="jf-penetration"><span>Shoe depth <b>0.0%</b></span><meter min="0" max="1" value="0" aria-label="Fraction of the shoe dealt"></meter></label>
    <figure class="jf-count-trace"><figcaption>Running count · latest 32 exposed cards</figcaption><canvas width="640" height="74" role="img"></canvas></figure>
    <details class="jf-count-legend"><summary>How the count works</summary><p>2–6 add 1. 7–9 add 0. Tens, face cards and aces subtract 1. Each card counts once when exposed. True count divides the running count by the undealt decks left.</p></details>`;

  oddsPanel.innerHTML = `
    <h3 class="jf-panel-heading">Decision odds</h3>
    <p class="jf-odds-context"></p>
    <table class="jf-odds-table" aria-label="Estimated outcomes by action">
      <thead><tr><th scope="col">Action</th><th scope="col">Win</th><th scope="col">Loss</th><th scope="col">Push</th></tr></thead>
      <tbody></tbody>
    </table>
    <details class="jf-count-legend"><summary>How odds are estimated</summary>
      <p>Trials sample public unseen ranks without replacement and account for a dealer peek. Hit takes one card, then draws below 17. Stand holds. Double draws once. Split pools outcomes across both hands, which draw below 17. Split aces get one card each. The dealer stands on all 17s.</p>
      <p>Trial percentages have an approximate 95% sampling margin of up to ±0.8 percentage points per outcome. Next-card bust uses an exact calculation.</p>
    </details>`;
  const oddsBody = oddsPanel.querySelector('tbody');
  const oddsRows = actions.map(actionName => {
    const row = oddsBody.insertRow();
    const header = el('th', '', actionName);
    header.scope = 'row';
    const note = el('small', 'jf-row-note');
    header.append(note);
    row.append(header);
    return { note, cells: outcomes.map(() => row.insertCell()) };
  });

  const rankSummary = el('p', 'jf-mini-note');
  const chart = el('ol', 'jf-rank-chart');
  chart.setAttribute('aria-label', 'Unseen cards by rank');
  const bars = ranks.map(rank => {
    const li = el('li', 'jf-rank');
    const number = el('span', 'jf-rank-value');
    const track = el('span', 'jf-rank-track');
    const fill = el('span', 'jf-rank-fill');
    const label = el('span', 'jf-rank-label', rank);
    track.append(fill);
    li.append(number, track, label);
    chart.append(li);
    return { li, number, fill };
  });
  rankPanel.replaceChildren(rankSummary, chart, el('p', 'jf-mini-note',
    'Each rank starts at 24. Unseen cards include any face-down card.'));

  const recentSummary = el('p', 'jf-mini-note');
  const latest = el('ol', 'jf-log');
  latest.setAttribute('aria-label', 'Recently identified cards, newest first');
  const logDetails = el('details', 'jf-event-log');
  const logSummary = el('summary', '', 'Full session event log');
  logDetails.append(logSummary);
  cards.replaceChildren(recentSummary, latest, logDetails);

  function eventRow(event) {
    const li = el('li', 'jf-card-event');
    li.append(el('span', 'jf-event-head', 'Shoe ' + event.shoe + ' · ' +
      (event.hand ? 'Hand ' + event.hand : 'Session start') + ' · ' + titleCase(event.type)),
      el('span', 'jf-event-detail', event.text));
    if (event.type === 'identify') {
      li.append(el('span', 'jf-event-detail', seatName(event) + ' · Tag ' + signed(event.delta) +
        ' · Running ' + signed(event.runningCount) + ' · ' + event.card.id));
    } else if (event.handIndex !== undefined) {
      li.append(el('span', 'jf-event-detail', 'Player hand ' + (event.handIndex + 1)));
    } else if (event.type === 'conceal' && event.id) {
      li.append(el('span', 'jf-event-detail', 'Face down · ' + event.id));
    }
    return li;
  }

  function resultRow(hand) {
    const li = el('li', 'jf-history-row');
    li.append(el('strong', 'jf-event-head', 'Hand ' + hand.hand + ' · ' + titleCase(hand.outcome)),
      el('span', 'jf-event-detail', 'Shoe ' + hand.shoe + ' · Dealer ' + hand.dealerTotal +
        ' · Running ' + signed(hand.runningCount) + ' · True ' + signed(hand.trueCount, 1)));
    for (const part of hand.results) {
      const name = hand.results.length === 1 ? 'Player' : 'Player ' + (part.handIndex + 1);
      li.append(el('span', 'jf-event-detail', name + ' · ' + part.total +
        (part.doubled ? ' · Doubled' : '') + ' · ' + titleCase(part.outcome) + ' — ' + part.reason));
    }
    return li;
  }

  // The latest page follows the game. Reading earlier pages keeps their place.
  function pager(host, kind, listClass, pageSize, renderItem, empty) {
    const list = el('ol', listClass);
    const status = el('span');
    const navigation = el('div', 'jf-log-pagination');
    const earlier = el('button', '', 'Earlier');
    const later = el('button', '', 'Later');
    earlier.type = later.type = 'button';
    earlier.setAttribute('aria-label', 'Earlier ' + kind);
    later.setAttribute('aria-label', 'Later ' + kind);
    status.setAttribute('aria-live', 'polite');
    navigation.append(earlier, status, later);
    host.append(list, navigation);
    let items = [];
    let page = null;
    let previousLength = -1;
    let lastRenderedPage = -1;

    function paint() {
      const lastPage = Math.max(0, Math.ceil(items.length / pageSize) - 1);
      const current = page === null ? lastPage : Math.min(page, lastPage);
      const start = current * pageSize;
      const end = Math.min(items.length, start + pageSize);
      const visible = items.slice(start, end).reverse().map(renderItem);
      list.reversed = true;
      list.start = end;
      list.replaceChildren(...(visible.length ? visible : [el('li', 'jf-mini-note', empty)]));
      status.textContent = items.length ? (start + 1) + '–' + end + ' of ' + items.length : '0 ' + kind;
      earlier.disabled = current === 0;
      later.disabled = current === lastPage;
      navigation.hidden = items.length <= pageSize;
      previousLength = items.length;
      lastRenderedPage = current;
    }
    earlier.addEventListener('click', () => { page = Math.max(0, lastRenderedPage - 1); paint(); },
      { signal: listeners.signal });
    later.addEventListener('click', () => {
      page = lastRenderedPage + 1;
      if (page >= Math.ceil(items.length / pageSize) - 1) page = null;
      paint();
    }, { signal: listeners.signal });
    return listItems => {
      if (items === listItems && listItems.length === previousLength) return;
      if (items !== listItems) page = null;
      items = listItems;
      paint();
    };
  }

  const showEvents = pager(logDetails, 'events', 'jf-log', 16, eventRow, 'Waiting for session events.');
  history.replaceChildren();
  const showHistory = pager(history, 'hands', 'jf-history-list', 8, resultRow, 'Settled hands will appear here.');

  function renderCards(state) {
    const recent = recentCards(state.events, 6);
    recentSummary.textContent = recent.length ? 'Latest ' + recent.length + ' identified cards · newest first' :
      'Public cards will appear as they are identified.';
    latest.replaceChildren(...recent.map(event => {
      const row = el('li', 'jf-card-event');
      const { rank, suit, id } = event.card;
      const face = el('strong', 'jf-event-head', rank + symbols[suit] + ' · ' + seatName(event));
      face.setAttribute('aria-label', rank + ' of ' + suit + ', ' + seatName(event));
      row.append(face, el('span', 'jf-event-detail', 'Hand ' + event.hand + ' · Tag ' + signed(event.delta) +
        ' · Running ' + signed(event.runningCount) + ' · ' + id));
      return row;
    }));
    logSummary.textContent = 'Full session event log (' + state.events.length + ')';
    showEvents(state.events);
    showHistory(state.history);
  }

  function render(state, metrics, odds) {
    count.querySelector('[data-value="rc"]').textContent = signed(metrics.running);
    count.querySelector('[data-value="tc"]').textContent = signed(metrics.trueCount, 1);
    count.querySelector('[data-value="decks"]').textContent = metrics.decksLeft.toFixed(2);
    count.querySelector('[data-value="cards"]').textContent = metrics.remaining;
    count.querySelector('.jf-penetration b').textContent = pct(metrics.penetration);
    count.querySelector('meter').value = metrics.penetration;
    drawTrace(count.querySelector('canvas'), recentCards(state.events, 32, state.shoeNumber).reverse());

    const active = state.phase === 'player';
    oddsPanel.querySelector('.jf-odds-context').textContent = !active
      ? 'Deal a hand to see active decisions.'
      : odds ? 'Next-card bust ' + pct(odds.bust) + ' · ' + odds.trials.toLocaleString('en-US') + ' trials per action'
        : 'Calculating from public cards…';
    const allowed = [active, active, canSplit(state), canDouble(state)];
    const afterSplit = state.hands.length > 1;
    const unavailable = ['', '', afterSplit ? 'Already split' : 'Opening pair required',
      afterSplit ? 'After split' : 'Opening two only'];
    actions.forEach((actionName, i) => {
      const rates = active && odds && odds[actionName.toLowerCase()];
      const { note, cells } = oddsRows[i];
      note.textContent = !active ? 'No active hand' : !allowed[i] ? unavailable[i] : !rates ? 'Pending' : '';
      note.hidden = !note.textContent;
      outcomes.forEach((result, j) => { cells[j].textContent = rates ? pct(rates[result]) : '—'; });
    });

    rankSummary.textContent = 'Shoe ' + state.shoeNumber + ' · ' + metrics.exposed + ' cards exposed';
    bars.forEach(({ li, number, fill }, i) => {
      const unseen = metrics.unseenRanks[i];
      number.textContent = unseen;
      fill.style.height = (unseen / 24 * 100) + '%';
      li.title = ranks[i] + ': ' + unseen + ' unseen, ' + (24 - unseen) + ' exposed';
      li.setAttribute('aria-label', li.title);
    });
    renderCards(state);
  }

  return { render, destroy() { listeners.abort(); } };
}

export { setupTelemetry };
