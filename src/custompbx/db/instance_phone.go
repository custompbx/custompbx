package db

import (
	"context"
	"custompbx/mainStruct"
	"database/sql"
)

type InstancePhoneUser struct {
	ID    int64  `json:"id"`
	Login string `json:"login"`
}

func ListInstancePhoneUsers(ctx context.Context, id int64) ([]InstancePhoneUser, error) {
	rows, err := db.QueryContext(ctx, `
		SELECT id, login FROM web_users WHERE instance_id = $1 AND enabled AND sip_id IS NOT NULL ORDER BY login
	`, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	users := []InstancePhoneUser{}
	for rows.Next() {
		var user InstancePhoneUser
		if err := rows.Scan(&user.ID, &user.Login); err != nil {
			return nil, err
		}
		users = append(users, user)
	}
	return users, rows.Err()
}

func SetInstancePhone(ctx context.Context, panelID, peerID, userID, phoneID int64) error {
	result, err := db.ExecContext(ctx, `
		UPDATE web_user_instance_access a SET phone_user_id = NULLIF($4, 0)
		FROM web_users actor
		WHERE a.user_id = actor.id AND actor.id = $3 AND actor.instance_id = $1 AND a.instance_id = $2
			AND NOT a.read_only AND ($4 = 0 OR EXISTS (
				SELECT 1 FROM web_users phone
				WHERE phone.id = $4 AND phone.instance_id = a.instance_id AND phone.enabled AND phone.sip_id IS NOT NULL
			))
	`, panelID, peerID, userID, phoneID)
	if err != nil {
		return err
	}
	count, err := result.RowsAffected()
	if err == nil && count == 0 {
		return sql.ErrNoRows
	}
	return err
}

func InstancePhoneIdentity(ctx context.Context, actorID, instanceID int64) (*mainStruct.WebUser, error) {
	user := &mainStruct.WebUser{Id: actorID}
	err := db.QueryRowContext(ctx, `
		SELECT phone.sip_id, phone.webrtc_lib, phone.ws, phone.verto_ws, phone.stun
		FROM web_user_instance_access a JOIN web_users phone ON phone.id = a.phone_user_id
		WHERE a.user_id = $1 AND a.instance_id = $2 AND NOT a.read_only
			AND phone.instance_id = a.instance_id AND phone.enabled AND phone.sip_id IS NOT NULL
	`, actorID, instanceID).Scan(&user.SipId, &user.WebRTCLib, &user.Ws, &user.VertoWs, &user.Stun)
	if err != nil {
		return nil, err
	}
	return user, nil
}
