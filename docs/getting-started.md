# Installation and first steps

## Start a local trial

Install Docker with the Compose plugin. The commands below work in a Linux shell, WSL, or PowerShell with Docker Desktop running Linux containers. Run them from the root of the CustomPBX checkout.

```bash
docker compose -f compose.quickstart.yml up --build --wait --wait-timeout 120
```

Docker builds CustomPBX from this checkout and starts it with PostgreSQL 18 and FreeSWITCH. The first build downloads the dependencies. Compose waits for CustomPBX to confirm database and FreeSWITCH ESL connectivity. The configuration and initial credentials are created on first use.

1. Open [https://127.0.0.1:8080/cweb/](https://127.0.0.1:8080/cweb/) and accept the local self-signed certificate.
2. Run the command below to retrieve the generated password. Sign in as `admin`.
3. Open the user menu, select **Profile**, and set a new password. Changing the administrator password removes the initial password file.

```bash
docker compose -f compose.quickstart.yml exec -T custompbx cat /var/lib/custompbx/initial_admin_password
```

This project publishes the web UI on localhost. PostgreSQL, XML Curl, ESL, and the SIP profiles communicate over the Compose network. Use the deployment configuration below to connect SIP phones or trunks from outside that network.

The database starts with a demo CDR table. When `mod_cdr_pg_csv` uses the stock `host=localhost dbname=cdr` setting, CustomPBX points it at the Compose database.

## Check startup and keep your data

| Symptom | What to check |
| --- | --- |
| Port 8080 is in use | Set `CUSTOMPBX_WEB_PORT=18080` in a `.env` beside the Compose file, then rerun the start command and open `https://127.0.0.1:18080/cweb/`. |
| Startup times out | Run `docker compose -f compose.quickstart.yml ps` and `docker compose -f compose.quickstart.yml logs --tail 100 custompbx postgres freeswitch`. |
| The UI loads but a service is disconnected | Open `https://127.0.0.1:8080/readyz`. Its `database` and `esl` fields identify which connection is down. |
| The initial password file is absent | Check that CustomPBX is ready. If the database already has an administrator, sign in with its existing password. |

Stop the services with `docker compose -f compose.quickstart.yml stop`. Run the start command again to rebuild after updating the checkout. The named volumes hold PostgreSQL data, the generated CustomPBX configuration and TLS certificate, and shared recordings. Keep these volumes when recreating containers. The quick-start database belongs to its own Compose project and starts empty.

## Deploy with your own configuration

Use [docker-compose.yml](../docker-compose.yml) to configure SIP/RTP port bindings, credentials, or a public hostname. On a fresh deployment, copy the sample configuration from the repository root.

```bash
test -e docker/config.json || cp docker/config.example.json docker/config.json
```

```powershell
if (-not (Test-Path -LiteralPath 'docker/config.json')) {
    Copy-Item -LiteralPath 'docker/config.example.json' -Destination 'docker/config.json'
}
```

For a shared deployment, replace the sample PostgreSQL credentials in both the Compose environment and `docker/config.json`. Configure the matching ESL password on FreeSWITCH and in `freeswitch.esl.pass`, set TLS certificates, and set the SIP and RTP addresses for your host. The existing PostgreSQL user's password must be changed in PostgreSQL when reusing an initialized volume.

```bash
docker compose up --build -d
docker compose exec -T custompbx cat /app/initial_admin_password
```

To rebuild just the CustomPBX container in this project, run `docker compose up -d --build --no-deps custompbx`.

If you already run FreeSWITCH and PostgreSQL, you can use a [CustomPBX release binary](https://github.com/custompbx/custompbx/releases) or [build it from source](../README.md#build-from-source). Use [config.example.json](../config.example.json) as the starting point. Configure the database connection, set `freeswitch.switchname` to the switch name reported by FreeSWITCH, and configure its ESL host, port, and password. Set `CUSTOMPBX_CONFIG` to the path to your configuration before launching the binary. On a fresh database, the initial administrator password file appears beside that configuration.

Before moving an existing Compose deployment to a new volume or PostgreSQL major version, back up the database from the running PostgreSQL instance and keep the active configuration and recordings. The `postgres-data` volume in the current Compose files starts with an empty PostgreSQL 18 cluster. Restore the backup into that cluster if you are migrating an earlier deployment.

## Connect FreeSWITCH to XML Curl

| Where FreeSWITCH runs | Gateway URL and setup |
| --- | --- |
| Same Docker Compose project | Both Compose files configure access from `freeswitch-host`. The bundled binding uses `https://custompbx-host:8081/conf/config`. Port 8081 stays inside the Compose network. |
| Same host, without Docker | The default bind address is loopback. Use `https://127.0.0.1:8081/conf/config` in your [XML Curl binding](../docker/fs_conf/xml_curl.conf.xml). |
| Separate host or separate Docker network | Configure HTTPS and a shared password using the steps below. |

### Set up a separate FreeSWITCH host

1. Choose a DNS name that FreeSWITCH can reach and provision a TLS certificate for that name. Restrict access to port 8081 to the FreeSWITCH host at your firewall. For a binary installation, set `xml_curl_server.host` to the address facing FreeSWITCH, set `secure` to `true`, configure `cert_path` and `key_path`, and set the service environment variable `CUSTOMPBX_XML_CURL_PASSWORD`. Generate a password dedicated to this connection, for example with `openssl rand -hex 32`.

2. For Docker, save the certificate chain and its private key as `docker/xml-curl-tls/fullchain.pem` and `docker/xml-curl-tls/privkey.pem`. Replace the `xml_curl_server` section in your existing `docker/config.json` with the section below. In the same file, point `freeswitch.esl` at the separate switch and keep `freeswitch.switchname` equal to the name reported by FreeSWITCH.

   ```json
   {
     "xml_curl_server": {
       "route": "/conf/config",
       "host": "0.0.0.0",
       "port": 8081,
       "cert_path": "/etc/custompbx/xml-curl-tls/fullchain.pem",
       "key_path": "/etc/custompbx/xml-curl-tls/privkey.pem",
       "secure": true
     }
   }
   ```

   Set these values in `.env` beside `docker-compose.yml`. Use the address on the Docker host that FreeSWITCH reaches.

   ```dotenv
   CUSTOMPBX_XML_CURL_BIND_IP=192.0.2.10
   CUSTOMPBX_XML_CURL_PASSWORD=replace-with-your-generated-password
   ```

   Start PostgreSQL and CustomPBX with the [remote XML Curl override](../compose.xml-curl-remote.yml).

   ```bash
   docker compose -f docker-compose.yml -f compose.xml-curl-remote.yml up -d --build postgres custompbx
   ```

3. On FreeSWITCH, update `autoload_configs/xml_curl.conf.xml`. Replace the hostname and the password with the values for your deployment. For a private CA, also set `ssl-cacert-file` to its PEM certificate on the FreeSWITCH host. Reload the module with `fs_cli -x "reload mod_xml_curl"` when ready to switch the live binding. If ESL listens on a specific address, pass that address to `fs_cli -H`. [FreeSWITCH XML Curl options](https://developer.signalwire.com/freeswitch/integration/xml-curl/)

   ```xml
   <configuration name="xml_curl.conf" description="CustomPBX XML Curl">
     <bindings>
       <binding name="custompbx">
         <param name="gateway-url" value="https://pbx.example.net:8081/conf/config" bindings="configuration|directory|dialplan"/>
         <param name="gateway-credentials" value="freeswitch:replace-with-your-generated-password"/>
         <param name="auth-scheme" value="=basic"/>
         <param name="enable-cacert-check" value="true"/>
         <param name="enable-ssl-verifyhost" value="true"/>
       </binding>
     </bindings>
   </configuration>
   ```

### Check the connection

For a separate host, run the following command on the FreeSWITCH host. Curl prompts for the XML Curl password. Add `--cacert /path/to/ca.pem` if you use a private CA. The probe checks the URL and authentication without requesting any PBX records.

```bash
curl --user freeswitch --data 'section=probe' --output /dev/null --write-out '%{http_code}\n' https://pbx.example.net:8081/conf/config
```

| Result | What to check |
| --- | --- |
| `200` | HTTPS, the route and authentication work. |
| `401` | Match `CUSTOMPBX_XML_CURL_PASSWORD` with `gateway-credentials` on FreeSWITCH. The username is `freeswitch`. |
| `403` | Check the selected deployment mode. A remote client needs the password setup and an HTTPS URL. In Compose, check that FreeSWITCH shares the network and uses the bundled hostname. |
| `404` | Match the path in `gateway-url` to `xml_curl_server.route`. |
| Connection or certificate error | Check the bind IP, firewall and server logs. Check that the gateway hostname matches the certificate and FreeSWITCH trusts its CA. |

If upgrading an installation that used the previously published port 8081, prepare the remote setup before recreating the CustomPBX container. The bundled Compose binding continues to use the internal URL in the table above.

## Upgrade CustomPBX

Back up the CustomPBX PostgreSQL database before upgrading and keep the existing data volume when recreating the application container. CustomPBX applies pending schema migrations on startup and records them in the database's `schema_migrations` table.

A fresh database gets its tables and indexes in the same transaction as the migration journal. If several CustomPBX processes share the database, they wait for the schema migration lock before loading caches and starting the HTTP servers.

If a migration fails, PostgreSQL rolls back the pending changes and CustomPBX exits before serving requests. Check the CustomPBX log for the migration number and the PostgreSQL error. If legacy web users or settings have no owner and the database contains several FreeSWITCH instances, confirm which instance owns those rows before retrying.

## Configure your first entries

- In **Directory**, create a domain in **Domains**, then select it when adding internal numbers in **Users**. The **Variables** section in each entry offers standard FreeSWITCH variable names and names already used in the current PBX instance. Use **Paste a list** in the **Add** tab to add several numbers.
- In **Dialplan → Contexts**, use **Import from XML** to upload a file or paste a snippet. A document containing `<context>` elements supplies its own context names. For `<extension>` fragments, choose an existing **Target context**. Inside an extension, the condition **Field** suggests caller fields and `${variable}` references. **Actions** and **Antiactions** suggest applications reported by the connected FreeSWITCH instance.
- In **Configuration → Modules**, use **Add configurations** to create empty configs or import settings for selected modules from FreeSWITCH. **Import from XML** accepts configuration XML. **Available modules** shows modules reported by FreeSWITCH. Post-load module entries offer suggestions from that inventory.

## Trace a dialplan call

In **Dialplan → Contexts → Call trace**, enter a caller ID in **From**, a destination number in **To**, or both. Choose **Start trace** and place a test call. The first call matching all filled fields is followed by its channel UUID. Waiting expires after 90 seconds, and capture ends on hangup, when stopped, or after three minutes.

- In internal mode, the trace shows decisions from CustomPBX's Go matcher, including the evaluated fields and the actions or anti-actions it returned.
- In static mode, the trace shows decisions reported by the FreeSWITCH XML dialplan log. Enable FreeSWITCH DEBUG logging and set `freeswitch.esl.collect_logs` to `7` to see those decisions.
- ESL execution events show when an application starts or finishes and its response when FreeSWITCH supplies one. The channel's hangup cause appears in the call summary. Related FreeSWITCH lines are available under **FreeSWITCH log lines**.

## Listen to an active call

In the user monitoring panel, an administrator with a connected web phone can select **Connect** on a user who is in a call. CustomPBX grants one short-lived call to the FreeSWITCH monitoring application. The same button works with static and internal Dialplan, even if the administrator edits or deletes a user extension. Hang up the web phone to stop listening.

## Find commands in FS_CLI

Focus the command field or start typing. FS_CLI loads API commands and their syntax from the connected FreeSWITCH instance using `show api as json`. Use the arrow keys and Enter to insert a suggestion, then enter any arguments and run the command. You can also enter a full command directly. The Dialplan action editor uses the separate `show application` catalog for applications such as `answer` and `playback`.

## Change the CDR source

Save the module and table in **CDR → Settings**. Edit `db-info` in `cdr_pg_csv` or `odbc-dsn` in `odbc_cdr` to change the connection. When you refresh the CDR list, CustomPBX checks the configured connection, table, and columns before switching. If the check fails, the list reports the error. Correct the settings and refresh again to retry.

## Read the dashboard across hosts

The dashboard works with CustomPBX and FreeSWITCH on separate hosts or in separate containers. The source names and connection status identify each side.

- **FreeSWITCH** uses ESL `HEARTBEAT` data for session capacity, session rates and peaks, uptime, and idle CPU. The idle CPU value reflects the operating-system scope visible to FreeSWITCH. It can describe the node when FreeSWITCH runs in a container. The dashboard marks the heartbeat as stale after 65 seconds.
- **CustomPBX** shows Go process CPU, resident memory (RSS), uptime, and goroutines. A process CPU value of 100% represents one logical CPU. **CustomPBX environment** shows the CPU and memory visible to the OS and the filesystem containing the active CustomPBX configuration. Container limits can differ from those environment readings.
- When the HEP listener is running, **CustomPBX** shows the number of queued HEP packets out of 2,048 and the total dropped since the listener started. The counter covers datagrams read by the listener and discarded because the packet was invalid, the queue was full, or the database write failed. Each batch has a 2-second database deadline.
- **Channel activity** shows the latest two minutes sampled while the page is open. Connection gaps appear as missing samples. A zero means the source reported zero.

For FreeSWITCH host memory and filesystems, collect metrics on the switch's host with [Prometheus Node Exporter](https://prometheus.io/docs/guides/node-exporter/). For resource usage and limits of its container, use a container collector such as [cAdvisor](https://github.com/google/cadvisor/blob/master/docs/storage/prometheus.md). These metrics require a separate telemetry source.

## Manage multiple FreeSWITCH instances in one panel

### Try the two-instance demo

Run these commands from the repository root. The demo builds this checkout and starts one PostgreSQL database, two CustomPBX processes, and two FreeSWITCH containers. The web panel is available at `https://localhost:18080/cweb/` with a demo certificate. Both Event Sockets and XML Curl stay inside the Compose network.

```bash
docker compose -f compose.multi-instance.yml up -d --build --wait
docker compose -f compose.multi-instance.yml exec -T custompbx cat /var/lib/custompbx/initial_admin_password
```

Sign in as `admin`. Open **Instances → Read access**, select `freeswitch-backup`, enable access for `admin`, and then select **Manage**. Use **Instances → Edit** to give both switches recognizable display names and colors. The selector next to the CustomPBX logo switches the active instance. **Instances → List** shows ESL status, channel counts, and links to Dashboard and Sofia for both switches. `CUSTOMPBX_MULTI_WEB_PORT` changes the demo's browser port if `18080` is already taken.

### Connect your own instances

1. Run one CustomPBX process per FreeSWITCH. Give each a distinct `freeswitch.switchname`, its own configuration file and storage paths, and its own ESL and XML Curl connection. Point the CustomPBX processes at the same PostgreSQL database. Find the registered IDs with `SELECT id, instance_name FROM fs_instances ORDER BY id;`. Each instance has its own initial administrator on a fresh setup. Use the password file from the CustomPBX process that will serve the panel.
2. Enable `webserver.secure` on the peer and configure a certificate for the hostname the panel will use. Generate a dedicated token per peer, for example with `openssl rand -hex 32`. Install it as a restricted file on the panel and on that peer. Set `CUSTOMPBX_INSTANCE_PEER_TOKEN_FILE` on the peer. Keep the peer's HTTPS port on a network reachable by the panel. Connect FreeSWITCH to its own XML Curl endpoint using the [XML Curl deployment instructions](#connect-freeswitch-to-xml-curl).
3. Set `CUSTOMPBX_INSTANCE_PEERS_FILE` on the panel process. Replace `2` below with the peer instance ID. Use paths visible to that process. For a private CA, set `ca_file` to the trusted CA certificate. Omit it for a certificate trusted by the host's system CA bundle.

   ```json
   {
     "2": {
       "origin": "https://standby.example.net:8080",
       "token_file": "/run/secrets/standby-peer-token",
       "ca_file": "/run/secrets/standby-ca.pem"
     }
   }
   ```

4. Restart the affected CustomPBX processes. In **Instances → Read access**, grant individual panel accounts access to each peer. **Read access** is for monitoring. **Management access** allows changes within the account's existing role. To register the built-in phone on the peer, associate a phone account from that instance in the same access table. The panel loads that account's existing SIP or Verto settings. An active call keeps its original connection while the rest of the panel switches.

The selector stays hidden when the account can open only one instance. The header shows the selected name and accent, and `?instance=` identifies the instance in links. Changing the selection keeps the current section when the account has access to it. Dashboard, Directory, Dialplan, FreeSWITCH modules and configuration, monitoring, FS CLI, CDR, HEP, and logs use the selected station. **Settings** for accounts and the panel stay with the panel. When a managed peer is selected, **Settings → Event socket settings** edits that peer's ESL connection. Restart that station's CustomPBX process to apply the change. Leaving the peer's ESL password blank keeps the current password.

The browser uses one WebSocket to the panel. The panel talks to the peer over authenticated HTTPS for requests and live events. Keep each peer's CDR source and recordings configured on that peer. The panel forwards authorized recording requests to the station that owns the CDR.

The database login used for setup must be able to create and grant the `custompbx_resource` role, or a PostgreSQL administrator can create the non-login role and grant it to that login beforehand. CustomPBX uses the restricted role for instance-owned rows. On an upgrade from an older shared database, legacy Call Center rows with ambiguous ownership require an administrator to assign `pbx_instance_id` before those rows are visible in a multi-instance workspace. Back up the database before upgrading.

If the panel reports an unavailable instance, check its ID in the manifest, the peer's HTTPS listener, the certificate hostname and CA, and the token files on both sides. If the panel can reach the peer and ESL shows **Disconnected**, check that peer's Event Socket host, port, password and FreeSWITCH ACL. Both status indicators use data from the selected instance.
