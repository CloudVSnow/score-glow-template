import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {dirname, join, parse, resolve} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

const root = fileURLToPath(new URL('../', import.meta.url));
const windows = process.platform === 'win32';
const python = process.env.PYTHON || (windows ? 'python' : 'python3');
const fluid = process.env.FLUIDSYNTH_PATH || 'fluidsynth';
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
const probe = process.env.FFPROBE_PATH || 'ffprobe';
const venv = join(root, '.venv', windows ? 'Scripts/python.exe' : 'bin/python');
const soundfont = process.env.SOUNDFONT_PATH;
const tmp = join(root, '.cache', 'tmp');
const cli = join(root, 'node_modules', '@remotion', 'cli', 'remotion-cli.js');
const inbox = join(root, 'input');

function run(executable, args, capture = false) {
  const result = spawnSync(executable, args, {
    cwd: root, env: {...process.env, TMP: tmp, TEMP: tmp, TMPDIR: tmp},
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    encoding: 'utf8', windowsHide: true,
  });
  if (result.error) throw new Error(`Cannot run ${executable}. See the installation section in README.md. ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${executable} exited with status ${result.status}.`);
  return result.stdout;
}

function checkSystem() {
  const missing = [];
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 22) missing.push('Node.js: install Node.js 22 or newer (24 is the tested baseline).');
  const commands = [
    {name: 'Python', exe: python, flag: '--version', setting: 'PYTHON'},
    {name: 'FluidSynth', exe: fluid, flag: '--version', setting: 'FLUIDSYNTH_PATH'},
    {name: 'FFmpeg', exe: ffmpeg, flag: '-version', setting: 'FFMPEG_PATH'},
    {name: 'ffprobe', exe: probe, flag: '-version', setting: 'FFPROBE_PATH'},
  ];
  for (const {name, exe, flag, setting} of commands) {
    const result = spawnSync(exe, [flag], {encoding: 'utf8', timeout: 8000, windowsHide: true});
    if (result.status === 0 && !result.error) {
      console.log(result.stdout.trim().split(/\r?\n/)[0]);
    } else {
      missing.push(`${name}: install it or set ${setting} to its executable's absolute path.`);
    }
  }
  if (!soundfont || !statSync(resolve(soundfont), {throwIfNoEntry: false})?.isFile()) {
    missing.push('Piano SoundFont: set SOUNDFONT_PATH to the absolute path of an installed .sf2 file.');
  }
  if (!existsSync(cli)) missing.push('Project dependencies: run npm ci.');
  return missing;
}

function ensureBrowser() {
  run(process.execPath, [cli, 'browser', 'ensure']);
}

function checkPython() {
  if (!existsSync(venv)) throw new Error('Run npm run setup to create the Python virtual environment.');
  run(venv, ['-c', 'import mido; print("Mido", mido.version_info)']);
}

function build(midi, title, output, {fps, barsPerLine, swapHands, splitPitch = 60}) {
  const work = mkdtempSync(join(root, '.cache', 'render-'));
  const pythonScript = (name, args) => run(venv, [join('scripts', name), ...args]);
  const scoreArgs = [midi, work, '--bars-per-line', String(barsPerLine), '--split-pitch', String(splitPitch)];
  if (swapHands) scoreArgs.push('--swap-hands');
  pythonScript('midi-to-score.py', scoreArgs);
  run(process.execPath, ['scripts/engrave.mjs', work, String(Math.max(1440, barsPerLine * 455))]);
  pythonScript('map-score.py', [work, root, title, String(fps)]);
  const manifest = JSON.parse(readFileSync(join(work, 'frames.json'), 'utf8'));
  const wav = join(work, 'performance.wav');
  const audio = join(root, 'public', 'generated', 'performance.m4a');
  run(fluid, ['-ni', '-g', '1.15', '-r', '48000', '-F', wav, resolve(soundfont), midi]);
  run(ffmpeg, ['-v', 'error', '-y', '-i', wav, '-af', 'apad', '-t', String(manifest.frames / fps), '-c:a', 'aac', '-b:a', '192k', audio]);
  const rendered = join(work, 'video.mp4');
  run(process.execPath, [cli, 'render', 'src/index.tsx', 'ScoreGlow', rendered, '--codec=h264',
    '--audio-codec=aac', '--audio-bitrate=192k', '--pixel-format=yuv420p', '--enforce-audio-track', '--concurrency=6']);
  const info = JSON.parse(run(probe, ['-v', 'error', '-show_streams', '-of', 'json', rendered], true));
  const video = info.streams.find((stream) => stream.codec_type === 'video');
  const audioStream = info.streams.find((stream) => stream.codec_type === 'audio');
  if (video?.width !== 1920 || video?.height !== 1080 || video?.avg_frame_rate !== `${fps}/1`
      || Number(video?.nb_frames) !== manifest.frames
      || !audioStream || Number(audioStream.duration) < manifest.frames / fps - 0.1) {
    throw new Error('Export failed the resolution, frame rate, frame count, or audio duration check.');
  }
  mkdirSync(dirname(output), {recursive: true});
  copyFileSync(rendered, output);
  rmSync(rendered);
  rmSync(wav);
  console.log(`Verified ${output}: 1920x1080, ${fps} fps, ${manifest.frames} frames, ${manifest.notes} notes, ${manifest.systems} score lines, AAC audio.`);
}

function scanInbox() {
  const files = new Map();
  for (const entry of readdirSync(inbox, {withFileTypes: true})) {
    if (!entry.isFile() || !/\.midi?$/i.test(entry.name)) continue;
    const info = statSync(join(inbox, entry.name), {throwIfNoEntry: false});
    if (info?.size) files.set(entry.name, `${info.size}:${info.mtimeMs}`);
  }
  return files;
}

async function processInbox(watch) {
  mkdirSync(inbox, {recursive: true});
  console.log(`${watch ? 'Watching' : 'Checking'} ${inbox} for .mid and .midi files.`);
  const handled = new Map();
  let previous = scanInbox();
  let failed = false;
  do {
    await sleep(1500);
    const current = scanInbox();
    for (const [file, signature] of current) {
      if (previous.get(file) !== signature || handled.get(file) === signature) continue;
      handled.set(file, signature);
      const title = parse(file).name;
      const output = join(root, 'out', `${title}.mp4`);
      if (existsSync(output)) {
        console.log(`Skipping ${file} because ${output} already exists.`);
        continue;
      }
      try {
        build(join(inbox, file), title, output, {fps: 60, barsPerLine: 6, swapHands: false});
      } catch (error) {
        failed = true;
        console.error(`${file}: ${error.message}`);
      }
    }
    previous = current;
  } while (watch);
  if (!handled.size) console.log('No completed MIDI files found. Copy a MIDI into input/, then run npm run make again.');
  if (failed) process.exitCode = 1;
}

try {
  mkdirSync(tmp, {recursive: true});
  const [command, ...args] = process.argv.slice(2);
  if (!['setup', 'doctor', 'demo', 'make', 'watch', 'build'].includes(command)) throw new Error('Use setup, doctor, demo, make, watch, or build.');
  const missing = checkSystem();
  if (command !== 'setup') {
    try {
      checkPython();
    } catch {
      missing.push('Project Python environment: run npm run setup after installing the system tools.');
    }
  }
  if (missing.length) throw new Error(`Setup needed:\n- ${missing.join('\n- ')}\nSee the system dependencies in README.md.`);
  if (command === 'setup') {
    run(python, ['-m', 'venv', '.venv']);
    run(venv, ['-m', 'pip', 'install', '-r', 'requirements.txt']);
    ensureBrowser();
  } else if (command === 'doctor') {
    ensureBrowser();
    console.log('All dependencies are ready.');
  } else {
    if (command === 'demo') {
      const midi = join(root, '.cache', 'demo.mid');
      run(venv, ['scripts/make-demo.py', midi]);
      build(midi, 'Evening Walk', join(root, 'out', 'evening-walk.mp4'),
        {fps: 60, barsPerLine: 3, swapHands: false});
    } else if (command === 'make' || command === 'watch') {
      await processInbox(command === 'watch');
    } else {
      const {values} = parseArgs({args, options: {
        midi: {type: 'string'}, title: {type: 'string'}, out: {type: 'string'},
        fps: {type: 'string', default: '60'}, 'bars-per-line': {type: 'string', default: '6'},
        'split-pitch': {type: 'string', default: '60'},
        'swap-hands': {type: 'boolean', default: false},
      }});
      const {midi, title, out} = values;
      const fps = Number(values.fps);
      const barsPerLine = Number(values['bars-per-line']);
      const splitPitch = Number(values['split-pitch']);
      if (!midi || !title?.trim() || !out || !/\.mp4$/i.test(out) || ![30, 60].includes(fps)
          || !Number.isInteger(barsPerLine) || barsPerLine < 2 || barsPerLine > 8
          || !Number.isInteger(splitPitch) || splitPitch < 1 || splitPitch > 127) {
        throw new Error('Use --midi FILE --title TITLE --out FILE.mp4 [--fps 30|60] [--bars-per-line 2..8] [--split-pitch 1..127] [--swap-hands].');
      }
      build(resolve(midi), title, resolve(out), {fps, barsPerLine, splitPitch, swapHands: values['swap-hands']});
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
