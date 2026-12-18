#!/usr/bin/env sh

set -eu

: "${REDIS_PASSWORD:?REDIS_PASSWORD est requis}"
: "${REDIS_APP_PASSWORD:?REDIS_APP_PASSWORD est requis}"

cat > /tmp/redis.conf <<EOF
bind 0.0.0.0
protected-mode yes
port 6379
appendonly yes
requirepass ${REDIS_PASSWORD}
user default off
user queenbee_app on >${REDIS_APP_PASSWORD} ~* &* +ping +select +info +incr +expire +ttl +del +hset +hgetall +sadd +smembers +zadd +zrevrange +zcard +rpush +lpop +lpos +lrange +llen +hlen +zrange +zrem +eval +get +set +exists +type +hello +auth +client +publish +subscribe +psubscribe +unsubscribe +punsubscribe
EOF

exec redis-server /tmp/redis.conf
