// The player, inside the app: the way back to the songs, and how a file is saved here. The player looks for this and does without it elsewhere.
'use strict';
window.INAPP = {
  home() { const to = new URL('../../', location).href; if (document.referrer.split(/[?#]/)[0] === to && history.length > 1) history.back(); else location.replace(to); },
  async save({filename, data}) { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); },
};
