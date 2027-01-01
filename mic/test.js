// The microphone test page: does the song stay where it was, and as it was, when the microphone opens: first with the phone's own, then with the one the phone picks. He answers while it plays.
'use strict';
const $ = id => document.getElementById(id), HZ = 32000, BPM = 100, lines = {}, order = ['device'], why = e => [e.name, e.message].filter(Boolean).join(': ') || String(e);
const note = (k, v) => { lines[k] = v; if (!order.includes(k)) order.push(k); $('out').textContent = order.filter(x => lines[x]).map(x => `${x}: ${lines[x]}`).join('\n'); };
const wait = s => new Promise(r => setTimeout(r, s * 1000)), ms = s => Math.round(s * 1000);
note('device', navigator.userAgent + (matchMedia('(display-mode: standalone)').matches ? ', installed' : ''));
let ctx = null, beat = null, out = null, runs = 0, answer = null;
const devices = async () => (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind !== 'videoinput');
const named = list => list.map(d => `${d.kind === 'audiooutput' ? 'out' : 'in'} ${d.label || '(no name)'}`).join(' | ');

// a made-up beat: every hit its own noise, so no two moments sound alike and the lining up cannot be a beat off
function music(secs) {
  const b = ctx.createBuffer(1, secs * ctx.sampleRate, ctx.sampleRate), y = b.getChannelData(0), r = ctx.sampleRate, gap = 60 / BPM; let s = 7;
  const chords = [[220, 277, 330], [185, 220, 277], [147, 185, 220], [165, 208, 247]];
  for (let i = 0; i < y.length; i++) {
    const t = i / r, k = Math.floor(t / gap), in1 = t - k * gap, in2 = t % (gap / 2); s = (s * 1664525 + 1013904223) >>> 0;
    let v = (s / 2147483648 - 1) * 0.16 * Math.exp(-in2 / 0.05); for (const f of chords[(k >> 2) % 4]) v += 0.035 * Math.sin(2 * Math.PI * f * t);
    v += (k % 4 ? 0.3 : 0.45) * Math.sin(2 * Math.PI * (k % 4 ? 1175 : 1760) * in1) * Math.exp(-in1 / 0.01) * Math.min(1, in1 / 0.0008);
    y[i] = v;
  }
  return b;
}
async function ready() {
  if (!ctx) { ctx = new AudioContext({sampleRate: HZ}); await ctx.audioWorklet.addModule('recorder.js'); out = ctx.createGain(); out.gain.value = 0.8; out.connect(ctx.destination); beat = music(60); note('sound engine', `${ctx.sampleRate} Hz`); }
  if (ctx.state !== 'running') await ctx.resume();
}
const now = (t, rec) => { $('now').textContent = t; $('now').classList.toggle('rec', !!rec); };
const size = y => Math.sqrt(y.reduce((s, v) => s + v * v, 0) / (y.length || 1));
// how loud it is above 9 kHz beside all of it, decibels: telephone quality has next to nothing there
async function high(y) {
  const o = new OfflineAudioContext(1, y.length, ctx.sampleRate), b = o.createBuffer(1, y.length, ctx.sampleRate), s = o.createBufferSource(); b.copyToChannel(y, 0); s.buffer = b;
  let n = s; for (let i = 0; i < 3; i++) { const f = o.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 9000; n.connect(f); n = f; } n.connect(o.destination); s.start();
  const all = size(y); return all ? 20 * Math.log10(Math.max(1e-9, size((await o.startRendering()).getChannelData(0))) / all) : 0;
}

// a question, answered by a tap while the beat plays
const heard = () => new Promise(r => { $('ask').hidden = false; $('ask').scrollIntoView({block: 'nearest'}); answer = a => { answer = null; $('ask').hidden = true; r(a); }; });
// the microphone on until he has answered, with nobody singing: what it is, what it hears of the song in the first eight seconds, and how late
async function pass(id, opened) {
  let st = null; const asked = performance.now();
  try {
    st = await navigator.mediaDevices.getUserMedia(Mic.ask(id));
    const track = st.getAudioTracks()[0], open = Math.round(performance.now() - asked), pieces = []; let muted = 0, cut = 0, dry = 0, over; track.addEventListener('mute', () => muted++); track.addEventListener('ended', () => cut++);
    const ears = new AudioWorkletNode(ctx, 'two-ears', {numberOfInputs: 2, numberOfOutputs: 1}), ended = new Promise(r => { over = r; }), hush = ctx.createGain(), mic = ctx.createMediaStreamSource(st);
    ears.port.onmessage = e => { if (e.data.done) over(); else { pieces.push(e.data); dry += e.data.dry; } };
    hush.gain.value = 0; mic.connect(ears, 0, 0); out.connect(ears, 0, 1); ears.connect(hush); hush.connect(ctx.destination);      // joined to the end, silently, so that it runs
    opened(); const said = (await wait(3), heard()); await wait(5); const there = named(await devices()), lags = [ctx.outputLatency || 0, ctx.baseLatency || 0], s = track.getSettings();
    ears.port.postMessage(0); await Promise.race([ended, wait(1)]); out.disconnect(ears); mic.disconnect(); ears.disconnect(); hush.disconnect(); const hears = await said; st.getTracks().forEach(x => x.stop()); st = null;
    return {hears, j: Take.joined(pieces), label: track.label, s, open, muted, cut, dry, there, lags};
  } finally { if (st) st.getTracks().forEach(x => x.stop()); }
}
async function told(p) {
  const r = ctx.sampleRate, y = p.j.mic.slice(Math.round(1.5 * r)), song = p.j.song.slice(Math.round(1.5 * r)), l = Take.late(song, y, r), sure = l.sure >= Take.ENOUGH;      // the first moments are left out: the sound may be moving
  const cut = sure ? Take.ghost(song, Take.moved(y, l.late, r).subarray(0, y.length - Math.round(0.9 * r)), r) : 0;
  return `mic "${p.label}", ${p.s.sampleRate} Hz, cleaning ${[p.s.echoCancellation, p.s.noiseSuppression, p.s.autoGainControl].join('/')}, above 9 kHz ${(await high(y)).toFixed(0)} dB; ${sure ? `overheard, ${ms(l.late)} ms late` : 'not overheard'} (sure ${l.sure.toFixed(1)}), loudness ${size(y).toFixed(4)}, could be cut by ${cut.toFixed(1)} dB; browser says ${ms(p.lags[0])} + ${ms(p.lags[1])} ms; opened in ${p.open} ms; ${p.j.holes} holes, ${p.j.lost} lost, ${p.dry} dry, muted ${p.muted}, cut off ${p.cut}; ${p.there}`;
}

async function run() {
  $('start').disabled = $('copy').disabled = true; $('sCopy').textContent = ''; const name = `#${++runs}`; let src = null;
  try {
    await ready(); let first = '';
    if (!(await devices()).some(d => d.kind === 'audioinput' && d.label)) { (await navigator.mediaDevices.getUserMedia(Mic.ask(null))).getTracks().forEach(t => t.stop()); first = ', just after Chrome asked'; now('Thank you. The beat starts in a few seconds…'); await wait(8); }      // the names show only once it is allowed; then time for the speaker to settle
    const list = await devices(), own = Mic.own(list), two = [...(own ? [["the phone's own", own.id]] : []), ['the one the phone picks', null]];      // the phone's own first: that is the question, and the other may spoil the sound for a while
    note(name + ' microphones', (own ? '' : "the phone's own could not be told apart: ") + named(list) + first);
    src = ctx.createBufferSource(); src.buffer = beat; src.loop = true; src.connect(out); src.start(); now('The microphone is off. This is how it should sound.'); await wait(7);
    for (const [i, [what, id]] of two.entries()) {
      const k = `${name} ${what}`, on = two.length > 1 ? `Microphone ${i + 1} of 2 is on.` : 'The microphone is on.';
      try { const p = await pass(id, () => now(on + ' Listen…', true)); note(k, `HEARD ${p.hears}; ${await told(p)}`); }
      catch (e) { now('That one did not open. Listen…'); await wait(2); note(k, `HEARD ${await heard()}; failed, ${why(e)}`); }
      now('The microphone is off again. Listen…'); await wait(4); note(k + ', off again', 'HEARD ' + await heard());
    }
    now('Done. Tap Copy results below.');
  } catch (e) {
    now(e.name === 'NotAllowedError' ? 'Chrome did not allow the microphone. Tap the icon to the left of the address, then Permissions, and turn on Microphone.' : 'That did not work. Copy the results below and paste them to me.');
    note(name, 'failed, ' + why(e));
  }
  if (src) try { src.stop(); } catch (e) {}
  $('start').textContent = 'Start again'; $('start').disabled = $('copy').disabled = false;
}
$('start').addEventListener('click', run);
document.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => { if (answer) answer(b.dataset.a); }));
$('copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('out').textContent); $('sCopy').textContent = 'Copied. Paste it in our chat.'; } catch (e) { $('sCopy').textContent = 'Copying did not work. Press and hold the text below to copy it.'; } });
