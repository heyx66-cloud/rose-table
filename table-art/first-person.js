const faces = ['白蔷薇', '司教', '信者', '巨刃', '双刃', '暗刃', '幽魂'];
const titles = ['WHITE ROSE', 'BISHOP', 'BELIEVER', 'GREAT SWORD', 'DOUBLE KNIFE', 'DARK KNIFE', 'GHOST'];
const crests = ['✿', '♰', '❧', '†', '⚔', '†', '◇'];
const localArt = new Map();
const crystalNames = ['必出', '逐席', '右邻', '左邻', '联结', '末位', '送幽魂', '邻席', '再入夜', '换牌', '抽牌', '必出'];

export function displayName(name) {
  return name.replaceAll('_', '').trim();
}

export function nightStatus(board) {
  if (board?.nightCue) return '天黑请闭眼';
  if (board?.nightTotal) return `准备闭眼 ${board.nightReady}/${board.nightTotal}`;
  if (board?.recognitionTotal) return `认人确认 ${board.recognitionReady}/${board.recognitionTotal}`;
  return board?.night ? '闭眼等待' : '';
}

export function paintSeatPlay(seat, play) {
  const status = seat.querySelector('.seat-decision');
  const token = seat.querySelector('.seat-token');
  const face = play?.face;
  const kind = face ? 'played' : play;
  const label = { pending: '待选', played: '已出牌', passed: '不出牌' }[kind] ?? '';
  if (status.textContent !== label) status.textContent = label;
  if (seat.dataset.play !== (kind ?? '') || token.dataset.face !== face) {
    seat.dataset.play = kind ?? '';
    token.className = 'seat-token';
    token.replaceChildren();
    token.removeAttribute('style');
    delete token.dataset.face;
    delete token.dataset.family;
    if (kind === 'played') decorateCard(token, face ?? null);
  }
  return face ? `${label}，${face}` : label;
}

export function paintCrystals(node, numbers = []) {
  const stamp = numbers.join(',');
  if (node.dataset.stamp === stamp) return;
  node.dataset.stamp = stamp;
  node.hidden = !numbers.length;
  node.replaceChildren(...numbers.map(number => {
    const item = document.createElement('li');
    item.textContent = `${number} ${crystalNames[number - 1]}`;
    return item;
  }));
}

export function paintBudSlots(node, board) {
  const stamp = board && [board.saved, board.saveGoal, board.killed, board.killGoal, board.roseSafe].join(',');
  if (node.dataset.stamp === stamp) return;
  node.hidden = !board;
  if (!board) { delete node.dataset.stamp; node.replaceChildren(); return; }
  node.dataset.stamp = stamp;
  node.replaceChildren(...[
    ['献祭', board.saved, board.saveGoal, 'ivory'],
    ['死亡', board.killed, board.killGoal, 'wine'],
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
      track.append(slot);
    }
    const counter = document.createElement('strong');
    counter.textContent = `${count}/${goal}`;
    row.append(text, track, counter);
    return row;
  }));
  if (board.roseSafe) {
    const rose = document.createElement('span');
    rose.className = 'rose-safe';
    rose.setAttribute('aria-label', '蔷薇已入圣域');
    rose.title = '蔷薇已入圣域';
    rose.textContent = '✿';
    node.append(rose);
  }
}

export function privateCardFragment() {
  return /^#cards=[A-Za-z0-9_-]{43}$/.test(location.hash) ? location.hash : '';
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
  const fragment = privateCardFragment();
  if (fragment) {
    document.getElementById('local-art-open').hidden = true;
    document.documentElement.classList.add('private-art');
    try {
      updateArt(await loadPrivateCards(fragment));
    } catch {
      const message = document.getElementById('private-art-error');
      message.hidden = false;
      message.textContent = '实体牌图未能加载，请用原私用链接重试。';
    }
    return;
  }
  const picker = document.getElementById('local-art-files');
  const dialog = document.getElementById('local-art');
  const status = document.getElementById('local-art-status');
  const reset = document.getElementById('local-art-reset');
  let db;
  let files = {};
  function save() {
    updateArt(files);
    if (!db) return;
    const transaction = db.transaction('deck', 'readwrite');
    transaction.objectStore('deck').put(files, 'cards');
    transaction.onerror = () => { status.textContent = '本次可用，浏览器未能保存。'; };
  }
  try {
    db = await openArtStore();
    const request = db.transaction('deck').objectStore('deck').get('cards');
    files = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result || {});
      request.onerror = () => reject(request.error);
    });
    updateArt(files);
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
