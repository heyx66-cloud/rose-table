const faces = ['白蔷薇', '司教', '信者', '巨刃', '双刃', '暗刃', '幽魂'];
const titles = ['WHITE ROSE', 'BISHOP', 'BELIEVER', 'GREAT SWORD', 'DOUBLE KNIFE', 'DARK KNIFE', 'GHOST'];
const crests = ['✿', '♰', '❧', '†', '⚔', '†', '◇'];
const localArt = new Map();
export const crystalEffects = [
  '指定某人必须出牌', '这一回合出的牌不混洗就公开',
  '右边随机出1张手牌', '左边随机出1张手牌',
  '绑定两人出牌', '我最后一个决定是否出牌',
  '指定某人拿1张幽魂', '左右两家有牌必须出牌',
  '入夜，暗刃看白蔷薇和司教', '最后决定是否让某人替换出牌',
  '抽某人一张牌偷看', '指定某人必须出牌',
];
export function paintHeldCrystal(node, number) {
  const effect = crystalEffects[number - 1];
  const text = effect ? '技能' + number + '：' + effect : '';
  if (node.textContent !== text) node.textContent = text;
  node.hidden = !text;
}

const crystalScenes = [
  ['◇', 'lock', ''],
  ['司教', '信者', '幽魂'],
  ['', '→', '◇'],
  ['◇', '←', ''],
  ['', 'link', ''],
  ['◇', '»', '司教'],
  ['hand', '幽魂', 'hand'],
  ['◇', '↔', '◇'],
  ['', 'moon', ''],
  ['司教', '⇄', '幽魂'],
  ['◇', 'lens', '信者'],
  ['', 'target', '◇'],
];
const crystalRacks = new WeakMap();

export function displayName(name) {
  return name.replaceAll('_', '').trim();
}

export function paintSeatName(label, nickname, seat, own) {
  const held = Boolean(seat?.crystal && !own);
  const count = seat ? '（' + seat.count + '）' : '';
  const [marker, name, remaining] = label.children;
  if (marker.hidden === held) marker.hidden = !held;
  label.classList.toggle('long-name', Array.from(nickname).length > 6);
  if (name.textContent !== nickname) name.textContent = nickname;
  if (remaining.textContent !== count) remaining.textContent = count;
  label.title = nickname + count + (held ? ' · 持有水晶' : '');
}

function seatName(seat, names) {
  return [seat + '号', displayName(names[seat - 1])].filter(Boolean).join(' ');
}

export function skillPrompt(match, names) {
  if (!match?.prompt) return '';
  const {board, label, turn, prompt: {choices}} = match;
  const who = seat => seatName(seat, names);
  switch (label) {
    case '水晶 1': case '水晶 12': return '请发动指定出牌，选择本轮必须出牌的人。';
    case '水晶 5': return '请发动绑定技能，选择第一个要绑定的人。';
    case '联结': return '已绑定 ' + who(board.linked[0]) + '，请选择第二个要绑定的人。';
    case '水晶 7': return '请发动赠送幽魂，选择谁获得 1 张幽魂牌。';
    case '揭牌前换牌': return '请发动换牌技能，选择一位可以换牌的人，也可选择不换牌。';
    case '替换盖牌': return '你被指定换牌，请从手中选择一张牌替换自己的盖牌。';
    case '水晶 11': return '请发动抽看技能，选择一位有手牌的其他玩家。';
    case '抽看手牌': return '请从 ' + who(board.peekTarget) + ' 的手牌中抽看一张。';
    case '私下看牌': return '请查看抽到的牌，再将它归还给 ' + who(board.peekTarget) + '。';
    case '准备闭眼': return board.spell === 9 ? '暗刃将再次认人，请准备闭眼。' : '';
    case '传递奉献硬币': return '请选择一位仍有水晶的人接收硬币。';
    case '秘密出牌':
      if (board.forcedTarget === turn) return '你被指定本轮必须出牌，请选择一张手牌盖下。';
      if (board.spell === 8 && board.seats[turn - 1].forced) return '你是持币者的相邻席，本轮必须出牌。请选择一张手牌盖下。';
      if (board.spell === 6 && turn === board.coin) return '你是最后行动的人，请决定盖下一张手牌或不出牌。';
      if (board.spell === 5 && board.linked.includes(turn)) {
        if (choices.every(c => c.id === 'pass')) return '与你绑定的人没有出牌，请选择不出牌。';
        if (!choices.some(c => c.id === 'pass')) return '与你绑定的人已出牌，请选择一张手牌盖下。';
        return '你与另一席绑定，请决定盖下一张手牌或不出牌。';
      }
      return '';
    default: return board.spell === 9 && board.night ? '请查看示意席位，然后确认已认人。' : '';
  }
}

function playerName(seat, names) {
  const node = document.createElement('strong');
  node.className = 'event-player';
  node.textContent = seatName(seat, names);
  return node;
}

function giftText(gift, names) {
  const giver = playerName(gift.from, names);
  return gift.from === gift.to ? [giver, ' 给了自己 1 张幽魂']
    : [giver, ' 将 1 张幽魂交给了 ', playerName(gift.to, names)];
}

export function recognitionRoles(board) {
  if (!board?.night) return [];
  if (board.spell === 9) return ['暗刃'];
  const roles = ['白蔷薇', '司教', '双刃'];
  if (board.seats.length >= 7) roles.push('巨刃');
  return roles;
}

function seesDarkSignals(board) {
  return board?.night && board.spell === 9 && board.role === '暗刃' && board.signals?.length === 2;
}

const initiator = text => ({style: 'event-player', text});
const recipient = text => ({style: 'event-target', text});
const inspectedCard = face => ({style: 'inspected-face', text: '【' + face + '】'});
const partText = part => typeof part === 'string' ? part : part.text;

function nominationParts(board, viewer, choosing) {
  if (board?.spell !== 10 || !board.swapTarget) return [];
  const target = board.swapTarget === viewer ? '你' : board.swapTarget + '号';
  const instruction = board.swapTarget === viewer && choosing ? '，请选择一张手牌' : '';
  return [initiator(board.coin + '号'), '指定', recipient(target), '替换出牌' + instruction];
}

export function swapNomination(board, viewer, choosing = false) {
  return nominationParts(board, viewer, choosing).map(partText).join('');
}

export function paintTransfer(node, board) {
  if (!node) return;
  const roles = recognitionRoles(board);
  node.classList.toggle('recognition-call', roles.length > 0);
  if (roles.length) {
    const privateNote = seesDarkSignals(board);
    const stamp = roles.join('/') + (privateNote ? '/signals' : '');
    if (node.dataset.transfer === stamp) return;
    node.dataset.transfer = stamp;
    node.classList.toggle('dark-recognition', privateNote);
    node.hidden = false;
    const phrases = privateNote ? ['暗刃请睁眼'] : [
      ...roles.map((role, i) => i < roles.length - 1 ? role + '、' : role), '请睁眼',
    ];
    node.replaceChildren(...phrases.map(text => {
      const phrase = document.createElement('span');
      phrase.textContent = text;
      return phrase;
    }));
    return;
  }
  node.classList.remove('dark-recognition');
  const effect = crystalEffects[board?.spell - 1];
  const visible = Boolean(effect && (board.openingCoin || board.coinFrom));
  const stamp = visible ? [board.coinFrom || 0, board.coin, board.spell].join('/') : '';
  if (node.dataset.transfer === stamp) return;
  node.dataset.transfer = stamp;
  node.hidden = !visible;
  node.replaceChildren();
  if (!visible) return;
  const seat = (number, role) => {
    const mark = document.createElement('strong');
    mark.className = 'coin-' + role;
    mark.textContent = number + '号';
    return mark;
  };
  if (board.openingCoin) node.append(seat(board.coin, 'holder'), '首轮持有金币');
  else node.append(seat(board.coinFrom, 'sender'), '玩家把硬币传给', seat(board.coin, 'holder'), '玩家');
  node.append('\n技能为：' + effect);
}

function announcementParts(match, me, names) {
  const b = match?.board;
  if (!b?.spell) return [];
  const actor = b.coin;
  const kind = match.label;
  const who = n => n === me ? '你（' + seatName(n, names) + '）' : seatName(n, names);
  const from = initiator(who(actor));
  const to = n => recipient(who(n));
  const played = b.seatPlays;
  const nomination = nominationParts(b, me, kind === '替换盖牌' && Boolean(match.prompt));
  if (nomination.length) return nomination;
  const target = b.forcedTarget;
  if (target) {
    const next = target === me && match.prompt && kind === '秘密出牌' ? '，请选择一张手牌。' : '。';
    if (target === actor) return [from, ' 指定', recipient('自己'), '本轮必须出牌' + next];
    return [from, ' 指定 ', to(target), ' 本轮必须出牌' + next];
  }
  const gift = b.ghostGift;
  if (gift?.round === b.round) {
    if (gift.to === actor) return [from, ' 给', recipient('自己'), '加了 1 张幽魂。'];
    if (gift.to === me) return [to(me), '收到了 ', initiator(seatName(actor, names)), ' 送来的 1 张幽魂。'];
    return [from, ' 将 1 张幽魂交给了 ', to(gift.to), '。'];
  }
  if (b.inspection) {
    if (b.inspection !== 'selected') {
      const owner = recipient(b.inspectedSeat + '号');
      if (me === actor) return [initiator('你'), '偷看了', owner, '的', inspectedCard(b.inspectedFace), '牌。'];
      if (b.myHandInspected) return [initiator(actor + '号'), '偷看了', recipient('你'), '的', inspectedCard(b.inspectedFace), '。'];
      return [initiator(actor + '号'), '偷看了一张', owner, '的手牌。'];
    }
    if (actor === me) return [from, ' 正在抽看 ', to(b.peekTarget), ' 的手牌，请抽一张。'];
    return b.myHandInspected ? [] : [from, ' 准备抽看一张手牌。'];
  }
  if ((b.spell === 3 || b.spell === 4) && played) {
    const neighbor = (actor - 1 + (b.spell === 3 ? -1 : 1) + played.length) % played.length + 1;
    return [from, ' 发动随机出牌，', to(neighbor),
      b.plays[neighbor - 1] === '已盖牌' ? ' 已随机盖下 1 张手牌。' : ' 没有手牌可出。'];
  }
  if (b.spell === 8 && played) {
    const adjacent = b.seats.flatMap((s, i) => s.forced ? [i + 1] : []);
    if (adjacent.length === 2) return [from, ' 发动水晶，', to(adjacent[0]), ' 和 ',
      to(adjacent[1]), ' 有牌必须出。', ...(adjacent.includes(me) && match.prompt && kind === '秘密出牌' ? ['请选择一张手牌。'] : [])];
  }
  if (b.spell === 5 && b.linked.length) {
    const [first, second] = b.linked;
    if (!second) return [from, ' 选定 ', to(first), actor === me ? '，请选择第二位绑定对象。' : '，正在选择第二人。'];
    const parts = [from, ' 绑定了 ', to(first), ' 和 ', to(second), '。'];
    if (b.linked.includes(me) && match.prompt && kind === '秘密出牌') {
      const choices = match.prompt.choices;
      if (choices.every(c => c.id === 'pass')) parts.push(recipient('另一席'), '没出牌，请选择不出牌。');
      else if (choices.some(c => c.id === 'pass')) parts.push('请决定是否出牌。');
      else parts.push(recipient('另一席'), '已出牌，请盖一张牌。');
    }
    return parts;
  }
  if (b.spell === 10 && b.revealed) return b.swapUnrecorded ? ['本轮换牌阶段已结束。']
    : [from, ' 的换牌阶段已结束，本轮没有换牌。'];
  if (b.spell === 2 && b.revealed) return [from, ' 发动的水晶让本轮盖牌按出牌顺序公开。'];
  if (b.spell === 6 && played && !b.revealed) return [from,
    actor === me && match.prompt ? ' 最后行动，请决定是否出牌。' : ' 将在本轮最后决定是否出牌。'];
  if (seesDarkSignals(b)) return [recipient('亮起的两位玩家'), '分别是', recipient('白蔷薇'), '和', recipient('司教'), '。'];
  if (actor === me && match.prompt && !['传递奉献硬币','准备闭眼'].includes(kind) && !b.night) {
    const hint = skillPrompt(match, names);
    if (hint) return [from, ' · ' + hint];
  }
  return [];
}

const announcements = new WeakMap();
export function paintAnnouncement(node, match, names, me, gameKey) {
  const parts = announcementParts(match, me, names);
  const labels = parts.map(partText);
  const text = labels.join('');
  const key = JSON.stringify([gameKey, match?.board?.round, text]);
  const prior = announcements.get(node);
  if (prior?.key === key) {
    if (match?.prompt && prior.finish) prior.finish();
    return Boolean(text);
  }
  if (prior) cancelAnimationFrame(prior.frame);
  const state = {key, frame:0};
  announcements.set(node, state);
  const inspectionResult = ['drawn', 'returned'].includes(match?.board?.inspection);
  let replay = false;
  const nomination = Boolean(match?.board?.swapTarget);
  if (inspectionResult || nomination) {
    const receiptKey = (nomination ? 'rose.nomination.' : 'rose.inspection.') + JSON.stringify([gameKey, me]);
    const round = String(match.board.round);
    try {
      const storage = nomination ? sessionStorage : localStorage;
      replay = storage.getItem(receiptKey) === round;
      if (!replay) storage.setItem(receiptKey, round);
    } catch { /* The persistent message still renders without storage. */ }
  }
  node.setAttribute('aria-live', replay ? 'off' : 'polite');
  node.hidden = !text;
  node.replaceChildren();
  if (!text) return false;
  const accessible = document.createElement('span');
  accessible.className = 'announcement-reader';
  accessible.textContent = text;
  const visual = document.createElement('span');
  visual.setAttribute('aria-hidden', 'true');
  node.append(accessible, visual);
  const chunks = parts.map((part, index) => {
    const element = document.createElement(part.style ? 'strong' : 'span');
    if (part.style) element.className = part.style;
    const letters = Array.from(labels[index]);
    const ink = document.createTextNode('');
    element.replaceChildren(ink);
    visual.append(element);
    return {ink, letters, shown:0};
  });
  function show(count) {
    for (const chunk of chunks) {
      const visible = Math.min(chunk.letters.length, Math.max(0, count));
      if (visible > chunk.shown) {
        chunk.ink.appendData(chunk.letters.slice(chunk.shown, visible).join(''));
        chunk.shown = visible;
      }
      count -= chunk.letters.length;
    }
  }
  state.finish = () => { cancelAnimationFrame(state.frame); show(Infinity); state.finish = null; };
  if (inspectionResult || nomination || match.prompt || matchMedia('(prefers-reduced-motion: reduce)').matches) state.finish();
  else {
    const started = performance.now();
    const interval = Math.min(20, 240 / text.length);
    function tick(now) {
      const count = 1 + Math.floor((now - started) / interval);
      show(count);
      if (count < text.length) state.frame = requestAnimationFrame(tick);
      else state.finish = null;
    }
    tick(started);
  }
  return true;
}

export function roundHistory(board, names) {
  const entries = (board?.history ?? []).map((text, index) => {
    const row = document.createElement('li');
    const seats = board.playedSeats?.[index];
    if (seats?.length) {
      const split = text.indexOf(' · ');
      const participants = document.createElement('span');
      participants.className = 'round-participants';
      participants.textContent = text.slice(0, split) + ' · 出牌席 ' + seats.join('、') + ' 号';
      row.append(participants, '公开牌面 · ' + text.slice(split + 3));
    } else row.textContent = text;
    return row;
  });
  const gift = board?.ghostGift;
  if (gift) {
    const row = document.createElement('li');
    row.append('第 ' + gift.round + ' 轮 · ', ...giftText(gift, names));
    entries.splice(gift.historyIndex, 0, row);
  }
  return entries;
}

export function paintSeatChoice(row, number, choices, selected, locked) {
  const choosing = choices?.some(choice => choice.id.startsWith('seat:'));
  const id = 'seat:' + (number - 1);
  const eligible = choosing && choices.some(choice => choice.id === id);
  const button = row.querySelector('.seat-medallion');
  button.disabled = !eligible || locked;
  if (eligible) button.setAttribute('aria-pressed', String(selected === id));
  else button.removeAttribute('aria-pressed');
  if (choosing) row.dataset.target = eligible ? selected === id ? 'selected' : 'eligible' : 'unavailable';
  else delete row.dataset.target;
}

const seatClocks = new Map();
const clearedLabels = new WeakMap();
export function clearStarSpace(table) {
  for (const label of clearedLabels.get(table) || []) label.style.removeProperty('--star-offset');
  const shifted = [];
  clearedLabels.set(table, shifted);
  const holder = table.querySelector('.seat[data-coin="true"]');
  if (!holder) return;
  const star = holder.querySelector('.seat-coin').getBoundingClientRect();
  if (!star.width) return;
  const center = table.getBoundingClientRect().left + table.clientWidth / 2;
  for (const label of table.querySelectorAll('.seat-name,.seat-status,.seat-decision,.seat-clock')) {
    if (holder.contains(label)) continue;
    const rect = label.getBoundingClientRect();
    if (rect.width && rect.bottom > star.top - 2 && rect.top < star.bottom + 2 &&
        rect.right > star.left - 2 && rect.left < star.right + 2) {
      const offset = star.left < center ? star.right + 3 - rect.left : star.left - 3 - rect.right;
      label.style.setProperty('--star-offset', offset + 'px');
      shifted.push(label);
    }
  }
}
let clockInterval;
function refreshClocks() {
  for (const [clock, end] of seatClocks) {
    if (!clock.isConnected) { seatClocks.delete(clock); continue; }
    const seconds = Math.min(100, Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    const text = String(seconds);
    if (clock.textContent !== text) {
      clock.textContent = text;
      clock.setAttribute('aria-label', '剩余 ' + text + ' 秒');
    }
  }
  if (!seatClocks.size) { clearInterval(clockInterval); clockInterval = undefined; }
}
export function paintSeatClock(row, end) {
  let clock = row.querySelector('.seat-clock');
  if (!end) {
    if (clock) { seatClocks.delete(clock); clock.remove(); }
    return;
  }
  if (!clock) {
    clock = document.createElement('span');
    clock.className = 'seat-clock';
    clock.setAttribute('role', 'timer');
    row.querySelector('.seat-medallion').after(clock);
  }
  seatClocks.set(clock, end);
  refreshClocks();
  if (!clockInterval) clockInterval = setInterval(refreshClocks, 250);
}

export function nightStatus(board) {
  if (board?.nightCue) return '天黑请闭眼';
  if (board?.nightTotal) return `准备闭眼 ${board.nightReady}/${board.nightTotal}`;
  if (board?.recognitionTotal) return `认人确认 ${board.recognitionReady}/${board.recognitionTotal}`;
  return board?.night ? '闭眼等待' : '';
}


// Place cards against their own portrait, using the space between occupied seat labels.
export function fitSeatCards(table, pairs) {
  if (!pairs.length) return;
  const bounds = table.getBoundingClientRect();
  const centerX = bounds.left + bounds.width / 2;
  const centerY = bounds.top + bounds.height / 2;
  const labels = table.querySelectorAll('.coven-portrait,.seat-plaque,.seat-name,.seat-decision,.seat-clock,.seat-status,.seat-coin');
  const occupied = Array.from(labels, el => el.getBoundingClientRect()).filter(r => r.width && r.height);
  const entries = pairs.map(([seat, slot]) => {
    const portrait = seat?.querySelector('.coven-portrait').getBoundingClientRect();
    const w = slot.offsetWidth, h = slot.offsetHeight;
    const origin = w && h ? slot.offsetParent?.getBoundingClientRect() : null;
    return {slot, w, h, origin, rect: portrait, x: portrait ? portrait.left + portrait.width / 2 : centerX,
      y: portrait ? portrait.top + portrait.height / 2 : bounds.bottom - 3};
  });
  for (const entry of entries) {
    const {slot, rect, x, y, w, h, origin} = entry;
    if (!origin) continue;
    let best;
    for (let step = 0; step < 24; step++) {
      const angle = step * Math.PI / 12;
      const dx = Math.cos(angle), dy = Math.sin(angle);
      const edge = Math.min(((rect?.width ?? 0) / 2 + w / 2 + 3) / Math.max(.001, Math.abs(dx)),
        ((rect?.height ?? 0) / 2 + h / 2 + 3) / Math.max(.001, Math.abs(dy)));
      for (let gap = 0; gap <= 48; gap += 4) {
        const distance = edge + gap;
        const cx = x + dx * distance, cy = y + dy * distance;
        const left = cx - w / 2, top = cy - h / 2, right = left + w, bottom = top + h;
        if (left < bounds.left + 2 || right > bounds.right - 2 || top < bounds.top || bottom > bounds.bottom) continue;
        const overlap = occupied.reduce((area, r) => area +
          Math.max(0, Math.min(right, r.right + 2) - Math.max(left, r.left - 2)) *
          Math.max(0, Math.min(bottom, r.bottom + 2) - Math.max(top, r.top - 2)), 0);
        const neighbor = Math.min(...entries.filter(other => other !== entry).map(other => Math.hypot(other.x - cx, other.y - cy)));
        const edgeGap = rect ? Math.hypot(Math.max(0, rect.left - right, left - rect.right),
          Math.max(0, rect.top - bottom, top - rect.bottom)) : 0;
        const score = 1000 * overlap + 3 * edgeGap + distance + .18 * Math.hypot(cx - centerX, cy - centerY) + 4 * Math.max(0, distance - neighbor + 4);
        if (!best || score < best.score) best = {score, left, top, right, bottom};
        if (!overlap) break;
      }
    }
    if (!best) continue;
    occupied.push(best);
    slot.style.left = (best.left - origin.left) + 'px';
    slot.style.top = (best.top - origin.top) + 'px';
  }
}

export function fitPublicCards(stage, tray) {
  if (tray.hidden || !tray.childElementCount) return;
  const table = stage.getBoundingClientRect();
  if (!table.width) return;
  const obstacles = Array.from(stage.querySelectorAll(
    '.seat :is(.coven-portrait,.seat-token,.seat-plaque,.seat-name,.seat-status,.seat-decision,.seat-clock,.seat-coin)'
  ), node => node.getBoundingClientRect()).filter(box => box.width && box.height);
  const collides = (left, top, width, height) => obstacles.some(box =>
    left < box.right + 2 && left + width > box.left - 2 && top < box.bottom + 2 && top + height > box.top - 2);
  const count = tray.childElementCount;
  const center = table.left + table.width / 2;
  const gap = 3;
  let best;
  for (let cols = Math.min(6, count); cols >= 1; cols--) {
    const rows = Math.ceil(count / cols);
    const maxWidth = Math.min(74, table.width * .16, (table.width * .66 - (cols - 1) * gap) / cols);
    for (let width = Math.floor(maxWidth); width >= (best?.width ?? 16); width--) {
      const height = width * 1.5;
      const group = rows * (height + gap) - gap;
      const firstTop = table.top + table.height * .15;
      const lastTop = table.top + table.height * .94 - group;
      for (let top = firstTop; top <= lastTop; top += 3) {
        let clear = true;
        for (let row = 0; row < rows && clear; row++) {
          const rowWidth = Math.min(cols, count - row * cols) * (width + gap) - gap;
          clear = !collides(center - rowWidth / 2, top + row * (height + gap), rowWidth, height);
        }
        if (!clear) continue;
        const distance = Math.abs(top + group / 2 - (table.top + table.height * .52));
        if (!best || width > best.width || distance < best.distance) best = {width, cols, top, distance};
      }
    }
  }
  if (!best) return;
  stage.style.setProperty('--cards-top', (best.top - table.top) + 'px');
  tray.style.width = (best.cols * (best.width + gap) - gap) + 'px';
  tray.style.setProperty('--reveal-width', best.width + 'px');
}

export function paintSeatPlay(seat, play) {
  const status = seat.querySelector('.seat-decision');
  const token = seat.querySelector('.seat-token');
  const kind = play?.face ? 'played' : play;
  const label = { pending: '待选', played: '已出', passed: '不出' }[kind] ?? '';
  if (status.textContent !== label) status.textContent = label;
  if (seat.dataset.play !== (kind ?? '')) {
    seat.dataset.play = kind ?? '';
    token.className = 'seat-token';
    if (kind === 'played') decorateCard(token, null);
  }
  return label;
}

function crystalSlot(number, arriving) {
  const slot = document.createElement('li');
  slot.className = 'crystal-slot';
  if (!number) { slot.setAttribute('aria-label', '空牌槽'); return slot; }
  slot.dataset.crystal = String(number);
  slot.setAttribute('aria-label', `水晶 ${number}，${crystalEffects[number - 1]}`);
  slot.title = crystalEffects[number - 1];
  const tile = document.createElement('span');
  tile.className = arriving ? 'crystal-tile arriving' : 'crystal-tile';
  tile.setAttribute('aria-hidden', 'true');
  const back = document.createElement('i');
  back.className = 'crystal-tile-back paper-back';
  const face = document.createElement('span');
  face.className = 'crystal-tile-face';
  const scene = document.createElement('span');
  scene.className = 'crystal-scene';
  for (const mark of crystalScenes[number - 1]) {
    if (!mark) continue;
    const symbol = document.createElement('i');
    const cardIndex = faces.indexOf(mark);
    symbol.className = 'crystal-mark';
    if (cardIndex >= 0 || mark === '◇') {
      const index = cardIndex >= 0 ? cardIndex : 7;
      symbol.classList.add('crystal-mini');
      symbol.style.setProperty('--crystal-paper', `${index % 4 * 100 / 3}% ${index < 4 ? 0 : 100}%`);
    } else if (/^[a-z]+$/.test(mark)) symbol.classList.add('crystal-' + mark);
    else symbol.textContent = mark;
    scene.append(symbol);
  }
  const index = document.createElement('small');
  index.className = 'crystal-index';
  index.textContent = number;
  face.append(scene, index);
  tile.append(back, face);
  slot.append(tile);
  return slot;
}

export function paintCrystals(node, board) {
  node.hidden = !board;
  if (!board) {
    crystalRacks.delete(node);
    node.replaceChildren();
    return;
  }
  const total = board.seats.length;
  const numbers = board.usedCrystals;
  const spent = board.seats.filter(seat => !seat.crystal).length;
  // Some older saves retained only the latest crystal, after earlier seats had spent theirs.
  const missing = Math.max(0, spent - numbers.length);
  const previous = crystalRacks.get(node);
  const stamp = [total, missing, ...numbers].join(',');
  node.dataset.moonPhase = board.spell !== 9 ? '' : board.crystalCue ? 'preview'
    : board.night || board.nightCue ? 'night' : board.nightTotal ? 'prepare' : '';
  node.dataset.latestCrystal = numbers.at(-1) ?? '';
  if (previous?.stamp === stamp) return;
  const arriving = previous?.spent === spent - 1;
  const list = document.createElement('ol');
  list.className = 'crystal-slots';
  list.style.setProperty('--rounds', total);
  for (let i = 0; i < total; i++) {
    const slot = crystalSlot(numbers[i - missing], arriving && i === spent - 1);
    if (i < missing) {
      slot.classList.add('spent-unknown');
      slot.textContent = '◇';
      slot.setAttribute('aria-label', '已用水晶，旧记录缺少编号');
    }
    list.append(slot);
  }
  node.setAttribute('aria-label', `水晶已用 ${spent} / ${total}`);
  node.replaceChildren(list);
  crystalRacks.set(node, {stamp, spent});
}

export function paintBudSlots(node, board) {
  const stamp = board && [board.saved, board.saveGoal, board.killed, board.killGoal, board.roseSafe, board.bladesUsed, board.bladesTotal].join(',');
  if (node.dataset.stamp === stamp) return;
  node.hidden = !board;
  if (!board) { delete node.dataset.stamp; node.replaceChildren(); return; }
  node.dataset.stamp = stamp;
  node.replaceChildren(...[
    ['白蔷薇', Number(board.roseSafe), 1, 'rose'],
    ['献祭', board.saved, board.saveGoal, 'ivory'],
    ['死亡', board.killed, board.killGoal, 'wine'],
    ['用刀', board.bladesUsed, board.bladesTotal, 'blade'],
  ].map(([label, count, goal, tone]) => {
    const row = document.createElement('div');
    row.className = 'bud-row';
    row.dataset.tone = tone;
    const text = document.createElement('span');
    text.textContent = label;
    const track = document.createElement('span');
    track.className = 'bud-track';
    track.setAttribute('aria-hidden', 'true');
    for (let index = 0; index < goal; index++) {
      const slot = document.createElement('i');
      slot.classList.toggle('filled', index < count);
      if (tone === 'rose') {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        for (let petal = 0; petal < 5; petal++) {
          const cut = document.createElementNS(svg.namespaceURI, 'path');
          cut.setAttribute('d', 'M12 13 7 8 7.5 3.8 11.8 1.5 16.5 4 17 8Z M12 13 12 5 8 4');
          cut.setAttribute('transform', `rotate(${petal * 72} 12 12)`);
          svg.append(cut);
        }
        slot.append(svg);
      }
      if (tone === 'blade') {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 18');
        const path = document.createElementNS(svg.namespaceURI, 'path');
        path.setAttribute('d', 'M2 15 7 9 10 12 5 17Z M7 8 9 6 12 10 10 12Z M10 6 22 1Q21 7 13 10Z');
        svg.append(path);
        slot.append(svg);
      }
      track.append(slot);
    }
    const counter = document.createElement('strong');
    counter.textContent = `${count ?? '—'}/${goal ?? '—'}`;
    row.append(text, track, counter);
    return row;
  }));
}

export function privateCardFragment() {
  return /^#cards=[A-Za-z0-9_-]{43}$/.test(location.hash) ? location.hash : '';
}

export function rememberedDeck() {
  try {
    const saved = localStorage.getItem('rose-table.private-deck.v1');
    return /^#cards=[A-Za-z0-9_-]{43}$/.test(saved) ? saved : '';
  } catch { return ''; }
}

async function loadPrivateCards(fragment) {
  const keyBytes = Uint8Array.from(atob(fragment.slice(7).replaceAll('-', '+').replaceAll('_', '/') + '='), char => char.charCodeAt(0));
  const response = await fetch(new URL('./private-faces-v1.bin', import.meta.url));
  if (!response.ok) throw new Error('Private card pack unavailable');
  const bytes = new Uint8Array(await response.arrayBuffer());
  const key = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['decrypt']);
  const data = await crypto.subtle.decrypt({name: 'AES-GCM', iv: bytes.slice(0, 12)}, key, bytes.slice(12));
  const view = new DataView(data);
  let offset = 0;
  const files = {};
  for (const name of faces) {
    const length = view.getUint32(offset);
    offset += 4;
    if (!length || offset + length > data.byteLength) throw new Error('Invalid private card pack');
    files[name] = new Blob([data.slice(offset, offset + length)], {type: 'image/webp'});
    offset += length;
  }
  if (offset !== data.byteLength) throw new Error('Invalid private card pack');
  return files;
}

export function arrangeSeat(node, offset, count) {
  const angle = offset * 2 * Math.PI / count;
  const x = 50 - 38 * Math.sin(angle);
  const y = 48 + 40 * Math.cos(angle);
  node.style.left = `${x}%`;
  node.style.top = `${y}%`;
}

export function seatPoint(seat, table) {
  const portrait = seat.querySelector('.coven-portrait').getBoundingClientRect();
  const {left, top, width, height} = table.getBoundingClientRect();
  return [100 * (portrait.left + portrait.width / 2 - left) / width,
    100 * (portrait.top + portrait.height / 2 - top) / height];
}

function applyLocalArt(card) {
  const url = localArt.get(card.dataset.face);
  const old = card.querySelector('.paper-local');
  if (!url) { old?.remove(); return; }
  const picture = old || document.createElement('img');
  picture.className = 'paper-local';
  picture.alt = '';
  picture.src = url;
  if (!old) card.append(picture);
}

export function decorateCard(card, name) {
  if (name === null) {
    card.classList.add('paper-back');
    return;
  }
  card.classList.add('paper-card');
  const normalized = name === '巨剑' ? '巨刃' : name;
  const index = faces.indexOf(normalized);
  if (index < 0) {
    card.textContent = name;
    return;
  }
  card.dataset.face = normalized;
  card.dataset.family = index < 3 ? 'rose' : index < 6 ? 'blade' : 'ghost';
  card.style.setProperty('--paper-position', `${index % 4 * 100 / 3}% ${index < 4 ? 0 : 100}%`);
  const crest = document.createElement('i');
  crest.className = 'paper-crest';
  crest.textContent = crests[index];
  crest.setAttribute('aria-hidden', 'true');
  const title = document.createElement('b');
  title.className = 'paper-title';
  title.textContent = name;
  const subtitle = document.createElement('small');
  subtitle.textContent = titles[index];
  subtitle.setAttribute('aria-hidden', 'true');
  title.append(subtitle);
  card.append(crest, title);
  applyLocalArt(card);
}

function openArtStore() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rose-local-card-art', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('deck');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function updateArt(files) {
  for (const url of localArt.values()) URL.revokeObjectURL(url);
  localArt.clear();
  for (const [name, file] of Object.entries(files || {})) localArt.set(name, URL.createObjectURL(file));
  document.querySelectorAll('.paper-card[data-face]').forEach(applyLocalArt);
}

export async function installLocalArt() {
  const explicit = privateCardFragment();
  const fragment = explicit || rememberedDeck();
  let files = {};
  if (fragment) {
    document.getElementById('local-art-open').hidden = Boolean(explicit);
    document.documentElement.classList.add('private-art');
    try {
      files = await loadPrivateCards(fragment);
      updateArt(files);
      try { localStorage.setItem('rose-table.private-deck.v1', fragment); } catch { /* The link still works in this tab. */ }
    } catch {
      const message = document.getElementById('private-art-error');
      message.hidden = false;
      message.textContent = '实体牌图未能加载，请用原私用链接重试。';
    }
    if (explicit) return;
  }
  const picker = document.getElementById('local-art-files');
  const dialog = document.getElementById('local-art');
  const status = document.getElementById('local-art-status');
  const reset = document.getElementById('local-art-reset');
  let db;
  function save() {
    try { localStorage.removeItem('rose-table.private-deck.v1'); } catch { /* Optional preference. */ }
    document.documentElement.classList.remove('private-art');
    updateArt(files);
    if (!db) return;
    const transaction = db.transaction('deck', 'readwrite');
    transaction.objectStore('deck').put(files, 'cards');
    transaction.onerror = () => { status.textContent = '本次可用，浏览器未能保存。'; };
  }
  try {
    db = await openArtStore();
    if (!fragment) {
      const request = db.transaction('deck').objectStore('deck').get('cards');
      files = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result || {});
      request.onerror = () => reject(request.error);
      });
      updateArt(files);
    }
  } catch { /* A private browsing session can still use the selected files. */ }
  document.getElementById('local-art-open').addEventListener('click', () => dialog.showModal());
  picker.addEventListener('change', async () => {
    const selected = {};
    for (const file of picker.files) {
      const stem = file.name.replace(/\.[^.]+$/, '');
      const name = /^c[0-6]$/i.test(stem) ? faces[Number(stem[1])] : stem === '巨剑' ? '巨刃' : stem;
      if (!faces.includes(name) || file.size > 8_000_000 || !/^image\/(png|jpe?g|webp)$/i.test(file.type)) continue;
      try { (await createImageBitmap(file)).close(); } catch { continue; }
      selected[name] = file;
    }
    picker.value = '';
    if (!Object.keys(selected).length) {
      status.textContent = '请选用牌名或 c0–c6 命名的 PNG、JPG、WebP。';
      return;
    }
    files = {...files, ...selected};
    save();
    status.textContent = `已加载 ${Object.keys(files).length} 种牌面。`;
  });
  reset.addEventListener('click', () => {
    files = {};
    save();
    status.textContent = '已恢复默认牌面。';
  });
}
