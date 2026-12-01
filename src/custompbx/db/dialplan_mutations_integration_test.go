//go:build integration

package db

import (
	"custompbx/mainStruct"
	"custompbx/xmlStruct"
	"database/sql"
	"errors"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	_ "github.com/lib/pq"
)

func TestDialplanContextMutationLifecycle(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("TEST_DATABASE_DSN is not configured")
	}
	conn, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	if err = conn.Ping(); err != nil {
		t.Fatal(err)
	}
	db = conn
	InitRootDB()
	InitDialplanDB()

	suffix := strconv.FormatInt(time.Now().UnixNano(), 36)
	instanceID, err := SetFSInstance("dialplan-mutation-" + suffix)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = db.Exec("DELETE FROM fs_instances WHERE id = $1", instanceID)
	})

	contextID, err := SetContext("context-"+suffix, instanceID)
	if err != nil {
		t.Fatal(err)
	}
	updatedName := "context-updated-" + suffix
	if err = RenameContext(contextID, updatedName); err != nil {
		t.Fatal(err)
	}
	var gotName string
	if err = db.QueryRow("SELECT name FROM dialplan_contexts WHERE id = $1", contextID).Scan(&gotName); err != nil {
		t.Fatal(err)
	}
	if gotName != updatedName {
		t.Fatalf("updated context name = %q, want %q", gotName, updatedName)
	}
	if err = DeleteContext(contextID); err != nil {
		t.Fatal(err)
	}
	var count int
	if err = db.QueryRow("SELECT count(*) FROM dialplan_contexts WHERE id = $1", contextID).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 0 {
		t.Fatalf("deleted context %d remains", contextID)
	}
}

func TestDialplanXMLImportIsAtomicAndScopedToInstance(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("TEST_DATABASE_DSN is not configured")
	}
	conn, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	previousDB := db
	db = conn
	t.Cleanup(func() {
		db = previousDB
		_ = conn.Close()
	})
	InitRootDB()
	InitDialplanDB()
	suffix := strconv.FormatInt(time.Now().UnixNano(), 36)
	createInstance := func(name string) int64 {
		t.Helper()
		id, err := SetFSInstance(name + suffix)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _, _ = conn.Exec("DELETE FROM fs_instances WHERE id = $1", id) })
		return id
	}
	instance := createInstance("dialplan-import-")
	other := createInstance("dialplan-import-other-")
	parse := func(raw string) xmlStruct.DialplanImport {
		t.Helper()
		result, err := xmlStruct.ParseDialplanImport(raw)
		if err != nil {
			t.Fatal(err)
		}
		return result
	}

	contexts, err := ImportDialplanXML(instance, 0, parse(`<include><context name="office">
		<extension name="original"><condition field="destination_number" expression="^1000$" mday="1-15">
			<regex field="caller_id_number" expression="^10"/>
			<action application="set" data="test=yes" inline="true"/>
			<anti-action application="hangup"/>
		</condition></extension>
	</context><context name="public"/></include>`))
	if err != nil || len(contexts) != 2 {
		t.Fatalf("import named contexts: %v, %v", contexts, err)
	}
	office := contexts[0]
	original := office.Extensions.GetByName("original")
	if original == nil || original.Position != 1 {
		t.Fatalf("missing initial extension: %+v", original)
	}
	var mday, regex, action string
	var inline bool
	var antiactions int
	err = conn.QueryRow(`SELECT c.mday, r.expression, a.application, a.inline,
		(SELECT count(*) FROM dialplan_antiactions WHERE condition_id = c.id)
		FROM dialplan_conditions c
		JOIN dialplan_regexes r ON r.condition_id = c.id
		JOIN dialplan_actions a ON a.condition_id = c.id WHERE c.extension_id = $1`, original.Id).
		Scan(&mday, &regex, &action, &inline, &antiactions)
	if err != nil || mday != "1-15" || regex != "^10" || action != "set" || !inline || antiactions != 1 {
		t.Fatalf("stored route lost parts: %q %q %q %t %d %v", mday, regex, action, inline, antiactions, err)
	}
	office.Dialplan = &mainStruct.Dialplans{NoProceed: true}
	office.CacheFullXML()
	published := string(office.FullXMLCache.Get())
	for _, value := range []string{`mday="1-15"`, `<regex expression="^10"`, `inline="true"`, `<anti-action application="hangup"`} {
		if !strings.Contains(published, value) {
			t.Fatalf("published XML is missing %s: %s", value, published)
		}
	}

	fragments := parse(`<extension name="second"/><extension name="third"/>`)
	if _, err := ImportDialplanXML(other, office.Id, fragments); !errors.Is(err, ErrDialplanImportTarget) {
		t.Fatalf("foreign instance used target context: %v", err)
	}
	contexts, err = ImportDialplanXML(instance, office.Id, fragments)
	if err != nil || len(contexts) != 1 {
		t.Fatalf("extensions were not appended in XML order: %v, %v", contexts, err)
	}
	second, third := contexts[0].Extensions.GetByName("second"), contexts[0].Extensions.GetByName("third")
	if second == nil || third == nil || second.Position != 2 || third.Position != 3 {
		t.Fatalf("fragment extension positions are incorrect: %v, %v", second, third)
	}
	_, err = ImportDialplanXML(instance, 0, parse(`<context name="rolled-back"><extension name="new"/></context>
		<context name="office"><extension name="original"/></context>`))
	if !errors.Is(err, ErrDialplanImportConflict) {
		t.Fatalf("duplicate definition was accepted: %v", err)
	}
	var rolledBack int
	if err := conn.QueryRow("SELECT count(*) FROM dialplan_contexts WHERE instance_id=$1 AND name='rolled-back'", instance).Scan(&rolledBack); err != nil || rolledBack != 0 {
		t.Fatalf("partial import survived a conflict: %d, %v", rolledBack, err)
	}
}
