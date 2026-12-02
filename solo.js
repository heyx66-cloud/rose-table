import {
  arrangeSeat, decorateCard, displayName, installLocalArt, paintBudSlots, paintCrystals, privateCardFragment, seatPoint,
} from './table-art/first-person.js';

const $ = id => document.getElementById(id);
const demoNames = ['白栀', '墨松', '红檀', '灯盏', '青缎', '青芜', '赤铜', '霜银', '乌木'];
const demoRoles = ['白蔷薇', '司教', '信者', '双刃', '暗刃', '信者', '信者', '信者', '信者', '信者'];
const boardGoals = [[3, 4], [4, 4], [4, 6], [5, 6], [5, 7], [6, 7]];
const bladeCards = ['双刃', '暗刃', '巨刃'];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const ns = 'http://www.w3.org/2000/svg';
const nicknameKey = 'rose-solo.player-name';
const normalizeName = value => displayName(value).normalize('NFC');
const validName = name => Boolean(name && [...name].length <= 16 && !/[\p{Cc}\p{Zl}\p{Zp}\u202A-\u202E\u2066-\u2069]/u.test(name));
let game;
let nickname = '';
let nightTimer;
try {
  const saved = normalizeName(localStorage.getItem(nicknameKey) || '');
  const legacy = normalizeName(localStorage.getItem('rose-solo.nickname') || '');
  if (validName(saved)) nickname = saved;
  else if (validName(legacy) && legacy !== '你') nickname = legacy;
} catch { /* Storage is optional. */ }

const nameDialog = $('nickname-dialog');
const nameInput = $('solo-nickname');

function requestName() {
  nameInput.value = nickname;
  nameInput.setCustomValidity('');
  $('nickname-cancel').hidden = !nickname;
  $('nickname-submit').textContent = nickname ? '保存昵称' : '入桌';
  nameDialog.showModal();
}

function enterTable() {
  $('table-tools').hidden = $('arena').hidden = $('controls').hidden = false;
  reset();
}

function paintName(seat, name) {
  const label = seat.querySelector('.seat-name');
  label.textContent = name;
  label.title = name;
}

function shuffled(items) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function reset() {
  clearTimeout(nightTimer);
  const count = Number($('count').value);
  const names = [nickname, ...demoNames.slice(0, count - 1)];
  const roles = demoRoles.slice(0, count);
  game = {
    count, names, roles, stage: 'nightPrepare', round: 1,
    robes: shuffled(Array.from({length: 10}, (_, i) => i + 1)),
    order: names.map((_, i) => (i + 1) % count),
    hands: roles.map(role => [role, '信者', '幽魂']),
    pair: [], target: null, played: names.map(() => null), selected: null,
    coin: 0, coinPreview: null, crystals: [null, 5, 9, 11, ...Array(count - 4).fill(null)], usedCrystals: [],
    pile: [], saved: 0, killed: 0, roseSafe: false, pending: false, winner: '',
  };
  document.querySelectorAll('.flight').forEach(node => node.remove());
  $('seats').replaceChildren();
  $('viewer-slot').replaceChildren();
  game.seats = names.map((name, i) => makeSeat(name, i));
  render();
}

function makeSeat(name, index) {
  const node = $('seat-template').content.firstElementChild.cloneNode(true);
  node.dataset.number = String(index + 1);
  node.dataset.robe = game.robes[index];
  node.querySelector('.seat-plaque').textContent = String(index + 1).padStart(2, '0');
  paintName(node, name);
  const button = node.querySelector('button');
  button.addEventListener('click', () => pickSeat(index));
  $(index === 0 ? 'viewer-slot' : 'seats').append(node);
  arrangeSeat(node, index, game.count);
  return node;
}

function paintSeats() {
  const {stage, pair, played, target, coin, coinPreview} = game;
  const night = stage === 'night';
  const active = ['bind', 'coin', 'target', 'fan', 'peek'].includes(stage) ? coin : stage === 'play' ? 0 : -1;
  $('arena').classList.toggle('night', night);
  $('arena').classList.toggle('passing-coin', stage === 'coin');
  document.querySelector('.game').classList.toggle('night', night);
  game.seats.forEach((node, i) => {
    const visible = night && game.round === 1 && !game.usedCrystals.length && [0, 1, 3].includes(i);
    const linked = pair.includes(i);
    const inspecting = (stage === 'fan' || stage === 'peek') && target === i;
    node.dataset.nightVisible = String(visible);
    node.dataset.active = String(i === active);
    node.dataset.selected = String(linked || inspecting);
    node.dataset.coin = String(i === (coinPreview ?? coin));
    node.dataset.coinPreview = String(i === coinPreview);
    node.dataset.play = played[i] === null ? 'waiting' : played[i] === false ? 'passed' : 'played';
    node.querySelector('.seat-token').classList.toggle('paper-back', Boolean(played[i]));
    const status = stage === 'end' ? game.roles[i] : '';
    node.querySelector('.seat-status').textContent = status;
    const button = node.querySelector('button');
    const canReceive = stage === 'coin' && i !== coin && game.crystals[i] !== null;
    button.disabled = game.pending || !(canReceive || stage === 'bind' && game.hands[i].length ||
      stage === 'target' && i !== coin && game.hands[i].length);
    if (canReceive) button.setAttribute('aria-pressed', String(i === coinPreview));
    else button.removeAttribute('aria-pressed');
    button.setAttribute('aria-label', [`${i + 1} 号席`, game.names[i], visible && '烛光亮起', i === active && '行动中',
      linked && '已联结', played[i] !== null && (played[i] ? '已盖牌' : '不出牌'), status].filter(Boolean).join('，'));
  });
  paintLinks();
}

function paintLinks() {
  const layer = $('lines');
  layer.replaceChildren();
  if (game?.pair.length !== 2 || !$('arena').clientWidth) return;
  const [a, b] = game.pair.map(index => seatPoint(game.seats[index], $('arena')));
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  const count = Math.max(4, Math.round(Math.hypot(dx, dy) / 2.6));
  for (let i = 0; i <= count; i++) {
    const link = document.createElementNS(ns, 'ellipse');
    link.setAttribute('transform', `translate(${a[0] + dx * i / count} ${a[1] + dy * i / count}) rotate(${angle})`);
    link.setAttribute('rx', '2');
    link.setAttribute('ry', i % 2 ? '.48' : '1.02');
    layer.append(link);
  }
}

function pickSeat(index) {
  if (game.pending) return;
  if (game.stage === 'coin' && index !== game.coin && game.crystals[index] !== null) {
    game.coinPreview = index;
    showNext('交给', giveCoin);
    paintSeats();
  } else if (game.stage === 'bind') {
    if (game.pair.includes(index)) game.pair = game.pair.filter(seat => seat !== index);
    else if (game.pair.length < 2) game.pair.push(index);
    $('next').disabled = game.pair.length !== 2;
    paintSeats();
  } else if (game.stage === 'target' && index !== game.coin && game.hands[index].length) {
    game.target = index;
    game.fan = shuffled(game.hands[index]);
    go('fan');
  }
}

function giveCoin() {
  game.coin = game.coinPreview;
  game.coinPreview = null;
  game.spell = game.crystals[game.coin];
  game.crystals[game.coin] = null;
  game.usedCrystals.push(game.spell);
  if (game.spell === 9) go('nightPrepare');
  else if (game.spell === 5 && game.hands.filter(hand => hand.length).length >= 2) go('bind');
  else if (game.spell === 11 && game.hands.some((hand, index) => index !== game.coin && hand.length)) go('target');
  else beginPlay();
}

function startNight() {
  go('nightCue');
  nightTimer = setTimeout(() => go('night'), 3600);
}

function go(stage) {
  game.stage = stage;
  game.selected = null;
  render();
}

function showNext(label, action) {
  const next = $('next');
  next.hidden = !label;
  next.textContent = label || '';
  next.disabled = !action;
  next.onclick = action || null;
  next.onpointerup = null;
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

function render() {
  const {stage, round, saved, killed, roseSafe} = game;
  const [saveGoal, killGoal] = boardGoals[game.count - 5];
  $('phase').textContent = `第 ${round} 轮`;
  paintBudSlots($('score'), {saved, killed, saveGoal, killGoal, roseSafe});
  paintCrystals($('crystal-trail'), game.usedCrystals);
  const nightHint = $('night-indicator');
  nightHint.textContent = stage === 'nightPrepare' ? `准备闭眼 ${game.count - 1}/${game.count}`
    : stage === 'nightCue' ? '天黑请闭眼' : '';
  nightHint.hidden = !nightHint.textContent;
  nightHint.classList.toggle('is-cue', stage === 'nightCue');
  $('action').replaceChildren();
  $('public-cards').replaceChildren();
  $('desc').textContent = '';
  $('pass').hidden = true;
  $('pass').disabled = false;
  showNext();
  const canPlay = stage === 'play' && (!game.follows || game.required);
  $('hand').replaceChildren(...game.hands[0].map((name, i) => {
    const node = makeCard(name, canPlay ? () => chooseCard(i) : null);
    if (canPlay) bindSelection(node, i);
    return node;
  }));
  switch (stage) {
    case 'nightPrepare': showNext('准备闭眼', startNight); break;
    case 'night':
      showNext('结束夜晚', () => {
        if (!game.usedCrystals.length) {
          game.hands[3][2] = '双刃';
          go('coin');
        } else beginPlay();
      });
      break;
    case 'coin':
      $('desc').textContent = '选择接币席位';
      showNext('交给', game.coinPreview === null ? null : giveCoin);
      break;
    case 'bind':
      $('desc').textContent = `替${game.names[game.coin]}选择两席`;
      showNext('确认联结', beginPlay);
      $('next').disabled = game.pair.length !== 2;
      break;
    case 'play':
      if (canPlay) showNext('出牌');
      if (!game.follows || !game.required) {
        $('pass').hidden = false;
        $('pass').onclick = () => commitPlay(null);
      }
      break;
    case 'reveal': {
      showPile(game.pile);
      const end = game.winner || game.crystals.every(crystal => crystal === null);
      showNext(end ? '查看结算' : '下一轮', () => {
        if (end) { go('end'); return; }
        game.round++;
        game.played.fill(null);
        game.pair = [];
        go('coin');
      });
      break;
    }
    case 'target': $('desc').textContent = '选择抽牌席位'; break;
    case 'fan': showFan(); break;
    case 'peek': {
      const peek = makeCard(game.borrowed);
      peek.id = 'peek-card';
      peek.classList.add('peek-card');
      $('action').append(peek);
      showNext('归还手牌', () => returnCard(peek));
      $('next').onpointerup = event => {
        if (event.pointerType === 'touch' && event.isPrimary &&
          event.currentTarget.contains(document.elementFromPoint(event.clientX, event.clientY))) returnCard(peek);
      };
      bindDrag(peek, () => returnCard(peek), -1);
      break;
    }
    case 'face':
      showNext('翻开暗牌', () => { scoreCards(); go('reveal'); });
      break;
    case 'end':
      showPile(game.pile);
      $('desc').textContent = game.winner ? `${game.winner}胜利` : '排演结束';
      showNext('再玩一次', reset);
      break;
  }
  paintSeats();
}

function chooseCard(index) {
  if (game.pending) return;
  game.selected = game.selected === index ? null : index;
  [...$('hand').children].forEach((card, i) => card.setAttribute('aria-pressed', String(i === game.selected)));
  showNext('出牌', game.selected === null ? null : () => commitPlay(game.selected));
}

function bindSelection(node, index) {
  let touch;
  let selectedOnRelease = false;
  node.setAttribute('aria-pressed', 'false');
  node.onpointerdown = event => {
    selectedOnRelease = false;
    touch = event.pointerType === 'touch' && event.isPrimary ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
  };
  node.onpointercancel = () => { touch = null; };
  node.onpointerup = event => {
    if (touch && touch.id === event.pointerId && Math.hypot(event.clientX - touch.x, event.clientY - touch.y) < 8 &&
      node.contains(document.elementFromPoint(event.clientX, event.clientY))) {
      selectedOnRelease = true;
      chooseCard(index);
    }
    touch = null;
  };
  node.onclick = event => {
    if (!selectedOnRelease || event.detail === 0) chooseCard(index);
  };
}

function moveCard(index, cardIndex) {
  game.played[index] = cardIndex < 0 ? false : game.hands[index].splice(cardIndex, 1)[0];
}

function beginPlay() {
  const linkedOrder = game.order.filter(i => game.pair.includes(i));
  const wantedCard = i => game.spell === 5 && i < 3 ? '信者' : game.spell === 11 && i === 1 ? '司教' : null;
  for (const i of game.order.slice(0, -1)) {
    const wanted = game.hands[i].indexOf(wantedCard(i));
    const linked = i === linkedOrder[1];
    const index = linked && game.played[linkedOrder[0]] ? Math.max(0, wanted) : linked ? -1 : wanted;
    moveCard(i, game.hands[i].length ? index : -1);
  }
  game.follows = linkedOrder[1] === 0;
  game.required = game.follows && Boolean(game.played[linkedOrder[0]]);
  if (!game.hands[0].length) {
    moveCard(0, -1);
    go('face');
  } else go('play');
}

async function commitPlay(index) {
  if (game.pending) return;
  const activeGame = game;
  game.pending = true;
  $('next').disabled = $('pass').disabled = true;
  if (index !== null) await flyBack($('hand').children[index], game.seats[0].querySelector('button'));
  if (activeGame !== game) return;
  game.pending = false;
  $('pass').disabled = false;
  moveCard(0, index ?? -1);
  go('face');
}

function scoreCards() {
  game.pile = shuffled(game.order.map(i => game.played[i]).filter(Boolean));
  const blade = game.pile.some(card => bladeCards.includes(card));
  const rose = game.pile.includes('白蔷薇');
  const petals = game.pile.filter(card => card === '信者' || card === '司教').length;
  if (blade) game.killed += petals;
  else { game.saved += petals; game.roseSafe ||= rose; }
  const [saveGoal, killGoal] = boardGoals[game.count - 5];
  if (rose && blade || game.killed >= killGoal) game.winner = '血刃';
  else if (game.roseSafe && game.saved >= saveGoal) game.winner = '白蔷薇';
}

function showPile(pile) {
  for (const [index, name] of pile.entries()) {
    const node = makeCard(name);
    node.classList.add('pop');
    node.style.animationDelay = `${index * 45}ms`;
    $('public-cards').append(node);
  }
}

function showFan() {
  const group = document.createElement('div');
  group.className = 'fan';
  const drop = document.createElement('div');
  drop.className = 'peek-zone';
  drop.id = 'drop';
  drop.textContent = '抽看一张';
  game.fan.forEach((name, index) => {
    const back = makeCard(null, () => drawCard(back, name));
    back.setAttribute('aria-label', `抽第 ${index + 1} 张暗牌`);
    back.style.setProperty('--angle', `${(index - (game.fan.length - 1) / 2) * 10}deg`);
    bindDrag(back, () => drawCard(back, name), 1);
    group.append(back);
  });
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

async function drawCard(back, name) {
  if (game.pending) return;
  const activeGame = game;
  game.pending = true;
  await flyBack(back, $('drop'));
  if (activeGame !== game) return;
  game.pending = false;
  game.borrowed = name;
  go('peek');
}

async function returnCard(card) {
  if (game.pending) return;
  const activeGame = game;
  game.pending = true;
  $('next').disabled = true;
  await flyBack(card, game.seats[game.target].querySelector('button'));
  if (activeGame !== game) return;
  game.pending = false;
  game.borrowed = null;
  beginPlay();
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
  try { await animation.finished; } finally { fly.remove(); }
}

$('restart').onclick = reset;
$('count').onchange = reset;
$('nickname-edit').onclick = requestName;
$('nickname-cancel').onclick = () => nameDialog.close();
nameDialog.addEventListener('cancel', event => { if (!nickname) event.preventDefault(); });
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
  if (!game) enterTable();
  else {
    game.names[0] = nickname;
    paintName(game.seats[0], nickname);
    paintSeats();
  }
});
if (privateCardFragment()) document.querySelector('.top h1 a').href = './' + privateCardFragment();
new ResizeObserver(paintLinks).observe($('arena'));
installLocalArt();
if (nickname) enterTable();
else requestName();
