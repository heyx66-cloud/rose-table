import { createSeatResult, createOpeningIdentity, openingIdentity } from './table-art/seat-result.js?v=paper-roles';
import {
  arrangeSeat, clearStarSpace, fitSeatCards, fitPublicCards, skillPrompt, crystalEffects, paintHeldCrystal, paintSeatName, paintAnnouncement, paintTransfer, roundHistory, decorateCard, displayName, installLocalArt, nightStatus, paintBudSlots, paintCrystals, paintSeatChoice, paintSeatClock, paintSeatPlay, privateCardFragment, rememberedDeck, seatPoint,
} from './table-art/first-person.js?v=paper-roles';

const element = id => document.getElementById(id);
const codePattern = /^[23456789A-HJ-NP-Z]{10}$/;
const updateResult = createSeatResult('localStorage', async (rating, game) => {
  try {
    accept(await request(`/${roomCode}/rate`, token, {...rating, game}));
  } catch (error) {
    schedulePoll(0);
    throw error;
  }
});

function showResult(reopen = false) {
  const board = view?.match?.board;
  updateResult(board, roomCode + '.' + view.self.number, view.game ?? 1,
    board?.winner ? view.seats.map(seat => seat.nickname) : null, view.self.number, reopen);
}
const updateIdentity = createOpeningIdentity(decorateCard, () => takeChoice({id: 'ready'}));
const seatKey = code => `br.room.v1.${code}`;
const leaveKey = code => `br.room.v1.leaving.${code}`;
const lastRoomKey = 'br.room.v1.last';
const nicknameKey = 'br.room.v1.nickname';
const createKey = 'br.room.v1.pending';
const pagesApi = document.querySelector('meta[name="rose-room-api"]')?.content;
const api = new URL('/api/rooms', pagesApi || location.origin);
const entryURL = new URL('.', import.meta.url);
const roomFromURL = pagesApi
  ? new URL(location.href).searchParams.get('room')
  : location.pathname.match(/^\/r\/([A-Z2-9]+)$/)?.[1];
let roomCode = codePattern.test(roomFromURL ?? '') ? roomFromURL : null;
let view;
let token;
let joinMode = Boolean(roomCode);
let connected = false;
let leaving = false;
let leaveGame;
let polling = false;
let clockOffset = 0;
let paintedClockOffset = 0;
let actionPending;
let actionFailure;
let submissionNumber = 0;
let readNumber = 0;
const responseTimes = new WeakMap();
let timer;
let pollDue = 0;
let paintedCue;
const cueClient = (() => {
  const id = crypto.randomUUID();
  try {
    const key = 'br.cue-screen.v1';
    const previous = sessionStorage.getItem(key);
    if (previous && performance.getEntriesByType('navigation')[0]?.type === 'reload') return previous;
    sessionStorage.setItem(key, id);
  } catch { /* An ephemeral screen expires with its heartbeat. */ }
  return id;
})();
const copiedTimers = new WeakMap();
let paintedMatch;
let selectedPlay;
let selectedSeat;
let selectionPhase;
const seatRows = new Map();
const nicknameInput = element('nickname');
let nicknameEdited = false;
let recoveringNickname = false;
const denseTableRows = {
  9: [87, 82, 58, 32, 12, 12, 32, 58, 82],
  10: [87, 83, 60, 37, 14, 11, 14, 37, 60, 83],
};
nicknameInput.value = displayName(readKey(nicknameKey) ?? '');
nicknameInput.addEventListener('input', () => { nicknameEdited = true; });
installLocalArt().then(() => { if (view) updateChoiceControls(); });
document.querySelector('.brand a').href = roomURL();
let layoutFrame;
function scheduleTableLayout() {
  cancelAnimationFrame(layoutFrame);
  layoutFrame = requestAnimationFrame(() => {
    paintChain(view?.match?.board?.linked);
    clearStarSpace(element('table-stage'));
    fitReveal();
  });
}
new ResizeObserver(scheduleTableLayout).observe(element('table-stage'));
window.addEventListener('resize', scheduleTableLayout);
element('roster').addEventListener('transitionend', event => {
  if (event.propertyName === 'top' || event.propertyName === 'left') paintChain(view?.match?.board?.linked);
});

function setMessage(id, message = '') {
  const node = element(id);
  if (node.textContent !== message) node.textContent = message;
  node.hidden = !message;
}

function readKey(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function storeSeatToken(key, value) {
  try { localStorage.setItem(key, value); } catch {
    throw new Error('浏览器需要允许本地存储，才能保留你的座位');
  }
}

function tokenFor(key) {
  const saved = readKey(key);
  if (/^[a-f0-9]{64}$/.test(saved ?? '')) return saved;
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const generated = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  storeSeatToken(key, generated);
  return generated;
}

function roomURL(code) {
  const url = new URL(entryURL);
  if (code) {
    if (pagesApi) url.searchParams.set('room', code);
    else url.pathname = `/r/${code}`;
  }
  url.hash = privateCardFragment();
  return url.href;
}

async function request(path, bearer, payload = {}) {
  const order = ++readNumber;
  if (roomCode && bearer === token && path.startsWith('/' + roomCode + '/')) {
    payload = {...payload, cueClient, cueScreen:!document.hidden, cueGame:view?.game, cuePhase:view?.match?.phase ?? 0,
      cueRead:Boolean(paintedCue && paintedCue.room === roomCode && paintedCue.cueGame === view?.game && paintedCue.cuePhase === view?.match?.phase)};
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  let response;
  let data;
  try {
    response = await fetch(api.href + path, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      // The API marks every POST response private, no-store. Let the browser reuse its CORS preflight.
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
    });
    data = await response.json().catch(error => {
      if (controller.signal.aborted) throw error;
      return null;
    });
    const serverTime = Number(response.headers.get('X-Rose-Time'));
    if (data && typeof data === 'object') responseTimes.set(data, {order, serverTime, offset:serverTime - Date.now()});
  } catch {
    throw new Error(controller.signal.aborted ? '连接超时，请再试一次' : '连接中断，请再试一次');
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok || !data) {
    const error = new Error(data?.message ?? '房间暂时连不上，请稍后再试');
    error.status = response.status;
    error.code = data?.error;
    throw error;
  }
  return data;
}

async function recoverLastNickname() {
  if (recoveringNickname || readKey(nicknameKey)) return;
  const last = readKey(lastRoomKey);
  const bearer = codePattern.test(last ?? '') && readKey(seatKey(last));
  if (!bearer) return;
  recoveringNickname = true;
  try {
    const previous = await request(`/${last}/state`, bearer);
    if (readKey(nicknameKey)) return;
    const name = displayName(previous.seats[previous.self.number - 1].nickname);
    if (!nicknameEdited && !nicknameInput.value) nicknameInput.value = name;
    localStorage.setItem(nicknameKey, name);
  } catch { /* An expired room should not block the entry form. */ }
}

function showEntry(message = '') {
  actionPending = undefined;
  updateResult();
  element('loading').hidden = true;
  element('room').hidden = true;
  element('entrance').hidden = false;
  element('game-tools').hidden = true;
  element('shell').classList.remove('night');
  for (const row of seatRows.values()) row.remove();
  seatRows.clear();
  paintMatch();
  actionFailure = undefined;
  element('shell').classList.remove('has-room');
  const manualCode = joinMode && !roomCode;
  element('room-field').hidden = !manualCode;
  element('room-code').required = manualCode;
  element('entry-heading').textContent = joinMode ? '加入房间' : '好友房';
  element('enter-button').textContent = joinMode ? '加入房间' : '创建私房';
  element('toggle-entry').textContent = joinMode ? (roomCode ? '返回首页' : '返回建房') : '输入房间码';
  const last = readKey(lastRoomKey);
  const resume = element('return-room');
  resume.hidden = joinMode || !codePattern.test(last ?? '') || !readKey(seatKey(last));
  if (!resume.hidden) resume.href = roomURL(last);
  setMessage('entry-error', message);
  recoverLastNickname();
}

function selectingCoin() {
  return view?.match?.label === '传递奉献硬币' && Boolean(view.match.prompt);
}

function syncArtInvite() {
  const hidden = Boolean(view?.match?.aborted || privateCardFragment() || !rememberedDeck());
  const button = element('copy-art-invite');
  if (button.hidden !== hidden) button.hidden = hidden;
}

window.addEventListener('storage', event => {
  if (view && (!event.key || event.key === 'rose-table.private-deck.v1')) syncArtInvite();
});

function paintRoom() {
  paintedClockOffset = clockOffset;
  const own = view.seats.find(seat => seat.number === view.self.number);
  const count = view.seats.length;
  const waiting = count < 5 ? `还差 ${5 - count} 人` : `${view.seats.filter(seat => seat.ready).length} / ${count} 人已准备`;
  element('room-label').textContent = roomCode;
  element('seat-count').textContent = `${count} / 10`;
  const running = Boolean(view.match || view.matchUnavailable);
  const aborted = Boolean(view.match?.aborted);
  document.querySelector('.room-heading h1').textContent = aborted ? '对局已中止' : '私密房间';
  element('copy-button').hidden = aborted;
  syncArtInvite();
  if (aborted) {
    element('invite-field').hidden = true;
    element('room-label').after(element('match-notice'));
  } else if (!element('match-private').contains(element('match-notice'))) {
    element('match-prompt').before(element('match-notice'));
  }
  const board = view.match?.board;
  element('show-result').hidden = !board?.winner;
  paintTransfer(element('coin-transfer'), board);
  const rematch = element('rematch-button');
  if (rematch) {
    rematch.hidden = !view.canRematch;
    rematch.disabled = actionPending || !connected;
  }
  element('shell').classList.toggle('night', Boolean(board?.night || board?.nightCue));
  element('room').classList.toggle('ritual', Boolean(board));
  element('room').classList.toggle('first-person', Boolean(board));
  element('table-stage').classList.toggle('first-person', Boolean(board));
  element('table-stage').classList.toggle('stage-table', Boolean(board));
  element('game-tools').hidden = false;
  element('local-art-open').hidden = !board || Boolean(privateCardFragment());
  if (element('leave-warning')) element('leave-warning').textContent = view.match?.aborted || board?.winner
    ? '退出后将返回首页。' : running ? '退出后，全桌对局会立即中止。'
    : '退出后将释放你的座位。如果此时已经开局，全桌对局会立即中止。';
  const unavailable = view.matchUnavailable ? '对局暂不可用' : '';
  setMessage('player-status', aborted ? '' : board ? board.winner ? view.match.label : '' : `你的座位 ${own.number} · ${unavailable || view.match?.label || waiting}`);
  element('table-center').hidden = Boolean(board);
  element('live-center').hidden = !board;
  paintAnnouncement(element('swap-announcement'), view.match, view.seats.map(seat => seat.nickname), own.number, roomCode + '/' + view.game);
  element('round-rack').hidden = !board;
  setMessage('live-round', board ? `第 ${board.round} / ${board.seats.length} 轮` : '');
  setMessage('night-indicator', nightStatus(board));
  element('night-indicator').classList.toggle('is-cue', Boolean(board?.nightCue));
  element('phase-title').textContent = unavailable || view.match?.label || '等候阶段';
  const button = element('ready-button');
  button.hidden = running;
  element('room-buttons').hidden = running;
  button.disabled = actionPending || !connected;
  button.classList.toggle('is-ready', own.ready);
  button.textContent = own.ready ? '取消准备' : '我准备好了';
  const start = element('start-button');
  start.hidden = !Object.hasOwn(view, 'canStart') || own.number !== 1 || running;
  start.disabled = !view.canStart || actionPending || !connected;
  start.textContent = view.startCount < count ? `${view.startCount} 人开局` : '开局';
  element('room').classList.toggle('has-match', Boolean(view.match));
  paintMatch();
  const connection = element('connection');
  const status = connected ? '联机中' : '正在重连';
  setMessage('game-connection', connected ? '' : status);
  if (connection.textContent !== status) connection.textContent = status;
  connection.dataset.online = String(connected);

  for (const [number, row] of seatRows) {
    if (number > count) { row.remove(); seatRows.delete(number); }
  }
  for (const seat of view.seats) {
    let row = seatRows.get(seat.number);
    if (!row) {
      row = element('seat-template').content.firstElementChild.cloneNode(true);
      row.querySelector('.seat-number').textContent = String(seat.number).padStart(2, '0');
      row.dataset.robe = String(seat.number);
      row.classList.add('seat-first');
      row.querySelector('button').addEventListener('click', () => {
        const choice = view.match?.prompt?.choices.find(item => item.id === `seat:${seat.number - 1}`);
        if (!choice) return;
        if (view.match.board) {
          selectedSeat = choice.id;
          paintRoom();
        } else takeChoice(choice);
      });
      seatRows.set(seat.number, row);
    }
    const destination = element(board && seat.number === own.number ? 'viewer-slot' : 'roster');
    if (row.parentElement !== destination) destination.append(row);
    row.dataset.self = String(seat.number === own.number);
    row.dataset.ready = String(seat.ready);
    row.dataset.online = String(seat.online);
    const isAwake = Boolean(board?.night && board.eyes.includes(seat.number));
    const isSignaling = Boolean(board?.night && board.signals?.includes(seat.number));
    const seatButton = row.querySelector('.seat-medallion');
    paintSeatChoice(row, seat.number, view.match?.prompt?.choices, selectedSeat, !connected || actionPending);
    paintSeatClock(row, view.match?.timerSeats?.includes(seat.number) ? view.match.deadline - clockOffset : null);
    const nickname = displayName(seat.nickname) || `${seat.number} 号`;
    seatButton.setAttribute('aria-label', `选择 ${seat.number} 号 · ${nickname}`);
    row.dataset.nightVisible = String(isAwake);
    const remembered = !board?.night && !board?.nightCue && board?.rememberedSeats?.includes(seat.number);
    row.dataset.remembered = String(Boolean(remembered));
    row.dataset.signaling = String(isSignaling);
    row.dataset.coin = String(seat.number === board?.coin);
    row.dataset.linked = String(board?.linked.includes(seat.number) || false);
    // Phase-free seating: changing the viewer rotates the occupied seats without reordering them.
    const offset = (seat.number - own.number + count) % count;
    const ring = Math.max(count, 5);
    const angle = offset * Math.PI * 2 / ring;
    row.dataset.number = String(seat.number);
    row.dataset.relative = String(offset);
    if (board) arrangeSeat(row, offset, count);
    else {
      row.style.left = `${50 - 39 * Math.sin(angle)}%`;
      row.style.top = `${denseTableRows[count]?.[offset] ?? 49 + 38 * Math.cos(angle)}%`;
    }
    const publicSeat = board?.seats?.[seat.number - 1];
    paintSeatName(row.querySelector('.seat-name'), nickname, publicSeat, seat.number === own.number);
    const active = seat.number === view.match?.turn;
    row.dataset.active = String(active);
    const waitingStatus = seat.ready ? '已准备' : seat.number === 1 ? '房主' : '未准备';
    const seatPlay = board?.seatPlays?.[seat.number - 1];
    const play = paintSeatPlay(row, seatPlay);
    let matchStatus = publicSeat?.forced && !board.plays[seat.number - 1] ? '必出' : '';
    if (board?.winner && publicSeat?.role) matchStatus = publicSeat.role;
    const status = !seat.online ? (board && !board.winner ? '托管中' : '暂时离线') : running ? matchStatus : waitingStatus;
    row.querySelector('.seat-status').textContent = [status, !board && offset === 0 && '我'].filter(Boolean).join(' · ');
    row.setAttribute('aria-label', [`${seat.number} 号席`, nickname, publicSeat && publicSeat.count + ' 张手牌', publicSeat?.crystal && '有水晶', offset === 0 && '我的席位', seat.number === board?.coin && '持币', active && '行动中', play, isAwake && '睁眼', isSignaling && '示意', remembered && '已认过', status].filter(Boolean).join('，'));
  }
  paintChain(board?.linked);
  clearStarSpace(element('table-stage'));
  fitReveal();
}

// Fit the public cards between the occupied seats. Each row is centered, even the last one.
function fitReveal() {
  const seats = Array.from(element('roster').querySelectorAll('.seat[data-play="played"]'));
  fitSeatCards(element('table-stage'), seats.map(row => [row, row.querySelector('.seat-token')]));
  fitPublicCards(element('table-stage'), element('revealed-tray'));
}

function paintChain(linked) {
  const layer = element('table-chain');
  const [first, second] = (linked || []).map(number => seatRows.get(number));
  const table = element('table-stage');
  const points = first && second && table.clientWidth && table.clientHeight
    ? [...seatPoint(first, table), ...seatPoint(second, table)] : [];
  if (layer.dataset.points === points.join(' ')) return;
  layer.dataset.points = points.join(' ');
  layer.replaceChildren();
  if (!points.length) return;
  // Individual oval links keep the chain legible against the grain of the table.
  const [x1, y1, x2, y2] = points;
  const dx = x2 - x1, dy = y2 - y1;
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  const steps = Math.max(2, Math.round(Math.hypot(dx, dy) / 2.6));
  for (let step = 0; step <= steps; step++) {
    const link = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
    link.setAttribute('transform', `translate(${x1 + dx * step / steps} ${y1 + dy * step / steps}) rotate(${angle})`);
    link.setAttribute('rx', '2');
    link.setAttribute('ry', step % 2 ? '.48' : '1.02');
    layer.append(link);
  }
}

function takeChoice(choice) {
  if (!view?.match?.prompt?.choices.some(item => item.id === choice.id) || actionPending || !connected) return;
  submitRoom('action', { phase: view.match.phase, choice: choice.id });
}

function cardFace(card, playChoice) {
  const item = document.createElement('li');
  item.className = 'match-card';
  item.dataset.card = card.id;
  item.dataset.tone = card.tone;
  const face = document.createElement(playChoice ? 'button' : 'div');
  face.className = 'card-face';
  decorateCard(face, card.label);
  if (playChoice) {
    face.type = 'button';
    face.dataset.playChoice = playChoice.id;
    face.addEventListener('click', () => {
      selectedPlay = selectedPlay === playChoice.id ? undefined : playChoice.id;
      updateChoiceControls();
    });
  }
  item.append(face);
  return item;
}


function paintBoard(board) {
  paintBudSlots(element('match-score'), board);
  paintCrystals(element('crystal-trail'), board);
  setMessage('my-role', board?.role);
  const activeSpell = board && !board.winner && board.coin === view?.self?.number ? board.spell : null;
  paintHeldCrystal(element('held-crystal'), board?.crystal ?? activeSpell);
  setMessage('my-crystal', board ? '魔法书' : '');
  for (const [id, names, sources] of [['revealed-tray', board?.revealed ?? [], board?.revealedBySeat], ['peek-tray', board?.peekCard ? [board.peekCard] : []]]) {
    const tray = element(id);
    const stamp = JSON.stringify([board?.round, names, sources]);
    if (tray.dataset.stamp === stamp) continue;
    tray.dataset.stamp = stamp;
    tray.hidden = !names.length;
    const cards = names.map((label, index) => {
      const card = cardFace({id: label, label, tone: 'amber'});
      if (sources?.[index]) {
        const source = document.createElement('small');
        source.textContent = `${sources[index]} 号`;
        card.append(source);
      }
      return card;
    });
    (id === 'revealed-tray' ? tray : tray.querySelector('ul')).replaceChildren(...cards);
  }
  const guide = element('spell-guide');
  if (!board) {
    guide.hidden = true;
    element('my-crystal').setAttribute('aria-expanded', 'false');
  }
  if (!guide.children.length) {
    crystalEffects.forEach((effect, index) => {
      const number = document.createElement('dt');
      number.textContent = String(index + 1);
      const text = document.createElement('dd');
      text.textContent = effect;
      guide.append(number, text);
    });
  }
  Array.from(guide.children).forEach((node, index) => node.classList.toggle('my-spell', Math.floor(index / 2) + 1 === board?.crystal));
  const record = element('match-history');
  record.hidden = !board;
  const inventory = (board?.seats || []).map((seat, index) => {
    const entry = document.createElement('li');
    entry.textContent = `${index + 1} 号 · ${seat.count} 张 · ${seat.crystal ? '有水晶' : '已用水晶'}`;
    return entry;
  });
  record.querySelector('.seat-inventory').replaceChildren(...inventory);
  record.querySelector('ol').replaceChildren(...roundHistory(board, view?.seats.map(s => s.nickname) ?? []).reverse());
}

element('my-crystal').addEventListener('click', () => {
  const guide = element('spell-guide');
  guide.hidden = !guide.hidden;
  element('my-crystal').setAttribute('aria-expanded', String(!guide.hidden));
});

function slideCard(choice, source) {
  if (actionPending || !connected) return;
  const target = seatRows.get(view.match.board?.peekTarget)?.querySelector('.seat-medallion');
  if (target && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const a = target.getBoundingClientRect(), b = source.getBoundingClientRect();
    const card = document.createElement('i');
    card.className = 'draw-flight paper-back';
    document.body.append(card);
    const position = r => `translate(${r.left + r.width / 2 - 18}px,${r.top + r.height / 2 - 24}px)`;
    const path = [position(a), position(b)];
    if (choice.id === 'return') path.reverse();
    const animation = card.animate(path.map((transform, index) => ({
      transform: transform + (index ? ' rotate(0deg)' : ' rotate(-12deg)'),
      opacity: index ? .5 : 1,
    })), { duration: 370, easing: 'ease-out' });
    animation.onfinish = animation.oncancel = () => card.remove();
  }
  takeChoice(choice);
}

function bindCardGesture(button, choice) {
  let drag;
  button.addEventListener('pointerdown', event => {
    if (event.button || !event.isPrimary) return;
    drag = { id: event.pointerId, y: event.clientY };
    button.setPointerCapture(event.pointerId);
  });
  button.addEventListener('pointermove', event => {
    if (drag?.id === event.pointerId) button.style.translate = `0 ${Math.min(52, Math.max(-52, event.clientY - drag.y))}px`;
  });
  button.addEventListener('pointercancel', () => { drag = undefined; button.style.translate = ''; });
  button.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    const distance = Math.abs(event.clientY - drag.y);
    drag = undefined;
    button.style.translate = '';
    const overButton = button.contains(document.elementFromPoint(event.clientX, event.clientY));
    if (distance >= 18 || overButton) slideCard(choice, button);
  });
  button.addEventListener('click', event => { if (event.detail === 0) slideCard(choice, button); });
}

function paintMatch() {
  const match = view?.match;
  const panel = element('match-private');
  panel.hidden = !match || Boolean(match.aborted);
  if (selectionPhase !== match?.phase || !match?.prompt) {
    selectedPlay = undefined;
    selectedSeat = undefined;
  }
  selectionPhase = match?.phase;
  const signature = JSON.stringify(match ?? null, (key, value) => ['nightReady', 'recognitionReady'].includes(key) ? undefined : value);
  if (signature !== paintedMatch) {
    paintedMatch = signature;
    const decisions = match?.prompt?.choices ?? [];
    const cards = (match?.hand ?? []).map((card, index) => cardFace(card, decisions.find(item => item.id === `play:${index}`)));
    element('match-hand').style.setProperty('--hand-count', Math.max(1, cards.length));
    element('match-hand').replaceChildren(...cards);
    paintBoard(match?.board);
    setMessage('match-notice', match?.board ? (match.board.winner ? match.board.history.at(-1) : '') : match?.notice);
    const hasSeatChoice = decisions.some(choice => choice.id.startsWith('seat:'));
    const hasPlayChoice = decisions.some(choice => choice.id.startsWith('play:'));
    const hint = match?.board && (skillPrompt(match, view.seats.map(s => s.nickname)) ||
      (match.board.recognitionTotal ? match.label : ''));
    setMessage('match-prompt', match?.board ? element('swap-announcement').hidden && match.prompt && hint : match?.prompt?.text);
    const tableChoices = openingIdentity(match) ? [] : decisions;
    const choices = tableChoices.filter(choice => !match.board || !choice.id.startsWith('seat:') && !choice.id.startsWith('play:')).map(choice => {
      const node = document.createElement('button');
      node.type = 'button';
      node.className = 'button primary';
      node.dataset.choice = choice.id;
      node.textContent = choice.id === 'pass' ? '不出牌'
        : choice.id === 'ack' && match.board?.night ? '确认已认人'
        : choice.id === 'ack' && match.label === '本轮揭牌' ? '下一轮' : choice.label;
      if (choice.id === 'draw' || choice.id === 'return') {
        node.classList.add('draw-gesture', 'paper-draw');
        bindCardGesture(node, choice);
      } else {
        node.addEventListener('click', () => takeChoice(choice));
      }
      return node;
    });
    if (hasPlayChoice) {
      const confirm = document.createElement('button');
      confirm.type = 'button';
      confirm.className = 'button primary';
      confirm.dataset.choice = 'confirm-play';
      confirm.textContent = match.label === '替换盖牌' ? '换牌' : '出牌';
      confirm.addEventListener('click', () => {
        const selected = view.match?.prompt?.choices.find(choice => choice.id === selectedPlay);
        if (selected) takeChoice(selected);
      });
      choices.push(confirm);
    }
    if (match?.board && hasSeatChoice) {
      const confirm = document.createElement('button');
      confirm.type = 'button';
      confirm.className = 'button primary';
      confirm.dataset.choice = selectingCoin() ? 'confirm-coin' : 'confirm-seat';
      confirm.textContent = selectingCoin() ? '交给' : '确认指定';
      confirm.addEventListener('click', () => {
        if (selectedSeat) takeChoice({id: selectedSeat});
      });
      choices.push(confirm);
    }
    element('match-choices').replaceChildren(...choices);
  }
  updateChoiceControls();
}

function updateChoiceControls() {
  const identity = openingIdentity(view?.match);
  const error = !connected ? '正在重连…' : actionFailure?.message;
  updateIdentity(identity, actionPending || !connected, error || '');
  for (const choice of element('match-choices').children) {
    choice.disabled = actionPending || !connected || choice.dataset.choice === 'confirm-play' && !selectedPlay ||
      ['confirm-coin', 'confirm-seat'].includes(choice.dataset.choice) && !selectedSeat;
  }
  for (const card of element('match-hand').querySelectorAll('button')) {
    card.disabled = actionPending || !connected;
    card.setAttribute('aria-pressed', String(card.dataset.playChoice === selectedPlay));
  }
}

function confirmsAction(next, attempt) {
  const receipt = next.match?.ownAction;
  return receipt && attempt?.operation === 'action' && next.room === attempt.room &&
    next.game === attempt.payload.game && next.self.number === attempt.seat &&
    receipt.phase === attempt.payload.phase && receipt.choice === attempt.payload.choice &&
    receipt.actionId === attempt.payload.actionId;
}

function paintActionFailure() {
  if (actionFailure && view) {
    const { operation, payload } = actionFailure;
    const { match, matchUnavailable } = view;
    const resolved = (matchUnavailable && operation !== 'action') || view.game !== payload.game ||
      (operation === 'start' && match) ||
      (operation === 'ready' && (match || view.self.readyRevision !== payload.revision));
    if (resolved) actionFailure = undefined;
  }
  setMessage('room-error', actionFailure?.message);
}

function accept(next) {
  if (view && (next.room !== view.room || next.game < view.game || next.revision < view.revision)) return;
  const timing = responseTimes.get(next);
  const previous = responseTimes.get(view);
  if (view && next.revision === view.revision && timing && previous &&
      (timing.serverTime && previous.serverTime && timing.serverTime !== previous.serverTime
        ? timing.serverTime < previous.serverTime : timing.order < previous.order)) return;
  if (timing?.serverTime) clockOffset = timing.offset;
  const newGame = view && next.game !== view.game;
  const release = actionPending && (newGame || confirmsAction(next, actionPending));
  const clearFailure = actionFailure && (newGame || confirmsAction(next, actionFailure));
  if (release) actionPending = undefined;
  if (clearFailure) actionFailure = undefined;
  if (newGame) {
    selectedPlay = selectedSeat = selectionPhase = paintedMatch = undefined;
    element('match-history').open = false;
    element('spell-guide').hidden = true;
    element('my-crystal').setAttribute('aria-expanded', 'false');
    if (!leaving && element('leave-dialog').open) element('leave-dialog').close();
  }
  const previousInterval = pollInterval();
  // Presence and rematch availability can change even at the same revision.
  const unchanged = !release && !clearFailure && connected && view &&
    JSON.stringify({...view, revision: next.revision}) === JSON.stringify(next);
  view = next;
  connected = true;
  const interval = pollInterval();
  // An action response can enter the handoff while a slower poll is still scheduled.
  if (!polling && interval < previousInterval && pollDue > performance.now() + interval) schedulePoll(interval);
  if (unchanged) {
    syncArtInvite();
    if (clockOffset !== paintedClockOffset) {
      paintedClockOffset = clockOffset;
      for (const number of next.match?.timerSeats ?? []) {
        const row = seatRows.get(number);
        if (row) paintSeatClock(row, next.match.deadline - clockOffset);
      }
    }
  } else paintRoom();
  if (paintedCue?.room !== next.room || paintedCue?.cueGame !== next.game || paintedCue?.cuePhase !== next.match?.phase ||
      !next.match?.board?.coinReceipt) paintedCue = undefined;
  if (next.match?.board?.coinReceipt && !paintedCue && !document.hidden) {
    const {game, room, match:{phase}} = next;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (document.hidden || view?.room !== room || view.game !== game ||
          view.match?.phase !== phase || !view.match.board.coinReceipt || paintedCue) return;
      paintedCue = {room, cueGame:game, cuePhase:phase};
      schedulePoll(0);
    }));
  }
  showResult();
  paintActionFailure();
}

function showRoom(next) {
  roomCode = next.room;
  try {
    localStorage.setItem(lastRoomKey, roomCode);
    if (!readKey(nicknameKey)) localStorage.setItem(nicknameKey, next.seats[next.self.number - 1].nickname);
  } catch {
    // Viewing a recovered seat need not fail when the browser denies a preference write.
  }
  const url = roomURL(roomCode);
  if (location.href !== url) history.replaceState(null, '', url);
  element('entry-form').reset();
  element('entrance').hidden = true;
  element('loading').hidden = true;
  element('room').hidden = false;
  element('shell').classList.add('has-room');
  accept(next);
  schedulePoll();
}

function pollInterval() {
  if (document.hidden) return 12_000;
  const match = view?.match;
  const board = match?.board;
  // Look for the transfer while the holder is choosing, as well as during its cue.
  if (match?.label === '揭牌前换牌' || match?.label === '传递奉献硬币' || board?.night || board?.nightCue || board?.coinCue || board?.crystalCue) return 350;
  return 1200;
}

function schedulePoll(milliseconds = pollInterval()) {
  clearTimeout(timer);
  pollDue = performance.now() + milliseconds;
  timer = setTimeout(poll, milliseconds);
}

async function poll() {
  if (!view || polling || leaving) return;
  polling = true;
  const initialView = view, initialSubmission = submissionNumber;
  try {
    const next = await request(`/${roomCode}/state`, token);
    if (!leaving) accept(next);
  } catch (error) {
    if (leaving || view !== initialView || submissionNumber !== initialSubmission) return;
    connected = false;
    if ([401, 404, 410].includes(error.status)) {
      clearSeat();
      history.replaceState(null, '', roomURL());
      roomCode = null;
      joinMode = false;
      view = undefined;
      showEntry(error.message);
      return;
    }
    paintRoom();
  } finally {
    polling = false;
    if (view && !leaving) schedulePoll(connected ? undefined : 2_500);
  }
}

element('toggle-entry').addEventListener('click', () => {
  if (roomCode) {
    location.assign(roomURL());
    return;
  }
  joinMode = !joinMode;
  showEntry();
  element(joinMode ? 'room-code' : 'nickname').focus();
});

element('entry-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = element('enter-button');
  if (button.disabled) return;
  button.disabled = true;
  setMessage('entry-error');
  try {
    const nickname = displayName(element('nickname').value);
    if (!nickname || [...nickname].length > 16) throw new Error('昵称需要 1–16 个字');
    const code = joinMode ? roomCode ?? element('room-code').value.replace(/[\s-]/g, '').toUpperCase() : null;
    if (joinMode && !codePattern.test(code)) throw new Error('请输入正确的 10 位房间码');
    token = tokenFor(code ? seatKey(code) : createKey);
    const next = await request(code ? `/${code}/join` : '', token, { nickname });
    if (!code) storeSeatToken(seatKey(next.room), token);
    try {
      if (!code) localStorage.removeItem(createKey);
      localStorage.setItem(nicknameKey, next.seats[next.self.number - 1].nickname);
    } catch { /* The seat credential has already been saved. */ }
    showRoom(next);
  } catch (error) {
    if (error.status === 410) {
      const code = joinMode ? roomCode ?? element('room-code').value.replace(/[\s-]/g, '').toUpperCase() : null;
      const key = code ? seatKey(code) : createKey;
      if (readKey(key) === token) localStorage.removeItem(key);
    }
    setMessage('entry-error', error.message);
  } finally {
    button.disabled = false;
  }
});

function paintPendingControls(operation) {
  if (operation !== 'action' || !view.match?.board) {
    paintRoom();
    return;
  }
  updateChoiceControls();
  const choices = view.match.prompt?.choices;
  if (choices?.some(choice => choice.id.startsWith('seat:'))) {
    for (const [number, row] of seatRows) {
      paintSeatChoice(row, number, choices, selectedSeat, actionPending || !connected);
    }
  }
  element('rematch-button').disabled = actionPending || !connected;
}

async function submitRoom(operation, payload) {
  if (leaving || actionPending || !view || !connected) return;
  payload = {...payload, game:view.game};
  if (operation === 'action') {
    const retry = actionFailure?.payload;
    const sameIntent = actionFailure?.room === roomCode && actionFailure.seat === view.self.number &&
      retry.game === payload.game && retry.phase === payload.phase && retry.choice === payload.choice;
    payload.actionId = sameIntent ? retry.actionId : crypto.randomUUID();
  }
  const attempt = {operation, payload, room:roomCode, seat:view.self.number};
  submissionNumber++;
  actionPending = attempt;
  actionFailure = undefined;
  paintActionFailure();
  paintPendingControls(operation);
  try {
    const next = await request(`/${roomCode}/${operation}`, token, payload);
    if (actionPending === attempt) accept(next);
  } catch (error) {
    if (actionPending !== attempt) return;
    actionFailure = {...attempt, message:error.message};
    paintActionFailure();
    schedulePoll(0);
  } finally {
    if (actionPending === attempt) {
      actionPending = undefined;
      if (view) paintPendingControls(operation);
    }
  }
}

function clearSeat() {
  if (readKey(seatKey(roomCode)) === token) {
    localStorage.removeItem(seatKey(roomCode));
    if (readKey(lastRoomKey) === roomCode) localStorage.removeItem(lastRoomKey);
  }
  if (pendingLeave()?.token === token) localStorage.removeItem(leaveKey(roomCode));
  if (readKey(createKey) === token) localStorage.removeItem(createKey);
}

function pendingLeave() {
  const saved = readKey(leaveKey(roomCode));
  if (!saved) return null;
  if (/^[a-f0-9]{64}$/.test(saved)) return {token:saved, game:1};
  try { return JSON.parse(saved); } catch { return null; }
}

function openLeave() {
  leaveGame = view?.game ?? 1;
  const dialog = element('leave-dialog');
  if (!dialog.open) dialog.showModal();
}

async function leaveRoom() {
  const confirm = element('leave-confirm');
  if (confirm.disabled) return;
  confirm.disabled = true;
  element('leave-cancel').disabled = true;
  leaving = true;
  clearTimeout(timer);
  setMessage('leave-error');
  try {
    if (readKey(seatKey(roomCode)) === token) storeSeatToken(leaveKey(roomCode), JSON.stringify({token, game:leaveGame}));
    try { await request(`/${roomCode}/leave`, token, {game:leaveGame}); }
    catch (error) {
      if (error.status === 404 && error.code === 'notFound') {
        // An older endpoint also returns 404 for the unknown leave route. Confirm the room itself is gone.
        try { await request(`/${roomCode}/state`, token); throw new Error('服务正在更新，请稍后重试退出'); }
        catch (stateError) { if (![401, 404, 410].includes(stateError.status)) throw stateError; }
      } else if (![401, 410].includes(error.status)) throw error;
    }
    clearSeat();
    const home = new URL(pagesApi ? '../' : '.', entryURL);
    home.hash = privateCardFragment();
    location.replace(home);
  } catch (error) {
    if (error.code === 'oldGame') {
      const saved = pendingLeave();
      if (saved?.token === token && saved.game === leaveGame) localStorage.removeItem(leaveKey(roomCode));
      location.reload();
      return;
    }
    setMessage('leave-error', error.message);
    confirm.textContent = '重试退出';
    confirm.disabled = false;
  }
}

element('leave-room')?.addEventListener('click', openLeave);
document.querySelector('.brand a').addEventListener('click', event => {
  if (view && element('leave-dialog')) { event.preventDefault(); openLeave(); }
});
element('leave-confirm')?.addEventListener('click', leaveRoom);
element('leave-dialog')?.addEventListener('cancel', event => { if (leaving) event.preventDefault(); });

element('ready-button').addEventListener('click', () => {
  if (!view || view.match || view.matchUnavailable) return;
  submitRoom('ready', { ready: !view.seats[view.self.number - 1].ready, revision: view.self.readyRevision });
});

element('show-result').addEventListener('click', () => showResult(true));
element('rematch-button')?.addEventListener('click', () => {
  if (view?.canRematch) submitRoom('rematch', {});
});

element('start-button').addEventListener('click', () => {
  if (view?.canStart) submitRoom('start', { seats: view.seats.length, startCount:view.startCount });
});

async function copyInvite(button, fragment) {
  const url = new URL(roomURL(roomCode));
  url.hash = fragment;
  const link = url.href;
  const field = element('invite-field');
  try {
    await navigator.clipboard.writeText(link);
    field.hidden = true;
    button.textContent = '链接已复制';
    clearTimeout(copiedTimers.get(button));
    copiedTimers.set(button, setTimeout(() => {
      button.textContent = button.id === 'copy-art-invite' ? '复制实体牌邀请' : '复制邀请链接';
    }, 2200));
  } catch {
    field.value = link;
    field.hidden = false;
    field.focus();
    field.select();
  }
}
element('copy-button').addEventListener('click', event => copyInvite(event.currentTarget, privateCardFragment()));
element('copy-art-invite').addEventListener('click', event => copyInvite(event.currentTarget, rememberedDeck()));

window.addEventListener('online', () => schedulePoll(0));
window.addEventListener('offline', () => {
  connected = false;
  if (view) paintRoom();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden || view?.match?.board?.coinCue) schedulePoll(0); });

const resumedLeave = roomCode && pendingLeave();
if (resumedLeave && element('leave-dialog') && (token = resumedLeave.token) && token === readKey(seatKey(roomCode))) {
  element('leave-warning').textContent = '正在完成上次确认的退出。';
  openLeave();
  leaveGame = resumedLeave.game;
  await leaveRoom();
} else if (roomCode && (token = readKey(seatKey(roomCode)))) {
  element('loading').hidden = false;
  try {
    showRoom(await request(`/${roomCode}/state`, token));
  } catch (error) {
    if ([401, 404, 410].includes(error.status)) {
      clearSeat();
      if (error.status === 410) {
        roomCode = null;
        joinMode = false;
        history.replaceState(null, '', roomURL());
      }
      showEntry(error.status === 401 ? '' : error.message);
    }
    else {
      showEntry(error.message);
      element('nickname').hidden = true;
      element('nickname').required = false;
      element('nickname').labels[0].hidden = true;
      const retry = element('enter-button');
      retry.textContent = '重新连接';
      retry.type = 'button';
      retry.addEventListener('click', () => location.reload());
    }
  }
} else showEntry();
