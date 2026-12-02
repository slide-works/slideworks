"""Decode a WAV with an exported model directory using the sherpa-onnx Python package.

Run: python3 -I check_decode.py <model dir> <wav>
The directory holds encoder.int8.onnx, decoder.int8.onnx, joiner.int8.onnx and tokens.txt.
"""
import sys
import wave
from pathlib import Path

import numpy as np
import sherpa_onnx


def read_wav(path: str):
    with wave.open(path, "rb") as w:
        if w.getnchannels() != 1 or w.getsampwidth() != 2:
            raise SystemExit("the WAV must be 16-bit mono")
        rate = w.getframerate()
        data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    return data.astype(np.float32) / 32768.0, rate


def main() -> int:
    if len(sys.argv) != 3:
        raise SystemExit("usage: check_decode.py <model dir> <wav>")
    model_dir = Path(sys.argv[1])
    recognizer = sherpa_onnx.OfflineRecognizer.from_transducer(
        encoder=str(model_dir / "encoder.int8.onnx"),
        decoder=str(model_dir / "decoder.int8.onnx"),
        joiner=str(model_dir / "joiner.int8.onnx"),
        tokens=str(model_dir / "tokens.txt"),
        model_type="nemo_transducer",
        num_threads=2,
    )
    samples, rate = read_wav(sys.argv[2])
    stream = recognizer.create_stream()
    stream.accept_waveform(rate, samples)
    recognizer.decode_stream(stream)
    print(stream.result.text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
