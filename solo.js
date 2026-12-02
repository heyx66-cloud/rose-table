import {
  arrangeSeat, decorateCard, displayName, installLocalArt, nightStatus, paintBudSlots, paintCrystals, paintSeatPlay, privateCardFragment, seatPoint,
} from './table-art/first-person.js?v=2';
import { createSoloTable } from './solo-table.mjs?v=2';

const $ = id => document.getElementById(id);
const opponentNames = ['白栀', '墨松', '红檀', '灯盏', '青缎', '青芜', '赤铜', '霜银', '乌木'];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const ns = 'http://www.w3.org/2000/svg';
const nicknameKey = 'rose-solo.player-name';
const sessionKey = 'rose-solo.table.v1';
const normalizeName = value => displayName(value).normalize('NFC');
const validName = name => Boolean(name && [...name].length <= 16 && !/[\p{Cc}\p{Zl}\p{Zp}\u202A-\u202E\u2066-\u2069]/u.test(name));
const nameDialog = $('nickname-dialog');
const nameInput = $('solo-nickname');
const crystalEffects = [
  '指定一位有手牌的对手，本轮必须出牌。', '本轮逐席揭牌，公开每张牌的来源。',
  '右邻随机出一张牌。', '左邻随机出一张牌。',
  '联结两席，后行动的一席跟随先行动的一席出牌或跳过。', '你在本轮最后行动。',
  '给另一席一张幽魂。', '左右邻席只要有手牌就必须出牌。',
  '再次入夜。暗刃能看到白蔷薇和司教示意。', '全桌出牌后，可让一位对手换掉盖牌。',
  '从对手手中随机抽看一张，然后归还。', '指定一位有手牌的对手，本轮必须出牌。',
];
let game;
let nickname = '';
try {
  const saved = normalizeName(localStorage.getItem(nicknameKey) || '');
  const legacy = normalizeName(localStorage.getItem('rose-solo.nickname') || '');
  if (validName(saved)) nickname = saved;
  else if (validName(legacy) && legacy !== '你') nickname = legacy;
} catch { /* Storage is optional. */ }

function requestName() {
  nameInput.value = nickname;
  nameDialog.showModal();
}

function enterTable(saved) {
  $('table-tools').hidden = $('arena').hidden = $('controls').hidden = false;
  if (saved) $('count').value = saved.match.hands.length;
  reset(saved);
}

function paintName(seat, name) {
  const label = seat.querySelector('.seat-name');
  label.textContent = name;
  label.title = name;
}

function reset(saved) {
  game?.table.stop();
  const count = Number($('count').value);
  $('arena').dataset.dense = String(count >= 8);
  const names = [nickname, ...opponentNames.slice(0, count - 1)];
  $('seats').replaceChildren();
  $('viewer-slot').replaceChildren();
  $('history').open = false;
  $('spell-guide').hidden = true;
  $('crystal').setAttribute('aria-expanded', 'false');
  $('lines').removeAttribute('data-points');
  const table = createSoloTable(count, (match, snapshot) => {
    game.match = match;
    game.selected = null;
    try { sessionStorage.setItem(sessionKey, JSON.stringify({nickname, ...snapshot})); } catch { /* Storage is optional. */ }
    render();
  }, saved);
  game = { names, table, started: Boolean(saved?.match.replies[0]), pending: false, selected: null,
    seats: names.map((name, i) => makeSeat(name, i, count)) };
  table.start();
}

function makeSeat(name, index, count) {
  const node = $('seat-template').content.firstElementChild.cloneNode(true);
  node.dataset.number = node.dataset.robe = String(index + 1);
  node.querySelector('.seat-plaque').textContent = String(index + 1).padStart(2, '0');
  paintName(node, name);
  node.querySelector('button').addEventListener('click', () => pickSeat(index));
  $(index === 0 ? 'viewer-slot' : 'seats').append(node);
  arrangeSeat(node, index, count);
  return node;
}

function paintSeats() {
  const { board, label, turn, prompt } = game.match;
  const passingCoin = label === '传递奉献硬币' && Boolean(prompt);
  const preview = passingCoin && game.selected ? Number(game.selected.split(':')[1]) + 1 : null;
  const night = board.night || board.nightCue;
  $('arena').classList.toggle('night', Boolean(night));
  $('arena').classList.toggle('passing-coin', passingCoin);
  document.querySelector('.game').classList.toggle('night', Boolean(night));
  game.seats.forEach((node, i) => {
    const number = i + 1;
    const visible = board.eyes.includes(number);
    const signaling = board.signals.includes(number);
    const linked = board.linked.includes(number);
    const active = number === turn && !board.winner;
    const played = paintSeatPlay(node, board.seatPlays?.[i]);
    const seat = board.seats[i];
    node.dataset.nightVisible = String(visible);
    node.dataset.signaling = String(signaling);
    node.dataset.active = String(active);
    node.dataset.selected = String(linked || board.peekTarget === number);
    node.dataset.coin = String(number === (preview ?? board.coin));
    node.dataset.coinPreview = String(number === preview);
    const status = seat.role ? (i === 0 ? '' : seat.role) : seat.forced && !board.plays[i] ? '必出' : '';
    node.querySelector('.seat-status').textContent = status;
    const button = node.querySelector('button');
    const canSelect = prompt?.choices.some(({ id }) => id === `seat:${i}`);
    button.disabled = !canSelect || game.pending;
    if (canSelect && passingCoin) button.setAttribute('aria-pressed', String(number === preview));
    else button.removeAttribute('aria-pressed');
    button.setAttribute('aria-label', [`${number} 号席`, game.names[i], i === 0 && '我的席位', visible && '睁眼',
      signaling && '示意', active && '行动中', linked && '已联结', played, status,
      `${seat.count} 张手牌`, seat.crystal ? '有水晶' : '已用水晶'].filter(Boolean).join('，'));
  });
  paintLinks();
}

function paintLinks() {
  const layer = $('lines');
  const arena = $('arena');
  const pair = game?.match?.board.linked;
  const points = pair?.length === 2 && arena.clientWidth && arena.clientHeight
    ? pair.flatMap(number => seatPoint(game.seats[number - 1], arena)) : [];
  if (layer.dataset.points === points.join(' ')) return;
  layer.dataset.points = points.join(' ');
  layer.replaceChildren();
  if (!points.length) return;
  const [x, y, x2, y2] = points;
  const dx = x2 - x, dy = y2 - y;
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  const count = Math.max(4, Math.round(Math.hypot(dx, dy) / 2.6));
  for (let i = 0; i <= count; i++) {
    const link = document.createElementNS(ns, 'ellipse');
    link.setAttribute('transform', `translate(${x + dx * i / count} ${y + dy * i / count}) rotate(${angle})`);
    link.setAttribute('rx', '2');
    link.setAttribute('ry', i % 2 ? '.48' : '1.02');
    layer.append(link);
  }
}

function pickSeat(index) {
  const choice = `seat:${index}`;
  if (game.pending || !isLegal(choice)) return;
  if (game.match.label === '传递奉献硬币') {
    game.selected = choice;
    showNext('交给', choice, () => submit(choice));
    paintSeats();
  } else submit(choice);
}

function isLegal(choice) {
  return game.match.prompt?.choices.some(({ id }) => id === choice);
}

function showNext(label = '', choice = '', action = null) {
  const next = $('next');
  next.hidden = !label;
  next.textContent = label;
  next.dataset.choice = choice;
  next.disabled = !action || game.pending;
  next.onclick = action;
}

function makeCard(name, action) {
  const node = document.createElement(action ? 'button' : 'div');
  node.className = 'card';
  decorateCard(node, name);
  if (action) {
    node.type = 'button';
    node.onclick = action;
  }
  return node;
}

function showPile({ revealed = [], revealedBySeat = [] }) {
  $('public-cards').replaceChildren(...revealed.map((name, index) => {
    const node = makeCard(name);
    node.classList.add('pop');
    node.style.animationDelay = `${index * 45}ms`;
    if (revealedBySeat[index]) {
      const source = document.createElement('small');
      source.className = 'card-source';
      source.textContent = `${revealedBySeat[index]} 号`;
      node.append(source);
    }
    return node;
  }));
}

function paintRecord(board) {
  const history = $('history');
  history.hidden = !board.history.length;
  history.querySelector('ol').replaceChildren(...board.history.map(text => {
    const node = document.createElement('li');
    node.textContent = text;
    return node;
  }));
  $('seat-inventory').replaceChildren(...board.seats.map(({ count, crystal }, index) => {
    const node = document.createElement('li');
    node.textContent = `${index + 1} 号 · ${count} 张 · ${crystal ? '有水晶' : '已用水晶'}`;
    return node;
  }));
  Array.from($('crystal-guide').children).forEach((node, index) => {
    node.classList.toggle('current-spell', Math.floor(index / 2) + 1 === (board.spell ?? board.crystal));
  });
}

function render() {
  const { board, hand, label, prompt, turn } = game.match;
  const choices = prompt?.choices ?? [];
  $('controls').dataset.phase = String(game.match.phase);
  $('count').disabled = game.started && !board.winner;
  $('phase').textContent = `第 ${board.round} 轮`;
  $('role').textContent = board.role;
  $('crystal').textContent = board.crystal ? `◇ ${board.crystal} · 魔法书` : '魔法书';
  paintBudSlots($('score'), board);
  paintCrystals($('crystal-trail'), board.usedCrystals);
  const nightHint = $('night-indicator');
  nightHint.textContent = nightStatus(board);
  nightHint.hidden = !nightHint.textContent;
  nightHint.classList.toggle('is-cue', Boolean(board.nightCue));
  $('action').replaceChildren();
  showPile(board);
  paintRecord(board);
  showNext();
  const pass = $('pass');
  pass.hidden = true;
  pass.disabled = false;
  pass.onclick = null;
  $('desc').textContent = '';
  $('hand').replaceChildren(...hand.map(({ label: name }, index) => {
    const choice = `play:${index}`;
    const select = isLegal(choice) ? () => chooseCard(choice) : undefined;
    const node = makeCard(name, select);
    if (select) {
      node.dataset.choice = choice;
      node.setAttribute('aria-pressed', 'false');
    }
    return node;
  }));

  if (board.winner) {
    $('desc').textContent = `${label} · ${board.history.at(-1)}`;
    showNext('下一局', 'new-game', () => reset());
  } else if (!prompt) {
    if (turn) $('desc').textContent = `${game.names[turn - 1]} · ${label}`;
  } else if (choices.some(({ id }) => id.startsWith('play:'))) {
    if (label === '替换盖牌') $('desc').textContent = prompt.text;
    else if (!isLegal('pass')) $('desc').textContent = '本轮必须出牌';
    showNext(label === '替换盖牌' ? '换牌' : '出牌', 'confirm-play');
  } else if (choices.some(({ id }) => id.startsWith('seat:'))) {
    $('desc').textContent = prompt.text;
    if (label === '传递奉献硬币') showNext('交给', 'confirm-coin');
  } else if (isLegal('draw')) {
    showFan(board.seats[board.peekTarget - 1].count);
  } else if (isLegal('return')) {
    const peek = makeCard(board.peekCard);
    peek.id = 'peek-card';
    peek.classList.add('peek-card');
    $('action').append(peek);
    const returnCard = () => submit('return', peek, game.seats[board.peekTarget - 1].querySelector('button'));
    showNext('归还手牌', 'return', returnCard);
    bindDrag(peek, returnCard, -1);
  } else if (!isLegal('pass')) {
    const [choice] = choices;
    if (board.night) $('desc').textContent = label;
    if (choice) {
      const actionLabel = choice.id === 'ack' ? (board.night ? '确认已认人' : '下一轮') : choice.label;
      showNext(actionLabel, choice.id, () => submit(choice.id));
    }
  }

  const alternative = choices.find(({ id }) => id === 'pass' || id === 'skip');
  if (alternative) {
    pass.hidden = false;
    pass.dataset.choice = alternative.id;
    pass.textContent = alternative.id === 'pass' ? '不出牌' : alternative.label;
    pass.onclick = () => submit(alternative.id);
  }
  paintSeats();
}

function chooseCard(choice) {
  if (game.pending || !isLegal(choice)) return;
  game.selected = game.selected === choice ? null : choice;
  const cards = [...$('hand').querySelectorAll('button')];
  const selected = cards.find(card => card.dataset.choice === game.selected);
  for (const card of cards) card.setAttribute('aria-pressed', String(card === selected));
  const label = game.match.label === '替换盖牌' ? '换牌' : '出牌';
  showNext(label, 'confirm-play', selected ? () => submit(choice, selected, game.seats[0].querySelector('button')) : null);
}

async function submit(choice, source, destination) {
  if (game.pending || !isLegal(choice)) return;
  const active = game;
  const phase = game.match.phase;
  game.pending = true;
  $('next').disabled = $('pass').disabled = $('count').disabled = true;
  $('controls').querySelectorAll('#hand button, #action button').forEach(button => { button.disabled = true; });
  paintSeats();
  if (source && destination) await flyBack(source, destination);
  if (active !== game) return;
  game.started = true;
  game.pending = false;
  if (!game.table.act(phase, choice)) render();
}

function showFan(count) {
  const group = document.createElement('div');
  group.className = 'fan';
  const drop = document.createElement('div');
  drop.className = 'peek-zone';
  drop.textContent = '抽看一张';
  for (let index = 0; index < count; index++) {
    const draw = () => submit('draw', back, drop);
    const back = makeCard(null, draw);
    back.dataset.choice = 'draw';
    back.setAttribute('aria-label', `抽第 ${index + 1} 张暗牌`);
    back.style.setProperty('--angle', `${(index - (count - 1) / 2) * 10}deg`);
    bindDrag(back, draw, 1);
    group.append(back);
  }
  $('action').append(group, drop);
}

function bindDrag(node, onDrop, direction) {
  let drag;
  const clear = () => { drag = undefined; node.style.translate = ''; };
  node.addEventListener('pointerdown', event => {
    if (game.pending || !event.isPrimary || event.button) return;
    node.setPointerCapture(event.pointerId);
    drag = {id: event.pointerId, y: event.clientY};
  });
  node.addEventListener('pointermove', event => {
    if (drag?.id === event.pointerId) node.style.translate = `0 ${Math.max(0, Math.min(45, direction * (event.clientY - drag.y))) * direction}px`;
  });
  node.addEventListener('pointercancel', clear);
  node.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    const distance = direction * (event.clientY - drag.y);
    clear();
    if (distance >= 18) onDrop();
  });
}

async function flyBack(from, to) {
  if (reducedMotion.matches) return;
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const fly = makeCard(null);
  fly.classList.add('flight');
  Object.assign(fly.style, {left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px`});
  document.body.append(fly);
  const x = b.left + (b.width - a.width) / 2 - a.left;
  const y = b.top + (b.height - a.height) / 2 - a.top;
  const animation = fly.animate([{transform: 'rotate(-6deg)'}, {transform: `translate(${x}px,${y}px) rotate(6deg) scale(.6)`}],
    {duration: 310, easing: 'cubic-bezier(.28,.06,.22,1)', fill: 'forwards'});
  try { await animation.finished; } catch { /* Submitting the move does not depend on the animation. */ }
  finally { fly.remove(); }
}

$('count').onchange = () => { if (!game.started) reset(); };
$('crystal').onclick = () => {
  const guide = $('spell-guide');
  guide.hidden = !guide.hidden;
  $('crystal').setAttribute('aria-expanded', String(!guide.hidden));
  paintLinks();
};
crystalEffects.forEach((effect, index) => {
  const number = document.createElement('dt');
  number.textContent = String(index + 1);
  const text = document.createElement('dd');
  text.textContent = effect;
  $('crystal-guide').append(number, text);
});
nameDialog.addEventListener('cancel', event => event.preventDefault());
nameInput.addEventListener('input', () => nameInput.setCustomValidity(''));
$('nickname-form').addEventListener('submit', event => {
  event.preventDefault();
  const name = normalizeName(nameInput.value);
  if (!validName(name)) {
    nameInput.setCustomValidity('请输入 1–16 个字的昵称');
    nameInput.reportValidity();
    return;
  }
  nickname = name;
  try { localStorage.setItem(nicknameKey, nickname); } catch { /* Storage is optional. */ }
  nameDialog.close();
  enterTable();
});

const fragment = privateCardFragment();
const home = document.querySelector('.top h1 a');
if (fragment) home.href = './' + fragment;
home.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  game?.table.stop();
  try { sessionStorage.removeItem(sessionKey); } catch { /* Storage is optional. */ }
});
const layout = new ResizeObserver(paintLinks);
layout.observe($('arena'));
layout.observe($('controls'));
installLocalArt();
let saved;
try { saved = JSON.parse(sessionStorage.getItem(sessionKey)); } catch { /* Start a new table. */ }
if (validName(saved?.nickname) && saved.match?.profile === 'rose-rc1-v1' && Array.isArray(saved.memories)) {
  nickname = saved.nickname;
  enterTable(saved);
} else requestName();
