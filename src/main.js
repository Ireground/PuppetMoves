// PuppetMoves - Electron main process: window, file dialogs, projects, and the bridge to the engine.
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, protocol, powerSaveBlocker, session } = require('electron');
const path = require('path'), fs = require('fs'), { Readable } = require('stream');
const engine = require('./engine');
const NAME = 'PuppetMoves', VIDEO = /\.(mp4|m4v|mov|mkv|webm|avi)$/i, IMAGE = /\.(png|jpe?g|webp|bmp|gif)$/i, PROJECT = /\.puppet$/i;
let win = null, exp = null, blocker = null, clipAbort = null;
const cacheRoot = () => path.join(app.getPath('userData'), 'clip-cache'), lastFile = () => path.join(app.getPath('userData'), 'last.json');
const fileFromArgs = argv => argv.slice(1).find(a => PROJECT.test(a) && fs.existsSync(a));
const send = (ch, ...a) => { if (win && !win.isDestroyed()) win.webContents.send(ch, ...a); };

// the window reads pictures through media://, and only files you opened yourself
protocol.registerSchemesAsPrivileged([{ scheme: 'media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }]);
const allowed = new Set(), url = f => { allowed.add(f); return 'media://f/' + encodeURIComponent(f); };
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', bmp: 'image/bmp', gif: 'image/gif', wav: 'audio/wav' };
function serve(req) {
  const f = decodeURIComponent(new URL(req.url).pathname.slice(1)), H = { 'Access-Control-Allow-Origin': '*', 'Content-Type': TYPES[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' };
  if (!allowed.has(f) || !fs.existsSync(f)) return new Response(null, { status: 404, headers: H });
  const s = fs.createReadStream(f, { highWaterMark: 1 << 20 }); s.on('error', () => {}); return new Response(Readable.toWeb(s), { headers: H });
}

const test = process.env.PUPPETMOVES_TEST; if (test) app.setPath('userData', test);
if (!test && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (e, argv) => { if (!win) return; if (win.isMinimized()) win.restore(); win.focus(); const f = fileFromArgs(argv); if (f) send('open-file', f); });
  app.whenReady().then(() => {
    protocol.handle('media', serve); Menu.setApplicationMenu(null); tidyCache();
    session.defaultSession.setPermissionRequestHandler((w, p, cb) => cb(false));
    win = new BrowserWindow({ width: 1560, height: 960, minWidth: 1120, minHeight: 720, backgroundColor: '#223240', title: NAME, icon: path.join(__dirname, 'renderer', 'icon.png'),
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false } });
    win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
    win.webContents.on('will-navigate', e => e.preventDefault()); win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.on('close', e => { if (!exp) return; const r = dialog.showMessageBoxSync(win, { type: 'question', title: NAME, buttons: ['Keep exporting', 'Stop and close'], defaultId: 0, cancelId: 0, message: 'An export is still running.' }); if (r === 0) e.preventDefault(); else { exp.abort(); exp = null; } });
  });
}
app.on('window-all-closed', () => { if (clipAbort) clipAbort.abort(); app.quit(); });
function tidyCache() { try { for (const d of fs.readdirSync(cacheRoot())) { const p = path.join(cacheRoot(), d); if (Date.now() - fs.statSync(p).mtimeMs > 30 * 864e5) fs.rmSync(p, { recursive: true, force: true }); } } catch (_) {} }

ipcMain.handle('version', () => app.getVersion()); ipcMain.handle('title', (e, t) => win.setTitle(t));
ipcMain.handle('ask', async (e, message, detail, buttons) => (await dialog.showMessageBox(win, { type: 'question', title: NAME, message, detail, buttons, defaultId: 0, cancelId: buttons.length - 1, noLink: true })).response);

// ---------- what you were doing last time, and projects ----------
const writeSafe = (f, s) => { const t = f + '.tmp'; fs.writeFileSync(t, s); fs.renameSync(t, f); };
ipcMain.handle('session:save', (e, s) => writeSafe(lastFile(), JSON.stringify(s)));
ipcMain.handle('session:load', () => { const f = fileFromArgs(process.argv); if (f) return { open: f }; try { return { last: JSON.parse(fs.readFileSync(lastFile(), 'utf8')) }; } catch (_) { return {}; } });
const files = s => [s.pic, s.song, s.back].filter(o => o && o.file);
ipcMain.handle('project:open', async (e, file) => {
  if (!file) { const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'PuppetMoves project', extensions: ['puppet'] }] }); if (r.canceled) return null; file = r.filePaths[0]; }
  let j; try { j = JSON.parse(fs.readFileSync(file, 'utf8')); if (j.app !== NAME || !Array.isArray(j.state.parts)) throw 0; } catch (_) { throw new Error("This isn't a PuppetMoves project, or the file is damaged."); }
  for (const o of files(j.state)) { const p = o.rel && path.resolve(path.dirname(file), o.rel); if (!fs.existsSync(o.file) && p && fs.existsSync(p)) o.file = p; delete o.rel; } // moved together with its picture and song
  return { file, state: j.state };
});
ipcMain.handle('project:save', async (e, state, file, as) => {
  if (!file || as) { const r = await dialog.showSaveDialog(win, { title: 'Save project as', defaultPath: file || 'My puppet.puppet', filters: [{ name: 'PuppetMoves project', extensions: ['puppet'] }] }); if (r.canceled) return null; file = PROJECT.test(r.filePath) ? r.filePath : r.filePath + '.puppet'; }
  for (const o of files(state)) o.rel = path.relative(path.dirname(file), o.file);
  writeSafe(file, JSON.stringify({ app: NAME, v: 1, state })); return file;
});

// ---------- pictures and the background ----------
const dirs = {}; const pick = async (key, title, name, extensions) => { const r = await dialog.showOpenDialog(win, { title, defaultPath: dirs[key], properties: ['openFile'], filters: [{ name, extensions }] }); if (r.canceled) return null; dirs[key] = path.dirname(r.filePaths[0]); return r.filePaths[0]; };
const IM = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'], VI = ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi'];
ipcMain.handle('pick:picture', () => pick('pic', 'Pick a picture', 'Pictures', IM)); ipcMain.handle('pick:back', () => pick('back', 'Pick a background', 'Pictures and videos', [...VI, ...IM]));
ipcMain.handle('pick:song', () => pick('song', 'Pick a song or a kick track', 'Songs', ['wav', 'mp3', 'flac', 'm4a', 'aac', 'ogg', 'opus', 'aif', 'aiff', 'wma', 'mp4', 'mov']));
ipcMain.handle('load:song', async (e, file) => { if (!fs.existsSync(file)) return { missing: true }; return { url: url(await engine.songWav(file, cacheRoot())), name: path.basename(file) }; });
ipcMain.handle('load:picture', (e, file) => { if (!fs.existsSync(file)) return { missing: true }; if (!IMAGE.test(file)) throw new Error("PuppetMoves can't open this kind of file as a picture."); return { url: url(file), name: path.basename(file) }; });
ipcMain.handle('load:clip', async (e, file, rate, max) => { // rate 0 = only have a look
  if (!fs.existsSync(file)) return { missing: true }; if (!VIDEO.test(file)) throw new Error("PuppetMoves can't open this kind of file as a background.");
  if (!rate) { const l = await engine.look(file); if (!l) throw new Error('There is no video in this file.'); return l; }
  if (clipAbort) clipAbort.abort(); const ac = clipAbort = new AbortController(), r = await engine.clipFrames(file, rate, max, cacheRoot(), { signal: ac.signal, onProgress: p => send('progress', p) }); return { ...r, frames: r.frames.map(url) };
});

// ---------- export ----------
const same = (a, b) => a && path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
ipcMain.handle('export:choose', async (e, kind, base, keep) => {
  base = base.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').replace(/[. ]+$/, '').slice(0, 120) || 'Puppet'; const dir = dirs.out || app.getPath('videos');
  const r = await dialog.showSaveDialog(win, kind === 'png' ? { title: 'Name the folder for the PNG sequence', buttonLabel: 'Create folder', defaultPath: path.join(dir, base), filters: [{ name: 'Folder', extensions: ['*'] }] } : { title: 'Save video as', defaultPath: path.join(dir, `${base}.${kind}`), filters: [{ name: kind === 'mov' ? 'Transparent MOV (ProRes 4444)' : 'MP4 video', extensions: [kind] }] });
  if (r.canceled) return null; let f = r.filePath;
  if (kind === 'png') {
    f = f.replace(/\.(png|\*)$/i, '');
    if (fs.existsSync(f)) { if (!fs.statSync(f).isDirectory()) { dialog.showErrorBox(NAME, 'There is already a file with that name. Please pick another name.'); return null; }
      const old = fs.readdirSync(f); if (old.length) { const q = await dialog.showMessageBox(win, { type: 'question', title: NAME, message: `The folder "${path.basename(f)}" already has ${old.length} files in it.`, detail: 'Pictures with the same names will be replaced. If the old sequence was longer, its last pictures stay in there.', buttons: ['Use it anyway', 'Cancel'], defaultId: 1, cancelId: 1 }); if (q.response) return null; } }
  } else { if (!f.toLowerCase().endsWith('.' + kind)) f += '.' + kind; if (same(keep, f)) { dialog.showErrorBox(NAME, "That's your background clip, and PuppetMoves never overwrites it. Please pick another name."); return null; } }
  dirs.out = path.dirname(f); return f;
});
ipcMain.handle('export:start', (e, o) => { if (exp) throw new Error('An export is already running.'); if (same(o.clip, o.out)) throw new Error('That is your background clip. Please pick another name.'); exp = new engine.Export(o); blocker = powerSaveBlocker.start('prevent-app-suspension'); });
ipcMain.handle('export:frame', (e, px) => { if (!exp) throw new Error('Cancelled'); return exp.write(px); });
const release = () => { if (blocker != null) powerSaveBlocker.stop(blocker); blocker = null; };
ipcMain.handle('export:finish', async () => { const x = exp; try { return await x.finish(); } finally { exp = null; release(); } });
ipcMain.handle('export:abort', async () => { const x = exp; exp = null; release(); if (x) await x.abort(); });
ipcMain.handle('show', (e, f) => { try { if (fs.statSync(f).isDirectory()) return void shell.openPath(f); } catch (_) {} shell.showItemInFolder(f); });
