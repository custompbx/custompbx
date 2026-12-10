//go:build integration

package db

import (
	"context"
	"custompbx/mainStruct"
	"database/sql"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/custompbx/hepparser"
	_ "github.com/lib/pq"
	"github.com/negbie/sipparser"
)

func TestHEPBatchWriteHonorsDeadlineAndRecovers(t *testing.T) {
	database := migrationTestDB(t)
	expectMigrations(t, database, "hep-schema", len(schemaMigrations))
	oldDB := db
	db = database
	t.Cleanup(func() { db = oldDB })
	migrationTestExec(t, database, "INSERT INTO fs_instances (id, instance_name) VALUES (7, 'hep-test')")
	lockCtx, releaseLock := context.WithTimeout(t.Context(), 5*time.Second)
	defer releaseLock()
	lock, err := database.BeginTx(lockCtx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer lock.Rollback()
	if _, err := lock.ExecContext(t.Context(), "LOCK TABLE hep_packets IN ACCESS EXCLUSIVE MODE"); err != nil {
		t.Fatal(err)
	}
	packet := &hepparser.HEP{Timestamp: time.Now(), SIP: &sipparser.SipMsg{CallID: "hep-deadline-test"}}
	ctx, cancel := context.WithTimeout(t.Context(), 250*time.Millisecond)
	defer cancel()
	if err := SaveHEPPackets(ctx, []*hepparser.HEP{packet}, 7); err == nil || !errors.Is(ctx.Err(), context.DeadlineExceeded) {
		t.Fatalf("write did not stop at the context deadline: write error %v, context error %v", err, ctx.Err())
	}
	if err := lock.Rollback(); err != nil {
		t.Fatal(err)
	}
	if err := SaveHEPPackets(t.Context(), []*hepparser.HEP{packet, nil, packet}, 7); err != nil {
		t.Fatal(err)
	}
	var count int
	if err := database.QueryRowContext(t.Context(), "SELECT count(*) FROM hep_packets WHERE instance_id = 7").Scan(&count); err != nil || count != 2 {
		t.Fatalf("after write recovery: count = %d, want 2; err = %v", count, err)
	}
}

func TestHEPDetailsCallIDsAreParameterized(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("TEST_DATABASE_DSN is not configured")
	}
	conn, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	if err = conn.Ping(); err != nil {
		t.Fatal(err)
	}
	db = conn
	_, err = db.Exec(`DROP TABLE IF EXISTS hep_packets; CREATE TABLE hep_packets (
		hep_timestamp timestamp, hep_dst_ip text, hep_src_ip text, hep_dst_port int,
		hep_src_port int, hep_payload text, sip_first_method text, sip_cseq_method text,
		sip_call_id text, instance_id bigint
	)`)
	if err != nil {
		t.Fatal(err)
	}
	malicious := `call-id'); SELECT pg_sleep(10); --`
	_, err = db.Exec(`INSERT INTO hep_packets VALUES (now(),'dst','src',1,2,'payload','INVITE','INVITE',$1,7)`, malicious)
	if err != nil {
		t.Fatal(err)
	}
	rows, err := GetHEPDetailsList(t.Context(), []string{malicious}, 7)
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 1 {
		t.Fatalf("got %d rows, want 1", len(rows))
	}
}

func TestHEPListAndDetailsUseSameInstance(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("TEST_DATABASE_DSN is not configured")
	}
	conn, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	conn.SetMaxOpenConns(1)
	defer conn.Close()
	oldDB := db
	db = conn
	t.Cleanup(func() { db = oldDB })
	_, err = conn.Exec(`CREATE TEMP TABLE hep_packets (
		hep_timestamp timestamp, sip_first_method text, sip_call_id text,
		hep_dst_ip text, hep_src_ip text, hep_dst_port int, hep_src_port int,
		sip_from_host text, sip_from_user text, sip_uri_user text, sip_uri_host text,
		sip_user_agent text, hep_node_id int, hep_payload text, sip_cseq_method text,
		instance_id bigint
	);
	INSERT INTO hep_packets (hep_timestamp, sip_first_method, sip_call_id, instance_id) VALUES
		('2026-01-05', 'INVITE', 'instance-7', 7),
		('2026-01-06', 'INVITE', 'instance-8', 8),
		('2026-01-07', 'BYE', 'different-method', 7)`)
	if err != nil {
		t.Fatal(err)
	}

	filters := []mainStruct.Filter{{Field: "sip_first_method", Operand: "=", FieldValue: "INVITE"}}
	calls, total, err := GetHEPList(t.Context(), 1, 0, filters, mainStruct.Order{}, 7)
	if err != nil {
		t.Fatal(err)
	}
	if total != 1 || len(calls) != 1 || *calls[0]["sip_call_id"] != "instance-7" || *calls[0]["total"] != int64(1) {
		t.Fatalf("got %v, want only the INVITE for instance 7 with total 1", calls)
	}
	calls, total, err = GetHEPList(t.Context(), 1, 1, filters, mainStruct.Order{}, 7)
	if err != nil || len(calls) != 0 || total != 1 {
		t.Fatalf("out-of-range HEP page: got %d rows, total %d, error %v", len(calls), total, err)
	}

	details, err := GetHEPDetailsList(t.Context(), []string{"instance-7", "instance-8"}, 7)
	if err != nil {
		t.Fatal(err)
	}
	if len(details) != 1 {
		t.Fatalf("got %d detail rows, want 1", len(details))
	}
}

func TestTokenExpiryAndDisabledUsersAreEnforced(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("TEST_DATABASE_DSN is not configured")
	}
	conn, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	if err = conn.Ping(); err != nil {
		t.Fatal(err)
	}
	db = conn
	_, err = db.Exec(`DROP TABLE IF EXISTS web_users_tokens; DROP TABLE IF EXISTS web_users; CREATE TABLE web_users (
		id bigserial PRIMARY KEY, login text, group_id int, sip_id bigint, webrtc_lib text, ws text,
		verto_ws text, stun text, key text, lang int, locale varchar(16) default 'en', avatar text, avatar_format text, enabled boolean,
		instance_id bigint NOT NULL DEFAULT 1
	); CREATE TABLE web_users_tokens (
		id bigserial PRIMARY KEY, user_id bigint REFERENCES web_users(id), token_hash varchar NOT NULL,
		created timestamp DEFAULT now(), purpose varchar DEFAULT 'gui', expires_at timestamp, last_used timestamp
	)`)
	if err != nil {
		t.Fatal(err)
	}
	_, err = db.Exec(`INSERT INTO web_users(id,login,group_id,webrtc_lib,ws,verto_ws,stun,key,lang,locale,avatar,avatar_format,enabled)
		VALUES (1,'admin',1,'sipjs','','','','hash',0,'en','','',true), (2,'disabled',1,'sipjs','','','','hash',0,'en','','',false)`)
	if err != nil {
		t.Fatal(err)
	}
	_, err = db.Exec(`INSERT INTO web_users_tokens(user_id,token_hash,purpose,expires_at) VALUES
		(1,$1,'gui',$3), (1,$2,'gui',$4), (2,$5,'gui',$4)`,
		HashToken("expired"), HashToken("valid"), time.Now().Add(-time.Hour), time.Now().Add(time.Hour), HashToken("disabled"))
	if err != nil {
		t.Fatal(err)
	}

	for _, test := range []struct {
		token string
		id    int64
		valid bool
	}{
		{"expired", 1, false},
		{"disabled", 2, false},
		{"valid", 2, false},
		{"valid", 1, true},
	} {
		group, valid, lookupErr := LookupWebSessionGroup(t.Context(), HashToken(test.token), test.id)
		if lookupErr != nil || valid != test.valid || (valid && group != mainStruct.GetAdminId()) {
			t.Fatalf("unexpected push authorization for user %d: group=%d valid=%t err=%v", test.id, group, valid, lookupErr)
		}
	}
	var lastUsed sql.NullTime
	if err = db.QueryRow(`SELECT last_used FROM web_users_tokens WHERE token_hash=$1`, HashToken("valid")).Scan(&lastUsed); err != nil {
		t.Fatal(err)
	}
	if lastUsed.Valid {
		t.Fatal("passive session check advanced last_used")
	}

	t.Run("token lookup honors deadline while updating last used", func(t *testing.T) {
		lockCtx, releaseLock := context.WithTimeout(t.Context(), 5*time.Second)
		defer releaseLock()
		gate, err := db.BeginTx(lockCtx, nil)
		if err != nil {
			t.Fatal(err)
		}
		defer gate.Rollback()
		if _, err := gate.ExecContext(t.Context(), `SELECT id FROM web_users_tokens WHERE token_hash = $1 FOR UPDATE`, HashToken("valid")); err != nil {
			t.Fatal(err)
		}
		ctx, cancel := context.WithTimeout(t.Context(), 250*time.Millisecond)
		defer cancel()
		if user, err := GetWebUserByToken(ctx, "valid"); user != nil || !errors.Is(err, context.DeadlineExceeded) {
			t.Fatalf("blocked token lookup returned user %v, error %v", user != nil, err)
		}
		if err := gate.Rollback(); err != nil {
			t.Fatal(err)
		}
		var touched sql.NullTime
		if err := db.QueryRowContext(t.Context(), `SELECT last_used FROM web_users_tokens WHERE token_hash = $1`, HashToken("valid")).Scan(&touched); err != nil || touched.Valid {
			t.Fatalf("timed-out token lookup changed last_used: %v, error %v", touched, err)
		}
	})

	for _, token := range []string{"expired", "disabled"} {
		user, lookupErr := GetWebUserByToken(t.Context(), token)
		if lookupErr != nil {
			t.Fatal(lookupErr)
		}
		if user != nil && user.Id != 0 {
			t.Fatalf("token %q authenticated user %+v", token, user)
		}
	}

	user, err := GetWebUserByToken(t.Context(), "valid")
	if err != nil {
		t.Fatal(err)
	}
	if user == nil || user.Id != 1 {
		t.Fatalf("valid token did not authenticate: %+v", user)
	}
	if err = db.QueryRow(`SELECT last_used FROM web_users_tokens WHERE token_hash=$1`, HashToken("valid")).Scan(&lastUsed); err != nil {
		t.Fatal(err)
	}
	if !lastUsed.Valid {
		t.Fatal("valid token last_used was not updated")
	}
}

func TestTokenDeletionIsScopedToRequester(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("TEST_DATABASE_DSN is not configured")
	}
	conn, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	if err = conn.Ping(); err != nil {
		t.Fatal(err)
	}
	db = conn
	_, err = db.Exec(`DROP TABLE IF EXISTS web_users_tokens; DROP TABLE IF EXISTS web_users; CREATE TABLE web_users (
		id bigserial PRIMARY KEY, login text
	); CREATE TABLE web_users_tokens (
		id bigserial PRIMARY KEY, user_id bigint REFERENCES web_users(id), token_hash varchar NOT NULL
	); INSERT INTO web_users(id,login) VALUES (1,'one'), (2,'two');
	INSERT INTO web_users_tokens(id,user_id,token_hash) VALUES (11,1,'one'), (22,2,'two')`)
	if err != nil {
		t.Fatal(err)
	}

	if hash, userID, err := DelWebUserTokenById(t.Context(), 22, 1, false); !errors.Is(err, sql.ErrNoRows) || hash != "" || userID != 0 {
		t.Fatalf("cross-user delete returned hash=%q user=%d error=%v", hash, userID, err)
	}
	var count int
	if err = db.QueryRow(`SELECT count(*) FROM web_users_tokens WHERE id=22`).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 1 {
		t.Fatal("cross-user token was deleted")
	}
	if hash, userID, err := DelWebUserTokenById(t.Context(), 11, 1, false); err != nil || hash != "one" || userID != 1 {
		t.Fatalf("own token delete failed: hash=%q user=%d error=%v", hash, userID, err)
	}
	if hash, userID, err := DelWebUserTokenById(t.Context(), 22, 1, true); err != nil || hash != "two" || userID != 2 {
		t.Fatalf("administrator token delete failed: hash=%q user=%d error=%v", hash, userID, err)
	}
}

func TestLogFilteringAndPagination(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("TEST_DATABASE_DSN is not configured")
	}
	conn, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	if err = conn.Ping(); err != nil {
		t.Fatal(err)
	}
	db = conn
	_, err = db.Exec(`DROP TABLE IF EXISTS freeswitch_logs; CREATE TABLE freeswitch_logs(
		created timestamp DEFAULT now(),
		log_file text,
		log_func text,
		log_line integer,
		log_level integer,
		text_channel integer,
		user_data text,
		body text,
		instance_id bigint NOT NULL
	);
	INSERT INTO freeswitch_logs(created,log_file,log_func,log_line,log_level,text_channel,user_data,body,instance_id) VALUES
		('2026-01-01 00:00:01','a.go','a',10,3,1,'u1','alpha message',11),
		('2026-01-01 00:00:02','b.go','b',20,4,1,'u2','beta message',11),
		('2026-01-01 00:00:03','c.go','c',30,4,1,'u3','beta second',11),
		('2026-01-01 00:00:04','d.go','d',40,4,1,'u4','other instance',12),
		('2026-01-01 00:00:03','e.go','e',50,4,1,'u5','beta same time',11);`)
	if err != nil {
		t.Fatal(err)
	}

	filters := []mainStruct.Filter{{Field: "body", Operand: "LIKE", FieldValue: "beta%"}}
	rows, total, err := GetList(
		t.Context(),
		1,
		1,
		filters,
		mainStruct.Order{Fields: []string{"created"}},
		11,
	)
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 1 {
		t.Fatalf("got %d rows, want 1", len(rows))
	}
	if body := valueAsString(rows[0]["body"]); body != "beta same time" {
		t.Fatalf("unexpected paged body %q", body)
	}
	if total != 3 || valueAsInt64(rows[0][ConstTotal]) != int64(total) {
		t.Fatalf("unexpected total %d", total)
	}
	rows, total, err = GetList(t.Context(), 1, 0, filters, mainStruct.Order{}, 11)
	if err != nil || len(rows) != 1 || valueAsString(rows[0]["body"]) != "beta same time" || total != 3 {
		t.Fatalf("newest log first: got %v, total %d, error %v", rows, total, err)
	}
	rows, total, err = GetList(t.Context(), 1, 3, filters, mainStruct.Order{}, 11)
	if err != nil || len(rows) != 0 || total != 3 {
		t.Fatalf("out-of-range log page: got %d rows, total %d, error %v", len(rows), total, err)
	}
}

func valueAsString(value *interface{}) string {
	if value == nil || *value == nil {
		return ""
	}
	if s, ok := (*value).(string); ok {
		return s
	}
	return ""
}

func valueAsInt64(value *interface{}) int64 {
	if value == nil || *value == nil {
		return 0
	}
	switch v := (*value).(type) {
	case int64:
		return v
	case int:
		return int64(v)
	default:
		return 0
	}
}
