import { createSeatResult, createOpeningIdentity, openingIdentity } from './table-art/seat-result.js?v=crystal910';
import {
  clearStarSpace, fitSeatCards, fitPublicCards, skillPrompt, crystalEffects, paintHeldCrystal, paintSeatName, paintAnnouncement, paintTransfer, roundHistory, decorateCard, displayName, installLocalArt, nightStatus, paintBudSlots, paintCrystals, paintSeatChoice, paintSeatClock, privateCardFragment, seatPoint,
} from './table-art/first-person.js?v=crystal910&ink=1';
import { createSoloTable } from './solo-table.mjs?v=crystal910';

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
// Fresh tabs have their own solo table. Duplicated tabs share the opening
// decision for the same saved deal and consume it through the normal rules.
const receiptPrefix = 'rose-solo.opening-ready.';
try {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(receiptPrefix) && Number(localStorage.getItem(key)) <= Date.now()) localStorage.removeItem(key);
  }
} catch { /* Tab-local play still works. */ }
const updateIdentity = createOpeningIdentity(decorateCard, () => {
  const key = receiptPrefix + game.resultId;
  const deadline = game.match.deadline;
  submit('ready');
  if (!openingIdentity(game.match)) {
    try { localStorage.setItem(key, String(deadline)); } catch { /* Tab-local play still works. */ }
  }
});
window.addEventListener('storage', event => {
  if (event.newValue && event.key === receiptPrefix + game?.resultId && openingIdentity(game?.match)) submit('ready');
});
const updateResult = createSeatResult('sessionStorage', (rating, id) => {
  if (game?.resultId === id) game.table.rate(rating);
});
function showResult(reopen = false) {
  updateResult(game?.match?.board, 'solo', game?.resultId, game?.names, 1, reopen);
}
let game;
let nickname = '';
try {
  const saved = normalizeName(localStorage.getItem(nicknameKey) || '');
  const legacy = normalizeName(localStorage.getItem('rose-solo.nickname') || '');
  if (validName(saved)) nickname = saved;
  else if (validName(legacy) && legacy !== '你') nickname = legacy;
} catch { /* Storage is optional. */ }

function requestName() {
  $('nickname-form').insertBefore($('count'), $('nickname-form').querySelector('.nickname-actions'));
  nameInput.value = nickname;
  nameDialog.showModal();
}

function enterTable(saved) {
  $('table-tools').prepend($('count'));
  $('table-tools').hidden = $('table-stage').hidden = $('controls').hidden = false;
  if (saved) $('count').value = saved.match.hands.length;
  reset(saved);
}

function reset(saved) {
  game?.table.stop();
  const count = Number($('count').value);
  $('arena').dataset.dense = String(count >= 8);
  $('arena').dataset.count = count;
  document.querySelector('.game').style.setProperty('--extra-seats', count - 5);
  const names = [nickname, ...opponentNames.slice(0, count - 1)];
  $('seats').replaceChildren();
  $('table-plays').replaceChildren();
  $('viewer-slot').replaceChildren();
  $('history').open = false;
  $('spell-guide').hidden = true;
  $('crystal').setAttribute('aria-expanded', 'false');
  $('lines').removeAttribute('data-points');
  const resultId = saved?.resultId || crypto.randomUUID();
  const table = createSoloTable(count, (match, snapshot) => {
    game.match = match;
    game.started ||= Boolean(snapshot.match.replies[0]);
    game.selected = null;
    try { sessionStorage.setItem(sessionKey, JSON.stringify({nickname, resultId, ...snapshot})); } catch { /* Storage is optional. */ }
    render();
    $('show-result').hidden = !match.board.winner;
    showResult();
  }, saved);
  game = { names, table, resultId, started: Boolean(saved?.match.replies[0]), pending: false, selected: null,
    seats: names.map((_, i) => makeSeat(i, count)),
    playSlots: names.map((_, i) => makePlaySlot(i)) };
  table.start();
  try {
    if (saved && openingIdentity(game.match) && localStorage.getItem(receiptPrefix + resultId)) submit('ready');
  } catch { /* Tab-local play still works. */ }
}

function makeSeat(index, count) {
  const node = $('seat-template').content.firstElementChild.cloneNode(true);
  node.dataset.number = node.dataset.robe = String(index + 1);
  node.querySelector('.seat-plaque').textContent = String(index + 1).padStart(2, '0');
  node.querySelector('button').addEventListener('click', () => pickSeat(index));
  $(index === 0 ? 'viewer-slot' : 'seats').append(node);
  positionAtSeat(node, index, count, 41, 38, 52);
  return node;
}

function positionAtSeat(node, index, count, radiusX, radiusY, centerY) {
  const angle = index * 2 * Math.PI / count;
  node.classList.toggle('clock-inside', Math.sin(angle) < -.65);
  node.style.left = `${50 - radiusX * Math.sin(angle)}%`;
  node.style.top = `${centerY + radiusY * Math.cos(angle)}%`;
}

function makePlaySlot(index) {
  const slot = document.createElement('div');
  slot.className = 'table-play-slot';
  slot.dataset.number = String(index + 1);
  $('table-plays').append(slot);
  return slot;
}

function paintPlay(seat, slot, play, anonymous) {
  const kind = play?.face ? 'played' : play ?? '';
  const label = { pending: '待选', played: '已出', passed: '不出' }[kind] ?? '';
  const face = kind === 'played' && !anonymous
    ? (game.match.board.revealedBySeat ? play?.face ?? null : null) : undefined;
  seat.dataset.play = kind;
  seat.querySelector('.seat-decision').textContent = label;
  const current = slot.firstElementChild;
  if (face === undefined) slot.replaceChildren();
  else if (!current || (current.dataset.face ?? null) !== face) {
    const card = makeCard(face);
    const number = document.createElement('span');
    number.className = 'play-seat-number';
    number.textContent = seat.dataset.number;
    card.append(number);
    slot.replaceChildren(card);
  }
  return [label, face].filter(Boolean).join('，');
}

function paintSeats() {
  const { board, turn, prompt } = game.match;
  const night = board.night || board.nightCue;
  $('arena').classList.toggle('night', Boolean(night));
  const scene = document.querySelector('.game');
  scene.classList.toggle('night', Boolean(night));
  scene.dataset.nightView = night ? (board.eyes.length ? 'open' : 'closed') : '';
  const anonymous = Boolean(board.revealed && !board.revealedBySeat);
  game.seats.forEach((node, i) => {
    const number = i + 1;
    const visible = board.eyes.includes(number);
    const signaling = board.signals.includes(number);
    const linked = board.linked.includes(number);
    const active = number === turn && !board.winner;
    const played = paintPlay(node, game.playSlots[i], board.seatPlays?.[i], anonymous);
    const seat = board.seats[i];
    paintSeatName(node.querySelector('.seat-name'), game.names[i], seat, i === 0);
    node.dataset.nightVisible = String(visible);
    const remembered = !night && board.rememberedSeats?.includes(number);
    node.dataset.remembered = String(Boolean(remembered));
    node.dataset.signaling = String(signaling);
    node.dataset.active = String(active && !night);
    node.dataset.selected = String(!night && (linked || board.peekTarget === number));
    node.dataset.coin = String(!night && number === board.coin);
    const status = seat.role ? (i === 0 ? '' : seat.role) : seat.forced && !board.plays[i] ? '必出' : '';
    node.querySelector('.seat-status').textContent = status;
    const button = node.querySelector('button');
    paintSeatChoice(node, number, prompt?.choices, game.selected, game.pending);
    paintSeatClock(node, game.match.timerSeats?.includes(number) ? game.match.deadline : null);
    button.setAttribute('aria-label', [`${number} 号席`, game.names[i], i === 0 && '我的席位', visible && '睁眼',
      signaling && '示意', remembered && '已认过', !night && number === board.coin && '持币', active && '行动中', linked && '已联结', played, status,
      `${seat.count} 张手牌`, seat.crystal ? '有水晶' : '已用水晶'].filter(Boolean).join('，'));
  });
  paintLinks();
}

function paintLinks() {
  const layer = $('lines');
  const arena = $('arena');
  clearStarSpace(arena);
  if (game?.playSlots) {
    const pairs = game.playSlots.flatMap((slot, i) => slot.firstChild || i === 0 ? [[i ? game.seats[i] : null, slot]] : []);
    fitSeatCards(arena, pairs);
    fitPublicCards(arena, $('public-cards'));
  }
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
  const passing = game.match.label === '传递奉献硬币';
  game.selected = choice;
  showNext(passing ? '交给' : '确认指定', passing ? 'confirm-coin' : 'confirm-seat', () => submit(choice));
  paintSeats();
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

function showPile({ revealed = [], revealedBySeat }) {
  $('public-cards').replaceChildren(...(revealedBySeat ? [] : revealed).map((name, index) => {
    const node = makeCard(name);
    node.classList.add('pop');
    node.style.animationDelay = `${index * 45}ms`;
    return node;
  }));
}

function paintRecord(board) {
  const history = $('history');
  const entries = roundHistory(board, game.names);
  history.hidden = !entries.length;
  history.querySelector('ol').replaceChildren(...entries);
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
  $('arena').dataset.ended = String(Boolean(board.winner));
  $('count').disabled = game.started && !board.winner;
  const hasAnnouncement = paintAnnouncement($('swap-announcement'), game.match, game.names, 1, game.resultId);
  $('phase').textContent = `第 ${board.round} / ${board.seats.length} 轮`;
  $('role').textContent = board.role;
  const activeSpell = !board.winner && board.coin === 1 ? board.spell : null;
  paintHeldCrystal($('held-crystal'), board.crystal ?? activeSpell);
  paintBudSlots($('score'), board);
  paintCrystals($('crystal-trail'), board);
  const nightHint = $('night-indicator');
  paintTransfer($('coin-transfer'), board);
  nightHint.textContent = nightStatus(board);
  nightHint.hidden = !nightHint.textContent;
  nightHint.classList.toggle('is-cue', Boolean(board.nightCue));
  $('table-stage').classList.toggle('night-ritual', Boolean(board.night || board.nightCue));
  $('action').replaceChildren();
  showPile(board);
  paintRecord(board);
  showNext();
  const pass = $('pass');
  pass.hidden = true;
  pass.disabled = false;
  pass.onclick = null;
  $('desc').textContent = '';
  $('hand').style.setProperty('--hand-count', hand.length);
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

  const identity = openingIdentity(game.match);
  updateIdentity(identity, game.pending);
  if (board.winner) {
    $('desc').textContent = `${label} · ${board.history.at(-1)}`;
    showNext('下一局', 'new-game', () => reset());
  } else if (identity || !prompt) {
    if (turn) $('desc').textContent = `${game.names[turn - 1]} · ${label}`;
  } else if (choices.some(({ id }) => id.startsWith('play:'))) {
    if (label === '替换盖牌') $('desc').textContent = prompt.text;
    else if (!isLegal('pass')) $('desc').textContent = '本轮必须出牌';
    showNext(label === '替换盖牌' ? '换牌' : '出牌', 'confirm-play');
  } else if (choices.some(({ id }) => id.startsWith('seat:'))) {
    $('desc').textContent = prompt.text;
    const passing = label === '传递奉献硬币';
    showNext(passing ? '交给' : '确认指定', passing ? 'confirm-coin' : 'confirm-seat');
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
  const instruction = skillPrompt(game.match, game.names);
  if (instruction) $('desc').textContent = instruction;
  if (hasAnnouncement && !board.winner) $('desc').textContent = '';
  paintSeats();
}

function chooseCard(choice) {
  if (game.pending || !isLegal(choice)) return;
  game.selected = game.selected === choice ? null : choice;
  const cards = [...$('hand').querySelectorAll('button')];
  const selected = cards.find(card => card.dataset.choice === game.selected);
  for (const card of cards) card.setAttribute('aria-pressed', String(card === selected));
  const label = game.match.label === '替换盖牌' ? '换牌' : '出牌';
  showNext(label, 'confirm-play', selected ? () => submit(choice, selected, game.playSlots[0]) : null);
}

async function submit(choice, source, destination) {
  if (game.pending || !isLegal(choice)) return;
  const active = game;
  const phase = game.match.phase;
  game.pending = true;
  $('next').disabled = $('pass').disabled = $('count').disabled = true;
  $('controls').querySelectorAll('#hand button, #action button').forEach(button => { button.disabled = true; });
  for (const seat of game.seats) seat.querySelector('button').disabled = true;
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
  const scale = to.classList.contains('table-play-slot') ? b.width / a.width : .6;
  const animation = fly.animate([{transform: 'rotate(-6deg)'}, {transform: `translate(${x}px,${y}px) rotate(6deg) scale(${scale})`}],
    {duration: 310, easing: 'cubic-bezier(.28,.06,.22,1)', fill: 'forwards'});
  try { await animation.finished; } catch { /* Submitting the move does not depend on the animation. */ }
  finally { fly.remove(); }
}

$('count').onchange = () => { if (game && !game.started) reset(); };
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
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && game?.match) showResult();
});
$('show-result').addEventListener('click', () => showResult(true));
const home = document.querySelector('.top h1 a');
if (fragment) home.href = './' + fragment;
home.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  game?.table.stop();
  try { sessionStorage.removeItem(sessionKey); } catch { /* Storage is optional. */ }
});
let layoutFrame;
function scheduleLayout() {
  cancelAnimationFrame(layoutFrame);
  layoutFrame = requestAnimationFrame(paintLinks);
}
window.addEventListener('resize', scheduleLayout);
const layout = new ResizeObserver(scheduleLayout);
layout.observe($('arena'));
layout.observe($('controls'));
installLocalArt().then(() => { if (game?.match) updateIdentity(openingIdentity(game.match), game.pending); });
let saved;
try { saved = JSON.parse(sessionStorage.getItem(sessionKey)); } catch { /* Start a new table. */ }
if (validName(saved?.nickname) && saved.match?.profile === 'rose-rc1-v1' && Array.isArray(saved.memories)) {
  nickname = saved.nickname;
  enterTable(saved);
} else requestName();
