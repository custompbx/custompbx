package db

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"custompbx/cfg"
	"custompbx/mainStruct"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"time"

	"golang.org/x/crypto/bcrypt"
)

func EnsureInitialAdmin(instanceID int64) error {
	created, err := createInitialAdmin(db, instanceID)
	if err != nil || !created {
		return err
	}
	passwordPath, err := cfg.InitialAdminPasswordPath()
	if err != nil {
		return err
	}
	log.Printf("Initial administrator password written to %s", passwordPath)
	return nil
}

const initialAdminPasswordBytes = 18

func generateInitialAdminPassword() (string, error) {
	random := make([]byte, initialAdminPasswordBytes)
	if _, err := rand.Read(random); err != nil {
		return "", fmt.Errorf("generate initial administrator password: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(random), nil
}

func writeInitialAdminPassword(path, password string) error {
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		return fmt.Errorf("create initial administrator password directory: %w", err)
	}

	temp, err := os.CreateTemp(filepath.Dir(path), ".initial_admin_password-*")
	if err != nil {
		return fmt.Errorf("create initial administrator password file: %w", err)
	}
	tempPath := temp.Name()
	defer os.Remove(tempPath)

	if err = temp.Chmod(0600); err == nil {
		_, err = temp.WriteString(password + "\n")
	}
	if closeErr := temp.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return fmt.Errorf("write initial administrator password file: %w", err)
	}

	// Windows does not replace an existing destination with Rename. A stale
	// bootstrap file is safe to remove here because this function is called
	// only while the database transaction confirms that no administrator
	// exists.
	if err = os.Remove(path); err != nil && !os.IsNotExist(err) {
		return fmt.Errorf("replace initial administrator password file: %w", err)
	}
	if err = os.Rename(tempPath, path); err != nil {
		return fmt.Errorf("publish initial administrator password file: %w", err)
	}
	return nil
}

func createInitialAdmin(database *sql.DB, instanceId int64) (created bool, err error) {
	tx, err := database.Begin()
	if err != nil {
		return false, fmt.Errorf("begin initial administrator transaction: %w", err)
	}
	defer func() {
		if !created || err != nil {
			_ = tx.Rollback()
		}
	}()

	// Serialize first-run initialization across simultaneous application
	// starts. The arbitrary stable key is scoped to this transaction.
	if _, err = tx.Exec(`SELECT pg_advisory_xact_lock(435092548)`); err != nil {
		return false, fmt.Errorf("lock initial administrator creation: %w", err)
	}

	var exists bool
	if err = tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM web_users WHERE group_id = $1 AND instance_id = $2)`,
		mainStruct.GetAdminId(), instanceId).Scan(&exists); err != nil {
		return false, fmt.Errorf("check for existing administrator: %w", err)
	}
	if exists {
		if err = tx.Commit(); err != nil {
			return false, fmt.Errorf("finish administrator check: %w", err)
		}
		return false, nil
	}

	password, err := generateInitialAdminPassword()
	if err != nil {
		return false, err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return false, fmt.Errorf("hash initial administrator password: %w", err)
	}

	if _, err = tx.Exec(
		`INSERT INTO web_users(login, key, group_id, instance_id) VALUES($1, $2, $3, $4)`,
		"admin", string(hash), mainStruct.GetAdminId(), instanceId,
	); err != nil {
		return false, fmt.Errorf("create initial administrator: %w", err)
	}

	passwordPath, err := cfg.InitialAdminPasswordPath()
	if err != nil {
		return false, fmt.Errorf("resolve initial administrator password path: %w", err)
	}
	if err = writeInitialAdminPassword(passwordPath, password); err != nil {
		return false, err
	}
	if err = tx.Commit(); err != nil {
		_ = os.Remove(passwordPath)
		return false, fmt.Errorf("commit initial administrator: %w", err)
	}
	return true, nil
}

func HashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func GetWebUser(login string, instanceId int64) (*mainStruct.WebUser, error) {
	user, err := db.Query(
		`SELECT
					wu.id as id,
					wu.login as login,
					wu.sip_id as sip_id,
					wu.webrtc_lib as webrtc_lib,
					wu.ws as ws,
					wu.verto_ws as verto_ws,
					wu.stun as stun,
					wu.key as key,
					wu.lang as lang,
					wu.locale as locale,
					wu.enabled as enabled
				FROM web_users wu
				WHERE
					wu.login = $1 AND instance_id = $2`,
		login,
		instanceId,
	)
	defer user.Close()
	if err != nil {
		log.Printf("%+v", err)
		return nil, err
	}
	var wUser mainStruct.WebUser
	for user.Next() {
		err := user.Scan(&wUser.Id, &wUser.Login, &wUser.SipId, &wUser.WebRTCLib, &wUser.Ws, &wUser.VertoWs, &wUser.Stun, &wUser.Key, &wUser.Lang, &wUser.Locale, &wUser.Enabled)
		if err != nil {
			log.Printf("%+v", err)
			return nil, err
		}
	}
	return &wUser, nil
}

func GetWebUsers(users *mainStruct.WebUsers, instanceId int64) {
	user, err := db.Query(
		`SELECT
					wu.id as id,
					wu.login as login,
					wu.group_id as group_id,
					wu.sip_id as sip_id,
					wu.webrtc_lib as webrtc_lib,
					wu.ws as ws,
					wu.verto_ws as verto_ws,
					wu.stun as stun,
					wu.key as key,
					wu.lang as lang,
					wu.locale as locale,
					wu.avatar as avatar,
					wu.avatar_format as avatar_format,
					wu.enabled as enabled
				FROM web_users wu
				WHERE instance_id = $1`,
		instanceId,
	)
	if err != nil {
		log.Printf("%+v", err)
		return
	}
	defer user.Close()
	for user.Next() {
		var wUser mainStruct.WebUser
		err := user.Scan(&wUser.Id, &wUser.Login, &wUser.GroupId, &wUser.SipId, &wUser.WebRTCLib, &wUser.Ws, &wUser.VertoWs, &wUser.Stun, &wUser.Key, &wUser.Lang, &wUser.Locale, &wUser.Avatar, &wUser.AvatarFormat, &wUser.Enabled)
		if err != nil {
			log.Printf("%+v", err)
			return
		}
		wUser.Tokens = mainStruct.NewWebUserTokens()
		users.Set(&wUser)
	}
}

func SaveWebUserToken(ctx context.Context, userId int64, tokenValue, purpose string) (mainStruct.WebUserToken, error) {
	if purpose != "gui" && purpose != "api" {
		purpose = "gui"
	}
	var token mainStruct.WebUserToken
	ttl := 24 * time.Hour
	if purpose == "api" {
		ttl = 90 * 24 * time.Hour
	}
	err := db.QueryRowContext(ctx, "INSERT INTO web_users_tokens(user_id, token_hash, purpose, expires_at) values($1, $2, $3, $4) returning id, to_char(created, 'YYYY-MM-DD HH24:MI:SS.MS'), purpose, to_char(expires_at, 'YYYY-MM-DD HH24:MI:SS.MS')", userId, HashToken(tokenValue), purpose, time.Now().Add(ttl)).Scan(&token.Id, &token.Created, &token.Purpose, &token.Expires)
	if err != nil {
		return mainStruct.WebUserToken{}, err
	}

	token.Token = tokenValue
	return token, err
}

func DelWebUserToken(ctx context.Context, userId int64, token string) error {
	_, err := db.ExecContext(ctx, "DELETE FROM web_users_tokens WHERE user_id = $1 AND token_hash = $2", userId, HashToken(token))
	return err
}

func DelWebUserTokenById(ctx context.Context, id, requesterUserID int64, allowAnyUser bool) (string, int64, error) {
	var tokenHash string
	var userId int64
	err := db.QueryRowContext(ctx,
		"DELETE FROM web_users_tokens WHERE id = $1 AND ($2 OR user_id = $3) RETURNING COALESCE(token_hash::text, ''), user_id",
		id,
		allowAnyUser,
		requesterUserID,
	).Scan(&tokenHash, &userId)
	if err != nil {
		return "", 0, err
	}
	return tokenHash, userId, nil
}

// LookupWebSessionGroup checks a socket's session without updating last_used
// for passive delivery. The caller supplies the hash bound at sign-in.
func LookupWebSessionGroup(ctx context.Context, tokenHash string, userID int64) (int, bool, error) {
	return lookupWebSessionGroup(ctx, tokenHash, userID, nil)
}

// LookupWebSessionGroupForInstance also checks which FreeSWITCH instance owns the user.
func LookupWebSessionGroupForInstance(ctx context.Context, tokenHash string, userID, instanceID int64) (int, bool, error) {
	return lookupWebSessionGroup(ctx, tokenHash, userID, &instanceID)
}

func lookupWebSessionGroup(ctx context.Context, tokenHash string, userID int64, instanceID *int64) (groupID int, valid bool, err error) {
	err = db.QueryRowContext(ctx, `
		SELECT wu.group_id
		FROM web_users_tokens wt JOIN web_users wu ON wu.id = wt.user_id
		WHERE wt.token_hash = $1 AND wt.user_id = $2 AND wu.enabled
		  AND ($3::bigint IS NULL OR wu.instance_id = $3)
		  AND (wt.expires_at IS NULL OR wt.expires_at > now())
	`, tokenHash, userID, instanceID).Scan(&groupID)
	if err == sql.ErrNoRows {
		return 0, false, nil
	}
	return groupID, err == nil, err
}

func GetWebUserByToken(ctx context.Context, token string) (*mainStruct.WebUser, error) {
	return getWebUserByToken(ctx, token, nil)
}

func GetWebUserByTokenForInstance(ctx context.Context, token string, instanceID int64) (*mainStruct.WebUser, error) {
	return getWebUserByToken(ctx, token, &instanceID)
}

func getWebUserByToken(ctx context.Context, token string, instanceID *int64) (*mainStruct.WebUser, error) {
	var wUser mainStruct.WebUser
	err := db.QueryRowContext(ctx,
		`WITH valid_token AS (
			UPDATE web_users_tokens wt SET last_used=now()
			FROM web_users wu
			WHERE wt.token_hash=$1
				AND (wt.expires_at IS NULL OR wt.expires_at > now())
				AND wu.id = wt.user_id
				AND wu.enabled = TRUE
				AND ($2::bigint IS NULL OR wu.instance_id = $2)
			RETURNING wt.user_id
		) SELECT
					wu.id as id,
					wu.login as login,
					wu.group_id as group_id,
					wu.sip_id as sip_id,
					wu.webrtc_lib as webrtc_lib,
					wu.ws as ws,
					wu.verto_ws as verto_ws,
					wu.stun as stun,
					wu.key as key,
					wu.lang as lang,
					wu.locale as locale,
					wu.avatar as avatar,
					wu.avatar_format as avatar_format,
					wu.enabled as enabled
				FROM web_users wu
				JOIN valid_token vt ON wu.id = vt.user_id
					LIMIT 1`,
		HashToken(token), instanceID,
	).Scan(&wUser.Id, &wUser.Login, &wUser.GroupId, &wUser.SipId, &wUser.WebRTCLib, &wUser.Ws, &wUser.VertoWs, &wUser.Stun, &wUser.Key, &wUser.Lang, &wUser.Locale, &wUser.Avatar, &wUser.AvatarFormat, &wUser.Enabled)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		return nil, err
	}
	wUser.Tokens = mainStruct.NewWebUserTokens()
	return &wUser, nil
}

func DeleteWebUser(id int64) bool {
	_, err := db.Exec(
		`DELETE FROM web_users WHERE id = $1`, id)
	if err != nil {
		log.Printf("%+v", err)
		return false
	}
	return true
}

func RenameWebUser(id int64, login string) bool {
	_, err := db.Exec(
		`UPDATE web_users SET login = $2 WHERE id = $1`, id, login)
	if err != nil {
		log.Printf("%+v", err)
		return false
	}
	return true
}

func AddWebUser(login, key string, groupId int, instanceId int64) int64 {
	var id int64
	err := db.QueryRow(
		`INSERT INTO web_users(login, key, group_id, instance_id) VALUES($1, $2, $3, $4) RETURNING id;`, login, key, groupId, instanceId).Scan(&id)
	if err != nil {
		log.Printf("%+v", err)
		return id
	}
	return id
}

func SwitchWebUser(id int64, switcher bool) bool {
	_, err := db.Exec(
		`UPDATE web_users SET enabled = $1 WHERE id = $2`, switcher, id)
	if err != nil {
		log.Printf("%+v", err)
		return false
	}
	return true
}

func UpdateWebUserPassword(id int64, key string) bool {
	_, err := db.Exec(
		`UPDATE web_users SET key = $2 WHERE id = $1`, id, key)
	if err != nil {
		log.Printf("%+v", err)
		return false
	}
	return true
}

func UpdateWebUserLangId(id, langId int64) bool {
	_, err := db.Exec(
		`UPDATE web_users SET lang = $2 WHERE id = $1`, id, langId)
	if err != nil {
		log.Printf("%+v", err)
		return false
	}
	return true
}

func UpdateWebUserLocale(id int64, locale string) bool {
	_, err := db.Exec(`UPDATE web_users SET locale = $2 WHERE id = $1`, id, locale)
	if err != nil {
		log.Printf("%+v", err)
		return false
	}
	return true
}

func UpdateWebUserSipId(id, sipId int64) bool {
	_, err := db.Exec(
		`UPDATE web_users SET sip_id = $2 WHERE id = $1`, id, sipId)
	if err != nil {
		log.Printf("%+v", err)
		return false
	}
	return true
}

func UpdateWebUserWs(id int64, ws string) bool {
	_, err := db.Exec(
		`UPDATE web_users SET ws = $2 WHERE id = $1`, id, ws)
	if err != nil {
		log.Printf("%+v", err)
		return false
	}
	return true
}

func UpdateWebUserVertoWs(id int64, ws string) bool {
	_, err := db.Exec(
		`UPDATE web_users SET verto_ws = $2 WHERE id = $1`, id, ws)
	if err != nil {
		log.Printf("%+v", err)
		return false
	}
	return true
}

func UpdateWebUserWebRTCLib(id int64, lib string) bool {
	if lib != mainStruct.WebRTCLibVerto {
		lib = mainStruct.WebRTCLibSipJs
	}
	_, err := db.Exec(
		`UPDATE web_users SET webrtc_lib  = $2 WHERE id = $1`, id, lib)
	if err != nil {
		log.Printf("%+v", err)
		return false
	}
	return true
}

func UpdateWebUserStun(id int64, stun string) bool {
	_, err := db.Exec(
		`UPDATE web_users SET stun = $2 WHERE id = $1`, id, stun)
	if err != nil {
		log.Printf("%+v", err)
		return false
	}
	return true
}

func UpdateWebUserAvatar(id int64, avatar, avatarFormat string) bool {
	_, err := db.Exec(
		`UPDATE web_users SET avatar = $2, avatar_format = $3 WHERE id = $1`, id, avatar, avatarFormat)
	if err != nil {
		log.Printf("%+v", err)
		return false
	}
	return true
}

func GetWebUserTokens(ctx context.Context, userId int64) ([]mainStruct.WebUserToken, error) {
	user, err := db.QueryContext(ctx,
		`SELECT
					id,
					to_char(created, 'YYYY-MM-DD HH24:MI:SS.MS'),
					purpose,
					to_char(expires_at, 'YYYY-MM-DD HH24:MI:SS.MS'),
					COALESCE(to_char(last_used, 'YYYY-MM-DD HH24:MI:SS.MS'), '')
				FROM web_users_tokens
				WHERE
					user_id = $1
					ORDER BY id`,
		userId,
	)
	if err != nil {
		log.Printf("%+v", err)
		return nil, err
	}
	defer user.Close()
	var tokens []mainStruct.WebUserToken
	for user.Next() {
		var token mainStruct.WebUserToken
		err := user.Scan(&token.Id, &token.Created, &token.Purpose, &token.Expires, &token.LastUsed)
		if err != nil {
			log.Printf("%+v", err)
			return nil, err
		}
		tokens = append(tokens, token)
	}

	return tokens, user.Err()
}

func UpdateWebUserGroup(id int64, groupId int) bool {
	_, err := db.Exec(
		`UPDATE web_users SET group_id = $2 WHERE id = $1`, id, groupId)
	if err != nil {
		log.Printf("%+v", err)
		return false
	}
	return true
}
