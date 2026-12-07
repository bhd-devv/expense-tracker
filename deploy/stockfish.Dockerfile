FROM debian:13-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends stockfish=17-1 socat=1.8.0.3-1+deb13u1 \
    && rm -rf /var/lib/apt/lists/*

USER 65534:65534
ENTRYPOINT ["socat", "TCP-LISTEN:8765,reuseaddr,fork,max-children=2", "EXEC:/usr/games/stockfish"]
