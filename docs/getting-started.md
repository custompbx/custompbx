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

If you already run FreeSWITCH and PostgreSQL, you can use a [CustomPBX release binary](https://github.com/custompbx/custompbx/releases) or [build it from source](../README.md#build-from-source). Use [config.example.json](../config.example.json) as the starting point. Configure the database connection, set `freeswitch.switchname` to the switch name reported by FreeSWITCH, and configure its ESL host, port, and password. Point FreeSWITCH `mod_xml_curl` at the CustomPBX XML Curl route when you are ready to serve managed configuration, Directory, and Dialplan. See the [example XML binding](../docker/fs_conf/xml_curl.conf.xml). Set `CUSTOMPBX_CONFIG` to the path to your configuration before launching the binary. On a fresh database, the initial administrator password file appears beside that configuration.

Before moving an existing Compose deployment to a new volume or PostgreSQL major version, back up the database from the running PostgreSQL instance and keep the active configuration and recordings. The `postgres-data` volume in the current Compose files starts with an empty PostgreSQL 18 cluster. Restore the backup into that cluster if you are migrating an earlier deployment.

## Upgrade CustomPBX

Back up the CustomPBX PostgreSQL database before upgrading and keep the existing data volume when recreating the application container. CustomPBX applies pending schema migrations on startup and records them in the database's `schema_migrations` table.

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

## Find commands in FS_CLI

Focus the command field or start typing. FS_CLI loads API commands and their syntax from the connected FreeSWITCH instance using `show api as json`. Use the arrow keys and Enter to insert a suggestion, then enter any arguments and run the command. You can also enter a full command directly. The Dialplan action editor uses the separate `show application` catalog for applications such as `answer` and `playback`.

## Read the dashboard across hosts

The dashboard works with CustomPBX and FreeSWITCH on separate hosts or in separate containers. The source names and connection status identify each side.

- **FreeSWITCH** uses ESL `HEARTBEAT` data for session capacity, session rates and peaks, uptime, and idle CPU. The idle CPU value reflects the operating-system scope visible to FreeSWITCH. It can describe the node when FreeSWITCH runs in a container. The dashboard marks the heartbeat as stale after 65 seconds.
- **CustomPBX** shows Go process CPU, resident memory (RSS), uptime, and goroutines. A process CPU value of 100% represents one logical CPU. **CustomPBX environment** shows the CPU and memory visible to the OS and the filesystem containing the active CustomPBX configuration. Container limits can differ from those environment readings.
- **Channel activity** shows the latest two minutes sampled while the page is open. Connection gaps appear as missing samples. A zero means the source reported zero.

For FreeSWITCH host memory and filesystems, collect metrics on the switch's host with [Prometheus Node Exporter](https://prometheus.io/docs/guides/node-exporter/). For resource usage and limits of its container, use a container collector such as [cAdvisor](https://github.com/google/cadvisor/blob/master/docs/storage/prometheus.md). These metrics require a separate telemetry source.
