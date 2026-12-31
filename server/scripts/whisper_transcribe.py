import json
import subprocess
import sys
import numpy as np
from faster_whisper import WhisperModel

MODEL_NAME = "base.en"
SAMPLE_RATE = 16000

model = WhisperModel(MODEL_NAME, device="cpu", compute_type="int8")


def decode_audio_ffmpeg(audio_path: str) -> np.ndarray:
    cmd = [
        "ffmpeg",
        "-nostdin",
        "-threads", "0",
        "-i", audio_path,
        "-f", "s16le",
        "-ac", "1",
        "-acodec", "pcm_s16le",
        "-ar", str(SAMPLE_RATE),
        "-",
    ]
    proc = subprocess.run(cmd, capture_output=True, check=True)
    return np.frombuffer(proc.stdout, np.int16).flatten().astype(np.float32) / 32768.0


def transcribe_file(audio_path: str) -> str:
    audio = decode_audio_ffmpeg(audio_path)
    segments, _ = model.transcribe(
        audio,
        beam_size=1,
        vad_filter=True,
        language="en",
    )
    return " ".join(seg.text.strip() for seg in segments if seg.text).strip()


def main():
    # Single-shot CLI mode if a file argument is passed
    if len(sys.argv) >= 2 and sys.argv[1] != "--serve":
        try:
            print(json.dumps({"text": transcribe_file(sys.argv[1])}), flush=True)
        except Exception as exc:
            print(json.dumps({"error": str(exc)}), flush=True)
            sys.exit(1)
        return

    # Persistent warm worker mode: reads JSON {"id": ..., "path": ...} per line
    print(json.dumps({"ready": True}), flush=True)
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req_id = None
        try:
            req = json.loads(line)
            req_id = req.get("id")
            text = transcribe_file(req["path"])
            print(json.dumps({"id": req_id, "text": text}), flush=True)
        except Exception as exc:
            print(json.dumps({"id": req_id, "error": str(exc)}), flush=True)


if __name__ == "__main__":
    main()
