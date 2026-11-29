# Speech model tooling

`export_typhoon.py` turns `typhoon-ai/typhoon-asr-streaming-115m` (NeMo, CC-BY-4.0) into the
files the app loads with sherpa-onnx's `nemo_transducer` type: `encoder.int8.onnx`,
`decoder.int8.onnx`, `joiner.int8.onnx` and `tokens.txt`. Model files are never committed.

## Run

```bash
uv venv venv && uv pip install --python venv/bin/python -r tools/speech-models/requirements.txt
venv/bin/python -I tools/speech-models/export_typhoon.py --out <dir>          # about 30 s on CPU, plus the 460 MB download
venv/bin/python -I tools/speech-models/check_decode.py <dir> <16-bit mono wav>  # prints Thai text
```

The export prints each file's bytes and sha256 and writes them to `<dir>/files.json`.

How it exports: the cache-aware streaming encoder is exported in its offline form with one fixed
attention context (`--att-left 70 --att-right 13`, about 1 s look-ahead). Metadata sherpa-onnx reads
(`normalize_type=per_feature`, `vocab_size`, `pred_rnn_layers`, `pred_hidden`, `subsampling_factor=8`) is
added to the encoder. The `.nemo` file is a pickle checkpoint: only load the official repo's file.

## Upload (Joel)

```bash
huggingface-cli login
huggingface-cli repo create typhoon-asr-115m-th-sherpa-onnx --type model
huggingface-cli upload <account>/typhoon-asr-115m-th-sherpa-onnx <dir>/encoder.int8.onnx encoder.int8.onnx
huggingface-cli upload <account>/typhoon-asr-115m-th-sherpa-onnx <dir>/decoder.int8.onnx decoder.int8.onnx
huggingface-cli upload <account>/typhoon-asr-115m-th-sherpa-onnx <dir>/joiner.int8.onnx joiner.int8.onnx
huggingface-cli upload <account>/typhoon-asr-115m-th-sherpa-onnx <dir>/tokens.txt tokens.txt
```

Add a model card with the CC-BY-4.0 attribution to `typhoon-ai/typhoon-asr-streaming-115m`. Then take the
commit sha of the repo's latest revision and build each seed URL as
`https://huggingface.co/<account>/typhoon-asr-115m-th-sherpa-onnx/resolve/<sha>/<name>`; check each with `curl -sI`.
The seed entry takes the bytes and sha256 from `files.json`.
