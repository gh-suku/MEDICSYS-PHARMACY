import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const videoRoot = resolve(__dirname, '..');
const mp4Path = join(videoRoot, 'out', 'Medisys_Pharmacy_Launch_2026.mp4');
const ffprobeBin = join(
  videoRoot,
  'node_modules',
  '@remotion',
  'compositor-win32-x64-msvc',
  process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe'
);

if (!existsSync(mp4Path)) {
  throw new Error(`Missing rendered video at ${mp4Path}`);
}

const raw = execFileSync(
  ffprobeBin,
  ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', mp4Path],
  { encoding: 'utf8' }
);
const meta = JSON.parse(raw);
const formatDur = Number(meta.format?.duration || 0);
const videoStream = meta.streams?.find((s) => s.codec_type === 'video');
const audioStream = meta.streams?.find((s) => s.codec_type === 'audio');

const checks = [
  ['format.duration <= 15.0s', formatDur > 0 && formatDur <= 15.0],
  ['video.codec === h264', videoStream?.codec_name === 'h264'],
  ['video.width === 1920', Number(videoStream?.width) === 1920],
  ['video.height === 1080', Number(videoStream?.height) === 1080],
  ['video.fps === 30/1', videoStream?.r_frame_rate === '30/1'],
  ['video.nb_frames <= 450', Number(videoStream?.nb_frames) === 450],
  ['audio.codec === aac', audioStream?.codec_name === 'aac'],
  ['audio.sample_rate === 48000', Number(audioStream?.sample_rate) === 48000],
  ['audio.channels === 2', Number(audioStream?.channels) === 2],
];

for (const [label, ok] of checks) {
  if (!ok) {
    throw new Error(`Verification failed: ${label} (meta=${JSON.stringify({ formatDur, videoStream, audioStream })})`);
  }
}

const bytes = statSync(mp4Path).size;
console.log(
  `Verified Medisys_Pharmacy_Launch_2026.mp4: ${formatDur.toFixed(3)}s, ${videoStream.width}x${videoStream.height}, ${videoStream.r_frame_rate} fps, ${videoStream.nb_frames} frames, ${videoStream.codec_name}+${audioStream.codec_name}, ${(bytes / (1024 * 1024)).toFixed(2)} MB`
);
