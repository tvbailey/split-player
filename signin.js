// Google's sign-in, for the list of songs and for a song's page: a tap each time, good for an hour. The pass is kept for this window only.
// Google's window opens only right after a tap, so load() goes before it, and ask() straight at the tap.
'use strict';
const SignIn = (() => {
  const PASS = 'split-player-pass', ready = () => !!(window.google && window.google.accounts && window.google.accounts.oauth2);
  let client = null, told = null;
  const get = (left = 0) => { try { const p = JSON.parse(sessionStorage.getItem(PASS)); return p && p.until > Date.now() + left ? p.pass : null; } catch (e) { return null; } };
  const set = r => { try { sessionStorage.setItem(PASS, JSON.stringify({pass: r.access_token, until: Date.now() + ((+r.expires_in || 3600) - 120) * 1000})); } catch (e) {} };
  const drop = () => { try { sessionStorage.removeItem(PASS); } catch (e) {} };
  const load = () => ready() ? Promise.resolve() : new Promise((yes, no) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = yes; s.onerror = () => { s.remove(); no(new Error('Google did not load.')); }; document.head.append(s); });
  function ask() {
    client ||= window.google.accounts.oauth2.initTokenClient({client_id: CLIENT_ID, scope: 'https://www.googleapis.com/auth/drive.file', prompt: '', callback: r => told.yes(r), error_callback: e => told.no(e)});
    return new Promise((yes, no) => { told = {yes, no}; client.requestAccessToken(); }).then(r => { if (r.error) throw r; set(r); return r.access_token; })
      .catch(e => { throw new Error(e && e.type === 'popup_closed' || e && e.error === 'access_denied' ? 'You closed the sign-in, so nothing was done.' : e && e.type === 'popup_failed_to_open' ? 'The sign-in window did not open. Press the button again.' : 'The sign-in did not work. Try again.'); });
  }
  return {get, drop, ready, load, ask};
})();
