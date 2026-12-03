const recording = 'https://music.163.com/song/media/outer/url?id=570330421.mp3';
// The provider chooses the mobile route by UA. Enter it directly to avoid
// its initial HTTP redirect, including in WeChat on iPhone.
const mobile = /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent);
const widget = 'https://music.163.com/' + (mobile ? 'm/' : '') +
  'outchain/player?type=2&id=570330421';
const button = document.getElementById('table-music');
const dialog = document.createElement('dialog');
dialog.className = 'music-dialog';
dialog.setAttribute('aria-labelledby', 'music-heading');
dialog.innerHTML = `<div class="music-dialog-header"><h2 id="music-heading">微笑诅咒 PART.1</h2><button type="button" data-action="close" aria-label="收起控件，保留后台播放">后台播放</button></div>
  <p class="music-help"></p>
  <div class="music-widget"></div>
  <div class="music-actions"><button type="button" data-action="reload">重载控件</button><button type="button" data-action="native">切回网页播放</button><a target="_blank" rel="noopener noreferrer">在网易云打开 ↗</a><button type="button" data-action="off">关闭音乐</button></div>`;
document.body.append(dialog);
const host = dialog.querySelector('.music-widget');
const help = dialog.querySelector('.music-help');
const link = dialog.querySelector('a');
link.href = widget + '&height=66&auto=1';
const instructions = '点封面上的 ▶ 播放。控件空白时可重载或在网易云打开。';
const audio = document.createElement('audio');
audio.preload = 'none';
audio.loop = true;
audio.volume = 0.38;
audio.setAttribute('playsinline', '');
button.after(audio);

const preference = 'rose-table.music.v1';
let enabled = true;
try { enabled = localStorage.getItem(preference) !== 'off'; } catch { /* Session-only choice. */ }
let state = 'off';
let attempt = 0;
let timer;
let position = 0;
let manualFrame = false;
let firstPending = enabled;
let explicitStart = false;
function remember(value) {
  firstPending = false;
  enabled = value;
  try { localStorage.setItem(preference, value ? 'on' : 'off'); } catch { /* Session-only choice. */ }
}
function show(next) {
  state = next;
  clearTimeout(timer);
  button.dataset.musicState = next;
  button.dataset.playing = String(next === 'playing');
  button.setAttribute('aria-pressed', String(['loading', 'playing', 'external'].includes(next)));
  button.firstElementChild.textContent = '♫';
  button.title = next === 'off' ? '播放《微笑诅咒 PART.1》'
    : next === 'error' ? '重新播放《微笑诅咒 PART.1》'
    : next === 'loading' ? '正在加载音乐，点此使用网易云控件'
    : next === 'external' ? (manualFrame ? '关闭背景音乐' : '打开网易云播放控件') : '关闭背景音乐';
  button.setAttribute('aria-label', button.title);
}
function stop(next) {
  ++attempt;
  show(next);
  host.replaceChildren();
  manualFrame = false;
  audio.pause();
  if (audio.hasAttribute('src')) { audio.removeAttribute('src'); audio.load(); }
}
function failed() {
  stop('error');
  help.textContent = navigator.onLine ? '官方控件未载入，可切回网页播放或在网易云打开。' : '网络已断开，连接后可重新播放。';
}
function provider(manualPlay, reload = false) {
  if (manualPlay && !dialog.open) dialog.showModal();
  if (!reload && manualPlay && manualFrame && host.firstChild) return;
  stop('external');
  if (!navigator.onLine) { failed(); return; }
  const frame = document.createElement('iframe');
  frame.title = '网易云音乐官方播放器';
  frame.className = 'official-music-player';
  frame.allow = 'autoplay';
  frame.referrerPolicy = 'no-referrer';
  // Starting a manual session with autoplay off exposes a real play button.
  // The next tap belongs to the provider, even if cross-site autoplay is denied.
  frame.src = widget + (manualPlay ? '&height=66&auto=0' : '&height=32&auto=1');
  frame.addEventListener('error', () => { if (frame === host.firstChild) failed(); });
  manualFrame = manualPlay;
  show('external');
  help.textContent = instructions;
  host.append(frame);
}
function waiting() {
  show('loading');
  timer = setTimeout(() => { if (enabled && state === 'loading') provider(explicitStart); }, 10000);
}
function native(explicit = false) {
  explicitStart = explicit;
  stop('off');
  if (!navigator.onLine) { failed(); return; }
  const current = attempt;
  position = 0;
  waiting();
  audio.src = recording;
  // Use the original trusted gesture for *every* browser, including iPhone.
  audio.play().catch(error => {
    if (current !== attempt || !enabled) return;
    if (error.name === 'NotSupportedError' || error.name === 'NotAllowedError' || audio.error) provider(explicitStart);
    else failed();
  });
}
function progressed() {
  if (state === 'loading' && !audio.paused && !audio.error &&
      audio.readyState >= 2 && audio.currentTime > position) show('playing');
}
audio.addEventListener('playing', progressed);
audio.addEventListener('timeupdate', progressed);
audio.addEventListener('waiting', () => {
  if (state === 'playing') { position = audio.currentTime; waiting(); }
});
audio.addEventListener('pause', () => {
  if (state === 'playing' && audio.paused) show('off');
});
audio.addEventListener('error', () => {
  if (enabled && state === 'loading' && audio.error) provider(explicitStart);
  else if (state === 'playing' && audio.error) failed();
});
window.addEventListener('offline', () => { if (state !== 'off') failed(); });
document.addEventListener('securitypolicyviolation', e => {
  if (host.firstChild && e.effectiveDirective === 'frame-src' && e.blockedURI.startsWith('https://music.163.com')) failed();
});
function firstGesture(e) {
  if (e.isTrusted && firstPending && enabled && state === 'off' && button.getClientRects().length &&
      !button.contains(e.target) && !dialog.contains(e.target)) {
    firstPending = false;
    native();
  }
}
show('off');
document.addEventListener('click', firstGesture, true);
document.addEventListener('pointerup', e => { if (e.pointerType === 'touch' || e.pointerType === 'pen') firstGesture(e); }, true);
document.addEventListener('keydown', firstGesture, true);
document.addEventListener('submit', firstGesture);
button.addEventListener('click', () => {
  if (state === 'loading' || (state === 'external' && !manualFrame)) { provider(true); return; }
  remember(state === 'off' || state === 'error');
  if (enabled) native(true); else stop('off');
});
dialog.querySelector('[data-action="reload"]').addEventListener('click', () => { remember(true); provider(true, true); });
dialog.querySelector('[data-action="native"]').addEventListener('click', () => { dialog.close(); remember(true); native(true); });
dialog.querySelector('[data-action="off"]').addEventListener('click', () => { remember(false); stop('off'); dialog.close(); });
dialog.querySelector('[data-action="close"]').addEventListener('click', () => dialog.close());
dialog.addEventListener('cancel', () => { if (state === 'external') stop('off'); });
link.addEventListener('click', () => { stop('off'); dialog.close(); });
dialog.addEventListener('close', () => { if (!dialog.open && button.isConnected && button.getClientRects().length) button.focus({ preventScroll: true }); });
