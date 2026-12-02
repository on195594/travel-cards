#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

target="HEAD"
skip_tests=false
allow_dirty=false
build_only=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-tests|--no-tests) skip_tests=true; shift ;;
    --allow-dirty) allow_dirty=true; shift ;;
    --build-only) build_only=true; shift ;;
    -h|--help)
      cat <<'EOF'
Usage: ./scripts/deploy.sh [COMMIT|IMAGE] [OPTIONS]

Options:
  --build-only    Build and verify the release image, then exit without deploying
  --skip-tests    Skip pre-deploy isolated tests (test:oauth)
  --allow-dirty   Allow deploying even if git working tree has uncommitted changes
  -h, --help      Show this help message

Environment variables:
  APP_PORT        Host port (default: 3100)
  MEEMO_NETWORK   Meemo backend network (default: meemo_backend)
  EDGE_NETWORK    Edge nginx network (default: nginx-network)
EOF
      exit 0
      ;;
    -*)
      printf 'Unknown option: %s\n' "$1" >&2
      exit 1
      ;;
    *)
      target="$1"
      shift
      ;;
  esac
done

build_dir=""
cleanup() {
  if [[ -n "$build_dir" ]]; then
    rm -rf -- "$build_dir"
  fi
}
trap cleanup EXIT

revision=""
if git rev-parse --verify "${target}^{commit}" >/dev/null 2>&1; then
  revision="$(git rev-parse --verify "${target}^{commit}")"
  short_rev="$(git rev-parse --short "$revision")"
  image="travel-cards:git-${short_rev}"
  legacy_image="travel-cards:git-${revision}"

  if [[ "$allow_dirty" != true && -n "$(git status --porcelain)" ]]; then
    printf 'Error: Working tree has uncommitted changes. Commit/stash them first or use --allow-dirty.\n' >&2
    exit 1
  fi

  if docker image inspect "$image" >/dev/null 2>&1; then
    printf 'Reusing release image %s...\n' "$image"
  elif docker image inspect "$legacy_image" >/dev/null 2>&1; then
    printf 'Tagging existing release image %s as %s...\n' "$legacy_image" "$image"
    docker tag "$legacy_image" "$image"
  else
    printf 'Building immutable release image %s (%s)...\n' "$image" "$revision"
    build_dir="$(mktemp -d "${TMPDIR:-/tmp}/travel-cards-release.XXXXXXXX")"
    git archive --format=tar "$revision" | tar -xf - -C "$build_dir"
    DOCKER_BUILDKIT=1 docker build --build-arg "SOURCE_REVISION=$revision" --tag "$image" "$build_dir"
    rm -rf -- "$build_dir"
    build_dir=""
  fi
elif docker image inspect "$target" >/dev/null 2>&1; then
  image="$target"
else
  printf 'Error: Cannot resolve "%s" as a valid git commit or Docker image.\n' "$target" >&2
  exit 1
fi

actual_revision="$(docker image inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$image")"
if [[ ! "$actual_revision" =~ ^[0-9a-f]{40}$ ]] ||
   [[ -n "$revision" && "$actual_revision" != "$revision" ]]; then
  printf 'Error: Release image %s lacks matching org.opencontainers.image.revision label.\n' "$image" >&2
  exit 1
fi
revision="$actual_revision"

if [[ "$build_only" == true ]]; then
  printf 'Built and verified release image %s (%s)\n' "$image" "$revision"
  exit 0
fi

if [[ "$skip_tests" != true ]]; then
  printf 'Running isolated verification (test:oauth)...\n'
  TRAVEL_CARDS_TEST_IMAGE="$image" npm run test:oauth
fi

app_port="${APP_PORT:-3100}"
meemo_net="${MEEMO_NETWORK:-meemo_backend}"
edge_net="${EDGE_NETWORK:-nginx-network}"

for network in "$meemo_net" "$edge_net"; do
  docker network inspect "$network" >/dev/null 2>&1 || {
    printf 'Error: Required network "%s" does not exist.\n' "$network" >&2
    exit 1
  }
done
if [[ "$(docker inspect mongodb --format '{{.State.Running}}' 2>/dev/null || true)" != true ]]; then
  printf 'Error: Required container "mongodb" is not running.\n' >&2
  exit 1
fi

compose_up() {
  TRAVEL_CARDS_IMAGE="$1" \
  APP_PORT="$app_port" MEEMO_NETWORK="$meemo_net" EDGE_NETWORK="$edge_net" \
    docker compose -p travel-cards -f docker-compose.yml up -d --no-deps --no-build --pull never web
}

TRAVEL_CARDS_IMAGE="$image" \
APP_PORT="$app_port" MEEMO_NETWORK="$meemo_net" EDGE_NETWORK="$edge_net" \
  docker compose -p travel-cards -f docker-compose.yml config --quiet

old_image="$(docker inspect travel-cards-web-1 --format '{{.Config.Image}}' 2>/dev/null || true)"
if [[ -n "$old_image" ]] && ! docker image inspect "$old_image" >/dev/null 2>&1; then
  old_image="$(docker inspect travel-cards-web-1 --format '{{.Image}}' 2>/dev/null || true)"
fi

wait_for_health() {
  local port="$1"
  for _ in {1..30}; do
    if curl --fail --silent --max-time 2 "http://127.0.0.1:${port}/api/health/live" >/dev/null 2>&1 &&
       curl --fail --silent --max-time 2 "http://127.0.0.1:${port}/api/health/ready" >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  return 1
}

printf 'Switching web service to image %s...\n' "$image"
if compose_up "$image" && wait_for_health "$app_port"; then
  printf '\nDeployment successful!\nImage: %s\nRevision: %s\n' "$image" "$revision"
  printf 'Health check: live & ready OK on port %s\n' "$app_port"
else
  printf 'Error: Deployment switch or health verification failed.\n' >&2
  if [[ -z "$old_image" ]]; then
    printf 'No previous container is available for rollback.\n' >&2
  elif compose_up "$old_image" && wait_for_health "$app_port"; then
    printf 'Rollback completed; restored %s.\n' "$old_image" >&2
  else
    printf 'Error: Rollback to %s failed; manual recovery required.\n' "$old_image" >&2
  fi
  exit 1
fi
