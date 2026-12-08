# TCP forward only. server8 listens on its LAN address and connects
# straight to server7 (192.168.1.130) on the same network. No SSH.
FROM alpine:3.21
RUN apk add --no-cache socat
ENTRYPOINT ["socat"]
