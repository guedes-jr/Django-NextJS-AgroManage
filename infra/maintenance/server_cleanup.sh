#!/usr/bin/env bash
# Weekly cleanup of the production server (run as root by agromanage-cleanup.timer).
#
# Removes only what the running system does not use and that is rebuilt on demand:
# package caches, leftover project copies/build folders, unused Docker images and old crash
# reports. Never touches the database, backups (apps.backups applies its own retention),
# customer files (media), the live project or the WhatsApp session volumes.
# System logs are capped by journald itself (infra/maintenance/journald-agromanage.conf).
set -uo pipefail

PROJECT_DIR="${PROJECT_DIR:-/var/www/agromanage}"
DEPLOY_USER="${DEPLOY_USER:-deploy}"
COPY_MAX_AGE_DAYS="${COPY_MAX_AGE_DAYS:-7}"
NEXT_CACHE_MAX_MB="${NEXT_CACHE_MAX_MB:-2048}"

log() { echo "[CLEANUP] $*"; }
used() { df --output=used -BM / | tail -1 | tr -dc '0-9'; }
before=$(used)

# 1. Leftover copies of the project (stage/build-fix/temporary build folders such as
#    /var/www/agromanage-oauth.XXXX). The live project is $PROJECT_DIR itself and is never matched.
find /var/www -mindepth 1 -maxdepth 1 -type d -name "$(basename "$PROJECT_DIR")-*" -mtime "+$COPY_MAX_AGE_DAYS" -print0 |
  while IFS= read -r -d '' dir; do
    [ "$dir" = "$PROJECT_DIR" ] && continue
    log "removendo cópia antiga $dir"
    rm -rf --one-file-system -- "$dir"
  done

# 2. Package caches (recreated by the next install).
if id "$DEPLOY_USER" >/dev/null 2>&1; then
  sudo -u "$DEPLOY_USER" -H npm cache clean --force >/dev/null 2>&1 && log "cache do npm limpo"
  rm -rf "/home/$DEPLOY_USER/.cache/pip" && log "cache do pip limpo"
fi
apt-get clean && log "cache do apt limpo"

# 3. Next.js cache: speeds up the next build, but is capped so it cannot grow without limit.
NEXT_CACHE="$PROJECT_DIR/frontend/.next/cache"
if [ -d "$NEXT_CACHE" ]; then
  size=$(du -sm "$NEXT_CACHE" | cut -f1)
  if [ "$size" -gt "$NEXT_CACHE_MAX_MB" ]; then
    rm -rf "$NEXT_CACHE/webpack" && log "cache de build do Next.js (${size} MB) removido; será refeito no próximo build"
  fi
fi

# 4. Docker: images without any container (running or stopped) for 30 days. The WhatsApp
#    container keeps its image; volumes are never pruned.
if command -v docker >/dev/null 2>&1; then
  docker image prune -af --filter "until=720h" >/dev/null && log "imagens Docker sem uso removidas"
  docker builder prune -af --filter "until=720h" >/dev/null 2>&1 || true
fi

# 5. Old crash reports.
find /var/crash -type f -mtime +7 -delete 2>/dev/null || true

after=$(used)
log "concluído: $((before - after)) MB liberados (uso atual: ${after} MB)"
