const faces = ['白蔷薇', '司教', '信者', '巨刃', '双刃', '暗刃', '幽魂'];
const titles = ['WHITE ROSE', 'BISHOP', 'BELIEVER', 'GREAT SWORD', 'DOUBLE KNIFE', 'DARK KNIFE', 'GHOST'];
const crests = ['✿', '♰', '❧', '†', '⚔', '†', '◇'];
const localArt = new Map();

export function arrangeSeat(node, offset, count) {
  const angle = offset * 2 * Math.PI / count;
  const x = 50 - 38 * Math.sin(angle);
  const y = 48 + 40 * Math.cos(angle);
  const distance = Math.hypot(50 - x, 48 - y) || 1;
  node.style.left = `${x}%`;
  node.style.top = `${y}%`;
  node.style.setProperty('--counter-x', `${(50 - x) * 40 / distance}px`);
  node.style.setProperty('--counter-y', `${(48 - y) * 49 / distance}px`);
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
