// PuppetMoves engine: everything that reads or writes video goes through ffmpeg here.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ffmpegPath = () => process.env.PUPPETMOVES_FFMPEG || require('ffmpeg-static');
const W = 1920, H = 1080;

function run(args, { onLine, onErrLine, signal, binary, low } = {}) {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath(), args, { windowsHide: true });
    if (low) try { require('os').setPriority(proc.pid, 10); } catch (_) {}
    let err = '', buf = '', ebuf = ''; const chunks = [];
    proc.stdin.end();
    proc.stdout.on('data', d => { if (binary) return chunks.push(d); if (!onLine) return; buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, i).trim()); buf = buf.slice(i + 1); } });
    proc.stderr.on('data', d => { err += d; if (err.length > 200000) err = err.slice(-100000); if (onErrLine) { ebuf += d; let i; while ((i = ebuf.indexOf('\n')) >= 0) { onErrLine(ebuf.slice(0, i)); ebuf = ebuf.slice(i + 1); } } });
    const kill = () => { try { proc.kill('SIGKILL'); } catch (_) {} };
    if (signal) { if (signal.aborted) kill(); else signal.addEventListener('abort', kill, { once: true }); }
    proc.on('error', reject);
    proc.on('close', code => { if (signal) signal.removeEventListener('abort', kill); if (signal && signal.aborted) return reject(new Error('Cancelled')); resolve({ code, stderr: err, stdout: binary ? Buffer.concat(chunks) : null }); });
  });
}

async function look(file) { // what ffmpeg says about a file
  const { stderr } = await run(['-hide_banner', '-i', file]), lines = stderr.split('\n');
  const v = lines.find(l => /Stream #.*Video:/.test(l) && !/attached pic/.test(l)), a = lines.find(l => /Stream #.*Audio:/.test(l));
  if (!v) return null;
  const size = /, (\d{2,5})x(\d{2,5})[ ,\[]/.exec(v + ' '), fps = /, (\d+(?:\.\d+)?) fps/.exec(v) || /, (\d+(?:\.\d+)?) tbr/.exec(v), dur = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?), start: (-?[\d.]+)/.exec(stderr), rot = /rotation of (-?\d+(?:\.\d+)?) degrees/.exec(stderr);
  let width = size ? +size[1] : 0, height = size ? +size[2] : 0; if (rot && Math.abs(Math.abs(+rot[1]) - 90) < 1) [width, height] = [height, width];
  const m = /(bt709|bt470bg|smpte170m|bt2020nc)/.exec(v);
  return { width, height, fps: fps ? +fps[1] : 30, duration: dur ? +dur[1] * 3600 + +dur[2] * 60 + +dur[3] : 0, fileStart: dur ? +dur[4] : 0, codec: (/Video: (\w+)/.exec(v) || [])[1] || '?', fullRange: /yuvj|\(pc/.test(v), matrix: m ? m[1] : null, alpha: /yuva|rgba|bgra|argb|abgr|gbrap|ya8/.test(v), audio: a ? (/Audio: (\w+)/.exec(a) || [])[1] : null };
}

/** a clip used as background: small pictures for the preview, one per frame. The export goes back to the original. */
async function clipFrames(file, rate, max, root, { onProgress, signal } = {}) {
  const l = await look(file); if (!l) throw new Error('There is no video in this file.');
  const st = fs.statSync(file), dir = path.join(root, crypto.createHash('md5').update([file, st.size, st.mtimeMs, rate, max].join('|')).digest('hex'));
  const list = () => fs.readdirSync(dir).filter(f => f.endsWith('.jpg')).sort().map(f => path.join(dir, f));
  if (!fs.existsSync(path.join(dir, 'done'))) {
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); const [a, b] = rate.split('/'), total = Math.max(1, Math.min(max, l.duration * a / (b || 1)));
    const r = await run(['-hide_banner', '-nostats', '-progress', 'pipe:1', '-i', file, '-map', '0:v:0', '-vf', `setpts=PTS-STARTPTS,fps=${rate},scale=1280:720:force_original_aspect_ratio=decrease:force_divisible_by=2`, '-frames:v', String(max), '-q:v', '3', '-pix_fmt', 'yuvj420p', '-strict', '-1', path.join(dir, '%06d.jpg')], { signal, onLine: s => { const m = /^frame=(\d+)/.exec(s); if (m && onProgress) onProgress(Math.min(1, m[1] / total)); } });
    if (r.code !== 0 || !list().length) throw new Error('This video could not be read.');
    fs.writeFileSync(path.join(dir, 'done'), '');
  }
  fs.utimesSync(dir, new Date(), new Date());
  return { frames: list(), fps: l.fps, width: l.width, height: l.height, audio: l.audio, duration: l.duration };
}

/** a song as plain WAV, so the window can play and measure any format */
async function songWav(file, root) {
  const l = await run(['-hide_banner', '-i', file]); if (!/Stream #.*Audio:/.test(l.stderr)) throw new Error('There is no sound in this file.');
  const st = fs.statSync(file), dir = path.join(root, crypto.createHash('md5').update(['song', file, st.size, st.mtimeMs].join('|')).digest('hex')), out = path.join(dir, 'song.wav');
  if (!fs.existsSync(out)) { fs.mkdirSync(dir, { recursive: true }); const r = await run(['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-map', '0:a:0', '-ac', '2', '-ar', '44100', '-c:a', 'pcm_s16le', '-t', '1200', '-f', 'wav', out + '.part']); if (r.code !== 0) throw new Error('This song could not be read.'); fs.renameSync(out + '.part', out); }
  fs.utimesSync(dir, new Date(), new Date()); return out;
}

/** Receives one RGBA picture per frame and writes a PNG sequence, a transparent MOV (ProRes 4444) or an MP4. */
class Export {
  constructor(o) { // {kind: 'png' | 'mov' | 'mp4', out, rate: '30' | '30000/1001', frames, clip: file | null, song: {file, start} | null, w, h}
    this.o = o; const w = o.w || W, h = o.h || H, a = ['-hide_banner', '-loglevel', 'error', '-y'], raw = ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-r', o.rate, '-i', 'pipe:0'], tag = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709'];
    this.bytes = w * h * 4; const cm = 'out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int';
    if (o.kind === 'png') { fs.mkdirSync(o.out, { recursive: true }); a.push(...raw, '-c:v', 'png', '-pred', 'mixed', '-pix_fmt', 'rgba', '-start_number', '1', path.join(o.out.replace(/%/g, '%%'), `${path.basename(o.out).replace(/%/g, '%%')}_%04d.png`)); }
    else {
      this.tmp = o.out + '.part';
      if (o.kind === 'mov') a.push(...raw, '-vf', `scale=${cm},format=yuva444p10le`, '-c:v', 'prores_ks', '-profile:v', '4444', '-alpha_bits', '16', '-vendor', 'apl0', ...tag, '-f', 'mov', this.tmp);
      else {
        const x = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-color_range', 'tv', ...tag, '-movflags', '+faststart', '-f', 'mp4', this.tmp];
        const [n, d] = o.rate.split('/'), sec = o.frames * (d || 1) / n, song = o.song ? ['-ss', Math.max(0, o.song.start).toFixed(6), '-i', o.song.file] : [], sound = o.song ? ['-c:a', 'aac', '-b:a', '320k', '-t', sec.toFixed(6)] : [];
        if (o.clip) {
          a.push('-i', o.clip, ...raw, ...song, '-filter_complex', `[0:v:0]setpts=PTS-STARTPTS,fps=${o.rate},scale=${w}:${h}:force_original_aspect_ratio=decrease:out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd,pad=${w}:${h}:-1:-1,setsar=1,tpad=stop_mode=clone:stop=-1,format=yuv444p[v];[1:v]scale=${cm},format=yuva444p[l];[v][l]overlay=format=yuv444:shortest=1,format=yuv420p[o]`,
            '-map', '[o]', '-map', o.song ? '2:a:0' : '0:a:0?', '-c:a', 'aac', '-b:a', '320k', '-t', sec.toFixed(6), '-frames:v', String(o.frames), ...x); }
        else a.push(...raw, ...song, '-map', '0:v:0', ...(o.song ? ['-map', '1:a:0'] : []), '-vf', `scale=${cm},format=yuv420p`, ...sound, '-frames:v', String(o.frames), ...x);
      }
    }
    this.p = spawn(ffmpegPath(), a, { windowsHide: true }); this.err = ''; this.p.stderr.on('data', d => { this.err = (this.err + d).slice(-20000); }); this.p.stdin.on('error', () => {});
    this.closed = new Promise(r => { this.p.on('close', c => r(this.code = c)); this.p.on('error', e => { this.err += e.message; r(this.code = -1); }); });
  }
  async write(px) {
    if (this.code !== undefined) { if (this.code === 0) return; throw this.problem(); }
    const b = Buffer.from(px.buffer, px.byteOffset, px.byteLength); if (b.length !== this.bytes) throw new Error('Wrong picture size.');
    if (!this.p.stdin.write(b)) await Promise.race([new Promise(r => this.p.stdin.once('drain', r)), this.closed]);
  }
  problem() { return new Error(/No space left/i.test(this.err) ? 'The disk is full.' : /Permission denied/i.test(this.err) ? 'Windows did not allow writing there. Is that file open in another program?' : 'ffmpeg could not write the file:\n' + this.err.trim().split('\n').slice(-3).join('\n')); }
  async finish() {
    this.p.stdin.end(); await this.closed; if (this.code !== 0) { this.drop(); throw this.problem(); }
    if (this.tmp) fs.renameSync(this.tmp, this.o.out);
    return this.o.out;
  }
  async abort() { try { this.p.kill('SIGKILL'); } catch (_) {} await this.closed; this.drop(); }
  drop() { if (this.tmp) try { fs.unlinkSync(this.tmp); } catch (_) {} }
}
module.exports = { look, clipFrames, songWav, Export, ffmpegPath, run };
