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

function indicate(playing, failed = false) {
  button.dataset.playing = String(playing);
  button.setAttribute('aria-pressed', String(playing));
  button.title = failed ? '音乐暂未载入，点击重试' : playing ? '暂停《微笑诅咒 PART.1》' : '播放《微笑诅咒 PART.1》';
  button.setAttribute('aria-label', button.title);
}
function play() {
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
audio.addEventListener('error', () => indicate(false, true));
indicate(false);

function firstGesture(event) {
  if (!event.isTrusted || button.contains(event.target) || !button.getClientRects().length ||
      !enabled || started || audio.error) return;
  play();
}
document.addEventListener('click', firstGesture, true);
document.addEventListener('keydown', firstGesture, true);
document.addEventListener('submit', firstGesture);
button.addEventListener('click', () => {
  enabled = Boolean(audio.error) || (audio.paused && !starting);
  try { localStorage.setItem(preference, enabled ? 'on' : 'off'); } catch { /* Keep this session's selection. */ }
  if (enabled) play();
  else { audio.pause(); indicate(false); }
});

