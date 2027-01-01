# syntax=docker/dockerfile:1

# Image **unique** d'easy3d : l'API Rust (HTTP + WebSocket + MCP) et le frontend
# Nuxt (SSR) tournent dans le même conteneur, supervisés par
# `scripts/docker-entrypoint.sh` — voir ce fichier pour le pourquoi.
#
#   docker compose -f docker-compose.yml up --build
#   → interface : http://localhost:3100
#   → API + MCP : http://localhost:3101   (MCP sur /mcp)
#
# Les ports **publiés** sont choisis par `docker-compose.yml` (3100 et 3101) pour
# laisser 3000 et 8090 à un poste de développement local : un `bun run dev` et un
# `cargo run` sur l'hôte ne se marchent donc pas dessus.

# ── 1. Backend (Rust) ──────────────────────────────────────────────────────
FROM rust:1.101-slim-bookworm AS backend

WORKDIR /build/backend

# Les dépendances changent rarement : on les compile seules, à partir d'une
# crate vide. Tant que `backend/Cargo.toml` ne bouge pas, modifier `backend/src/`
# ne les recompile pas. (`Cargo.*` tolère l'absence de `Cargo.lock`, qui n'est
# pas versionné dans ce dépôt.)
#
# `benches/` : le manifeste déclare deux cibles de banc (`[[bench]]`), et Cargo
# refuse un manifeste qui pointe vers un fichier absent — même quand on ne
# construit pas ces cibles. D'où les fichiers vides, remplacés par les vrais
# plus bas.
COPY backend/Cargo.* ./
RUN mkdir -p src benches \
    && printf '' > src/lib.rs \
    && printf 'fn main() {}\n' > src/main.rs \
    && printf '' > benches/formats.rs \
    && printf '' > benches/catalogue.rs \
    && printf '' > benches/auth.rs \
    && cargo build --release

COPY backend/src ./src
# Les bancs ne servent pas à l'image, mais ils font partie du manifeste.
COPY backend/benches ./benches
# Les adresses connues des fournisseurs sont **embarquées** dans le binaire
# (`include_str!`, voir `ai/presets.rs`) : le fichier fait donc partie des
# sources à compiler, pas seulement de l'exécution. Les commentaires du fichier
# partent avec : c'est le mode d'emploi écrit dans le dossier de configuration
# au premier démarrage.
COPY backend/ai-presets.yml ./
# `touch` : les vraies sources doivent paraître plus récentes que la crate vide.
RUN touch src/lib.rs src/main.rs && cargo build --release

# ── 2. Frontend (Nuxt) ─────────────────────────────────────────────────────
FROM oven/bun:1.3.14-slim AS frontend

WORKDIR /build/frontend

# Lockfile versionné : installation reproductible, et la couche reste valide
# tant que les dépendances ne changent pas.
COPY frontend/package.json frontend/bun.lock ./
RUN bun install --frozen-lockfile

COPY frontend/ ./
RUN bun run build

# ── 3. Exécution ───────────────────────────────────────────────────────────
# Base Node (Debian bookworm, comme la compilation du backend : glibc
# compatible) : elle fournit le runtime du serveur SSR et `debian:bookworm-slim`
# apporte `curl` pour le healthcheck.
FROM node:22-bookworm-slim AS runtime

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=backend /build/backend/target/release/easy3d /usr/local/bin/easy3d
COPY --from=frontend --chown=node:node /build/frontend/.output /app/.output
COPY scripts/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

# Deux process, deux ports — donc deux variables de port **distinctes** : le
# backend lit `PORT`, le serveur Nitro lit `NITRO_PORT` (prioritaire sur `PORT`,
# qu'il partage avec la plupart des applications Node).
#
# `NODE_ENV=production` : le build l'est déjà (`bun run build`), mais sans cette
# variable le runtime garde ses heuristiques de développement au démarrage —
# mesuré, ~3,5 Mo de mémoire résidente en moins à l'arrêt, pour une latence
# identique (p50 9,3 ms contre 9,4 ms sur 500 rendus SSR).
ENV PORT=8090 \
    NITRO_PORT=3000 \
    NITRO_HOST=0.0.0.0 \
    MODELS_ROOT=/models \
    NODE_ENV=production \
    NUXT_HPCCAT_API_BASE=http://127.0.0.1:8090

# Arènes du `malloc` de la glibc. Par défaut, chaque thread de Tokio peut ouvrir
# sa propre arène (64 Mo virtuels, et autant de pages réellement touchées) — et
# une arène ne rend jamais ses pages au système : mesuré après un banc à
# 1 000 utilisateurs virtuels, le process Rust passait de 14 Mo à **155 Mo** de
# mémoire résidente, sans jamais redescendre. Avec deux arènes : **116 Mo**
# (−25 %), à débit identique (589 contre 593 requêtes/s, p95 3,21 s contre
# 3,38 s). Une seule arène n'apporte rien de plus (117 Mo, débit un peu
# inférieur) : deux est l'optimum, et c'est aussi le réglage recommandé pour les
# serveurs Node/Rust multi-thread en conteneur.
ENV MALLOC_ARENA_MAX=2

# Arènes du `malloc` de la glibc. Par défaut, chaque thread de Tokio peut ouvrir
# sa propre arène (64 Mo virtuels, et autant de pages réellement touchées) — et
# une arène ne rend jamais ses pages au système : mesuré après un banc à
# 1 000 utilisateurs virtuels, le process Rust passait de 14 Mo à **155 Mo** de
# mémoire résidente, sans jamais redescendre. Avec deux arènes : **116 Mo**
# (−25 %), à débit identique (589 contre 593 requêtes/s, p95 3,21 s contre
# 3,38 s). Une seule arène n'apporte rien de plus (117 Mo, débit un peu
# inférieur) : deux est l'optimum, et c'est aussi le réglage recommandé pour les
# serveurs Node/Rust multi-thread en conteneur.
ENV MALLOC_ARENA_MAX=2

# L'API doit écouter sur toutes les interfaces du conteneur : la publication de
# port (`-p 8090:8090`) ne relaie pas vers la boucle locale. Hors conteneur, la
# valeur par défaut reste 127.0.0.1 (l'API n'a pas d'authentification).
ENV EASY3D_HOST=0.0.0.0

# La configuration doit vivre dans un dossier **existant** : le watcher suit le
# dossier parent du fichier (voir `watch_dir`). Sans ça, le backend chercherait
# `CARGO_MANIFEST_DIR/config.yml`, chemin de compilation absent à l'exécution.
# Le fichier lui-même peut ne pas exister : les défauts s'appliquent, et la page
# `/admin` le crée au premier enregistrement.
ENV EASY3D_CONFIG=/config/config.yml

# Le dossier des modèles arrive par un volume : on l'écrit (aperçus `.easy3d-thumbs/`,
# notes `.easy3d-notes/`), tout comme `/config` que remplit la page `/admin`.
# Les créer ici avec le bon propriétaire initialise les volumes nommés en
# conséquence (Docker recopie contenu **et** droits du dossier de l'image).
RUN mkdir -p /models /config && chown node:node /models /config

USER node
EXPOSE 8090 3000

# Deux process à vérifier, donc deux requêtes. La seconde passe par le proxy
# `/api/health` de Nitro et **non** par la page d'accueil : celle-ci rendait tout
# le HTML (et, au passage, un scan complet du catalogue côté backend) toutes les
# 30 s, soit la moitié du CPU de veille du conteneur. Un rendu SSR cassé se voit
# dans les tests et la CI ; ce que le healthcheck doit dire, c'est que les deux
# process répondent.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -fsS "http://127.0.0.1:${PORT}/health" >/dev/null \
        && curl -fsS "http://127.0.0.1:${NITRO_PORT}/api/health" >/dev/null || exit 1

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
