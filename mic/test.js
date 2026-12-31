// The microphone test page: what happens to the sound when the microphone opens, and how late a recording comes in, for each way of listening.
'use strict';
const $ = id => document.getElementById(id), HZ = 32000, BPM = 100, lines = {}, order = ['device', 'microphone'], why = e => [e.name, e.message].filter(Boolean).join(': ') || String(e);
const note = (k, v) => { lines[k] = v; if (!order.includes(k)) order.push(k); $('out').textContent = order.filter(x => lines[x]).map(x => `${x}: ${lines[x]}`).join('\n'); };
const wait = s => new Promise(r => setTimeout(r, s * 1000)), ms = s => Math.round(s * 1000);
note('device', navigator.userAgent + (matchMedia('(display-mode: standalone)').matches ? ', installed' : ''));
let ctx = null, beat = null, out = null, busy = false, take = null, going = [], rate = '';
const runs = {}, devices = async () => (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind !== 'videoinput');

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
const asked = () => ({audio: {echoCancellation: false, noiseSuppression: false, autoGainControl: false, ...($('mics').value ? {deviceId: {exact: $('mics').value}} : {})}});
async function ready() {
  if (!ctx) { ctx = new AudioContext({sampleRate: HZ}); await ctx.audioWorklet.addModule('recorder.js'); out = ctx.createGain(); out.gain.value = 0.8; out.connect(ctx.destination); beat = music(40); note('sound engine', `${ctx.sampleRate} Hz`); }
  if (ctx.state !== 'running') await ctx.resume();
}
const buttons = on => document.querySelectorAll('.way').forEach(b => { b.disabled = !on; });
const now = (t, rec) => { $('now').textContent = t; $('now').classList.toggle('rec', !!rec); };

// the microphones there are now: a headset connected later adds its own
async function mics() {
  const all = (await devices()).filter(d => d.kind === 'audioinput'), had = $('mics').value;
  $('mics').replaceChildren(...all.map(d => new Option(d.label || 'Microphone', d.deviceId))); if (all.some(d => d.deviceId === had)) $('mics').value = had; $('pick').hidden = all.length < 2; return all;
}
navigator.mediaDevices?.addEventListener?.('devicechange', () => { if (!busy && !$('allow').dataset.new) mics().catch(() => {}); });
$('allow').dataset.new = '1';

$('allow').addEventListener('click', async () => {
  try {
    const st = await navigator.mediaDevices.getUserMedia(asked()), t = st.getAudioTracks()[0], s = t.getSettings(); st.getTracks().forEach(x => x.stop());
    const all = await mics();
    note('microphone', `${t.label}; echo ${s.echoCancellation}, noise ${s.noiseSuppression}, level ${s.autoGainControl}, ${s.sampleRate} Hz, ${s.channelCount} ch; all: ${all.map(d => d.label).join(' | ')}`);
    delete $('allow').dataset.new; $('sAllow').textContent = 'The microphone is allowed.'; buttons(true); now('Pick how you are listening.');
  } catch (e) { $('sAllow').textContent = e.name === 'NotAllowedError' ? 'Chrome did not allow it. Tap the icon to the left of the address, then Permissions, and turn on Microphone.' : 'It did not work. ' + why(e); note('microphone', 'failed, ' + why(e)); }
});

async function run(way, button) {
  if (busy) return;
  busy = true; buttons(false); for (const q of ['qSound', 'qBack', 'hear']) $(q).hidden = true;
  $('sHear').textContent = ''; stopHear(); let st = null, src = null; runs[way] = (runs[way] || 0) + 1; const name = `${way} #${runs[way]}`;
  try {
    await ready(); await mics(); now('Listen…');
    src = ctx.createBufferSource(); src.buffer = beat; src.connect(out); const t0 = ctx.currentTime + 0.1; src.start(t0); await wait(5);
    const asking = performance.now(); st = await navigator.mediaDevices.getUserMedia(asked());
    const track = st.getAudioTracks()[0], open = Math.round(performance.now() - asking), pieces = []; let muted = 0, cut = 0, dry = 0, over; track.addEventListener('mute', () => muted++); track.addEventListener('ended', () => cut++);
    const ears = new AudioWorkletNode(ctx, 'two-ears', {numberOfInputs: 2, numberOfOutputs: 1}), ended = new Promise(r => { over = r; }), hush = ctx.createGain(), mic = ctx.createMediaStreamSource(st);
    ears.port.onmessage = e => { if (e.data.done) over(); else { pieces.push(e.data); dry += e.data.dry; } };
    hush.gain.value = 0; mic.connect(ears, 0, 0); out.connect(ears, 0, 1); ears.connect(hush); hush.connect(ctx.destination);      // joined to the end, silently, so that it runs
    now('Microphone on. Stay quiet…', true); await wait(6); now('Now clap on every click.', true); await wait(10); const there = (await devices()).map(d => `${d.kind === 'audiooutput' ? 'out' : 'in'} ${d.label || '(no name)'}`).join(' | ');
    ears.port.postMessage(0); await Promise.race([ended, wait(1)]); const lags = [ctx.outputLatency || 0, ctx.baseLatency || 0], s = track.getSettings();
    out.disconnect(ears); mic.disconnect(); ears.disconnect(); hush.disconnect(); st.getTracks().forEach(x => x.stop()); st = null;
    now('Microphone off. Keep listening…'); await wait(4); src.stop();
    const j = Take.joined(pieces), l = Take.late(j.song, j.mic, ctx.sampleRate), sure = l.sure >= Take.ENOUGH, loud = j.mic.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    const r = ctx.sampleRate, still = j.mic.slice(0, Math.round(5.5 * r)), size = Math.sqrt(still.reduce((s, v) => s + v * v, 0) / still.length), out_ = sure ? Take.ghost(j.song.subarray(0, still.length), Take.moved(still, l.late, r).subarray(0, Math.round(4.6 * r)), r) : 0;      // the quiet part: nothing in it but the song
    take = {name, mic: j.mic, at: j.at / ctx.sampleRate - t0, late: sure ? l.late : lags[0] + lags[1], nudge: 0, answers: []};
    take.said = `${sure ? `overheard, ${ms(l.late)} ms late` : 'not overheard'} (sure ${l.sure.toFixed(1)}); browser says ${ms(lags[0])} + ${ms(lags[1])} ms; mic "${track.label}", ${s.sampleRate} Hz, opened in ${open} ms; song alone ${size.toFixed(4)}, loudest ${loud.toFixed(3)}; song could be cut by ${out_.toFixed(1)} dB; ${j.holes} holes, ${j.lost} lost, ${dry} dry, muted ${muted}, cut off ${cut}; ${there}`;
    tell(); now('Two quick questions.'); $('qSound').hidden = false; button.classList.add('done');
  } catch (e) {
    now('That did not work. ' + why(e)); note(name, 'failed, ' + why(e));
    if (st) st.getTracks().forEach(x => x.stop()); if (src) try { src.stop(); } catch (x) {}
  }
  busy = false; buttons(true);
}
const tell = () => note(take.name, [take.said, ...take.answers].join('; '));
const listen = () => { $('qSound').hidden = $('qBack').hidden = true; $('hear').hidden = false; now('Now listen to yourself.'); };
document.querySelectorAll('.way').forEach(b => b.addEventListener('click', () => run(b.dataset.way, b)));
document.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => { take.answers.push('sound ' + b.dataset.a); tell(); if (b.dataset.a === 'stayed the same') listen(); else { $('qSound').hidden = true; $('qBack').hidden = false; } }));
document.querySelectorAll('[data-b]').forEach(b => b.addEventListener('click', () => { take.answers.push(b.dataset.b); tell(); listen(); }));

function stopHear() { going.forEach(s => { try { s.stop(); } catch (e) {} }); going = []; }
async function hear() {
  stopHear(); await ready();
  const y = Take.moved(take.mic, take.late + take.nudge, ctx.sampleRate), b = ctx.createBuffer(1, y.length, ctx.sampleRate); b.copyToChannel(y, 0);
  const top = y.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-4), mine = ctx.createBufferSource(), song = ctx.createBufferSource(), g = ctx.createGain(), low = ctx.createGain(), at = ctx.currentTime + 0.1;
  mine.buffer = b; song.buffer = beat; g.gain.value = Math.min(30, 0.8 / top); low.gain.value = 0.5;
  mine.connect(g); g.connect(out); song.connect(low); low.connect(out); mine.start(at); song.start(at, Math.max(0, take.at), y.length / ctx.sampleRate); going = [mine, song];
}
const nudged = by => { take.nudge += by; const n = ms(take.nudge); $('sHear').textContent = n ? `Moved ${Math.abs(n)} thousandths of a second ${n > 0 ? 'earlier' : 'later'}.` : 'Back where it started.'; hear(); };
$('again').addEventListener('click', hear); $('early').addEventListener('click', () => nudged(0.02)); $('later').addEventListener('click', () => nudged(-0.02));
$('good').addEventListener('click', () => {
  stopHear(); take.answers = take.answers.filter(a => !a.startsWith('his ear')); take.answers.push(`his ear moved it ${ms(take.nudge)} ms earlier`); tell();
  $('sHear').textContent = 'Saved.'; now('Pick another way of listening, or go on to step 3.');
});
$('copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('out').textContent); $('sCopy').textContent = 'Copied. Paste it in our chat.'; } catch (e) { $('sCopy').textContent = 'Copying did not work. Press and hold the text below to copy it.'; } });
