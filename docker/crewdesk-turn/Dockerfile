# crewdesk-turn: coturn for WebRTC relay, with the upstream OpenBot settings (remote/coturn).
# TURN_ALLOW_PRIVATE_PEERS=true relays to private addresses (10/8, 172.16/12, 192.168/16) too, for
# a LAN or single-machine setup. Keep it off on a public server.
FROM docker.io/coturn/coturn:4.17.2-r0
COPY remote/coturn/turnserver.conf /etc/coturn/openbot-public.conf
COPY docker/crewdesk-turn/turnserver-lan.conf /etc/coturn/openbot-lan.conf
COPY remote/coturn/entrypoint.sh /usr/local/bin/openbot-coturn
COPY docker/crewdesk-turn/entrypoint.sh /usr/local/bin/crewdesk-turn
USER root
RUN ln -sf /tmp/crewdesk-turn.conf /etc/coturn/openbot.conf
USER nobody
ENTRYPOINT ["/bin/sh", "/usr/local/bin/crewdesk-turn"]
