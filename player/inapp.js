// The player, inside the app: the way back to the songs, and how a file is saved here. The player looks for this and does without it elsewhere.
'use strict';
window.INAPP = {
  home() { const to = new URL('../../', location).href; if (document.referrer.split(/[?#]/)[0] === to && history.length > 1) history.back(); else location.replace(to); },
  // another window changed the same thing and this one had not seen it: put where the next sync finds it (Store.aside)
  aside(field, e) { const k = 'split-player-kept-' + /song\/([^/]+)/.exec(location.pathname)[1]; let l = []; try { l = JSON.parse(localStorage.getItem(k)) || []; } catch (x) {} localStorage.setItem(k, JSON.stringify([...l, {field, at: e.at, value: e[field]}])); },
  async save({filename, data}) { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); },
};
