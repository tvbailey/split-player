// Keeps one thing changed on the mixer page (the chords, or the lyrics): a copy on this device, and the page's own
// database, which every device reads. field names it, in what the page says too unless it has another name there; read turns what was stored into a value
// (undefined when it cannot), write turns a value into what is stored; null is "nothing kept".
// The newest change wins, and one that cannot be read is never written over. Nothing can be changed until the database has answered, or an older copy on this
// device could replace newer work done on another. show gives false when it could not draw just then.
'use strict';
function saver({claude, field, name = field, read, write, local, show, say, wait = 10000, again = 1500, aside = globalThis.INAPP?.aside}) {
  const value = d => d[field] === null ? null : read(d[field]) ?? undefined;
  const whole = d => d && Number.isFinite(d.at) && (d[field] === null || value(d) !== undefined) ? {at: d.at, [field]: d[field]} : null;
  const pause = ms => new Promise(r => setTimeout(r, ms));
  let mine = whole(local.get()), ready = false, note = false, retry = 0, ref = null, busy = false, seen = 0;
  const tell = () => show(mine && value(mine));
  if (mine) tell();

  async function send() {
    if (busy || !ref) return;
    busy = true; clearTimeout(retry);
    for (let sent = null, tries = 0; mine && sent !== mine;) {
      const now = mine;
      try { await ref.set({at: now.at, [field]: now[field]}); sent = now; tries = 0; if (now === mine) say('Saved.'); }
      catch (e) {
        if (e && e.code === 'unavailable' && !tries++) { await pause(again); continue; }
        const wait = e && e.code === 'unavailable';
        say('Kept on this device only. ' + (wait ? 'It could not be saved online yet; trying again.' : 'It could not be saved online.'));
        if (wait) retry = setTimeout(send, again * 20);
        break;
      }
    }
    busy = false;
  }
  function heard(snap) {
    if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
    const doc = snap.exists ? snap.data() : null, theirs = whole(doc);
    clearTimeout(timer);
    if (doc && !theirs) { ready = false; note = true; return say('Your saved ' + name + ' cannot be read, so changes are off. They have not been touched.'); }
    ready = true; if (note) { note = false; say(''); }
    if (doc && Number.isFinite(doc.at)) seen = Math.max(seen, doc.at);
    if (theirs && (!mine || theirs.at > mine.at)) { mine = theirs; local.set(mine); tell(); }
    else if (mine && (!theirs || theirs.at < mine.at)) send();
  }
  const stop = why => { ready = false; clearTimeout(timer); say(why); };
  const cannot = 'Changes cannot be saved right now. Close this page and open it again.';
  let timer = 0;
  // with no database, another window of the app may change the copy on this device
  let unseen = null;                                          // taken up, but not drawn: he does not know of it yet
  const newer = () => { const e = claude ? null : whole(local.get()); return e && (!mine || e.at > mine.at) ? e : null; };
  if (!claude) { ready = true; if (typeof addEventListener === 'function') addEventListener('storage', () => { const e = newer(); if (e) { mine = e; unseen = tell() === false ? e : null; } }); }
  else {
    note = true; say('Reading your saved ' + name + '…');
    timer = setTimeout(() => { say('This page cannot reach your saved ' + name + ' yet, so changes are off.'); }, wait);
    (async () => claude.use('db'))().then(db => {
      if (!db) return stop(cannot);
      ref = db.doc(field + '/song');
      ref.onSnapshot(heard, () => stop(cannot));
    }).catch(() => stop(cannot));
  }
  return {
    ready: () => ready,
    save(v) {
      if (!ready) return false;
      const other = newer() || unseen; unseen = null; if (other) { seen = Math.max(seen, other.at); if (aside) aside(field, other); }
      mine = {at: Math.max(Date.now(), seen + 1, mine ? mine.at + 1 : 0), [field]: v === null ? null : write(v)};
      local.set(mine);
      if (ref) { say('Saving…'); send(); } else say('Kept on this device.');
      return true;
    },
  };
}
if (typeof module !== 'undefined') module.exports = saver;
