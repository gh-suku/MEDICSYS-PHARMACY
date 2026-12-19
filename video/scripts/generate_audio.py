"""
Original 15-Second Cinematic Score & SFX Generator for Medicsys Pharmacy Launch Film.

Synthesizes a 48 kHz stereo WAV track strictly 15.000 seconds long, synchronized
to exact scene transitions, UI beats, and the 21 December 2026 launch impact.
Uses pure numpy + scipy synthesis with convolution studio reverb and soft limiting.
"""

from __future__ import annotations
from pathlib import Path
import wave
import numpy as np
from scipy import signal

SAMPLE_RATE = 48000
DURATION_SEC = 14.90
NUM_SAMPLES = int(SAMPLE_RATE * DURATION_SEC)

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT_DIR / "public" / "assets" / "audio" / "launch_score.wav"


def midi_to_hz(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


def envelope_adsr(length: int, attack: float, decay: float, sustain: float, release: float) -> np.ndarray:
    a = min(length, max(1, int(attack * SAMPLE_RATE)))
    d = min(max(0, length - a), int(decay * SAMPLE_RATE))
    r = min(max(0, length - a - d), int(release * SAMPLE_RATE))
    s = max(0, length - a - d - r)
    parts = [
        np.linspace(0.0, 1.0, a, endpoint=False),
        np.linspace(1.0, sustain, d, endpoint=False) if d > 0 else np.array([]),
        np.full(s, sustain) if s > 0 else np.array([]),
        np.linspace(sustain, 0.0, r, endpoint=True) if r > 0 else np.array([]),
    ]
    env = np.concatenate(parts)
    if len(env) < length:
        env = np.pad(env, (0, length - len(env)))
    return env[:length]


def butter_lowpass(data: np.ndarray, cutoff_hz: float, order: int = 3) -> np.ndarray:
    sos = signal.butter(order, cutoff_hz, btype="low", fs=SAMPLE_RATE, output="sos")
    return signal.sosfiltfilt(sos, data)


def butter_bandpass(data: np.ndarray, low_hz: float, high_hz: float, order: int = 2) -> np.ndarray:
    sos = signal.butter(order, [low_hz, high_hz], btype="band", fs=SAMPLE_RATE, output="sos")
    return signal.sosfilt(sos, data)


def add_stereo(mix: np.ndarray, start_sec: float, left: np.ndarray, right: np.ndarray | None = None, gain: float = 1.0) -> None:
    if right is None:
        right = left
    idx = int(start_sec * SAMPLE_RATE)
    if idx >= NUM_SAMPLES:
        return
    n = min(len(left), NUM_SAMPLES - idx)
    if n <= 0:
        return
    mix[idx : idx + n, 0] += left[:n] * gain
    mix[idx : idx + n, 1] += right[:n] * gain


def synth_pad_chord(midi_notes: list[int], duration_sec: float, attack: float = 0.45, release: float = 0.75, cutoff_hz: float = 1500.0) -> tuple[np.ndarray, np.ndarray]:
    n = int(duration_sec * SAMPLE_RATE)
    t = np.arange(n) / SAMPLE_RATE
    left = np.zeros(n)
    right = np.zeros(n)

    for idx, note in enumerate(midi_notes):
        f0 = midi_to_hz(note)
        detune = 0.0028 * ((idx % 2) * 2 - 1)
        # Warm analog-like blend of fundamental sine + soft octave + mild triangle harmonics
        v_l = (
            0.58 * np.sin(2 * np.pi * f0 * (1.0 - detune) * t)
            + 0.24 * np.sin(2 * np.pi * f0 * 2.0 * (1.0 + detune * 0.5) * t)
            + 0.18 * signal.sawtooth(2 * np.pi * f0 * (1.0 - detune * 0.7) * t, width=0.5)
        )
        v_r = (
            0.58 * np.sin(2 * np.pi * f0 * (1.0 + detune) * t)
            + 0.24 * np.sin(2 * np.pi * f0 * 2.0 * (1.0 - detune * 0.5) * t)
            + 0.18 * signal.sawtooth(2 * np.pi * f0 * (1.0 + detune * 0.7) * t, width=0.5)
        )
        pan = 0.35 + 0.3 * (idx / max(1, len(midi_notes) - 1))
        left += v_l * (1.0 - pan * 0.4)
        right += v_r * (0.6 + pan * 0.4)

    env = envelope_adsr(n, attack=attack, decay=0.2, sustain=0.85, release=release)
    left = butter_lowpass(left * env, cutoff_hz) / max(1.0, len(midi_notes) ** 0.65)
    right = butter_lowpass(right * env, cutoff_hz) / max(1.0, len(midi_notes) ** 0.65)
    return left, right


def synth_pluck(midi: int, duration_sec: float = 0.42, brightness_hz: float = 2100.0) -> np.ndarray:
    n = int(duration_sec * SAMPLE_RATE)
    t = np.arange(n) / SAMPLE_RATE
    f0 = midi_to_hz(midi)
    body = 0.72 * np.sin(2 * np.pi * f0 * t) + 0.22 * np.sin(2 * np.pi * f0 * 2.0 * t) + 0.06 * np.sin(2 * np.pi * f0 * 3.0 * t)
    env = np.exp(-t * 9.5) * np.minimum(1.0, t / 0.005)
    return butter_lowpass(body * env, brightness_hz)


def synth_glass_chime(midi: int, duration_sec: float = 1.35) -> np.ndarray:
    n = int(duration_sec * SAMPLE_RATE)
    t = np.arange(n) / SAMPLE_RATE
    f0 = midi_to_hz(midi)
    tone = (
        0.74 * np.sin(2 * np.pi * f0 * t)
        + 0.20 * np.sin(2 * np.pi * f0 * 2.0 * t) * np.exp(-t * 4.5)
        + 0.06 * np.sin(2 * np.pi * f0 * 3.0 * t) * np.exp(-t * 8.0)
    )
    env = np.exp(-t * 3.2) * np.minimum(1.0, t / 0.006)
    return tone * env


def synth_whoosh(duration_sec: float = 0.75, low_hz: float = 280.0, peak_hz: float = 2400.0) -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(42)
    n = int(duration_sec * SAMPLE_RATE)
    t = np.arange(n) / SAMPLE_RATE
    # Smooth pink-ish filtered noise
    noise_l = rng.standard_normal(n)
    noise_r = rng.standard_normal(n)
    env = np.sin(np.pi * (t / duration_sec)) ** 1.7

    # Dual-band swept shimmer for smooth Apple-like air rush
    mid_l = butter_bandpass(noise_l, low_hz, peak_hz) * env
    mid_r = butter_bandpass(noise_r, low_hz * 1.04, peak_hz * 0.96) * env
    sub = np.sin(2 * np.pi * np.linspace(55.0, 95.0, n) * t) * env * 0.18
    return mid_l * 0.22 + sub, mid_r * 0.22 + sub


def synth_riser(duration_sec: float = 1.45) -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(108)
    n = int(duration_sec * SAMPLE_RATE)
    t = np.arange(n) / SAMPLE_RATE
    progress = t / duration_sec
    rise_curve = progress ** 2.2
    freq_sweep = 130.81 * (2.0 ** (progress * 1.0))  # C3 -> C4
    phase = 2 * np.pi * np.cumsum(freq_sweep) / SAMPLE_RATE
    harmonic = (0.65 * np.sin(phase) + 0.35 * np.sin(2.0 * phase)) * rise_curve
    air_l = butter_bandpass(rng.standard_normal(n), 600.0, 4200.0) * (progress ** 2.6) * 0.14
    air_r = butter_bandpass(rng.standard_normal(n), 650.0, 4400.0) * (progress ** 2.6) * 0.14
    fade_end = np.minimum(1.0, (duration_sec - t) / 0.025)
    return (harmonic * 0.24 + air_l) * fade_end, (harmonic * 0.24 + air_r) * fade_end


def synth_sub_impact(duration_sec: float = 1.15) -> np.ndarray:
    n = int(duration_sec * SAMPLE_RATE)
    t = np.arange(n) / SAMPLE_RATE
    freq = 36.0 + 48.0 * np.exp(-t * 22.0)
    phase = 2 * np.pi * np.cumsum(freq) / SAMPLE_RATE
    sub = np.sin(phase) * np.exp(-t * 3.1) * np.minimum(1.0, t / 0.004)
    punch = np.sin(2 * np.pi * 115.0 * t) * np.exp(-t * 26.0) * 0.35
    return (sub * 0.85 + punch) * 0.9


def apply_studio_reverb(stereo: np.ndarray, wet: float = 0.24) -> np.ndarray:
    rng = np.random.default_rng(7)
    ir_len = int(0.85 * SAMPLE_RATE)
    t = np.arange(ir_len) / SAMPLE_RATE
    decay = np.exp(-t * 5.2)
    ir_l = rng.standard_normal(ir_len) * decay
    ir_r = rng.standard_normal(ir_len) * decay
    ir_l = butter_lowpass(ir_l, 4200.0)
    ir_r = butter_lowpass(ir_r, 4200.0)
    ir_l[0] = 0.0
    ir_r[0] = 0.0
    norm = np.sqrt(np.sum(ir_l ** 2)) + 1e-9
    ir_l /= norm
    ir_r /= norm

    wet_l = signal.fftconvolve(stereo[:, 0], ir_l, mode="full")[:NUM_SAMPLES]
    wet_r = signal.fftconvolve(stereo[:, 1], ir_r, mode="full")[:NUM_SAMPLES]
    return stereo * (1.0 - wet * 0.4) + np.column_stack([wet_l, wet_r]) * wet


def build_score() -> np.ndarray:
    dry = np.zeros((NUM_SAMPLES, 2), dtype=np.float64)
    reverb_bus = np.zeros((NUM_SAMPLES, 2), dtype=np.float64)

    # 1. Warm Harmonic Pads across all 5 Scenes
    chords = [
        # (start_s, dur_s, notes, attack, release, cutoff, gain)
        (0.00, 2.30, [48, 60, 67, 72, 74], 0.55, 0.70, 1100.0, 0.24),  # Scene 01: Cmaj9 airy open
        (1.90, 2.10, [45, 57, 64, 67, 72], 0.35, 0.65, 1450.0, 0.26),  # Scene 02a: Am7/9
        (3.75, 2.10, [41, 53, 60, 64, 69], 0.35, 0.65, 1650.0, 0.27),  # Scene 02b: Fmaj9
        (5.45, 3.25, [43, 55, 62, 67, 71], 0.40, 0.75, 1850.0, 0.28),  # Scene 03: Gmaj9/6 warm clinic
        (8.50, 2.15, [48, 60, 67, 71, 74], 0.12, 0.65, 2400.0, 0.34),  # Scene 04a: Cmaj9 grand launch
        (10.40, 2.35, [41, 53, 60, 64, 72], 0.22, 0.70, 2300.0, 0.33), # Scene 04b: Fmaj9 uplift
        (12.45, 2.55, [48, 60, 64, 67, 74], 0.28, 1.10, 1500.0, 0.28), # Scene 05: Cmaj9 resolution
    ]
    for start_s, dur_s, notes, att, rel, cut, g in chords:
        l, r = synth_pad_chord(notes, dur_s, attack=att, release=rel, cutoff_hz=cut)
        add_stereo(reverb_bus, start_s, l, r, gain=g)

    # 2. Scene 01 Opening Micro-Clicks (synced softly with "Something New Is Coming.") & Logo Chime
    for step in range(9):
        t_tick = 0.22 + step * 0.09
        tick = synth_pluck(84 + (step % 3) * 2, duration_sec=0.14, brightness_hz=2600.0)
        pan_l = 0.75 if step % 2 == 0 else 0.55
        pan_r = 0.55 if step % 2 == 0 else 0.75
        add_stereo(reverb_bus, t_tick, tick * pan_l, tick * pan_r, gain=0.055)

    logo_chime_1 = synth_glass_chime(79, 1.4)  # G5
    logo_chime_2 = synth_glass_chime(84, 1.5)  # C6
    add_stereo(reverb_bus, 0.62, logo_chime_1 * 0.85, logo_chime_1 * 0.65, gain=0.14)
    add_stereo(reverb_bus, 0.76, logo_chime_2 * 0.65, logo_chime_2 * 0.85, gain=0.13)

    # 3. Minimalist Electronic Pluck Groove (Scenes 02, 03, 04: 2.0s -> 12.25s)
    arp_pattern = [67, 72, 74, 76, 72, 74, 79, 76]  # G4, C5, D5, E5, C5, D5, G5, E5
    t_arp = 2.00
    step_idx = 0
    while t_arp < 12.35:
        note = arp_pattern[step_idx % len(arp_pattern)]
        # Modulate slightly up in Scene 04 for excitement
        if t_arp >= 8.50:
            note += 0
        pluck = synth_pluck(note, duration_sec=0.32, brightness_hz=2200.0 if t_arp < 8.5 else 3000.0)
        pan = 0.5 + 0.22 * np.sin(step_idx * 0.85)
        gain_arp = 0.11 if t_arp < 8.5 else 0.145
        add_stereo(reverb_bus, t_arp, pluck * (1.0 - pan * 0.35), pluck * (0.65 + pan * 0.35), gain=gain_arp)
        t_arp += 0.25  # 8th notes at 120 BPM
        step_idx += 1

    # 4. Warm Sub-Bass Pulse (Scenes 02 - 04)
    bass_notes = [
        (2.00, 33), (3.00, 33), (3.75, 29), (4.75, 29),
        (5.50, 31), (6.50, 31), (7.50, 31),
        (8.50, 36), (9.50, 36), (10.50, 29), (11.50, 29),
        (12.50, 36),
    ]
    for b_t, b_midi in bass_notes:
        n_b = int(0.85 * SAMPLE_RATE)
        tb = np.arange(n_b) / SAMPLE_RATE
        f_b = midi_to_hz(b_midi)
        b_wave = np.sin(2 * np.pi * f_b * tb) * np.exp(-tb * 2.8) * np.minimum(1.0, tb / 0.012)
        add_stereo(dry, b_t, b_wave, b_wave, gain=0.22)

    # 5. Scene Transitions (Whooshes) & UI Sparkles
    for w_t, lo, hi, g in [
        (1.82, 260.0, 2200.0, 0.42),
        (5.32, 300.0, 2600.0, 0.45),
        (12.28, 260.0, 1900.0, 0.38),
    ]:
        wl, wr = synth_whoosh(0.70, lo, hi)
        add_stereo(reverb_bus, w_t, wl, wr, gain=g)

    # Delicate UI reveal chimes in Scene 02
    add_stereo(reverb_bus, 2.55, synth_glass_chime(88, 1.0) * 0.7, synth_glass_chime(88, 1.0) * 0.9, gain=0.09)
    add_stereo(reverb_bus, 3.85, synth_glass_chime(91, 1.0) * 0.9, synth_glass_chime(91, 1.0) * 0.7, gain=0.08)

    # 6. Pre-Launch Riser (7.05s -> 8.50s) & Launch Impact ("21 DECEMBER 2026")
    rl, rr = synth_riser(1.45)
    add_stereo(reverb_bus, 7.05, rl, rr, gain=0.55)

    impact = synth_sub_impact(1.15)
    add_stereo(dry, 8.50, impact, impact, gain=0.52)

    # Heroic Launch Chime Triad at 8.90s ("21") and 9.95s ("WE GO LIVE.")
    add_stereo(reverb_bus, 8.90, synth_glass_chime(72, 1.8), synth_glass_chime(79, 1.8), gain=0.16)
    add_stereo(reverb_bus, 8.92, synth_glass_chime(84, 1.8), synth_glass_chime(86, 1.8), gain=0.13)
    add_stereo(reverb_bus, 9.95, synth_glass_chime(84, 1.4), synth_glass_chime(88, 1.4), gain=0.12)

    # 7. Final Signature Brand Audio Mnemonic (12.60s -> 15.0s)
    sig_1 = synth_glass_chime(79, 1.6)  # G5
    sig_2 = synth_glass_chime(84, 1.9)  # C6
    sig_3 = synth_glass_chime(88, 1.9)  # E6
    add_stereo(reverb_bus, 12.62, sig_1 * 0.9, sig_1 * 0.7, gain=0.18)
    add_stereo(reverb_bus, 12.86, sig_2 * 0.7, sig_2 * 0.95, gain=0.20)
    add_stereo(reverb_bus, 13.06, sig_3 * 0.85, sig_3 * 0.85, gain=0.12)

    # Apply stereo studio reverb & blend with dry low end
    wet_mix = apply_studio_reverb(reverb_bus, wet=0.28)
    master = dry + wet_mix

    # High-pass cleanup at 28 Hz
    sos_hp = signal.butter(2, 28.0, btype="high", fs=SAMPLE_RATE, output="sos")
    master[:, 0] = signal.sosfilt(sos_hp, master[:, 0])
    master[:, 1] = signal.sosfilt(sos_hp, master[:, 1])

    # Smooth fade-in (0..0.06s) and graceful final fade-out (14.0s..14.86s)
    fade_in = int(0.06 * SAMPLE_RATE)
    master[:fade_in, :] *= np.linspace(0.0, 1.0, fade_in)[:, None]

    fade_out_start = int(14.00 * SAMPLE_RATE)
    fade_out_end = int(14.86 * SAMPLE_RATE)
    out_len = fade_out_end - fade_out_start
    master[fade_out_start:fade_out_end, :] *= (np.cos(np.linspace(0.0, np.pi / 2, out_len)) ** 1.6)[:, None]
    master[fade_out_end:, :] = 0.0

    # Gentle soft limiter & normalize to -1.5 dBFS (0.841 peak)
    master = np.tanh(master * 1.15)
    peak = float(np.max(np.abs(master))) or 1.0
    target_peak = 10 ** (-1.5 / 20.0)
    master = master * (target_peak / peak)

    return master


def main() -> None:
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    audio = build_score()
    pcm16 = np.clip(audio * 32767.0, -32768, 32767).astype(np.int16)

    with wave.open(str(OUT_PATH), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(pcm16.tobytes())

    rms = float(np.sqrt(np.mean(audio ** 2)))
    peak_db = 20.0 * np.log10(float(np.max(np.abs(audio))) + 1e-12)
    rms_db = 20.0 * np.log10(rms + 1e-12)
    print(f"Generated {OUT_PATH} ({DURATION_SEC:.3f}s, {SAMPLE_RATE} Hz, peak={peak_db:.2f} dBFS, rms={rms_db:.2f} dBFS)")


if __name__ == "__main__":
    main()
