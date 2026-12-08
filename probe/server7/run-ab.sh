#!/bin/bash
# One-shot comparison inside a throwaway container. Not the live service.
set -euo pipefail
apt-get update
apt-get install -y --no-install-recommends git build-essential
pip install --no-cache-dir \
  "bs-roformer-infer @ git+https://github.com/openmirlab/bs-roformer-infer.git" \
  transkun \
  piano_transcription_inference
pip install --no-cache-dir \
  torch==2.11.0+cu128 torchaudio==2.11.0+cu128 \
  --extra-index-url https://download.pytorch.org/whl/cu128
pip install --no-cache-dir 'numpy>=1.26.4,<2'
python -c "import torch; print('torch', torch.__version__, 'cuda', torch.cuda.is_available())"
python /app/measure_ab.py /work/song.mp3 /work/out
