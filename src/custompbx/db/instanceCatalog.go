package db

import (
	"context"
	"custompbx/mainStruct"
	"database/sql"
)

type AvailableInstance struct {
	ID          int64  `json:"id"`
	Name        string `json:"name"`
	DisplayName string `json:"display_name"`
	Accent      string `json:"accent"`
	GroupID     int    `json:"group_id"`
	ReadOnly    bool   `json:"read_only"`
}

type InstanceReader struct {
	ID      int64  `json:"id"`
	Login   string `json:"login"`
	Allowed bool   `json:"allowed"`
	Role    string `json:"role"`
	PhoneID int64  `json:"phone_id"`
}

func ListInstanceReaders(ctx context.Context, localID, peerID int64) ([]InstanceReader, error) {
	rows, err := db.QueryContext(ctx, `
		SELECT u.id, u.login, a.user_id IS NOT NULL,
			CASE WHEN a.user_id IS NULL THEN 'none' WHEN a.read_only THEN 'read' ELSE 'manage' END,
			COALESCE(a.phone_user_id, 0)
		FROM web_users u
		LEFT JOIN web_user_instance_access a ON a.user_id = u.id AND a.instance_id = $2
		WHERE u.instance_id = $1 AND u.enabled AND u.group_id IN ($3, $4, $5)
		ORDER BY u.login, u.id
	`, localID, peerID, mainStruct.GetAdminId(), mainStruct.GetManagerId(), mainStruct.GetUserId())
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	readers := []InstanceReader{}
	for rows.Next() {
		var reader InstanceReader
		if err := rows.Scan(&reader.ID, &reader.Login, &reader.Allowed, &reader.Role, &reader.PhoneID); err != nil {
			return nil, err
		}
		readers = append(readers, reader)
	}
	return readers, rows.Err()
}

func SetInstanceReadAccess(ctx context.Context, localID, peerID, userID int64, allowed bool) error {
	role := "none"
	if allowed {
		role = "read"
	}
	return SetInstanceAccess(ctx, localID, peerID, userID, role)
}

func SetInstanceAccess(ctx context.Context, localID, peerID, userID int64, role string) error {
	if role == "none" {
		_, err := db.ExecContext(ctx, `
			DELETE FROM web_user_instance_access a USING web_users u
			WHERE a.user_id = u.id AND u.instance_id = $1 AND a.instance_id = $2 AND u.id = $3
		`, localID, peerID, userID)
		return err
	}
	result, err := db.ExecContext(ctx, `
		INSERT INTO web_user_instance_access (user_id, instance_id, group_id, read_only)
		SELECT u.id, f.id, u.group_id, $7
		FROM web_users u, fs_instances f
		WHERE u.instance_id = $1 AND f.id = $2 AND f.enabled AND u.id = $3
			AND u.enabled AND u.group_id IN ($4, $5, $6)
		ON CONFLICT (user_id, instance_id) DO UPDATE SET group_id = EXCLUDED.group_id, read_only = EXCLUDED.read_only,
			phone_user_id = CASE WHEN EXCLUDED.read_only THEN NULL ELSE web_user_instance_access.phone_user_id END
	`, localID, peerID, userID, mainStruct.GetAdminId(), mainStruct.GetManagerId(), mainStruct.GetUserId(), role != "manage")
	if err != nil {
		return err
	}
	if count, err := result.RowsAffected(); err != nil {
		return err
	} else if count == 0 {
		return sql.ErrNoRows
	}
	return nil
}

func ListAvailableInstances(ctx context.Context, userID int64) ([]AvailableInstance, error) {
	return availableInstances(ctx, userID, nil)
}

func InstanceAccess(ctx context.Context, userID, instanceID int64) (AvailableInstance, error) {
	instances, err := availableInstances(ctx, userID, &instanceID)
	if err != nil || len(instances) == 0 {
		return AvailableInstance{}, err
	}
	return instances[0], nil
}

func availableInstances(ctx context.Context, userID int64, instanceID *int64) ([]AvailableInstance, error) {
	rows, err := db.QueryContext(ctx, `
		SELECT f.id, f.instance_name, f.display_name, f.accent,
			CASE WHEN f.id = u.instance_id THEN u.group_id ELSE GREATEST(u.group_id, a.group_id) END,
			CASE WHEN f.id = u.instance_id THEN false ELSE a.read_only END
		FROM web_users u
		JOIN fs_instances f ON f.enabled
		LEFT JOIN web_user_instance_access a ON a.user_id = u.id AND a.instance_id = f.id
		WHERE u.id = $1 AND u.enabled AND u.group_id IN ($2, $3, $4)
			AND (f.id = u.instance_id OR a.group_id IS NOT NULL)
			AND ($5::bigint IS NULL OR f.id = $5)
		ORDER BY f.id
	`, userID, mainStruct.GetAdminId(), mainStruct.GetManagerId(), mainStruct.GetUserId(), instanceID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	instances := []AvailableInstance{}
	for rows.Next() {
		var instance AvailableInstance
		if err := rows.Scan(&instance.ID, &instance.Name, &instance.DisplayName, &instance.Accent, &instance.GroupID, &instance.ReadOnly); err != nil {
			return nil, err
		}
		instances = append(instances, instance)
	}
	return instances, rows.Err()
}

func UpdateInstanceMetadata(ctx context.Context, id int64, description string, displayName, accent *string) (*mainStruct.FsInstance, error) {
	instance := &mainStruct.FsInstance{Id: id}
	err := db.QueryRowContext(ctx, `
		UPDATE fs_instances SET description = $2,
			display_name = COALESCE($3, display_name), accent = COALESCE($4, accent)
		WHERE id = $1
		RETURNING instance_name, COALESCE(host, ''), COALESCE(port, 0), description,
			enabled, display_name, accent
	`, id, description, displayName, accent).Scan(&instance.Name, &instance.Host, &instance.Port,
		&instance.Description, &instance.Enabled, &instance.DisplayName, &instance.Accent)
	if err != nil {
		return nil, err
	}
	return instance, nil
}
