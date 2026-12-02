"""Master the selected Suno Studio and ElevenLabs WAV exports for Stillwater."""
import argparse
import json
import math
import re
import shutil
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt, resample_poly

ROOT = Path(__file__).resolve().parents[1]
SESSION = ROOT / "docs/production/audio"
DEST = ROOT / "public/audio"
SOURCES = json.loads((SESSION / "sources.json").read_text(encoding="utf-8"))
RATE = 48000


def ffmpeg():
    try:
        from imageio_ffmpeg import get_ffmpeg_exe
        return get_ffmpeg_exe()
    except ImportError:
        return shutil.which("ffmpeg") or "ffmpeg"


def run(args, data=None):
    return subprocess.run([ffmpeg(), "-hide_banner", "-nostdin", *args],
                          input=data, capture_output=True, check=True)


def fresh(output, inputs):
    return output.exists() and output.stat().st_mtime_ns >= max(
        p.stat().st_mtime_ns for p in inputs)


def meters(path):
    result = run(["-i", str(path), "-af", "ebur128=peak=true:framelog=verbose", "-f", "null", "-"])
    summary = result.stderr.decode(errors="replace").rsplit("Summary:", 1)[-1]
    loudness = re.search(r"I:\s+([-\d.]+) LUFS", summary)
    peak = re.search(r"Peak:\s+([-\d.]+) dBFS", summary)
    if not loudness or not peak:
        raise ValueError(f"Cannot measure {path.name}")
    return float(loudness[1]), float(peak[1])


def provider_take(directory, entry, take):
    matches = sorted(directory.glob(f"{entry['prefix']}_#{take}-*.wav"))
    if len(matches) != 1:
        raise ValueError(f"Expected one '{entry['prefix']}' take {take} in {directory}, found {len(matches)}")
    return matches[0]


def load(path):
    signal, rate = sf.read(path, dtype="float32", always_2d=True)
    if rate != RATE:
        factor = math.gcd(rate, RATE)
        signal = resample_poly(signal, RATE // factor, rate // factor, axis=0)
    if not np.isfinite(signal).all():
        raise ValueError(f"Non-finite samples in {path.name}")
    return signal


def encode_array(signal, path, quality):
    channels = signal.shape[1] if signal.ndim == 2 else 1
    run(["-y", "-loglevel", "error", "-f", "f32le", "-ar", str(RATE), "-ac", str(channels),
         "-i", "pipe:0", "-c:a", "libmp3lame", "-q:a", str(quality), str(path)],
        np.asarray(signal, dtype="<f4").tobytes())


def master_score(source, output, entry):
    loudness, peak = meters(source)
    gain = min(-19 - loudness, -1.7 - peak)
    duration = sf.info(source).duration
    # Preserve the performances' own dynamics. The short edge tapers protect
    # the natural pause at a repeat and the join on encoders with delay.
    filters = f"volume={gain:.3f}dB,afade=t=in:d=0.025,afade=t=out:st={duration-.30:.4f}:d=0.30"
    run(["-y", "-loglevel", "error", "-i", str(source), "-af", filters,
         "-map_metadata", "-1", "-metadata", f"title={entry['title']}",
         "-metadata", "album=Stillwater", "-c:a", "libmp3lame", "-q:a", "2", str(output)])
    print(f"Score  {entry['title']:16} {duration:6.2f} s   input {loudness:.1f} LUFS   trim {gain:+.1f} dB")


def master_bed(source, output):
    signal = load(source)
    loudness, peak = meters(source)
    signal *= 10 ** (min(-23 - loudness, -3 - peak) / 20)
    # Bake an overlap between the recording's tail and head. The new start
    # immediately follows that head in the same continuous source recording.
    overlap = min(int(.44 * RATE), len(signal) // 8)
    angle = np.linspace(0, np.pi/2, overlap, dtype="float32")[:, None]
    seam = signal[-overlap:] * np.cos(angle) + signal[:overlap] * np.sin(angle)
    bed = np.concatenate([signal[overlap:-overlap], seam])
    encode_array(bed, output, 3)
    print(f"Bed    {output.stem:16} {len(bed)/RATE:6.2f} s")


def cut_foley(path, name, peak_db, attack_rms_db=None):
    signal = load(path)
    mono = signal.mean(axis=1)
    if np.mean(mono * mono) < .20 * np.mean(signal * signal):
        mono = signal[:, np.argmax(np.mean(signal * signal, axis=0))]
    mono = sosfilt(butter(2, 36, fs=RATE, btype="highpass", output="sos"), mono)
    hop = RATE // 250
    blocks = np.pad(mono, (0, -len(mono) % hop)).reshape(-1, hop)
    levels = np.sqrt(np.mean(blocks * blocks, axis=1))
    loud = levels.max()
    if loud < .00005:
        raise ValueError(f"Silent source take {path.name}")
    begin = max(0, int(np.flatnonzero(levels >= loud * .065)[0]) * hop - 2 * hop)
    end = min(len(mono), (int(np.flatnonzero(levels >= loud * .018)[-1]) + 3) * hop)
    if name == "reel":
        # Use one pawl tooth per crank event. Keep the spring return attached.
        attack = int(np.flatnonzero(levels >= loud * .42)[0]) * hop
        begin = max(begin, attack - hop)
        end = min(end, begin + round(.105 * RATE))
    mono = mono[begin:end].copy()
    fade = min(round(.014 * RATE), len(mono)//3)
    mono[:48] *= np.linspace(0,1,48)
    mono[-fade:] *= np.linspace(1,0,fade)
    mono *= 10 ** (peak_db / 20) / max(.0001, np.abs(mono).max())
    if attack_rms_db is not None:
        # Match the body of short mechanical and water attacks across takes.
        # A static trim keeps each recording's transient and decay intact.
        window = min(len(mono), round(.020 * RATE))
        energy = np.concatenate(([0.0], np.cumsum(mono * mono)))
        attack_rms = np.sqrt(np.max(energy[window:] - energy[:-window]) / window)
        mono *= min(1.0, 10 ** (attack_rms_db / 20) / max(.0001, attack_rms))
    return mono.astype("float32")


def master_bank(directory, force):
    entries = SOURCES["foley"]
    files = {name: [provider_take(directory, entry, n) for n in entry["takes"]]
             for name, entry in entries.items()}
    wave = DEST / "lake-foley.wav"
    catalog = ROOT / "src/foley-cues.json"
    inputs = [p for paths in files.values() for p in paths] + [SESSION / "sources.json", Path(__file__)]
    if not force and all(fresh(out, inputs) for out in (wave, catalog)):
        return
    chunks, cues, offset = [], {}, 0
    guard = np.zeros(round(.035 * RATE), dtype="float32")
    for name, paths in files.items():
        cues[name] = []
        for path in paths:
            cut = cut_foley(path, name, entries[name]["peak"], entries[name].get("attackRms"))
            cues[name].append([offset, len(cut)])
            chunks.extend((cut, guard))
            offset += len(cut) + len(guard)
    sf.write(wave, np.concatenate(chunks), RATE, subtype="PCM_16")
    catalog.write_text(json.dumps({"rate":RATE, "cues":cues}, separators=(",", ":"))+"\n", encoding="utf-8")
    print(f"Foley  {len(entries)} events, {sum(map(len, files.values()))} edited takes, {offset/RATE:.2f} s")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", type=Path, help="Directory containing the selected provider WAV downloads")
    parser.add_argument("--only", choices=["music", "beds", "foley"])
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    for family, folder in [("music", "music"), ("beds", "ambience")]:
        if args.only and args.only != family:
            continue
        target = DEST / folder
        target.mkdir(parents=True, exist_ok=True)
        for name, entry in SOURCES[family].items():
            source = args.sources / entry["source"] if family == "music" else provider_take(args.sources, entry, entry["takes"][0])
            output = target / (name + ".mp3")
            if not args.force and fresh(output, [source, Path(__file__)]):
                continue
            if family == "music":
                master_score(source, output, entry)
            else:
                master_bed(source, output)
    if args.only in (None, "foley"):
        master_bank(args.sources, args.force)
