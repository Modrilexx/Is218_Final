// Active decisions are conditioned on a completed dealer peek. All samples are
// generated locally from publicly unseen rank counts, including the hidden card.
const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const TRIALS = 16384;

function valueOf(rank) {
  const index = RANKS.indexOf(rank);
  if (index < 0) throw new RangeError("Unknown card rank.");
  return Math.min(index + 1, 10);
}

function total(low, hasAce) {
  return hasAce && low <= 11 ? low + 10 : low;
}

// A trial builds only the prefix needed by any branch. Each branch rewinds
// to immediately after the same hole card, then consumes that possible future
// in its own play order. Undoing swaps restores the public bag for the next trial.
function makeSampler(counts, up, seed) {
  const bag = [];
  const eligible = [];
  for (let rank = 0; rank < counts.length; rank++) {
    const value = Math.min(rank + 1, 10);
    const permitted = !(up === 1 && value === 10) && !(up === 10 && value === 1);
    for (let copy = 0; copy < counts[rank]; copy++) {
      if (permitted) eligible.push(bag.length);
      bag.push(value);
    }
  }
  if (bag.length < 2 || !eligible.length) {
    throw new RangeError("No valid active decision after the dealer peek.");
  }
  const swaps = new Uint16Array(bag.length);
  let state = 0;
  let generated = 0;
  let cursor = 0;

  function random() {
    // Mulberry32 is used solely for these reproducible simulation samples.
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), state | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  }

  function swap(i, j) {
    const old = bag[i];
    bag[i] = bag[j];
    bag[j] = old;
  }

  return {
    start(trial) {
      for (let i = generated - 1; i >= 0; i--) swap(i, swaps[i]);
      state = (seed + Math.imul(trial, 0x9e3779b9)) >>> 0;
      swaps[0] = eligible[Math.floor(random() * eligible.length)];
      swap(0, swaps[0]);
      generated = cursor = 1;
      return bag[0];
    },
    rewind() {
      cursor = 1;
    },
    draw() {
      if (cursor === generated) {
        if (cursor === bag.length) throw new RangeError("Shoe exhausted during an outcome trial.");
        swaps[cursor] = cursor + Math.floor(random() * (bag.length - cursor));
        swap(cursor, swaps[cursor]);
        generated++;
      }
      return bag[cursor++];
    },
    nextBust(low, hasAce) {
      // Subtract the expected busting card occupied by the conditioned hole.
      const busts = value => total(low + value, hasAce || value === 1) > 21;
      const allBusts = bag.reduce((n, value) => n + Number(busts(value)), 0);
      const holeBusts = eligible.reduce((n, index) => n + Number(busts(bag[index])), 0);
      return (allBusts - holeBusts / eligible.length) / (bag.length - 1);
    }
  };
}

function playTo17(low, hasAce, shoe) {
  while (total(low, hasAce) < 17) {
    const value = shoe.draw();
    low += value;
    hasAce ||= value === 1;
  }
  return total(low, hasAce);
}

function record(counts, player, dealer) {
  if (player > 21 || (dealer <= 21 && dealer > player)) counts.loss++;
  else if (dealer > 21 || player > dealer) counts.win++;
  else counts.push++;
}

function probabilities(counts, denominator) {
  return { win: counts.win / denominator, loss: counts.loss / denominator, push: counts.push / denominator };
}

// Each action uses 16,384 public-state-seeded trials. For a single hand the
// worst-case approximate 95% Monte Carlo margin is ±0.8 percentage points.
// Split counts the average outcome of its two dependent hands per trial;
// the same conservative pointwise margin uses trials as the sample size.
// bust is exact for the next player card under the same peek condition.
function estimate({ playerRanks, upRank, unseenRanks, canSplit = false, canDouble = false }) {
  if (!Array.isArray(unseenRanks) || unseenRanks.length !== 13 ||
      !unseenRanks.every(n => Number.isInteger(n) && n >= 0 && n <= 24)) {
    throw new RangeError("Expected thirteen six-deck public rank counts.");
  }
  if (!Array.isArray(playerRanks) || playerRanks.length < 2) {
    throw new RangeError("Expected an active player hand.");
  }
  const cards = playerRanks.map(valueOf);
  const up = valueOf(upRank);
  const low = cards.reduce((sum, value) => sum + value, 0);
  const hasAce = cards.includes(1);
  const standing = total(low, hasAce);
  const splitAllowed = canSplit && cards.length === 2 && playerRanks[0] === playerRanks[1];
  const doubleAllowed = canDouble && cards.length === 2;
  let seed = 2166136261;
  for (const n of [up, cards.length, ...cards, ...unseenRanks]) seed = Math.imul(seed ^ n, 16777619);
  const shoe = makeSampler(unseenRanks, up, seed);
  const bust = shoe.nextBust(low, hasAce);
  const stand = { win: 0, loss: 0, push: 0 };
  const hit = { win: 0, loss: 0, push: 0 };
  const double = { win: 0, loss: 0, push: 0 };
  const split = { win: 0, loss: 0, push: 0 };

  for (let trial = 0; trial < TRIALS; trial++) {
    const hole = shoe.start(trial);
    const dealerLow = up + hole;
    const dealerAce = up === 1 || hole === 1;
    const finishDealer = () => playTo17(dealerLow, dealerAce, shoe);

    record(stand, standing, finishDealer());

    shoe.rewind();
    const first = shoe.draw();
    const afterOne = total(low + first, hasAce || first === 1);
    if (doubleAllowed) record(double, afterOne, afterOne > 21 ? 0 : finishDealer());

    shoe.rewind();
    shoe.draw();
    const afterHit = playTo17(low + first, hasAce || first === 1, shoe);
    record(hit, afterHit, afterHit > 21 ? 0 : finishDealer());

    if (splitAllowed) {
      shoe.rewind();
      const left = shoe.draw();
      const right = shoe.draw();
      const pair = cards[0];
      const splitTotal = card => pair === 1
        ? total(pair + card, true)
        : playTo17(pair + card, card === 1, shoe);
      const hand1 = splitTotal(left);
      const hand2 = splitTotal(right);
      const dealer = hand1 > 21 && hand2 > 21 ? 0 : finishDealer();
      record(split, hand1, dealer);
      record(split, hand2, dealer);
    }
  }
  return {
    stand: probabilities(stand, TRIALS),
    hit: probabilities(hit, TRIALS),
    double: doubleAllowed ? probabilities(double, TRIALS) : null,
    split: splitAllowed ? probabilities(split, 2 * TRIALS) : null,
    bust,
    trials: TRIALS
  };
}

export { estimate };
