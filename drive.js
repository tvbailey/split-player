// The songs in his Google Drive: a folder "Split Player" with a folder for each song, put there by pack.py. The app can see only files
// that it or the laptop's own sign-in made. pass: what Google gave this page at sign-in; it is kept nowhere else.
'use strict';
function Drive({fetch, pass}) {
  const FOLDER = 'application/vnd.google-apps.folder', API = 'https://www.googleapis.com/drive/v3/files';
  async function ask(url) {
    const r = await fetch(url, {headers: {Authorization: 'Bearer ' + pass}});
    if (r.ok) return r;
    if (r.status === 401) throw Object.assign(new Error('The sign-in ran out.'), {again: true});
    let why = ''; try { why = (await r.json()).error.message; } catch (e) {}
    throw new Error(`Google Drive said no (${r.status}). ${why}`.trim().slice(0, 200));
  }
  async function list(q) {
    const all = []; let next = '';
    do {
      const d = await (await ask(`${API}?pageSize=1000&orderBy=modifiedTime%20desc&fields=${encodeURIComponent('nextPageToken,files(id,name,mimeType)')}&q=${encodeURIComponent(q + ' and trashed=false')}${next && '&pageToken=' + encodeURIComponent(next)}`)).json();
      all.push(...d.files); next = d.nextPageToken || '';
    } while (next);
    return all;
  }
  const media = id => ask(`${API}/${id}?alt=media`), inside = id => list(`'${id}' in parents`);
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
      const homes = await list(`name='Split Player' and mimeType='${FOLDER}'`), folders = (await Promise.all(homes.map(h => inside(h.id)))).flat().filter(f => f.mimeType === FOLDER);
      return (await Promise.all(folders.map(song))).filter(s => s && s.pack && s.pack.card);
    },
  };
}
if (typeof module !== 'undefined') module.exports = Drive;
