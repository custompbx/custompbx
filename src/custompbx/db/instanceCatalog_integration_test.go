//go:build integration

package db

import (
	"custompbx/mainStruct"
	"reflect"
	"testing"
)

func TestInstanceCatalogUpgradeAndAccess(t *testing.T) {
	database := migrationTestDB(t)
	for _, instance := range []string{"fs-one", "fs-two", "fs-three"} {
		if _, err := runMigrationPlan(t.Context(), database, instance, schemaMigrations[:6]); err != nil {
			t.Fatal(err)
		}
	}

	migrationTestExec(t, database, `
		UPDATE fs_instances SET description = 'Existing description' WHERE instance_name = 'fs-one';
		INSERT INTO web_users (login, group_id, key, instance_id)
		SELECT 'catalog-user', 1, 'existing-hash', id FROM fs_instances WHERE instance_name = 'fs-one';
	`)
	expectMigrations(t, database, "fs-one", len(schemaMigrations)-6)
	expectMigrations(t, database, "fs-one", 0)

	oldDB := db
	db = database
	t.Cleanup(func() { db = oldDB })
	ctx := t.Context()
	var userID, firstID, secondID int64
	if err := database.QueryRowContext(ctx, `
		SELECT u.id, u.instance_id, f.id FROM web_users u, fs_instances f
		WHERE u.login = 'catalog-user' AND f.instance_name = 'fs-two'
	`).Scan(&userID, &firstID, &secondID); err != nil {
		t.Fatal(err)
	}

	first := AvailableInstance{ID: firstID, Name: "fs-one", GroupID: mainStruct.GetAdminId()}
	second := AvailableInstance{ID: secondID, Name: "fs-two", GroupID: mainStruct.GetUserId(), ReadOnly: true}
	assertCatalog := func(want ...AvailableInstance) {
		t.Helper()
		if want == nil {
			want = []AvailableInstance{}
		}
		got, err := ListAvailableInstances(ctx, userID)
		if err != nil || !reflect.DeepEqual(got, want) {
			t.Fatalf("available instances = %+v, want %+v: %v", got, want, err)
		}
	}
	assertCatalog(first)
	var description string
	if err := database.QueryRowContext(ctx, `SELECT description FROM fs_instances WHERE id = $1`, firstID).Scan(&description); err != nil || description != "Existing description" {
		t.Fatalf("description = %q: %v", description, err)
	}

	migrationTestExec(t, database, `
		INSERT INTO web_user_instance_access (user_id, instance_id, group_id)
		VALUES ($1, $2, $3)
	`, userID, secondID, mainStruct.GetUserId())
	assertCatalog(first, second)

	first.DisplayName, first.Accent = "Телефония СПб", "blue"
	saved, err := UpdateInstanceMetadata(ctx, firstID, description, &first.DisplayName, &first.Accent)
	if err != nil || saved.Id != firstID || saved.Name != first.Name || saved.DisplayName != first.DisplayName || saved.Accent != first.Accent {
		t.Fatalf("updated instance = %+v: %v", saved, err)
	}
	assertCatalog(first, second)
	saved, err = UpdateInstanceMetadata(ctx, firstID, "Updated by old client", nil, nil)
	if err != nil || saved.Description != "Updated by old client" {
		t.Fatalf("description-only update = %+v: %v", saved, err)
	}
	assertCatalog(first, second)

	if err := SetInstanceAccess(ctx, firstID, secondID, userID, "manage"); err != nil {
		t.Fatal(err)
	}
	migrationTestExec(t, database, `UPDATE web_users SET group_id = $1 WHERE id = $2`, mainStruct.GetManagerId(), userID)
	first.GroupID = mainStruct.GetManagerId()
	second.GroupID = mainStruct.GetManagerId()
	second.ReadOnly = false
	assertCatalog(first, second)

	migrationTestExec(t, database, `UPDATE fs_instances SET enabled = false WHERE id = $1`, secondID)
	assertCatalog(first)
	migrationTestExec(t, database, `UPDATE web_users SET enabled = false WHERE id = $1`, userID)
	assertCatalog()
}
