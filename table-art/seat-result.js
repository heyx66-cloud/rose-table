import { swapNomination } from './first-person.js?v=crystal910&ink=1';

const factions = new Map([
  ['白蔷薇', '白蔷薇'], ['司教', '白蔷薇'], ['信者', '白蔷薇'],
  ['双刃', '血刃'], ['暗刃', '血刃'], ['巨刃', '血刃'],
]);

// The rule projection exposes one authenticated role and removes a seat's ready
// choice as soon as the shared preparation barrier records its reply.
export function openingIdentity(match) {
  const board = match?.board;
  return !match?.aborted && board?.nightTotal && board.round === 1 && board.spell == null &&
    match.prompt?.choices.some(choice => choice.id === 'ready') && factions.has(board.role)
    ? board.role : null;
}

export function createOpeningIdentity(decorateCard, confirm) {
  let dialog;
  let blocked, feedback;
  function paintAvailability() {
    if (!dialog) return;
    const image = dialog.querySelector('.paper-local');
    const privateArt = document.documentElement.classList.contains('private-art');
    const error = document.getElementById('private-art-error');
    const failed = privateArt && ((!error.hidden && error.textContent) ||
      (image?.complete && !image.naturalWidth && '实体牌图未能加载，请刷新重试。'));
    const loading = privateArt && !failed && !image?.naturalWidth;
    const text = feedback || failed || (loading ? '正在加载实体牌…' : '');
    const status = dialog.querySelector('.identity-message');
    if (status.textContent !== text) status.textContent = text;
    status.hidden = !text;
    dialog.querySelector('button').disabled = blocked || loading;
  }
  return function update(role, disabled = false, message = '') {
    blocked = disabled;
    feedback = message;
    if (!role) {
      if (dialog) {
        dialog.close();
        dialog.remove();
        dialog = undefined;
      }
      return;
    }
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'seat-result opening-identity';
      dialog.setAttribute('aria-labelledby', 'identity-title');
      dialog.setAttribute('aria-describedby', 'identity-team');
      dialog.innerHTML = `<section class="result-panel">
        <h2 id="identity-title">你的身份是【<strong></strong>】</h2>
        <p id="identity-team">你属于【<strong></strong>】阵营</p>
        <div class="identity-frame" aria-hidden="true"></div>
        <p class="identity-message" role="status" hidden></p>
        <button type="button" data-choice="ready" autofocus>我记住了</button>
      </section>`;
      dialog.addEventListener('cancel', event => event.preventDefault());
      dialog.querySelector('button').addEventListener('click', confirm);
      dialog.addEventListener('load', paintAvailability, true);
      dialog.addEventListener('error', paintAvailability, true);
      document.body.append(dialog);
    }
    if (dialog.dataset.role !== role) {
      dialog.dataset.role = role;
      dialog.dataset.team = factions.get(role);
      dialog.querySelector('h2 strong').textContent = role;
      dialog.querySelector('#identity-team strong').textContent = factions.get(role);
      const card = document.createElement('div');
      decorateCard(card, role);
      dialog.querySelector('.identity-frame').replaceChildren(card);
    }
    paintAvailability();
    if (!dialog.open) dialog.showModal();
  };
}

function scatter(field, won) {
  const colors = ['#fff1b4', '#d6a651', '#e3b68b', '#b86862', '#c0b99c'];
  for (let i = 0; i < (won ? 40 : 18); i++) {
    const trail = document.createElement('i');
    const bit = document.createElement('b');
    const right = i % 2 === 1;
    const depth = Math.random();
    trail.style.left = won ? (right ? '100%' : '0') : Math.random() * 100 + '%';
    trail.style.top = won ? (48 + depth * 19) + '%' : '-5%';
    trail.style.setProperty('--travel', (won ? (right ? -1 : 1) * (18 + 55 * depth) : (depth - 0.5) * 34) + 'vw');
    trail.style.setProperty('--lift', (-12 - Math.random() * 25) + 'vh');
    trail.style.setProperty('--delay', (Math.random() * (won ? .32 : 1.1)) + 's');
    trail.style.setProperty('--duration', ((won ? 1.65 : 3.1) + depth) + 's');
    bit.style.setProperty('--spin', ((right ? -1 : 1) * (160 + depth * 560)) + 'deg');
    if (won) bit.style.backgroundColor = colors[i % colors.length];
    trail.append(bit);
    field.append(trail);
  }
}

function makeDialog() {
  const dialog = document.createElement('dialog');
  dialog.className = 'seat-result';
  dialog.setAttribute('aria-labelledby', 'seat-result-title');
  dialog.setAttribute('aria-describedby', 'seat-result-team');
  dialog.innerHTML = `<div class="result-field" aria-hidden="true"></div>
    <div class="result-panel">
      <header class="result-scene">
        <img class="result-art" width="900" height="600" alt="">
        <div class="result-heading">
          <h2 id="seat-result-title" lang="en"></h2>
          <p id="seat-result-team"></p>
        </div>
      </header>
      <p class="result-nomination" hidden></p>
      <ol class="result-roster" aria-label="本局席位评价"></ol>
      <div class="rating-error" role="status"></div>
      <form method="dialog"><button autofocus>返回牌桌</button></form>
    </div>`;
  document.body.append(dialog);
  return dialog;
}

// One record per room and seat, overwritten by each subsequent game.
export function createSeatResult(storageName, rate) {
  let dialog;
  let lastScope;
  let lastGame;
  let context;
  let rows;

  function makeRows() {
    const list = dialog.querySelector('.result-roster');
    list.replaceChildren();
    dialog.querySelector('.rating-error').textContent = '';
    rows = context.board.seats.map((seat, i) => {
      const number = i + 1;
      const row = document.createElement('li');
      const name = context.names[i];
      row.innerHTML = '<span class="result-seat"></span><span class="result-person"><strong></strong><small></small></span>';
      row.querySelector('.result-seat').textContent = String(number).padStart(2, '0');
      row.querySelector('strong').textContent = name;
      row.querySelector('small').textContent = seat.role;
      for (const [choice, icon] of [['rose', '🌹'], ['poop', '💩']]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.rating = choice;
        button.innerHTML = '<span aria-hidden="true">' + icon + '</span><b>0</b>';
        button.addEventListener('click', async () => {
          const {board, scope, game} = context;
          const own = board.ratings?.[i];
          if (!own || context.self === number || row.dataset.pending) return;
          row.dataset.pending = 'true';
          paintRows();
          const error = dialog.querySelector('.rating-error');
          error.textContent = '';
          try {
            await rate({target:number, choice:own.mine === choice ? null : choice, version:own.version}, game);
          } catch (failure) {
            if (context?.scope === scope && context.game === game) error.textContent = failure.message || '评价未保存，请重试';
          } finally {
            delete row.dataset.pending;
            if (context?.scope === scope && context.game === game) paintRows();
          }
        });
        row.append(button);
      }
      list.append(row);
      return row;
    });
    list.scrollTop = 0;
  }

  function paintRows() {
    rows.forEach((row, i) => {
      const rating = context.board.ratings?.[i];
      for (const button of row.querySelectorAll('button')) {
        const choice = button.dataset.rating;
        const count = String(rating?.[choice] ?? 0);
        const number = button.lastElementChild;
        if (number.textContent !== count) number.textContent = count;
        button.disabled = context.self === i + 1 || !rating;
        button.setAttribute('aria-disabled', String(button.disabled || Boolean(row.dataset.pending)));
        button.setAttribute('aria-pressed', String(rating?.mine === choice));
        button.setAttribute('aria-label', (i + 1) + '号 ' + context.names[i] + (choice === 'rose' ? ' 玫瑰 ' : ' 便便 ') + count);
      }
    });
  }

  return function update(board, scope, game, names, self, reopen = false) {
    const team = factions.get(board?.role);
    const winner = board?.winner;
    if (!team || !['血刃', '白蔷薇'].includes(winner) || !scope || !game) {
      if (dialog?.open) dialog.close();
      context = undefined;
      return;
    }
    context = {board, scope, game, names, self};
    if (scope === lastScope && game === lastGame && !reopen) {
      if (dialog?.open) paintRows();
      return;
    }
    if (dialog?.open) dialog.close();
    // A background tab must not claim the shared receipt before the visible seat sees it.
    if (document.hidden) return;
    lastScope = scope;
    lastGame = game;
    const key = 'rose-table.result.v1.' + scope;
    try { if (!reopen && window[storageName].getItem(key) === String(game)) return; } catch { /* In-memory fallback. */ }

    const won = team === winner;
    dialog ??= makeDialog();
    dialog.dataset.team = team;
    dialog.dataset.outcome = won ? 'win' : 'lose';
    const art = dialog.querySelector('.result-art');
    art.src = new URL(winner === '白蔷薇' ? 'white-rose-offering.webp' : 'blood-blade-interruption.webp', import.meta.url).href;
    art.alt = winner === '白蔷薇' ? '白蔷薇献入圣杯' : '血刃截断白蔷薇的献祭';
    dialog.querySelector('h2').textContent = won ? 'YOU WIN' : 'YOU LOSE';
    dialog.querySelector('p').textContent = team + '方' + (won ? '胜利' : '失败');
    const nomination = dialog.querySelector('.result-nomination');
    nomination.textContent = swapNomination(board, self);
    nomination.hidden = !nomination.textContent;
    makeRows();
    paintRows();
    const field = dialog.querySelector('.result-field');
    field.replaceChildren();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) scatter(field, won);
    dialog.showModal();
    try { window[storageName].setItem(key, String(game)); } catch { /* In-memory fallback. */ }
  };
}
