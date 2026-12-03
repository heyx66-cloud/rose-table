const factions = new Map([
  ['白蔷薇', '白蔷薇'], ['司教', '白蔷薇'], ['信者', '白蔷薇'],
  ['双刃', '血刃'], ['暗刃', '血刃'], ['巨刃', '血刃'],
]);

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
      <div class="result-emblem" aria-hidden="true"><i></i></div>
      <h2 id="seat-result-title" lang="en"></h2>
      <p id="seat-result-team"></p>
      <form method="dialog"><button autofocus>返回牌桌</button></form>
    </div>`;
  document.body.append(dialog);
  return dialog;
}

// One record per room and seat, overwritten by each subsequent game.
export function createSeatResult(storageName) {
  let dialog;
  let lastScope;
  let lastGame;

  return function update(board, scope, game) {
    const team = factions.get(board?.role);
    const winner = board?.winner;
    if (!team || !['血刃', '白蔷薇'].includes(winner) || !scope || !game) {
      if (dialog?.open) dialog.close();
      return;
    }
    if (scope === lastScope && game === lastGame) return;
    if (dialog?.open) dialog.close();
    // A background tab must not claim the shared receipt before the visible seat sees it.
    if (document.hidden) return;
    lastScope = scope;
    lastGame = game;
    const key = 'rose-table.result.v1.' + scope;
    try { if (window[storageName].getItem(key) === String(game)) return; } catch { /* In-memory fallback. */ }

    const won = team === winner;
    dialog ??= makeDialog();
    dialog.dataset.outcome = won ? 'win' : 'lose';
    dialog.querySelector('h2').textContent = won ? 'YOU WIN' : 'YOU LOSE';
    dialog.querySelector('p').textContent = team + '方' + (won ? '胜利' : '失败');
    const field = dialog.querySelector('.result-field');
    field.replaceChildren();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) scatter(field, won);
    dialog.showModal();
    try { window[storageName].setItem(key, String(game)); } catch { /* In-memory fallback. */ }
  };
}
