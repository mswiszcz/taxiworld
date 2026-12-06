# shellcheck shell=bash

REPO="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"

log() {
  printf '%s\n' "$*" >&2
}

resolve_ref() {
  git -C "$REPO" rev-parse --verify --quiet "$1^{commit}" || {
    log "unknown ref: $1"
    return 2
  }
}
