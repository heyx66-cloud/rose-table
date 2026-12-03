// Official Orange Music track from the publisher's 《致郁（下）》 album.
const song = 'https://music.163.com/song/media/outer/url?id=570330421.mp3';
const button = document.getElementById('table-music');
const audio = document.createElement('audio');
audio.preload = 'none';
audio.loop = true;
audio.volume = 0.38;
audio.setAttribute('playsinline', '');
button.after(audio);
const preference = 'rose-table.music.v1';
let enabled = true;
try { enabled = localStorage.getItem(preference) !== 'off'; } catch { /* Optional preference. */ }
let starting = false;
let started = false;
let externalPlayer;
let useExternalPlayer = false;

function openExternalPlayer() {
  if (!enabled || externalPlayer) return;
  useExternalPlayer = true;
  const frame = document.createElement('iframe');
  frame.className = 'official-music-player';
  frame.title = '网易云音乐 · 微笑诅咒 PART.1';
  frame.allow = 'autoplay';
  frame.referrerPolicy = 'no-referrer';
  frame.src = 'https://music.163.com/outchain/player?type=2&id=570330421&auto=1&height=66';
  externalPlayer = frame;
  button.closest('header').after(frame);
  button.dataset.playing = 'external';
  button.removeAttribute('aria-pressed');
  button.setAttribute('aria-expanded', 'true');
  button.title = '关闭网易云播放器';
  button.setAttribute('aria-label', button.title);
}

function indicate(playing, failed = false) {
  if (externalPlayer) return;
  button.dataset.playing = String(playing);
  button.setAttribute('aria-pressed', String(playing));
  button.title = failed ? '音乐暂未载入，点击重试' : playing ? '暂停《微笑诅咒 PART.1》' : '播放《微笑诅咒 PART.1》';
  button.setAttribute('aria-label', button.title);
}
function play() {
  if (useExternalPlayer) { openExternalPlayer(); return; }
  if (starting || (!audio.paused && !audio.error)) return;
  starting = true;
  if (!audio.src || audio.error) {
    audio.src = song;
    audio.load();
  }
  audio.play().catch(error => {
    if (error.name !== 'AbortError') indicate(false, error.name !== 'NotAllowedError');
  }).finally(() => { starting = false; });
}
audio.addEventListener('playing', () => { started = true; indicate(true); });
for (const name of ['waiting','pause','ended']) audio.addEventListener(name, () => indicate(false));
audio.addEventListener('error', () => {
  indicate(false, true);
  // WebKit can reject the provider's plain-HTTP media redirect. Its official
  // single-track player selects an HTTPS stream and supplies its own controls.
  if (audio.error?.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED) openExternalPlayer();
});
indicate(false);

function firstGesture(event) {
  if (!event.isTrusted || externalPlayer || button.contains(event.target) || !button.getClientRects().length ||
      !enabled || started || audio.error) return;
  play();
}
document.addEventListener('click', firstGesture, true);
document.addEventListener('keydown', firstGesture, true);
document.addEventListener('submit', firstGesture);
button.addEventListener('click', () => {
  enabled = !externalPlayer && (Boolean(audio.error) || (audio.paused && !starting));
  try { localStorage.setItem(preference, enabled ? 'on' : 'off'); } catch { /* Keep this session's selection. */ }
  if (enabled) play();
  else {
    externalPlayer?.remove();
    externalPlayer = undefined;
    button.removeAttribute('aria-expanded');
    audio.pause();
    indicate(false);
  }
});

