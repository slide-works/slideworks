# Speech model tooling

`export_typhoon.py` turns `typhoon-ai/typhoon-asr-streaming-115m` (NeMo, CC-BY-4.0) into the
files the app loads with sherpa-onnx's `nemo_transducer` type: `encoder.int8.onnx`,
`decoder.int8.onnx`, `joiner.int8.onnx` and `tokens.txt`. Model files are never committed.

## Run

```bash
uv venv venv
uv pip install --python venv/bin/python --index-url https://download.pytorch.org/whl/cpu --extra-index-url https://pypi.org/simple torch==2.15.0 torchaudio==2.11.1
uv pip install --python venv/bin/python -r tools/speech-models/requirements.txt
venv/bin/python -I tools/speech-models/export_typhoon.py --out <dir>          # about 30 s on CPU, plus the 460 MB download
venv/bin/python -I tools/speech-models/check_decode.py <dir> <16-bit mono wav>  # prints Thai text
```

The export prints each file's bytes and sha256 and writes them to `<dir>/files.json`.

How it exports: the cache-aware streaming encoder is exported in its offline form with one fixed
attention context (`--att-left 70 --att-right 13`, about 1 s look-ahead). Metadata sherpa-onnx reads
(`normalize_type=per_feature`, `vocab_size`, `pred_rnn_layers`, `pred_hidden`, `subsampling_factor=8`) is
added to the encoder. The `.nemo` file is a pickle checkpoint, so the download is pinned to commit
`79bd2a9a8923a15c67d36a1497d578c05557d1f6` of the official repo (`--revision` overrides it).

## Upload (Joel)

```bash
hf auth login
hf repos create <account>/typhoon-asr-115m-th-sherpa-onnx --repo-type model
hf upload <account>/typhoon-asr-115m-th-sherpa-onnx <dir>/encoder.int8.onnx encoder.int8.onnx
hf upload <account>/typhoon-asr-115m-th-sherpa-onnx <dir>/decoder.int8.onnx decoder.int8.onnx
hf upload <account>/typhoon-asr-115m-th-sherpa-onnx <dir>/joiner.int8.onnx joiner.int8.onnx
hf upload <account>/typhoon-asr-115m-th-sherpa-onnx <dir>/tokens.txt tokens.txt
```

Add a model card with the CC-BY-4.0 attribution to `typhoon-ai/typhoon-asr-streaming-115m`. Then take the
commit sha of the repo's latest revision and build each file URL as
`https://huggingface.co/<account>/typhoon-asr-115m-th-sherpa-onnx/resolve/<sha>/<name>`; check each with `curl -sI`.

## Seed entry

Add one object to `src/contracts/speech-models.seed.json`, shaped exactly like the Parakeet entry
(`parakeet-tdt-0.6b-v3-int8`): `id`, `purpose: "stt"`, `engine: "sherpa-onnx"`, `modelType: "nemo_transducer"`,
`languages: ["th"]`, `files`, `licence: "CC-BY-4.0"`, `active: true`. `files` has four items, roles `encoder`,
`decoder`, `joiner`, `tokens`, each with `name`, `url` (the revision-pinned URL above), `bytes` and `sha256` from
`<dir>/files.json`. Then run `tools/agent/test-dotnet src/SlideWorks.WebApi.Tests "FullyQualifiedName~SpeechModelSeed"`.
