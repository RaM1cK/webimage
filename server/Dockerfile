FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libgl1 \
    libglib2.0-0 \
    libpq-dev \
    ca-certificates \
    openssl \
    wget \
    && rm -rf /var/lib/apt/lists/*

# Selectel/GlobalSign root CA for S3 SSL verification (if container CA store is insufficient)
RUN mkdir -p /certs \
    && wget https://secure.globalsign.net/cacert/root-r6.crt -O /tmp/root-r6.crt \
    && openssl x509 -inform der -in /tmp/root-r6.crt -out /certs/root.crt \
    && chmod 600 /certs/root.crt \
    && rm -f /tmp/root-r6.crt

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

ENV PYTHONUNBUFFERED=1
EXPOSE 5000

ENTRYPOINT [ "gunicorn" ]
CMD ["--bind", "0.0.0.0:5000", "--workers", "2", "--threads", "4", "--timeout", "120", "wsgi:app"]