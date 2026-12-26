'use strict';
const $ = id => document.getElementById(id), PARTS = 12, R = {};
const when = d => new Date(d).toLocaleDateString('en-GB', {day: 'numeric', month: 'short'}) + ', ' + new Date(d).toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit'});
function result(k, v) { R[k] = v; try { localStorage.setItem('split-test', JSON.stringify(R)); } catch (e) {} paint(); }
function paint() { $('out').textContent = Object.entries(R).map(([k, v]) => `${k}: ${v}`).join('\n') || 'Nothing yet.'; }
function say(id, text, good) { $(id).textContent = text; $(id).className = 'say' + (good === undefined ? '' : good ? ' ok' : ' bad'); }
try { Object.assign(R, JSON.parse(localStorage.getItem('split-test') || '{}')); } catch (e) {}

// 1. a big song: 12 parts held in memory at once, on one clock, slowed with the key kept, as the player does it
let ctx, mix, keeper, helper, bufs = [], playing = [], lock = null, atStart = 0;
async function ready() {
  if (ctx) return;
  ctx = new AudioContext({sampleRate: 32000});
  await ctx.audioWorklet.addModule('slow.js');
  mix = ctx.createDynamicsCompressor(); mix.threshold.value = -3; mix.ratio.value = 12;
  keeper = new AudioWorkletNode(ctx, 'key-keeper', {outputChannelCount: [2]}); keeper.port.postMessage({rate: 0.8, semis: 0, reset: true});
  mix.connect(keeper);
}
function route(viaHelper) {
  keeper.disconnect();
  if (!viaHelper) { if (helper) helper.pause(); return keeper.connect(ctx.destination); }
  const out = ctx.createMediaStreamDestination(); keeper.connect(out);
  helper = helper || new Audio(); helper.srcObject = out.stream;
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({title: 'Split Player test'});
  return helper.play();
}
function stop() { playing.forEach(s => { try { s.stop(); } catch (e) {} }); playing = []; if (helper) helper.pause(); if (lock) { lock.release().catch(() => {}); lock = null; } $('play').textContent = 'Play'; }
async function start(viaHelper) {
  stop(); await ctx.resume(); await route(viaHelper);
  const t = ctx.currentTime + 0.1; atStart = t;
  playing = bufs.map(b => { const s = ctx.createBufferSource(), v = ctx.createGain(); s.buffer = b; s.playbackRate.value = 0.8; v.gain.value = 1.2 / PARTS; s.connect(v); v.connect(mix); s.start(t); return s; });
  $('play').textContent = 'Stop';
}
$('load').onclick = async () => {
  $('load').disabled = true; const t0 = performance.now();
  result('Phone memory', (navigator.deviceMemory ? navigator.deviceMemory + ' GB or more' : 'not told'));
  try {
    await ready(); bufs = [];
    for (let i = 0; i < PARTS; i++) {
      result('Big song', `stopped while loading part ${i + 1} of ${PARTS}`);      // stays like this if the phone gives up on the page
      const r = await fetch('part.mp3'); if (!r.ok) throw new Error('part ' + r.status);
      bufs.push(await ctx.decodeAudioData(await r.arrayBuffer())); say('sBig', `Loaded ${i + 1} of ${PARTS}…`);
    }
    const mb = Math.round(bufs.reduce((n, b) => n + b.length * b.numberOfChannels * 4, 0) / 1e6), s = ((performance.now() - t0) / 1000).toFixed(1);
    result('Big song', `loaded ${PARTS} parts, ${mb} MB in memory, ${s} seconds`); say('sBig', `All ${PARTS} loaded in ${s} seconds. Tap Play.`, true);
    $('play').disabled = $('lockA').disabled = $('lockB').disabled = false; say('sLock', '');
  } catch (e) { result('Big song', `failed at part ${bufs.length + 1}: ${e.message}`); say('sBig', 'It could not load them all: ' + e.message, false); $('load').disabled = false; }
};
$('play').onclick = async () => {
  if (playing.length) { const s = Math.round(ctx.currentTime - atStart); stop(); result('Played', `${s} seconds`); return say('sBig', 'Stopped.'); }
  try { await start(false); } catch (e) { return say('sBig', 'It would not play: ' + e.message, false); }
  say('sBig', 'Playing. Does it sound smooth, with a steady tick?');
  try { lock = await navigator.wakeLock.request('screen'); result('Screen stays on', 'yes, the phone agreed'); } catch (e) { result('Screen stays on', 'no: ' + (e.message || 'not offered')); }
};

// 2. the phone locked: the sound's own clock against the phone's clock
let test = null;
async function lockTest(name, viaHelper) {
  try { await start(viaHelper); } catch (e) { return say('sLock', 'It would not play: ' + e.message, false); }
  test = {name, sound: 0, real: 0, gone: false}; result(`Locked, test ${name}`, 'started, and the page never came back from it');      // stays like this if the phone closes the page $('ask').hidden = true; say('sLock', `Test ${name} is playing. Lock the phone now, wait one minute, then unlock it.`);
}
$('lockA').onclick = () => lockTest('A', false); $('lockB').onclick = () => lockTest('B', true);
document.addEventListener('visibilitychange', () => {
  if (!test) return;
  if (document.visibilityState === 'hidden') { test.gone = true; test.sound = ctx.currentTime; test.real = Date.now(); return; }
  if (!test.gone) return;
  const real = (Date.now() - test.real) / 1000, sound = ctx.currentTime - test.sound; test.gone = false;
  test.said = `the sound's clock ran ${sound.toFixed(0)} of ${real.toFixed(0)} seconds`; result(`Locked, test ${test.name}`, test.said);
  say('sLock', `Back after ${real.toFixed(0)} seconds.`); $('ask').hidden = false;
});
document.querySelectorAll('[data-heard]').forEach(b => b.onclick = () => { result(`Locked, test ${test.name}`, `${test.said}; heard: ${b.dataset.heard}`); $('ask').hidden = true; stop(); say('sLock', test.name === 'A' ? 'Thank you. Now test B.' : 'Thank you. Both done.', true); test = null; });

// 3. keeping songs on the phone
const store = () => new Promise((yes, no) => { const q = indexedDB.open('split-test', 1); q.onupgradeneeded = () => q.result.createObjectStore('kept'); q.onsuccess = () => yes(q.result); q.onerror = () => no(q.error); });
const act = async (mode, f) => { const db = await store(); return new Promise((yes, no) => { const t = db.transaction('kept', mode), q = f(t.objectStore('kept')); t.oncomplete = () => { db.close(); yes(q.result); }; t.onerror = t.onabort = () => { db.close(); no(t.error); }; }); };
async function keptNow() {
  let d = null; try { d = await act('readonly', s => s.get('song')); } catch (e) {}
  const sure = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false, est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : {};
  $('drop').hidden = !d; const room = est.quota ? `${(est.quota / 1e9).toFixed(0)} GB allowed` : 'room not told', guard = sure ? 'the phone promised not to clear it' : 'the phone may clear it if it runs low';
  if (d) { const days = Math.floor((Date.now() - d.at) / 864e5), whole = d.data.size === 40e6; result('Kept on the phone', `saved ${when(d.at)}, ${whole ? 'still whole' : 'damaged'} after ${days} days; ${guard}; ${room}`); say('sKeep', `Saved ${when(d.at)}. Still here. ${sure ? 'The phone promised not to clear it.' : 'The phone may clear it if it runs low on space.'}`, whole); }
  else if (!R['Kept on the phone']) say('sKeep', 'Nothing is saved here now.');
  else if ( !/^deleted/.test(R['Kept on the phone'])) { result('Kept on the phone', 'GONE. Before: ' + R['Kept on the phone'].replace(/^GONE\. Before: /, '')); say('sKeep', 'It was saved before, and now it is gone.', false); }
}
$('keep').onclick = async () => {
  $('keep').disabled = true; say('sKeep', 'Saving…');
  try {
    if (navigator.storage && navigator.storage.persist) await navigator.storage.persist();
    const bit = new Uint8Array(1e6); for (let i = 0; i < 1e6; i += 65536) crypto.getRandomValues(bit.subarray(i, Math.min(1e6, i + 65536)));
    await act('readwrite', s => s.put({at: Date.now(), data: new Blob(Array(40).fill(bit))}, 'song')); await keptNow();
  } catch (e) { result('Kept on the phone', 'could not save: ' + e.message); say('sKeep', 'It could not be saved: ' + e.message, false); }
  $('keep').disabled = false;
};
$('drop').onclick = async () => { await act('readwrite', s => s.delete('song')); result('Kept on the phone', 'deleted by hand'); say('sKeep', 'Deleted.'); $('drop').hidden = true; };

// 4. no internet
async function offline() {
  if (!('serviceWorker' in navigator)) { result('No internet', 'not offered here'); return say('sOff', 'This browser cannot do it.', false); }
  try {
    await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready;
    const alone = matchMedia('(display-mode: standalone)').matches; result('Opened as', alone ? 'an installed app' : 'a page in the browser'); $('put').hidden = alone;
    if (!navigator.onLine) { result('No internet', 'the page opened with no internet'); return say('sOff', 'You have no internet, and the page opened anyway. This one passes.', true); }
    if (!R['No internet']) result('No internet', 'ready, not tried');
    say('sOff', 'Ready. Turn on airplane mode, close this page, and open it again. Then load the 12 parts and play them.');
  } catch (e) { result('No internet', 'failed: ' + e.message); say('sOff', 'It could not get ready: ' + e.message, false); }
}

// 5. a mix as a file
async function tone() {
  const sr = 32000, n = sr * 10, v = new DataView(new ArrayBuffer(44 + n * 2)), text = (at, s) => [...s].forEach((x, i) => v.setUint8(at + i, x.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const f = [220, 277.2, 329.6, 440][Math.floor(i / sr * 2) % 4], p = i / sr * 2 % 1; v.setInt16(44 + i * 2, 7000 * Math.exp(-p * 2) * Math.min(1, p * 60) * Math.sin(2 * Math.PI * f * i / sr), true); }
  return new File([v.buffer], 'Split Player test mix.wav', {type: 'audio/wav'});
}
$('save').onclick = async () => { const a = document.createElement('a'); a.href = URL.createObjectURL(await tone()); a.download = 'Split Player test mix.wav'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); result('Save a file', 'asked the phone to save it'); say('sSave', 'Look in Downloads for "Split Player test mix.wav". Play it there, lock the phone, then answer.'); $('askFile').hidden = false; };
document.querySelectorAll('[data-file]').forEach(b => b.onclick = () => { result('Saved file with the phone locked', b.dataset.file); $('askFile').hidden = true; say('sSave', 'Thank you.', true); });
$('share').onclick = async () => {
  const files = [await tone()];
  if (!navigator.canShare || !navigator.canShare({files})) { result('Share a file', 'not offered for this kind of file'); return say('sSave', 'This phone does not offer sharing for this kind of file.', false); }
  try { await navigator.share({files}); result('Share a file', 'worked'); say('sSave', 'Shared.', true); } catch (e) { result('Share a file', e.name === 'AbortError' ? 'opened, then closed' : 'failed: ' + e.message); say('sSave', e.name === 'AbortError' ? 'Sharing opened, and you closed it.' : 'It failed: ' + e.message, e.name === 'AbortError' ? undefined : false); }
};

// 6. Google Drive. The pass lives in this page's memory only and is never saved or shown.
const FROM_LAPTOP = 'split-player-laptop-test.txt', FROM_APP = 'split-player-app-test.txt', SCOPE = 'https://www.googleapis.com/auth/drive.file';
let pass = '', client = null, told = null;
const google = () => window.google && window.google.accounts ? Promise.resolve() : new Promise((yes, no) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = yes; s.onerror = () => no(new Error('Google did not load')); document.head.append(s); });
async function api(path, how = {}) { const r = await fetch('https://www.googleapis.com/' + path, {...how, headers: {...how.headers, Authorization: 'Bearer ' + pass}}); if (!r.ok) { let why = ''; try { why = (await r.json()).error.message; } catch (e) {} throw new Error(`Google Drive said ${r.status} ${why}`.slice(0, 220)); } return r; }
const find = async name => (await (await api('drive/v3/files?fields=files(id,name)&q=' + encodeURIComponent(`name='${name}' and trashed=false`))).json()).files;
async function look() {
  say('sDrive', 'Looking…'); const mine = await find(FROM_LAPTOP); let read = false;
  if (mine.length) read = (await (await api(`drive/v3/files/${mine[0].id}?alt=media`)).text()).includes('from the laptop');
  if (!(await find(FROM_APP)).length) {
    const b = 'split' + Date.now(), body = `--${b}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify({name: FROM_APP})}\r\n--${b}\r\nContent-Type: text/plain\r\n\r\nfrom the app\r\n--${b}--`;
    await api('upload/drive/v3/files?uploadType=multipart', {method: 'POST', headers: {'Content-Type': 'multipart/related; boundary=' + b}, body});
  }
  result('Drive', `the app ${mine.length ? (read ? 'SEES and can read' : 'sees but cannot read') : 'does NOT see'} the laptop's file; the app's own file is there`);
  say('sDrive', mine.length && read ? 'The app can see the laptop\'s file. This one passes.' : 'The app cannot see the laptop\'s file. That is an answer too; send me the results.', !!(mine.length && read));
}
async function connect() {
  const t0 = Date.now(), key = 'Drive sign-in, ' + when(t0);
  try {
    client = client || window.google.accounts.oauth2.initTokenClient({client_id: window.CLIENT_ID, scope: SCOPE, prompt: '', callback: r => told.yes(r), error_callback: e => told.no(new Error(e.type || 'the sign-in window closed'))});
    const r = await new Promise((yes, no) => { told = {yes, no}; client.requestAccessToken(); });
    if (r.error) throw new Error(r.error);
    pass = r.access_token; result(key, `took ${((Date.now() - t0) / 1000).toFixed(0)} seconds, good for ${Math.round(r.expires_in / 60)} minutes`);
    await look(); $('again').hidden = false;
  } catch (e) { result(key, 'failed: ' + e.message); say('sDrive', 'It did not work: ' + e.message, false); }
}
$('drive').onclick = connect;
$('again').onclick = connect;
function driveReady() {
  if (!window.CLIENT_ID) return say('sDrive', 'Not set up yet. The other tests do not need it.');
  google().then(() => { $('drive').disabled = false; }).catch(e => say('sDrive', e.message + '. This one needs the internet.', false));
}

$('copy').onclick = async () => { const t = $('out').textContent; try { await navigator.clipboard.writeText(t); say('sCopy', 'Copied. Paste it to me in Claude.', true); } catch (e) { getSelection().selectAllChildren($('out')); say('sCopy', 'Press and hold the results to copy them.'); } };
paint(); keptNow().catch(() => {}); offline(); driveReady();
