#!/bin/sh
set -eu
umask 077

for attempt in $(seq 1 60); do
    id=$(psql -XAt -c "SELECT id FROM fs_instances WHERE instance_name = 'freeswitch-backup'" 2>/dev/null || :)
    case "$id" in
      ''|*[!0-9]*) sleep 2 ;;
      *)
        printf '{"%s":{"origin":"https://custompbx-backup:8080","token_file":"/peer/backup-token","ca_file":"/peer/backup-cert.pem"}}\n' "$id" > /peer/peers.json.tmp
        mv /peer/peers.json.tmp /peer/peers.json
        exit 0 ;;
    esac
done
echo "The backup CustomPBX process did not register its FreeSWITCH instance." >&2
exit 1
