// The songs in his Google Drive: a folder "Split Player" with a folder for each song, put there by pack.py, and beside them his changes to each song. The app can see only files
// that it or the laptop's own sign-in made. pass: what Google gave at sign-in.
'use strict';
function Drive({fetch, pass}) {
  const FOLDER = 'application/vnd.google-apps.folder', API = 'https://www.googleapis.com/drive/v3/files', UP = 'https://www.googleapis.com/upload/drive/v3/files';
  const EDITS = 'Split Player edits ', JSONS = {'Content-Type': 'application/json'};
  async function ask(url, how = {}) {
    const r = await fetch(url, {...how, headers: {...how.headers, Authorization: 'Bearer ' + pass}});
    if (r.ok) return r;
    if (r.status === 401) throw Object.assign(new Error('The sign-in ran out.'), {again: true});
    let why = '', full = false; try { const e = (await r.json()).error; why = e.message; full = (e.errors || []).some(x => /limit|quota/i.test(x.reason)); } catch (e) {}
    throw Object.assign(new Error(`Google Drive said no (${r.status}). ${why}`.trim().slice(0, 200)), {status: r.status, full});
  }
  async function list(q) {
    const all = []; let next = '';
    do {
      const d = await (await ask(`${API}?pageSize=1000&orderBy=modifiedTime%20desc&fields=${encodeURIComponent('nextPageToken,files(id,name,mimeType)')}&q=${encodeURIComponent(q + ' and trashed=false')}${next && '&pageToken=' + encodeURIComponent(next)}`)).json();
      all.push(...d.files); next = d.nextPageToken || '';
    } while (next);
    return all;
  }
  const media = id => ask(`${API}/${id}?alt=media`), inside = id => list(`'${id}' in parents`), homes = () => list(`name='Split Player' and mimeType='${FOLDER}'`);
  async function song(folder) {
    const files = await inside(folder.id), pack = files.find(f => f.name === 'pack.json'), audio = files.find(f => f.name === 'audio' && f.mimeType === FOLDER);
    if (!pack) return null;                                   // still on its way from the laptop
    const ids = new Map(); for (const f of files) if (f.mimeType !== FOLDER && !ids.has(f.name)) ids.set(f.name, f.id);
    if (audio) for (const f of await inside(audio.id)) if (!ids.has('audio/' + f.name)) ids.set('audio/' + f.name, f.id);
    let read; try { read = await (await media(pack.id)).json(); } catch (e) { if (e instanceof SyntaxError) return null; throw e; }
    return {pack: read, get: async p => { if (!ids.has(p)) throw new Error('This song is not complete in Drive.'); return (await media(ids.get(p))).arrayBuffer(); }};
  }
  return {
    async songs() {
      const folders = (await Promise.all((await homes()).map(h => inside(h.id)))).flat().filter(f => f.mimeType === FOLDER);
      return (await Promise.all(folders.map(song))).filter(s => s && s.pack && s.pack.card);
    },
    async edits() {
      const name = /^Split Player edits ([a-z0-9][a-z0-9-]*)\.json$/;
      return (await list(`name contains '${EDITS.trim()}'`)).filter(f => name.test(f.name)).map(f => ({slug: name.exec(f.name)[1], id: f.id, read: async () => (await media(f.id)).text()}));
    },
    // over the file it has, or a new one beside the songs; at the top of Drive if that folder will not take it
    async save(slug, id, data) {
      const text = JSON.stringify(data); if (id) return void await ask(`${UP}/${id}?uploadType=media`, {method: 'PATCH', headers: JSONS, body: text});
      const make = parents => { const b = 'split' + Date.now(), part = 'Content-Type: application/json; charset=UTF-8\r\n\r\n'; return ask(UP + '?uploadType=multipart', {method: 'POST', headers: {'Content-Type': 'multipart/related; boundary=' + b},
        body: `--${b}\r\n${part}${JSON.stringify({name: EDITS + slug + '.json', mimeType: 'application/json', ...parents})}\r\n--${b}\r\n${part}${text}\r\n--${b}--`}); };
      const [home] = await homes(); if (!home) return void await make({});
      try { await make({parents: [home.id]}); } catch (e) { if (e.full || e.status !== 403 && e.status !== 404) throw e; await make({}); }
    },
  };
}
if (typeof module !== 'undefined') module.exports = Drive;
