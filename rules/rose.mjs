import { randomIndex } from './match.mjs';
// Server-only role state. Each response projects a single authenticated seat.
const cardNames = { rose: '白蔷薇', bishop: '司教', believer: '信者', double: '双刃', dark: '暗刃', great: '巨刃', ghost: '幽魂' };
const blades = ['double', 'dark', 'great'];
const buds = ['bishop', 'believer'];
const awake = ['rose', 'bishop', 'double', 'great'];
const NIGHT_CUE_MS = 3600;
const MOON_REVEAL_MS = 1850;
const COIN_CUE_MS = 5000;
// Printed board targets in seat-count order: sacrifices, deaths.
function boardGoals(count) {
  return [[3, 4], [4, 4], [4, 6], [5, 6], [5, 7], [6, 7]][count - 5];
}
const seatLabel = seat => (seat + 1) + ' 号席';
const option = (id, label) => ({ id, label });
const seatOption = seat => option('seat:' + seat, seatLabel(seat));
const allSeats = m => m.hands.map((_, i) => i);
const card = kind => ({ id: crypto.randomUUID(), kind, label: cardNames[kind], tone: blades.includes(kind) ? 'wine' : kind === 'ghost' ? 'ink' : 'jade' });

function shuffled(items) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function phaseFor(m, kind, label, actor, text, choices) {
  return { kind, label, ...(actor !== null && {turn: actor + 1}),
    prompts: allSeats(m).map(i => actor === i || actor === null ? {text, choices} : null) };
}
const acknowledge = (m, kind, label, text) => phaseFor(m, kind, label, null, text, [option('ack', '确认')]);
const chooseSeat = (m, kind, label, actor, text, seats) => phaseFor(m, kind, label, actor, text, seats.map(seatOption));
const nightPreparation = (m, night) => ({
  ...phaseFor(m, 'nightPrepare', '准备闭眼', null, '准备闭眼', [option('ready', '准备闭眼')]),
  night,
});
const readyCount = m => m.replies.filter(reply => reply?.phase === m.phase).length;
const recognitionSeats = (m, kind = m.step.kind) => kind === 'night'
  ? allSeats(m).filter(i => awake.includes(m.roles[i]))
  : kind === 'darkNight' ? [m.roles.indexOf('dark')] : null;

function nightSight(m, seat, audience) {
  const eyes = audience?.includes(seat) ? audience : [];
  const signals = eyes.length && m.step.kind === 'darkNight'
    ? allSeats(m).filter(i => ['rose', 'bishop'].includes(m.roles[i])) : [];
  return {eyes, signals};
}

function rememberSight(m, seat) {
  const {eyes, signals} = nightSight(m, seat, recognitionSeats(m));
  const seen = [...eyes, ...signals].filter(i => i !== seat).map(i => i + 1);
  const previous = m.seenSeats?.[seat] ?? [];
  if (!seen.some(number => !previous.includes(number))) return false;
  (m.seenSeats ??= {})[seat] = [...new Set([...previous, ...seen])];
  return true;
}

// The reveal log is the ledger across refreshes and mixed-version room workers.
// It contains only finalized faces, including the attributed crystal 2 rows.
function publishedBlades(m) {
  const rounds = m.history.filter(line => /^第 \d+ 轮 · /.test(line));
  const complete = m.round - (['reveal', 'end'].includes(m.step.kind) ? 0 : 1);
  if (rounds.length !== complete) return null;
  let count = 0;
  for (const [index, line] of rounds.entries()) {
    const prefix = '第 ' + (index + 1) + ' 轮 · ';
    if (!line.startsWith(prefix)) return null;
    for (const entry of line.slice(prefix.length).split('、')) {
      const face = entry.replace(/^\d+ 号席 · /, '');
      if (face === '全员跳过') continue;
      if (!Object.values(cardNames).includes(face)) return null;
      if (blades.some(kind => cardNames[kind] === face)) count++;
    }
  }
  return count;
}

function roundSeats(m) {
  const history = m.playedSeats ?? {};
  if (!['reveal','end'].includes(m.step.kind) || m.spell === 2) return history;
  const index = m.history.findIndex(line => line.startsWith('第 ' + m.round + ' 轮 · '));
  if (index < 0 || history[index] || m.plays.length !== m.hands.length ||
      !m.plays.every(play => play && Object.hasOwn(play, 'card'))) return history;
  const seats = allSeats(m).filter(i => m.plays[i].card);
  const faces = seats.map(i => m.plays[i].card.label).sort();
  const revealed = [...(m.revealed ?? [])].sort();
  if (faces.length !== revealed.length || faces.some((face,i) => face !== revealed[i])) return history;
  return {...history, [index]: seats.map(i => i + 1)};
}

function tickRose(m, now) {
  // Preserve the deadline in saved first-round cues from the earlier rule.
  if (m.step.kind === 'openingCue') {
    if (now >= m.step.until) return resolveSpell(m, now);
    const {duration, ...step} = m.step;
    return {...step, kind:'coinCue'};
  }
  if (m.step.kind === 'openingSync') return coinCue(m, now);
  if (m.step.kind === 'coinSync' && (!m.step.waiting.length || now >= m.step.until)) return coinCue(m, now);
  if (m.step.kind === 'handoff') return coinCue(m, now);
  if (m.step.kind === 'coinCue' && now >= m.step.until) return resolveSpell(m, now);
  if (m.step.kind === 'coin' && m.round === 1 && !m.usedCrystals?.length && m.crystals[m.coin] != null) {
    return beginSpell(m, m.coin, now);
  }
  if (m.step.kind === 'play' && [1, 12].includes(m.spell) && !m.forced.length &&
      m.step.turn === m.coin + 1 && m.plays.every(play => play == null) &&
      m.hands.every((hand, i) => i === m.coin ? hand.length > 0 : !hand.length)) {
    return forcedTargetStep(m, [m.coin]);
  }
  // A saved nomination from the previous rules may omit the holder's own hand.
  if (m.step.kind === 'target' && [1, 12].includes(m.spell) && m.hands[m.coin].length &&
      !m.step.prompts[m.coin].choices.some(choice => choice.id === 'seat:' + m.coin)) {
    return forcedTargetStep(m, allSeats(m).filter(i => m.hands[i].length));
  }
  // Rebuild target choices for an older room saved between play and reveal.
  if (m.step.kind === 'swapTarget' && m.step.prompts[m.coin]?.choices.at(-1)?.label === '直接揭示') {
    return swapTargetStep(m);
  }
  const audience = recognitionSeats(m);
  // An in-progress room may already have every eligible reply under the previous all-seat rule.
  if (audience?.every(i => m.replies[i]?.phase === m.phase)) return finishRecognition(m, now);
  if (m.step.kind === 'crystalCue' && now >= m.step.until) return nightPreparation(m, 'darkNight');
  if (m.step.kind !== 'nightCue' || now < m.step.until) return;
  const kind = m.step.night;
  const step = acknowledge(m, kind, kind === 'night' ? '入夜互认' : '暗刃之夜', '确认已认人');
  const opened = recognitionSeats(m, kind);
  step.prompts = step.prompts.map((prompt, i) => opened.includes(i) ? prompt : null);
  return step;
}

function createRose(count) {
  const great = Math.floor((count - 5) / 2);
  const roles = shuffled(['rose', 'bishop', 'double', 'dark', ...Array(great).fill('great'), ...Array(count - 4 - great).fill('believer')]);
  const m = { profile: 'rose-rc1-v1', phase: 1, roles,
    hands: roles.map(role => shuffled(['believer', role, 'ghost'].map(card))),
    crystals: shuffled(Array.from({length:12}, (_, i) => i+1)).slice(0,count),
    round: 1, coin: randomIndex(count), spell: null, saved: 0, killed: 0, roseSafe: false,
    forced: [], linked: [], plays: Array(count).fill(null), history: [], usedCrystals: [], winner: null,
    seenSeats: {}, playedSeats: {},
    replies: Array(count).fill(null), notices: Array(count).fill(null) };
  m.step = nightPreparation(m, 'night');
  return m;
}

function passCoin(m) {
  delete m.coinFrom;
  delete m.swappedSeat;
  delete m.peekTarget;
  delete m.peekCard;
  m.usedCrystals ??= m.spell ? [m.spell] : [];
  m.spell = null;
  m.linked = [];
  m.forced = [];
  m.plays.fill(null);
  m.notices.fill(null);
  const remaining = allSeats(m).filter(i => m.crystals[i] !== null && i !== m.coin);
  return chooseSeat(m,'coin','传递奉献硬币',m.coin,'将硬币交给一位还有水晶的玩家。',remaining);
}
function forcedTargetStep(m, eligible) {
  return chooseSeat(m, 'target', '水晶 ' + m.spell, m.coin, '指定一位有手牌的玩家本轮必须出牌。', eligible);
}
function coinCue(m, now) {
  return {kind:'coinCue', label:m.coinFrom ? '硬币已交接' : '首轮持有金币', prompts:allSeats(m).map(() => null),
    duration:COIN_CUE_MS, until:now + COIN_CUE_MS};
}
function beginSpell(m, target, now) {
  m.coin = target;
  m.spell = m.crystals[target];
  (m.usedCrystals ??= []).push(m.spell);
  m.crystals[target] = null;
  return coinCue(m, now);
}
function resolveSpell(m, now) {
  const target = m.coin;
  const seats = allSeats(m);
  const count = seats.length;
  m.order = seats.map(i => (i + target + (m.spell === 6 ? 1 : 0)) % count);
  m.position = 0;
  const held = seats.filter(i => m.hands[i].length > 0);
  const left = (target + 1) % count;
  const right = (target + count - 1) % count;
  const label = '水晶 ' + m.spell;
  switch (m.spell) {
    case 1: case 12:
      if (held.length) return forcedTargetStep(m, held);
      break;
    case 11: {
      const eligible = held.filter(i => i !== target);
      if (eligible.length) return chooseSeat(m,'target',label,target,'抽看谁的一张手牌？',eligible);
      break;
    }
    case 3: case 4: {
      const neighbor = m.spell === 3 ? right : left;
      if (m.hands[neighbor].length) {
        const pos = randomIndex(m.hands[neighbor].length);
        m.plays[neighbor] = {card:m.hands[neighbor].splice(pos,1)[0]};
      }
      break;
    }
    case 5:
      if (held.length >= 2) return chooseSeat(m,'linkFirst',label,target,'选择第一位联结对象。',held);
      break;
    case 7: return chooseSeat(m,'target',label,target,'选择自己或其他席位获得一张幽魂。',seats);
    case 8: m.forced = [left,right]; break;
    case 9: {
      const duration = MOON_REVEAL_MS;
      return {kind:'crystalCue', label, prompts:seats.map(() => null), duration, until:now + duration};
    }
  }
  return playStep(m);
}
function playStep(m) {
  while (m.position < m.order.length) {
    const actor = m.order[m.position];
    if (m.plays[actor] === null && m.hands[actor].length) {
      const partner = m.linked.find(i => i !== actor);
      const firstPlay = m.linked.includes(actor) && partner !== undefined ? m.plays[partner] : null;
      const choices = [];
      if (!firstPlay || firstPlay.card) m.hands[actor].forEach((c,i) => choices.push(option('play:'+i,'盖下'+c.label)));
      if (!m.forced.includes(actor) && !firstPlay?.card) choices.push(option('pass','跳过'));
      return phaseFor(m,'play','秘密出牌',actor,'选择盖下一张手牌，或按本轮效果行动。',choices);
    }
    m.plays[actor] ??= {card:null};
    m.position++;
  }
  return m.spell === 10 ? swapTargetStep(m) : reveal(m);
}

function swapTargetStep(m) {
  const eligible = allSeats(m).filter(i => m.plays[i]?.card && m.hands[i].length);
  if (!eligible.length) {
    m.swappedSeat = null;
    return reveal(m);
  }
  return phaseFor(m, 'swapTarget', '揭牌前换牌', m.coin, '选择换牌席位，或不换牌。',
    [...eligible.map(seatOption), option('skip', '不换牌')]);
}

function reveal(m) {
  const played = m.order.filter(i => m.plays[i]?.card);
  const cards = played.map(i => m.plays[i].card.kind);
  const blade = cards.some(c => blades.includes(c));
  const rose = cards.includes('rose');
  const flowers = cards.filter(c => buds.includes(c)).length;
  if (blade) m.killed += flowers;
  else { m.saved += flowers; m.roseSafe ||= rose; }
  m.revealed = (m.spell === 2 ? cards : shuffled(cards)).map(c => cardNames[c]);
  const names = m.spell === 2 ? played.map(i => seatLabel(i)+' · '+m.plays[i].card.label) : m.revealed;
  // The crystal 2 history line already pairs seats with faces. All other rounds
  // keep the sorted set separate from the independently shuffled public faces.
  if (m.spell !== 2) (m.playedSeats ??= {})[m.history.length] = played.map(i => i + 1).sort((a,b) => a - b);
  m.history.push('第 '+m.round+' 轮 · '+(names.join('、') || '全员跳过'));
  const [saveGoal, killGoal] = boardGoals(m.hands.length);
  let reason;
  if (rose && blade) reason = '白蔷薇遇刃';
  else if (m.killed >= killGoal) reason = '花苞死亡达到 '+killGoal;
  if (reason) m.winner = '血刃';
  else if (m.roseSafe && m.saved >= saveGoal) { m.winner = '白蔷薇'; reason = '白蔷薇安全，献祭达成'; }
  else if (m.crystals.every(c => c === null)) {
    const retained = allSeats(m).some(i => !blades.includes(m.roles[i]) && m.hands[i].some(c => c.kind === 'rose' || buds.includes(c.kind)));
    m.winner = retained ? '血刃' : '白蔷薇';
    reason = retained ? '水晶用尽，白方仍有花牌' : '水晶用尽，白方已出尽花牌';
  }
  if (m.winner) {
    m.history.push(reason);
    return {kind:'end',label:m.winner+'胜利',prompts:allSeats(m).map(() => null)};
  }
  return acknowledge(m,'reveal','本轮揭牌','看完本轮牌面后进入下一轮。');
}

function finishRecognition(m, now) {
  if (m.step.kind === 'darkNight') return playStep(m);
  const hand = m.hands[m.roles.indexOf('double')];
  hand[hand.findIndex(c => c.kind === 'ghost')] = card('double');
  return beginSpell(m, m.coin, now);
}

function publicSwapTarget(m) {
  if (m.spell !== 10) return;
  if (m.step.kind === 'swap') return m.step.turn;
  if (m.swappedSeat === null || Number.isInteger(m.swappedSeat)) return m.swappedSeat;
  if (!['reveal','end'].includes(m.step.kind)) return;
  // Old snapshots lack the outcome. Use surviving receipts only where they
  // distinguish a replacement from the final original play or a skipped swap.
  const last = m.replies[m.coin];
  if (last?.phase === m.phase - 2 && last.choice.startsWith('seat:')) return Number(last.choice.slice(5)) + 1;
  if (last?.phase === m.phase - 1 && last.choice === 'skip') return null;
  const eligible = allSeats(m).filter(i => m.plays[i]?.card && m.hands[i].length);
  if (!eligible.length) return null;
  const replacement = eligible.find(i => m.replies[i]?.phase === m.phase - 1 && m.replies[i].choice.startsWith('play:'));
  if (replacement === undefined) return;
  // Before self-nomination existed, a sole holder could play and reveal directly.
  // The holder plays first on 10, so a later participant rules that out.
  if (replacement !== m.coin || allSeats(m).some(i => i !== m.coin && (m.plays[i]?.card || m.hands[i].length))) return replacement + 1;
}

function advanceRose(m, actor, choice, now, automated) {
  const number = Number(choice.split(':')[1]);
  const kind = m.step.kind;
  let next;
  if (kind === 'nightPrepare') {
    if (readyCount(m) !== m.hands.length - 1) return {};
    next = {kind:'nightCue', label:'天黑请闭眼', prompts:allSeats(m).map(() => null), night:m.step.night,
      duration:NIGHT_CUE_MS, until:now + NIGHT_CUE_MS};
  } else if (choice === 'ack') {
    if (m.step.kind === 'reveal' && m.spell === 10) m.swappedSeat = publicSwapTarget(m);
    const audience = recognitionSeats(m);
    if (audience && !automated) rememberSight(m, actor);
    if (!(audience ?? allSeats(m)).every(i => i === actor || m.replies[i]?.phase === m.phase)) return {};
    if (audience) next = finishRecognition(m, now);
    else { m.playedSeats = roundSeats(m); m.round++; next = passCoin(m); }
  } else if (kind === 'coin') {
    m.coinFrom = actor + 1;
    next = beginSpell(m,number,now);
  }
  else if (kind === 'linkFirst') {
    m.linked = [number];
    next = chooseSeat(m,'linkSecond','联结',actor,'选择另一位联结对象。',allSeats(m).filter(i => i!==number && m.hands[i].length));
  } else if (kind === 'linkSecond') { m.linked.push(number); next = playStep(m); }
  else if (kind === 'target') {
    if (m.spell === 11) {
      m.peekTarget = number;
      next = phaseFor(m,'draw','抽看手牌',actor,'从'+seatLabel(number)+'随机抽看一张。',[option('draw','抽一张')]);
    } else {
      if (m.spell === 7) {
        m.hands[number].push(card('ghost'));
        m.ghostGift = {round:m.round, from:actor + 1, to:number + 1, historyIndex:m.history.length};
      } else m.forced = [number];
      next = playStep(m);
    }
  } else if (kind === 'draw') {
    const hand = m.hands[m.peekTarget];
    m.peekCard = hand[randomIndex(hand.length)].label;
    next = phaseFor(m,'return','私下看牌',actor,'看完后将牌放回原席。',[option('return','归还手牌')]);
  } else if (kind === 'return') next = playStep(m);
  else if (kind === 'play') {
    m.plays[actor] = {card:choice === 'pass' ? null : m.hands[actor].splice(number,1)[0]};
    m.position++;
    next = playStep(m);
  } else if (kind === 'swapTarget') {
    m.swappedSeat = choice === 'skip' ? null : number + 1;
    next = choice === 'skip' ? reveal(m) : phaseFor(m,'swap','替换盖牌',number,'选择换上桌的一张手牌。',m.hands[number].map((c,i) => option('play:'+i,c.label)));
  } else if (kind === 'swap') {
    m.swappedSeat = actor + 1;
    const old = m.plays[actor].card;
    m.plays[actor].card = m.hands[actor].splice(number,1,old)[0];
    next = reveal(m);
  }
  return {next};
}
function roseView(m, seat) {
  const seats = allSeats(m);
  const audience = recognitionSeats(m);
  const {eyes, signals} = nightSight(m, seat, audience);
  const [saveGoal,killGoal] = boardGoals(seats.length);
  const night = audience !== null;
  const isRevealed = ['reveal', 'end'].includes(m.step.kind);
  const swapTarget = publicSwapTarget(m);
  const showPlays = isRevealed || ['play', 'swapTarget', 'swap'].includes(m.step.kind);
  const inspection = m.spell === 11 && Number.isInteger(m.peekTarget) &&
    (['draw','return'].includes(m.step.kind) || showPlays)
    ? (m.step.kind === 'draw' ? 'selected' : m.step.kind === 'return' ? 'drawn' : 'returned') : null;
  return {board:{round:m.round, night, eyes:eyes.map(i => i+1),
    ...(m.round === 1 && m.spell && !isRevealed && !m.plays.some(play => play?.card) && {openingCoin:true}),
    ...(['coinSync', 'coinCue'].includes(m.step.kind) && {coinCue:true}),
    ...(m.step.kind === 'coinCue' && {coinUntil:m.step.until}),
    ...(m.step.kind === 'coinSync' && m.step.waiting.some(key => key === seat || String(key).startsWith(seat + '/')) && {coinReceipt:true}),
    ...(inspection && {inspection, ...(seat === m.peekTarget && {myHandInspected:true})}),
    ...(m.coinFrom && !isRevealed && !m.plays.some(play => play?.card) && {coinFrom:m.coinFrom}),
    ...(swapTarget && {swapTarget}),
    ...(m.spell === 10 && isRevealed && swapTarget === undefined && {swapUnrecorded:true}),
    ...(m.ghostGift && {ghostGift:m.ghostGift}),
    ...([1, 12].includes(m.spell) && m.forced.length && {forcedTarget:m.forced[0] + 1}),
    signals: signals.map(i => i + 1),
    rememberedSeats: m.seenSeats?.[seat] ?? [],
    playedSeats: roundSeats(m),
    bladesUsed: publishedBlades(m),
    bladesTotal: m.roles.reduce((sum, role) => sum + (role === 'double' ? 2 : Number(blades.includes(role))), 0),
    ...(eyes.length && {
      recognitionReady: eyes.filter(i => m.replies[i]?.phase === m.phase).length,
      recognitionTotal: eyes.length,
    }),
    ...(m.step.kind === 'nightPrepare' && {nightReady:readyCount(m), nightTotal:seats.length}),
    ...(m.step.kind === 'nightCue' && {nightCue:true}),
    ...(m.step.kind === 'crystalCue' && {crystalCue:true}),
    ...(['draw','return'].includes(m.step.kind) && seat === m.coin && {peekTarget:m.peekTarget+1}),
    ...(inspection && inspection !== 'selected' && {inspectedSeat:m.peekTarget+1}),
    ...(inspection && inspection !== 'selected' && (seat === m.peekTarget || seat === m.coin) && {inspectedFace:m.peekCard}),
    ...(m.step.kind === 'return' && seat === m.coin && {peekCard:m.peekCard}),
    ...(isRevealed && {revealed:m.revealed}),
    ...(isRevealed && m.spell === 2 && {
      revealedBySeat: m.order.filter(i => m.plays[i]?.card).map(i => i + 1),
    }),
    ...(showPlays && {
      seatPlays: seats.map(i => {
        const play = m.plays[i];
        if (!play) return 'pending';
        if (!play.card) return 'passed';
        if (isRevealed && m.spell === 2) return { face: play.card.label };
        return 'played';
      }),
    }),
    // The random opening holder stays in the saved rules state until dawn spends their crystal.
    ...(m.round > 1 || m.spell != null ? {coin:m.coin+1} : {}),
    linked:m.linked.map(i => i+1),crystal:m.crystals[seat],spell:m.spell,role:cardNames[m.roles[seat]],
    usedCrystals:m.usedCrystals ?? (m.spell ? [m.spell] : []),
    saved:m.saved,killed:m.killed,saveGoal,killGoal,roseSafe:m.roseSafe,history:m.history,winner:m.winner,
    plays:seats.map(i => m.plays[i] ? (m.plays[i].card ? '已盖牌':'跳过') : ''),
    seats:seats.map(i => ({count:m.hands[i].length,crystal:m.crystals[i]!==null, forced:m.forced.includes(i),...(m.winner && {role:cardNames[m.roles[i]]})}))}};
}
export const roseProfile = {id:'rose-rc1-v1',actionTime:100_000,create:createRose,advance:advanceRose,tick:tickRose,view:roseView,rememberSight,
  restorePrompt(m) {
    if (m.step.kind !== 'target' || m.spell !== 7) return false;
    const prompt = m.step.prompts[m.coin];
    if (prompt.choices.some(choice => choice.id === 'seat:' + m.coin)) return false;
    prompt.choices = allSeats(m).map(seatOption);
    return true;
  },
  // Older rooms already in recognition stored an acknowledgement prompt for every seat.
  canRespond: (m, seat) => recognitionSeats(m)?.includes(seat) ?? true,
};
