"""Export typhoon-ai/typhoon-asr-streaming-115m to the sherpa-onnx offline nemo_transducer layout.

Writes encoder.int8.onnx, decoder.int8.onnx, joiner.int8.onnx and tokens.txt to --out
and prints their byte sizes and sha256. Follows sherpa-onnx scripts/nemo/ (export with
NeMo's own exporters, add the metadata sherpa-onnx reads, quantise dynamically to int8).

The encoder is exported in its offline (non-cache) form with one fixed attention context,
[70, 13] by default (about 1 s of look-ahead).

Run: python3 -I export_typhoon.py --out <dir> [--nemo <file>] [--att-left 70 --att-right 13]
"""
import argparse
import hashlib
import json
import os
import sys
import tempfile
from pathlib import Path

REPO = "typhoon-ai/typhoon-asr-streaming-115m"
NEMO_FILE = "typhoon-asr-streaming-115m.nemo"
# The commit this tooling was written and checked against. The .nemo file is a pickle checkpoint,
# so the default download is pinned to it rather than to a branch that can change.
REVISION = "79bd2a9a8923a15c67d36a1497d578c05557d1f6"


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def add_meta(path: Path, meta: dict) -> None:
    import onnx

    model = onnx.load(str(path))
    for key, value in meta.items():
        entry = model.metadata_props.add()
        entry.key = key
        entry.value = str(value)
    onnx.save(model, str(path))


def quantise(src: Path, dst: Path) -> None:
    from onnxruntime.quantization import QuantType, quantize_dynamic

    quantize_dynamic(model_input=str(src), model_output=str(dst), weight_type=QuantType.QInt8)


def write_tokens(model, path: Path) -> int:
    sp = model.tokenizer.tokenizer
    size = sp.get_piece_size()
    with open(path, "w", encoding="utf-8") as f:
        for i in range(size):
            f.write(f"{sp.id_to_piece(i)} {i}\n")
        f.write(f"<blk> {size}\n")
    return size


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--nemo", type=Path, help="a local .nemo file; downloaded from Hugging Face when omitted")
    parser.add_argument("--revision", default=REVISION, help="Hugging Face commit sha to download (default: the pinned one)")
    parser.add_argument("--att-left", type=int, default=70)
    parser.add_argument("--att-right", type=int, default=13)
    args = parser.parse_args()

    import nemo.collections.asr as nemo_asr

    nemo_path = args.nemo
    if nemo_path is None:
        from huggingface_hub import hf_hub_download

        nemo_path = Path(hf_hub_download(REPO, NEMO_FILE, revision=args.revision, local_dir=args.out / "_download"))

    args.out.mkdir(parents=True, exist_ok=True)
    model = nemo_asr.models.ASRModel.restore_from(str(nemo_path), map_location="cpu")
    model.eval()
    model.encoder.set_default_att_context_size([args.att_left, args.att_right])

    meta = {
        "vocab_size": model.decoder.vocab_size,
        # The NeMo preprocessor normalises each mel feature over the utterance (normalize: per_feature).
        # sherpa-onnx only does that when this key says so; without it the features are wrong and
        # decoding returns empty text.
        "normalize_type": "per_feature",
        "pred_rnn_layers": model.decoder.pred_rnn_layers,
        "pred_hidden": model.decoder.pred_hidden,
        "subsampling_factor": 8,
        "model_type": "EncDecRNNTBPEModel",
        "version": "1",
        "is_giga_am": 0,
    }

    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        for name, module in (("encoder", model.encoder), ("decoder", model.decoder), ("joiner", model.joint)):
            fp32 = tmp / f"{name}.onnx"
            module.export(str(fp32))
            if name == "encoder":
                add_meta(fp32, meta)
            quantise(fp32, args.out / f"{name}.int8.onnx")
    write_tokens(model, args.out / "tokens.txt")

    files = {}
    for name in ("encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx", "tokens.txt"):
        p = args.out / name
        files[name] = {"bytes": p.stat().st_size, "sha256": sha256(p)}
        print(f"{files[name]['sha256']}  {files[name]['bytes']:>10}  {name}")
    (args.out / "files.json").write_text(json.dumps(files, indent=2) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
