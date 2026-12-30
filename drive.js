// The songs in his Google Drive: a folder "Split Player" with a folder for each song, put there by pack.py, and beside them his changes to each song. The app can see only files
// that it or the laptop's own sign-in made. pass: what Google gave at sign-in. put: sends a recording's bytes (add.js).
'use strict';
function Drive({fetch, pass, put}) {
  const FOLDER = 'application/vnd.google-apps.folder', API = 'https://www.googleapis.com/drive/v3/files', UP = 'https://www.googleapis.com/upload/drive/v3/files';
  const EDITS = 'Split Player edits ', SETS = 'Split Player setlists.json', JSONS = {'Content-Type': 'application/json'};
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
  // a small file of data, new
  const write = (name, text, parents) => { const b = 'split' + Date.now(), part = 'Content-Type: application/json; charset=UTF-8\r\n\r\n'; return ask(UP + '?uploadType=multipart', {method: 'POST', headers: {'Content-Type': 'multipart/related; boundary=' + b},
    body: `--${b}\r\n${part}${JSON.stringify({name, mimeType: 'application/json', ...parents})}\r\n--${b}\r\n${part}${text}\r\n--${b}--`}); };
  const folder = async (name, parent) => (await (await ask(API + '?fields=id', {method: 'POST', headers: JSONS, body: JSON.stringify({name, mimeType: FOLDER, ...(parent && {parents: [parent]})})})).json()).id;
  const trash = id => ask(`${API}/${id}?fields=id`, {method: 'PATCH', headers: JSONS, body: '{"trashed":true}'});
  const waiting = async () => (await Promise.all((await homes()).map(h => inside(h.id)))).flat().filter(f => f.name === 'requests' && f.mimeType === FOLDER);
  async function sound(parent, name, file, say) {                // Google's way for a big file: ask for an address, then send the bytes there
    const type = file.type || 'application/octet-stream', r = await ask(UP + '?uploadType=resumable', {method: 'POST', headers: {...JSONS, 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(file.bytes.byteLength)}, body: JSON.stringify({name, parents: [parent]})});
    const to = r.headers.get('location') || `${UP}?uploadType=resumable&upload_id=${r.headers.get('x-guploader-uploadid')}`; await put(to, file.bytes, type, say);
  }
  // over the file it has, or a new one beside the songs; at the top of Drive if that folder will not take it
  async function keep(name, id, data) {
    const text = JSON.stringify(data); if (id) return void await ask(`${UP}/${id}?uploadType=media`, {method: 'PATCH', headers: JSONS, body: text});
    const make = parents => write(name, text, parents);
    const [home] = await homes(); if (!home) return void await make({});
    try { await make({parents: [home.id]}); } catch (e) { if (e.full || e.status !== 403 && e.status !== 404) throw e; await make({}); }
  }
  const wish = q => JSON.stringify({format: 1, title: q.title.trim(), artist: q.artist.trim(), at: q.at, try: q.try, file: q.file});
  return {
    // a song to be split: a folder with the recording, and last of all request.json, so the laptop never takes up half of one
    async ask({id, title, artist, at, file}, say) {
      const [home] = await homes(), [box] = await waiting(), into = await folder(id, box ? box.id : await folder('requests', home ? home.id : await folder('Split Player'))), name = 'song.' + file.name.split('.').pop().toLowerCase();
      try {
        try { await sound(into, name, file, say); } catch (e) { if (e.again || e.full) throw e; await sound(into, name, file, say); }
        await write('request.json', wish({title, artist, at, try: 1, file: name}), {parents: [into]});
      } catch (e) { await trash(into).catch(() => {}); throw e; }
    },
    // a song's full-quality tracks (full.py), kept beside the songs: their list, and a way to get each. Null when there are none
    async full(slug) {
      const find = async (dads, name) => (await Promise.all(dads.map(d => inside(d.id)))).flat().filter(f => f.name === name && f.mimeType === FOLDER);
      for (const room of await find(await find(await homes(), 'full'), slug)) {
        const files = await inside(room.id), own = files.find(f => f.name === 'full.json'); if (!own) continue;
        return {list: await (await media(own.id)).json(), get: async p => { const f = files.find(x => x.name === p); if (!f) throw new Error('The full-quality tracks are not complete in Drive.'); return (await media(f.id)).arrayBuffer(); }};
      }
      return null;
    },
    async asked() {
      const read = async f => { if (!f) return null; try { return await (await media(f.id)).json(); } catch (e) { if (e instanceof SyntaxError) return null; throw e; } };
      const all = await Promise.all((await Promise.all((await waiting()).map(b => inside(b.id)))).flat().filter(f => f.mimeType === FOLDER).map(async f => {
        const files = await inside(f.id), mine = files.find(x => x.name === 'request.json'), r = await read(mine); if (!r || r.format !== 1 || typeof r.title !== 'string') return null;
        return {...r, id: f.name, folder: f.id, mine: mine.id, state: await read(files.find(x => x.name === 'state.json'))};
      }));
      return all.filter(Boolean).sort((a, b) => a.at - b.at);
    },
    async askAgain(r, at) { await ask(`${UP}/${r.mine}?uploadType=media`, {method: 'PATCH', headers: JSONS, body: wish({...r, at, try: r.try + 1})}); },
    async unask(r) { await trash(r.folder); },
    async songs() {
      const folders = (await Promise.all((await homes()).map(h => inside(h.id)))).flat().filter(f => f.mimeType === FOLDER);
      return (await Promise.all(folders.map(song))).filter(s => s && s.pack && s.pack.card);
    },
    async edits() {
      const name = /^Split Player edits ([a-z0-9][a-z0-9-]*)\.json$/;
      return (await list(`name contains '${EDITS.trim()}'`)).filter(f => name.test(f.name)).map(f => ({slug: name.exec(f.name)[1], id: f.id, read: async () => (await media(f.id)).text()}));
    },
    save: (slug, id, data) => keep(EDITS + slug + '.json', id, data),
    // his setlists, all in one file (setlists.js)
    async setlists() { return (await list(`name='${SETS}'`)).map(f => ({id: f.id, read: async () => (await media(f.id)).text()})); },
    saveSetlists: (id, data) => keep(SETS, id, data),
  };
}
if (typeof module !== 'undefined') module.exports = Drive;
