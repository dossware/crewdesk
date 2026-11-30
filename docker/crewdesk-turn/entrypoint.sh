#!/bin/sh
# Picks the coturn settings, then starts the upstream OpenBot coturn entrypoint.
set -eu
if [ "${TURN_ALLOW_PRIVATE_PEERS:-false}" = "true" ]; then
  cp /etc/coturn/openbot-lan.conf /tmp/crewdesk-turn.conf
else
  cp /etc/coturn/openbot-public.conf /tmp/crewdesk-turn.conf
fi
exec /bin/sh /usr/local/bin/openbot-coturn
