# syntax=docker/dockerfile:1

FROM python:3.11-slim

WORKDIR /app

# build-essential/libpq-dev/libGL не нужны: psycopg[binary], numpy и trimesh
# используют готовые manylinux-колёса. Кэш apt ускоряет повторные сборки.
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt/lists,sharing=locked \
    apt-get -o Acquire::Retries=3 update \
    && apt-get -o Acquire::Retries=3 install -y --no-install-recommends \
        ca-certificates \
        openssl \
        wget

# GlobalSign roots used by Selectel S3. The chain currently ends at Root R46,
# but older setups may still use Root R6, so install both into the system trust store.
RUN wget -q https://secure.globalsign.com/cacert/rootr46.crt -O /tmp/root-r46.der \
    && openssl x509 -inform der -in /tmp/root-r46.der \
        -out /usr/local/share/ca-certificates/globalsign-root-r46.crt \
    && wget -q https://secure.globalsign.net/cacert/root-r6.crt -O /tmp/root-r6.der \
    && openssl x509 -inform der -in /tmp/root-r6.der \
        -out /usr/local/share/ca-certificates/globalsign-root-r6.crt \
    && update-ca-certificates \
    && mkdir -p /certs \
    && cp /etc/ssl/certs/ca-certificates.crt /certs/root.crt \
    && chmod 644 /certs/root.crt \
    && rm -f /tmp/root-r46.der /tmp/root-r6.der

# Force Python/botocore to use the updated system CA bundle.
ENV SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt \
    REQUESTS_CA_BUNDLE=/etc/ssl/certs/ca-certificates.crt \
    AWS_CA_BUNDLE=/etc/ssl/certs/ca-certificates.crt

COPY requirements.txt ./
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install -r requirements.txt

COPY . .

ENV PYTHONUNBUFFERED=1
EXPOSE 5000

ENTRYPOINT [ "gunicorn" ]
CMD ["--bind", "0.0.0.0:5000", "--workers", "2", "--threads", "4", "--timeout", "120", "wsgi:app"]