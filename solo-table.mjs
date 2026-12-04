import { advanceMatchClock, applyMatchChoice, matchView, newMatch, randomIndex, randomMatchChoice } from './rules/match.mjs?v=perspective1';
import { roseProfile } from './rules/rose.mjs?v=crystal910';
import { resultRatings, setResultRating } from './rules/result-ratings.mjs';

const blades = new Set(['双刃', '暗刃', '巨刃']);
const flowers = new Set(['司教', '信者']);

// Each player keeps only observations from their own view. Seat numbers here are 1-based.
function observe({ board }, memory) {
  if (board.eyes.length && board.spell === null) memory.eyes = new Set(board.eyes);
  for (const seat of board.signals) memory.flowers.add(seat);
  if (board.peekCard === '白蔷薇' || board.peekCard === '司教') memory.flowers.add(board.peekTarget);
  if (blades.has(board.peekCard)) memory.blades.add(board.peekTarget);
}

function chooseBotChoice(view, memory, seat) {
  observe(view, memory);
  const { board, hand, label, prompt: { choices } } = view;
  if (choices.length === 1) return choices[0].id;
  const isBlade = blades.has(board.role);
  const exposed = board.plays.filter(play => play === '已盖牌').length;
  const whiteChance = number => memory.flowers.has(number) ? 5
    : memory.blades.has(number) ? 0 : memory.eyes.has(number) ? 2 : 3;
  const scores = choices.map(({ id }) => {
    const [kind, index] = id.split(':');
    if (kind === 'seat') {
      const target = Number(index) + 1;
      const chance = whiteChance(target);
      if (label === '传递奉献硬币') return isBlade ? 5 - chance : chance;
      if (board.spell === 7) return isBlade ? 5 - chance : chance;
      return (isBlade ? chance : 5 - chance) + Math.min(3, board.seats[target - 1].count);
    }
    if (kind === 'play') {
      const name = hand[Number(index)].label;
      if (name === '白蔷薇') {
        const threatened = board.seats.some((other, i) =>
          i + 1 !== seat && other.count && (memory.blades.has(i + 1) || memory.eyes.has(i + 1)));
        return (board.roseSafe ? -10 : 4) + (threatened ? -4 : 3) - exposed * 2;
      }
      if (blades.has(name)) return isBlade ? 1 + exposed * 3 + Math.min(4, board.round) : -5;
      if (flowers.has(name)) return isBlade ? 0 : 6 - Math.min(4, exposed);
      return isBlade ? 4 : 2;
    }
    if (id === 'pass') return isBlade ? (exposed ? 2 : 6) : 2;
    return 2;
  });
  const best = Math.max(...scores);
  const pool = choices.filter((_, index) => scores[index] >= best - 2);
  return pool[randomIndex(pool.length)].id;
}

export function createSoloTable(count, onChange, saved) {
  const match = saved?.match ?? newMatch(roseProfile, count);
  let lastStep = match.step;
  const memories = Array.from({ length: count - 1 }, (_, i) => ({
    eyes: new Set(saved?.memories[i]?.eyes),
    flowers: new Set(saved?.memories[i]?.flowers),
    blades: new Set(saved?.memories[i]?.blades),
  }));
  let timer;
  let stopped = false;

  const view = () => matchView(match, 0, roseProfile);
  const snapshot = () => ({ match, memories: memories.map(({eyes, flowers, blades}) => ({
    eyes: [...eyes], flowers: [...flowers], blades: [...blades],
  })) });

  function botTurn(batchOnly = false) {
    for (const [index, memory] of memories.entries()) {
      const seat = index + 1;
      const own = matchView(match, seat, roseProfile);
      if (!own.prompt) continue;
      const canBatch = own.prompt.choices.length === 1 && ['ready', 'ack'].includes(own.prompt.choices[0].id) &&
        (!own.board.night || Boolean(view().board.recognitionTotal));
      if (batchOnly && !canBatch) return false;
      const choice = chooseBotChoice(own, memory, seat + 1);
      if (applyMatchChoice(match, roseProfile, seat, { phase: own.phase, choice }) === 'accepted') return true;
    }
    return false;
  }

  function progress() {
    const now = Date.now();
    if (!match.step.awaitPaint) advanceMatchClock(match, roseProfile, now);
    if (match.step.deadline <= now && view().prompt) randomMatchChoice(match, roseProfile, 0, now);
    // Acknowledgements from computers can share one frame. A player prompt is never automated.
    while (botTurn(true)) { /* Consume ready/ack prompts. */ }
    roseProfile.rememberSight(match, 0);
    if (match.step !== lastStep && match.step.kind === 'coinCue' && match.step.duration) match.step.awaitPaint = true;
    lastStep = match.step;
    // A bot can remember what it learned without saving the privately sampled face on the observer's device.
    if (match.spell === 11 && match.coin !== 0 && match.peekTarget > 0 && match.peekCard) {
      if (match.step.kind === 'return') observe(matchView(match, match.coin, roseProfile), memories[match.coin - 1]);
      delete match.peekCard;
      match.notices[match.coin] = null;
    }
    const own = view();
    if (own.board.winner) own.board.ratings = resultRatings(match, 1);
    onChange(own, snapshot());
    if (stopped) return;
    if (match.step.awaitPaint) {
      const cue = match.step;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (stopped || match.step !== cue) return;
        delete cue.awaitPaint;
        cue.until = Date.now() + cue.duration;
        progress();
      }));
    } else if (match.step.until !== undefined) {
      timer = setTimeout(() => {
        advanceMatchClock(match, roseProfile, Date.now());
        progress();
      }, Math.max(0, match.step.until - Date.now()));
    } else if (!own.prompt && !own.board.winner) {
      timer = setTimeout(() => { if (botTurn()) progress(); }, 420);
    } else if (own.prompt && own.deadline) {
      timer = setTimeout(progress, Math.max(0, own.deadline - Date.now()));
    }
  }

  return {
    start: progress,
    rate(rating) {
      if (!stopped && setResultRating(match, 1, rating) === 'accepted') progress();
    },
    act(phase, choice) {
      if (!stopped && phase === match.phase && match.step.deadline <= Date.now()) {
        clearTimeout(timer);
        progress();
        return false;
      }
      if (stopped || applyMatchChoice(match, roseProfile, 0, { phase, choice }) !== 'accepted') return false;
      clearTimeout(timer);
      progress();
      return true;
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
