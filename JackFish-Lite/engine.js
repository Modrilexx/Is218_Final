// Seeded, local six-deck practice shoe. Suits and ranks are used solely for display and scoring.
const ranks = Object.freeze(['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']);
const suits = ['spades', 'hearts', 'diamonds', 'clubs'];
const faces = new Set(['10', 'J', 'Q', 'K']);
const decks = 6;
const shoeSize = decks * 52;
const cutRemaining = shoeSize / 4;
const privateState = new WeakMap();

function stream(seed) {
  let state = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    state = Math.imul(state ^ seed.charCodeAt(i), 16777619) >>> 0;
  }
  return function random() {
    state = (state + 0x6D2B79F5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function value(cards) {
  let total = 0;
  let hasAce = false;
  for (const { rank } of cards) {
    if (rank === 'A') {
      total++;
      hasAce = true;
    } else {
      total += faces.has(rank) ? 10 : Number(rank);
    }
  }
  return hasAce && total <= 11 ? total + 10 : total;
}

function log(s, type, text, detail = {}) {
  s.events.push({ type, text, hand: s.handNumber, shoe: s.shoeNumber, ...detail });
}

function shuffle(s) {
  const rng = privateState.get(s).rng;
  s.shoe = Array.from({ length: decks }, () =>
    suits.flatMap(suit => ranks.map(rank => ({ rank, suit })))
  ).flat();
  for (let i = s.shoe.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [s.shoe[i], s.shoe[j]] = [s.shoe[j], s.shoe[i]];
  }
  s.shoeNumber++;
  s.seenRanks = Array(ranks.length).fill(0);
  s.runningCount = 0;
  log(s, 'shuffle', 'Fresh six-deck shoe. The running count starts at zero.');
}

function newSession(seed = 'shoal') {
  const s = {
    seed: String(seed), shoeNumber: 0, handNumber: 0, phase: 'ready',
    player: [], dealer: [], holeRevealed: false, shoe: [], hands: [], activeIndex: 0,
    seenRanks: [], runningCount: 0, outcome: null, reason: '',
    history: [], events: [],
  };
  privateState.set(s, { rng: stream(s.seed), hole: null });
  shuffle(s);
  return s;
}

function stats(s) {
  const remaining = s.shoe.length;
  const decksLeft = remaining / 52;
  return {
    running: s.runningCount,
    // Use the physical undealt cards. The reserved hole card is off the shoe.
    trueCount: decksLeft > 0 ? s.runningCount / decksLeft : 0,
    decksLeft, remaining,
    exposed: s.seenRanks.reduce((a, b) => a + b, 0),
    penetration: (shoeSize - remaining) / shoeSize,
    unseenRanks: s.seenRanks.map(n => decks * 4 - n),
  };
}

function hiLo(rank) {
  if (rank === 'A' || faces.has(rank)) return -1;
  return Number(rank) <= 6 ? 1 : 0;
}

function newHand(cards = []) {
  return { cards, status: 'playing', outcome: null, reason: '', doubled: false };
}

function setActive(s, handIndex) {
  s.activeIndex = handIndex;
  s.player = s.hands[handIndex].cards;
}

function draw(s) {
  const card = s.shoe.pop();
  const drawNumber = shoeSize - s.shoe.length;
  return { ...card, id: `S${s.shoeNumber}-${String(drawNumber).padStart(3, '0')}` };
}

function expose(s, seat, card, kind, cues, handIndex = s.activeIndex) {
  const cards = seat === 'dealer' ? s.dealer : s.hands[handIndex].cards;
  const seatInfo = seat === 'dealer' ? { seat } : { seat, handIndex };
  const index = cards.length;
  cards.push(card);
  s.seenRanks[ranks.indexOf(card.rank)]++;
  const delta = hiLo(card.rank);
  s.runningCount += delta;
  const subject = seat === 'dealer' ? 'Dealer' : 'Player';
  const verb = kind === 'reveal' ? 'turned over' : 'received';
  log(s, 'identify', `${subject} ${verb} ${card.rank} of ${card.suit}.`, {
    ...seatInfo, card: { ...card }, index, delta, runningCount: s.runningCount, via: kind,
  });
  cues.push({ kind, ...seatInfo, index, hidden: false, id: card.id });
}

function reveal(s, cues) {
  if (s.holeRevealed) return;
  const secret = privateState.get(s);
  expose(s, 'dealer', secret.hole, 'reveal', cues);
  secret.hole = null;
  s.holeRevealed = true;
}

function compare(player, dealer) {
  if (player > 21) return { outcome: 'loss', reason: 'Player went over 21.' };
  if (dealer > 21) return { outcome: 'win', reason: 'Dealer went over 21.' };
  if (player > dealer) return { outcome: 'win', reason: 'Player finished with the higher total.' };
  if (player < dealer) return { outcome: 'loss', reason: 'Dealer finished with the higher total.' };
  return { outcome: 'push', reason: 'Player and dealer finished with equal totals.' };
}

function finishRound(s, cues, openingResult) {
  reveal(s, cues);
  let dealerTotal = value(s.dealer);
  const needsDealer = !openingResult && s.hands.some(hand => value(hand.cards) <= 21);
  while (needsDealer && dealerTotal < 17) {
    expose(s, 'dealer', draw(s), 'deal', cues);
    dealerTotal = value(s.dealer);
  }
  const results = s.hands.map((hand, handIndex) => {
    const total = value(hand.cards);
    const result = openingResult || compare(total, dealerTotal);
    Object.assign(hand, result, { status: 'settled' });
    return { handIndex, total, ...result, doubled: hand.doubled };
  });
  s.phase = 'settled';
  s.outcome = results.every(r => r.outcome === results[0].outcome) ? results[0].outcome : 'mixed';
  s.reason = results.length === 1 ? results[0].reason :
    results.map(r => `Hand ${r.handIndex + 1}: ${r.outcome}.`).join(' ');
  s.history.push({
    hand: s.handNumber, shoe: s.shoeNumber, playerTotal: value(s.player),
    dealerTotal, outcome: s.outcome, reason: s.reason, runningCount: s.runningCount,
    trueCount: stats(s).trueCount, results,
  });
  log(s, 'settle', s.reason, { outcome: s.outcome, runningCount: s.runningCount });
}

function deal(s) {
  if (s.phase === 'player') return [];
  const cues = [];
  s.handNumber++;
  if (s.shoe.length <= cutRemaining) shuffle(s);
  s.phase = 'player';
  s.hands = [newHand()];
  setActive(s, 0);
  s.dealer = [];
  s.holeRevealed = false;
  s.outcome = null;
  s.reason = '';
  log(s, 'round', 'A new hand begins.');
  expose(s, 'player', draw(s), 'deal', cues);
  expose(s, 'dealer', draw(s), 'deal', cues);
  expose(s, 'player', draw(s), 'deal', cues);
  const hole = draw(s);
  privateState.get(s).hole = hole;
  cues.push({ kind: 'deal', seat: 'dealer', index: 1, hidden: true, id: hole.id });
  log(s, 'conceal', 'Dealer received a face-down card.', { seat: 'dealer', index: 1, id: hole.id, hidden: true });
  const up = s.dealer[0];
  const playerNatural = value(s.player) === 21;
  const canPeek = up.rank === 'A' || faces.has(up.rank);
  const dealerNatural = canPeek && value([up, hole]) === 21;
  if (canPeek) log(s, 'peek', 'Dealer checked for a natural 21.');
  if (playerNatural && dealerNatural) finishRound(s, cues, { outcome: 'push', reason: 'Both opening hands have a natural 21.' });
  else if (playerNatural) finishRound(s, cues, { outcome: 'win', reason: 'Player has a natural 21.' });
  else if (dealerNatural) finishRound(s, cues, { outcome: 'loss', reason: 'Dealer has a natural 21.' });
  return cues;
}

function advanceTurn(s, cues) {
  const next = s.hands.findIndex(h => h.status === 'playing');
  if (next >= 0) setActive(s, next);
  else finishRound(s, cues);
}

function drawPlayerCard(s, cues, mustStand = false, handIndex = s.activeIndex) {
  const hand = s.hands[handIndex];
  expose(s, 'player', draw(s), 'deal', cues, handIndex);
  const points = value(hand.cards);
  if (points > 21) hand.status = 'bust';
  else if (points === 21 || mustStand) {
    hand.status = 'stood';
    log(s, 'stand', `Player hand ${handIndex + 1} automatically stood on ${points}.`, { handIndex });
  }
}

function hit(s) {
  if (s.phase !== 'player') return [];
  const cues = [];
  log(s, 'hit', 'Player chose Hit.', { handIndex: s.activeIndex });
  drawPlayerCard(s, cues);
  advanceTurn(s, cues);
  return cues;
}

function stand(s) {
  if (s.phase !== 'player') return [];
  const cues = [];
  log(s, 'stand', 'Player chose Stand.', { handIndex: s.activeIndex });
  s.hands[s.activeIndex].status = 'stood';
  advanceTurn(s, cues);
  return cues;
}

function canDouble(s) {
  return s.phase === 'player' && s.hands.length === 1 && s.player.length === 2;
}

function canSplit(s) {
  return canDouble(s) && s.player[0].rank === s.player[1].rank;
}

function doubleDown(s) {
  if (!canDouble(s)) return [];
  const cues = [];
  s.hands[s.activeIndex].doubled = true;
  log(s, 'double', 'Player chose Double and draws exactly one card.', { handIndex: s.activeIndex });
  drawPlayerCard(s, cues, true);
  advanceTurn(s, cues);
  return cues;
}

function split(s) {
  if (!canSplit(s)) return [];
  const cues = [];
  const secondCard = s.player.pop();
  s.hands.push(newHand([secondCard]));
  log(s, 'split', `Player split the pair into two hands. Card ${secondCard.id} moved to hand 2.`, {
    handIndex: 0, movedCardId: secondCard.id, toHandIndex: 1,
  });
  const splitAces = secondCard.rank === 'A';
  drawPlayerCard(s, cues, splitAces, 0);
  drawPlayerCard(s, cues, splitAces, 1);
  advanceTurn(s, cues);
  return cues;
}

function batch(seed, count) {
  if (!Number.isSafeInteger(count) || count < 0) throw new RangeError('Enter a nonnegative whole hand count.');
  const s = newSession(seed);
  const results = { win: 0, loss: 0, push: 0 };
  for (let i = 0; i < count; i++) {
    deal(s);
    while (s.phase === 'player' && value(s.player) < 17) hit(s);
    if (s.phase === 'player') stand(s);
    results[s.outcome]++;
    // Only the live shoe and count carry forward in a batch.
    s.events.length = 0;
    s.history.length = 0;
  }
  return results;
}

export { ranks, value, newSession, stats, deal, hit, stand, canDouble, canSplit, doubleDown, split, batch };
