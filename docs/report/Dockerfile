FROM debian:13-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979
RUN apt-get update \
  && apt-get install -y --no-install-recommends libreoffice-writer poppler-utils unzip zip fonts-liberation fonts-crosextra-carlito fonts-dejavu-core \
  && rm -rf /var/lib/apt/lists/*
COPY fonts.conf /etc/fonts/local.conf
USER nobody
ENV HOME=/tmp
