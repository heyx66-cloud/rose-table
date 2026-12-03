// NetEase's desktop embed redirects iPhone requests through HTTP. Both links
// below are the provider's own entries and resolve the track afresh per session.
const song = 'https://music.163.com/song/media/outer/url?id=570330421.mp3';
const mobileApple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// iPadOS in desktop mode presents a Mac UA to the provider as well.
const mobileRoute = /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent);
const widget = 'https://music.163.com/' + (mobileRoute ? 'm/' : '') +
  'outchain/player?type=2&id=570330421&auto=1&height=66';
const button = document.getElementById('table-music');
const retry = document.createElement('button');
retry.type = 'button';
retry.className = 'music-retry';
retry.textContent = '↻';
retry.title = '重新请求背景音乐';
retry.setAttribute('aria-label', retry.title);
retry.hidden = true;
button.before(retry);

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
let generation = 0;
let timer;
let lastTime = 0;
let provider;
let preferProvider = mobileApple;

function display(next) {
  state = next;
  clearTimeout(timer);
  const active = ['loading','playing','external'].includes(next);
  // The cross-origin player does not publish media events to this page.
  button.dataset.playing = String(next === 'playing');
  button.firstElementChild.textContent = next === 'error' ? '↻' : '♫';
  button.dataset.musicState = next;
  button.setAttribute('aria-pressed', String(active));
  button.title = next === 'error' ? '音乐载入失败，点击重试'
    : next === 'external' ? '已请求网易云播放，点击关闭背景音乐'
    : active ? '关闭背景音乐' : '播放《微笑诅咒 PART.1》';
  button.setAttribute('aria-label', button.title);
  retry.hidden = next !== 'external' && next !== 'error';
  retry.textContent = next === 'error' ? '×' : '↻';
  retry.title = next === 'error' ? '关闭背景音乐并记住选择' : '重新请求背景音乐';
  retry.setAttribute('aria-label', retry.title);
}
function stop(next) {
  generation++;
  display(next);
  provider?.remove();
  provider = undefined;
  audio.pause();
  if (audio.hasAttribute('src')) {
    audio.removeAttribute('src');
    audio.load();
  }
}
function external() {
  preferProvider = true;
  stop('external');
  if (!navigator.onLine) { stop('error'); return; }
  const frame = document.createElement('iframe');
  frame.className = 'official-music-player';
  frame.title = '网易云音乐 · 微笑诅咒 PART.1';
  frame.allow = 'autoplay';
  frame.referrerPolicy = 'no-referrer';
  frame.src = widget;
  const panel = document.createElement('div');
  panel.className = 'music-provider';
  frame.hidden = true;
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  const link = document.createElement('a');
  link.href = widget;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = '网易云音乐 · 微笑诅咒 PART.1 ↗';
  link.setAttribute('aria-label', '在网易云音乐打开《微笑诅咒 PART.1》播放控件');
  link.addEventListener('click', () => stop('off'));
  panel.append(link, frame);
  provider = panel;
  frame.addEventListener('error', () => { if (provider === panel) stop('error'); });
  // Loading the embed is not proof of playback. Its own controls are
  // available at the official link, including when embedding is blocked.
  const root = button.closest('.desk, main');
  root.append(panel);
}
function waiting() {
  display('loading');
  timer = setTimeout(() => {
    if (enabled && state === 'loading') external();
  }, 10000);
}
function start() {
  if (preferProvider) { external(); return; }
  stop('off');
  const current = generation;
  waiting();
  audio.src = song;
  // Keep play() within the trusted gesture, even when starting a fresh attempt.
  audio.play().catch(error => {
    if (generation !== current || !enabled) return;
    if (error.name === 'NotSupportedError' || audio.error) external();
    else stop('error');
  });
}
function progress() {
  if (state !== 'loading' || audio.paused || audio.error || audio.readyState < 2 || audio.currentTime <= lastTime) return;
  display('playing');
}
audio.addEventListener('playing', progress);
audio.addEventListener('timeupdate', progress);
audio.addEventListener('waiting', () => {
  if (state === 'playing') { lastTime = audio.currentTime; waiting(); }
});
audio.addEventListener('pause', () => {
  if (state === 'playing' && audio.paused) display('off');
});
audio.addEventListener('error', () => {
  if (enabled && state === 'loading' && audio.error) external();
  else if (state === 'playing' && audio.error) stop('error');
});
window.addEventListener('offline', () => {
  if (state !== 'off') stop('error');
});
document.addEventListener('securitypolicyviolation', event => {
  if (provider && event.effectiveDirective === 'frame-src' && event.blockedURI.startsWith('https://music.163.com')) stop('error');
});
function firstGesture(event) {
  if (!event.isTrusted || !enabled || state !== 'off' || button.contains(event.target) ||
      retry.contains(event.target) || !button.getClientRects().length) return;
  lastTime = 0;
  start();
}
display('off');
document.addEventListener('click', firstGesture, true);
document.addEventListener('pointerup', event => {
  if (event.pointerType === 'touch' || event.pointerType === 'pen') firstGesture(event);
}, true);
document.addEventListener('keydown', firstGesture, true);
document.addEventListener('submit', firstGesture);
button.addEventListener('click', () => {
  enabled = state === 'off' || state === 'error';
  try { localStorage.setItem(preference, enabled ? 'on' : 'off'); } catch { /* Session-only choice. */ }
  if (enabled) { lastTime = 0; start(); }
  else stop('off');
});
retry.addEventListener('click', () => {
  if (state === 'error') {
    enabled = false;
    try { localStorage.setItem(preference, 'off'); } catch { /* Session-only choice. */ }
    stop('off');
  } else if (enabled && state === 'external') external();
});

