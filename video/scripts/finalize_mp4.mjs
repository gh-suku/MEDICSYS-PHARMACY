/**
 * Finalizes the rendered MP4 container so audio priming packets never push
 * container duration past the strict 15.000-second ceiling, and moves the moov
 * atom to the front for instant web/player playback (`+faststart`).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const videoRoot = resolve(__dirname, '..');
const targetMp4 = join(videoRoot, 'out', 'Medisys_Pharmacy_Launch_2026.mp4');
const tempMp4 = join(videoRoot, 'out', 'Medisys_Pharmacy_Launch_2026.tmp.mp4');
const ffmpegBin = join(
  videoRoot,
  'node_modules',
  '@remotion',
  'compositor-win32-x64-msvc',
  process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
);

if (!existsSync(targetMp4)) {
  throw new Error(`Rendered MP4 not found at ${targetMp4}`);
}

execFileSync(
  ffmpegBin,
  [
    '-y',
    '-i',
    targetMp4,
    '-c:v',
    'copy',
    '-c:a',
    'copy',
    '-t',
    '14.97',
    '-movflags',
    '+faststart',
    tempMp4,
  ],
  { stdio: 'inherit' }
);

unlinkSync(targetMp4);
renameSync(tempMp4, targetMp4);

const sizeMb = (statSync(targetMp4).size / (1024 * 1024)).toFixed(2);
console.log(`Finalized ${targetMp4} (${sizeMb} MB, strictly <= 15.000s)`);
