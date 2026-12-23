'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');
const inv = ch => (...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('pm', {
  last: inv('session:load'), saveSession: inv('session:save'), title: inv('title'), version: inv('version'), ask: inv('ask'),
  openProject: inv('project:open'), saveProject: inv('project:save'), pickPicture: inv('pick:picture'), pickBack: inv('pick:back'), pickSong: inv('pick:song'), song: inv('load:song'), picture: inv('load:picture'), clip: inv('load:clip'),
  chooseOutput: inv('export:choose'), exportStart: inv('export:start'), exportFrame: inv('export:frame'), exportFinish: inv('export:finish'), exportAbort: inv('export:abort'), show: inv('show'),
  pathForFile: f => webUtils.getPathForFile(f),
  on: (ch, fn) => { if (['open-file', 'progress'].includes(ch)) ipcRenderer.on(ch, (e, ...a) => fn(...a)); }
});
