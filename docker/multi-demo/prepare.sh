#!/bin/sh
set -eu
umask 077

if [ ! -s /peer/backup-token ]; then
    openssl rand -hex 32 > /peer/backup-token.tmp
    mv /peer/backup-token.tmp /peer/backup-token
fi

if [ ! -s /peer/backup-cert.pem ] || [ ! -s /backup/peer-key.pem ]; then
    openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
        -subj /CN=custompbx-backup -addext subjectAltName=DNS:custompbx-backup \
        -keyout /backup/peer-key.pem -out /peer/backup-cert.pem
fi

if [ ! -s /office/config.json ]; then
    sed 's/"pass": "custompbx"/"pass": "local-multi-only"/' /config.example.json > /office/config.json
fi
if [ ! -s /backup/config.json ]; then
    sed -e 's/freeswitch-host/freeswitch-backup/g' \
        -e 's/"pass": "custompbx"/"pass": "local-multi-only"/' \
        -e 's|"cert_path": ""|"cert_path": "/peer/backup-cert.pem"|' \
        -e 's|"key_path": ""|"key_path": "/var/lib/custompbx/peer-key.pem"|' \
        /config.example.json > /backup/config.json.tmp
    mv /backup/config.json.tmp /backup/config.json
fi

sed 's/custompbx-host/custompbx-backup/g' /fs-conf/xml_curl.conf.xml > /backup-fs/xml_curl.conf.xml
sed 's/custompbx-host/custompbx-backup/g' /fs-conf/sofia.conf.xml > /backup-fs/sofia.conf.xml
cat > /backup-fs/event_socket.conf.xml <<'XML'
<configuration name="event_socket.conf" description="Event Socket">
  <settings>
    <param name="nat-map" value="false"/>
    <param name="listen-ip" value="freeswitch-backup"/>
    <param name="listen-port" value="8021"/>
    <param name="password" value="ClueCon"/>
    <param name="apply-inbound-acl" value="localnet.auto"/>
  </settings>
</configuration>
XML
chmod a+r /backup-fs/*.xml
