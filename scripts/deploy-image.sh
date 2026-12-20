#!/usr/bin/env bash
# 지정한 이미지 태그(커밋 SHA)로 backend·frontend 컨테이너를 교체한다. 배포와 롤백에 같은 스크립트를 쓴다.
#
# ⚠️ 운영 미검증 스크립트 (AWS 비용 문제로 운영 작업 보류 중에 작성). 운영 재개 후 첫 배포에서 확인할 것.
#
# 사용법 (EC2, docker-compose.yml 이 있는 디렉토리 기준):
#   bash scripts/deploy-image.sh <커밋 SHA 40자>              # 배포: 이미지 받기 → 마이그레이션 → 컨테이너 교체
#   bash scripts/deploy-image.sh --rollback <커밋 SHA 40자>   # 롤백: 마이그레이션 없이 그 이미지로 교체
#   bash scripts/deploy-image.sh --list                       # 배포 기록 (최근 20건)
#   bash scripts/deploy-image.sh --current                    # 지금 떠 있는 컨테이너의 이미지
#
# 롤백: --list 로 직전 정상 배포의 SHA 를 확인한 뒤 --rollback 으로 실행한다.
#
# 주의:
# - 마이그레이션(docker compose run --rm migrate)이 실패하면 컨테이너를 바꾸지 않고 멈춘다. 서버는 이전 이미지로 계속 돈다.
# - 롤백은 이미지만 되돌리고 DB 마이그레이션은 되돌리지 않는다. 되돌린 코드보다 DB 스키마가 앞서 있게 되므로
#   컬럼 삭제처럼 이전 코드와 맞지 않는 마이그레이션(TODO.md H-8) 이후 시점으로는 스키마 호환을 먼저 확인한다.
# - SHA 태그를 붙이기 전(latest 만 있던 때)의 이미지로는 되돌릴 수 없다.

set -euo pipefail

APP_DIR="${APP_DIR:-$HOME/ai-careerhub}"
HISTORY_FILE="${HISTORY_FILE:-$APP_DIR/deploy-history.log}"

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"; }

usage() {
  echo "사용법: bash scripts/deploy-image.sh <커밋 SHA 40자> | --rollback <커밋 SHA 40자> | --list | --current" >&2
}

cd "$APP_DIR"

case "${1:-}" in
  --list)
    if [ -f "$HISTORY_FILE" ]; then
      tail -n 20 "$HISTORY_FILE"
    else
      log "배포 기록이 없습니다: $HISTORY_FILE"
    fi
    exit 0
    ;;
  --current)
    docker compose ps --format '{{.Service}}\t{{.Image}}'
    exit 0
    ;;
  "" | -h | --help)
    usage
    exit 1
    ;;
esac

MODE="deploy"
if [ "$1" = "--rollback" ]; then
  MODE="rollback"
  shift
fi

TAG="${1:-}"
if ! [[ "$TAG" =~ ^[0-9a-f]{40}$ ]]; then
  log "ERROR: 커밋 SHA 40자(소문자 16진수)를 넣으세요: $TAG"
  usage
  exit 1
fi

# docker-compose.yml 의 image 태그가 ${IMAGE_TAG:-latest} 이므로 셸 값이 .env 보다 우선한다
export IMAGE_TAG="$TAG"

PREVIOUS="$(docker compose ps --format '{{.Image}}' backend 2>/dev/null || true)"

log "이미지 받기 ($MODE): $TAG"
# 태그가 Docker Hub 에 없으면 여기서 실패하고, 떠 있는 컨테이너는 그대로 남는다
docker compose pull

if [ "$MODE" = "deploy" ]; then
  log "마이그레이션 (migrate deploy)"
  # 실패하면 set -e 로 여기서 멈춘다 → 서버 컨테이너는 바뀌지 않는다
  docker compose run --rm migrate
else
  log "롤백: 마이그레이션은 실행하지 않습니다 (DB 스키마는 그대로)"
fi

log "컨테이너 교체"
docker compose up -d --remove-orphans

echo "$(date -u '+%Y-%m-%dT%H:%M:%SZ') $MODE $TAG (이전 backend 이미지: ${PREVIOUS:-없음})" >> "$HISTORY_FILE"

# 태그 없는 이미지만 지운다. SHA 태그 이미지는 남으므로 디스크가 차면 오래된 태그를 직접 지운다
docker image prune -f

log "완료. 확인: docker compose ps · docker compose logs --tail 50 backend · curl -fsS https://<도메인>/api/health"
