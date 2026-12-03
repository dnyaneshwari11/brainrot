# ---------- stage 1: build the Python environment ----------
FROM python:3.12-slim AS builder

RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential \
 && rm -rf /var/lib/apt/lists/*

RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

COPY requirements.txt .

# CPU-only PyTorch. The default build on PyPI bundles ~2 GB of CUDA libraries that are
# useless on a VM without a GPU. Installed first so sentence-transformers reuses it.
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu

# Everything else from your requirements.txt (minus its torch pin) plus the production server.
RUN grep -v -i -E '^torch==' requirements.txt > requirements.docker.txt \
 && pip install --no-cache-dir -r requirements.docker.txt gunicorn

# Download the embedding model now, so the running container never has to fetch it.
ENV HF_HOME=/opt/hf
RUN python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('all-MiniLM-L6-v2')" \
 && chmod -R a+rX /opt/hf

# ---------- stage 2: slim runtime image ----------
FROM python:3.12-slim

RUN useradd --create-home --uid 1000 app \
 && mkdir -p /data /app \
 && chown app:app /data /app

COPY --from=builder /opt/venv /opt/venv
COPY --from=builder /opt/hf /opt/hf

ENV PATH="/opt/venv/bin:$PATH" \
    HF_HOME=/opt/hf \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

WORKDIR /app
COPY --chown=app:app . /app

USER app
EXPOSE 5000

# ONE worker on purpose: every worker would load its own copy of the embedding model (RAM),
# and ChromaDB's local files must not be written by several processes at once.
# Threads give concurrency; the long timeout covers big uploads and quiz generation.
CMD ["gunicorn", "app:app", \
     "--bind", "0.0.0.0:5000", \
     "--workers", "1", "--worker-class", "gthread", "--threads", "4", \
     "--timeout", "180", \
     "--access-logfile", "-", "--error-logfile", "-"]
