#!/usr/bin/env bash

set -Eeuo pipefail

# Se placer automatiquement à la racine du projet
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

echo "=========================================="
echo " IMPORTATION & DISTRIBUTION QUEENBEE"
echo "=========================================="

# Si Docker Compose est disponible, déléguer au service idempotent data-bootstrap
# qui distribue automatiquement dans PostgreSQL (Merise), MongoDB (115 200 mesures) et Redis.
if command -v docker >/dev/null 2>&1 && [[ -f "docker-compose.yml" ]]; then
    echo "Exécution du service Docker idempotent 'data-bootstrap'..."
    docker compose up --exit-code-from data-bootstrap data-bootstrap
    echo "=========================================="
    echo " IMPORTATION TERMINEE (0 DOUBLON)"
    echo "=========================================="
    exit 0
fi

echo "ERREUR : Docker Compose est requis pour exécuter la distribution automatique."
exit 1
