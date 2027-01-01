// Which microphone to ask for. On his phone a connected Bluetooth device takes the microphone unless another is asked for by name, and then the sound comes
// in at telephone quality, or from inside the speaker that is playing the song (measured for Memoir Machine, 1 Jan 2027: ../../../memoir-machine/app-test/results.md).
// Chrome on Android calls the phone's own "Speakerphone" (read in its source, not yet seen to work). No browser parts, so the tests run it in Node.
'use strict';
const Mic = (() => {
  const OWN = ['speakerphone', 'built-in'], NOT = ['bluetooth', 'headset'], KEEP = ['wired headset', 'usb audio'];      // KEEP: plugged in on purpose, so it stays the one used
  const has = (d, words) => words.some(w => d.label.toLowerCase().includes(w));
  function own(list) {
    const all = (list || []).filter(d => d.kind === 'audioinput' && d.label && d.deviceId); if (all.some(d => has(d, KEEP))) return null;
    const d = all.find(x => x.deviceId !== 'default' && has(x, OWN) && !has(x, NOT)); return d ? {id: d.deviceId, label: d.label} : null;
  }
  const ask = id => ({audio: {echoCancellation: false, noiseSuppression: false, autoGainControl: false, ...(id ? {deviceId: {exact: id}} : {})}});      // with the cleaning on, the song leaves Bluetooth for the phone
  return {own, ask};
})();
if (typeof module !== 'undefined') module.exports = Mic;
