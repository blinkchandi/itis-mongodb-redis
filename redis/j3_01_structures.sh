#!/usr/bin/env bash

set -Eeuo pipefail

CONTAINER="queenbee-redis"

echo "=== Convention de nommage Redis QueenBee ==="
echo "ruche:last:<code>       hachage, dernier etat"
echo "ruche:risques          ensemble trie, priorisation"
echo "visites:file           liste FIFO, travaux a planifier"

docker exec "$CONTAINER" redis-cli DEL ruche:last:RU-0142 ruche:last:RU-0211 ruche:risques visites:file

echo ""
echo "=== Hachages : dernier état des ruches ==="
docker exec "$CONTAINER" redis-cli HSET ruche:last:RU-0142 \
  ruche_id RU-0142 \
  etat bon \
  temperature 34.3 \
  date 2026-12-18T01:00:00Z
docker exec "$CONTAINER" redis-cli EXPIRE ruche:last:RU-0142 3600

docker exec "$CONTAINER" redis-cli HSET ruche:last:RU-0211 \
  ruche_id RU-0211 \
  etat critique \
  temperature 39.2 \
  date 2026-12-18T01:30:00Z
docker exec "$CONTAINER" redis-cli EXPIRE ruche:last:RU-0211 3600

echo ""
echo "=== Ensemble trie : niveau de risque ==="
docker exec "$CONTAINER" redis-cli ZADD ruche:risques 91 RU-0211 72 RU-0142 55 RU-0401
docker exec "$CONTAINER" redis-cli EXPIRE ruche:risques 300

echo ""
echo "=== Liste : file d'attente des visites ==="
docker exec "$CONTAINER" redis-cli RPUSH visites:file RU-0211 RU-0142 RU-0401
docker exec "$CONTAINER" redis-cli EXPIRE visites:file 86400

echo ""
echo "=== Types, valeurs et durées de vie ==="
for key in ruche:last:RU-0142 ruche:last:RU-0211 ruche:risques visites:file; do
  echo "$key"
  docker exec "$CONTAINER" redis-cli TYPE "$key"
  docker exec "$CONTAINER" redis-cli TTL "$key"
done

echo ""
echo "=== Dernier état ==="
docker exec "$CONTAINER" redis-cli HGETALL ruche:last:RU-0211

echo ""
echo "=== Ruches les plus risquees ==="
docker exec "$CONTAINER" redis-cli ZREVRANGE ruche:risques 0 2 WITHSCORES

echo ""
echo "=== Premiere visite de la file ==="
docker exec "$CONTAINER" redis-cli LPOP visites:file
