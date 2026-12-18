#!/usr/bin/env bash

set -Eeuo pipefail

CONTAINER="queenbee-mongodb"
SOURCE_DB="queenbee"
TEST_DB="queenbee_test"
ARCHIVE="/tmp/queenbee.backup.archive"

echo "=== Comptage source ==="
docker exec "$CONTAINER" mongosh "$SOURCE_DB" --quiet --eval '
printjson({
  hives: db.hives.countDocuments(),
  inspections: db.inspections.countDocuments(),
  measures: db.measures.countDocuments(),
  users: db.users.countDocuments()
})
'

echo "=== Sauvegarde ==="
docker exec "$CONTAINER" mongodump \
  --db "$SOURCE_DB" \
  --archive="$ARCHIVE" \
  --gzip

echo "=== Remise a zero de la base de test ==="
docker exec "$CONTAINER" mongosh "$TEST_DB" --quiet --eval "db.dropDatabase()"

echo "=== Restauration avec remapping des namespaces ==="
docker exec "$CONTAINER" mongorestore \
  --nsFrom="${SOURCE_DB}.*" \
  --nsTo="${TEST_DB}.*" \
  --archive="$ARCHIVE" \
  --gzip \
  --drop

echo "=== Comptage restaure ==="
docker exec "$CONTAINER" mongosh "$TEST_DB" --quiet --eval '
printjson({
  hives: db.hives.countDocuments(),
  inspections: db.inspections.countDocuments(),
  measures: db.measures.countDocuments(),
  users: db.users.countDocuments()
})
'
