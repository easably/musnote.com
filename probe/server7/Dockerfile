# One image. Python 3.10 so Basic Pitch stays on TFLite, same as api/.
# Demucs and PyTorch CUDA 12.8 live here too: the host split them only
# because Ubuntu's Python is 3.12, and Basic Pitch does not install there.
FROM python:3.10-slim-bookworm

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg libsndfile1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir \
        torch==2.11.0+cu128 torchaudio==2.11.0+cu128 \
        --extra-index-url https://download.pytorch.org/whl/cu128 \
    && pip install --no-cache-dir -r requirements.txt demucs==4.1.0 \
    && pip install --no-cache-dir \
        torch==2.11.0+cu128 torchaudio==2.11.0+cu128 \
        --extra-index-url https://download.pytorch.org/whl/cu128 \
    && python -c "import torch; assert 'cu128' in torch.__version__, torch.__version__"

RUN apt-get update \
    && apt-get install -y --no-install-recommends git build-essential wget \
    && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir \
        "bs-roformer-infer @ git+https://github.com/openmirlab/bs-roformer-infer.git@6e3143f42b20dfaf435fea2aa069b3f6b0f5ca51" \
        transkun \
        piano_transcription_inference \
    && pip install --no-cache-dir \
        torch==2.11.0+cu128 torchaudio==2.11.0+cu128 \
        --extra-index-url https://download.pytorch.org/whl/cu128 \
    && pip install --no-cache-dir 'numpy>=1.26.4,<2'
ENV BS_ROFORMER_MODELS_PATH=/var/cache/roformer
RUN mkdir -p /var/cache/piano /var/cache/roformer \
    && wget -O /var/cache/piano/note_F1=0.9677_pedal_F1=0.9186.pth \
        "https://zenodo.org/record/4034264/files/CRNN_note_F1%3D0.9677_pedal_F1%3D0.9186.pth?download=1" \
    && python -c "from bs_roformer.download import ensure_model_assets; ensure_model_assets('roformer-model-bs-roformer-sw-by-jarredou')"

COPY app.py audio_in.py jobs.py notes.py passes.py readers.py stems.py measure_passes.py ./

ENV DEMUCS_BIN=demucs \
    TORCH_HOME=/var/cache/torch

EXPOSE 8096
CMD ["python", "-m", "uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8096"]
