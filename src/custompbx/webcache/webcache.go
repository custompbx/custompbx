package webcache

import (
	"context"
	"custompbx/cache"
	"custompbx/db"
	"custompbx/mainStruct"
	"database/sql"
	"errors"
)

var users *mainStruct.WebUsers
var webMetaData *mainStruct.WebMetaData
var webSettings *mainStruct.WebSettings
var webSettingsWrite = make(chan struct{}, 1)

const (
	CdrModule          = "cdr_module"
	CdrTable           = "cdr_table"
	CdrFileServeColumn = "cdr_file_serve_column"
	CdrFileServerPath  = "cdr_file_server_path"
)

func InitCacheObjects() {
	users = mainStruct.NewUsersCache()
	webMetaData = mainStruct.NewWebMetaData()
	webSettings = mainStruct.NewWebSettings()
}

func InitUsersCache(instanceId int64) {
	db.GetWebUsers(users, instanceId)
}

func InitWebSettings(instanceId int64) {
	db.GetWebSettings(webSettings, instanceId)
}

func GetWebSetting(key string) string {
	return webSettings.Get(key)
}

func SaveWebSettings(ctx context.Context, settings map[string]string, instanceID int64) error {
	select {
	case webSettingsWrite <- struct{}{}:
		defer func() { <-webSettingsWrite }()
	case <-ctx.Done():
		return ctx.Err()
	}
	if err := db.SaveWebSettings(ctx, settings, instanceID); err != nil {
		return err
	}
	webSettings.SetValues(settings)
	return nil
}

func GetWebUser(login string) *mainStruct.WebUser {
	return users.GetByLogin(login)
}

func GetWebUserById(id int64) *mainStruct.WebUser {
	return users.GetById(id)
}

func GetWebUserByLogin(login string) *mainStruct.WebUser {
	return users.GetByLogin(login)
}

func CountWebUsers() int {
	return users.Count()
}

func DelWebUser(user *mainStruct.WebUser) bool {
	if user == nil {
		return false
	}
	ok := db.DeleteWebUser(user.Id)
	if !ok {
		return false
	}

	users.Remove(user)
	return true
}

func SwitchWebUser(user *mainStruct.WebUser, switcher bool) bool {
	if user == nil {
		return false
	}
	ok := db.SwitchWebUser(user.Id, switcher)
	if !ok {
		return false
	}
	user.Enabled = switcher
	return true
}

func RenameWebUser(user *mainStruct.WebUser, login string) bool {
	if user == nil || login == "" {
		return false
	}
	ok := db.RenameWebUser(user.Id, login)
	if !ok {
		return false
	}

	users.Rename(user.Login, login)
	return true
}

func UpdateWebUserPassword(user *mainStruct.WebUser, key string) bool {
	if user == nil || key == "" {
		return false
	}
	ok := db.UpdateWebUserPassword(user.Id, key)
	if !ok {
		return false
	}

	user.Key = key
	return true
}

func UpdateWebUserLangId(user *mainStruct.WebUser, id int64) bool {
	if user == nil {
		return false
	}
	ok := db.UpdateWebUserLangId(user.Id, id)
	if !ok {
		return false
	}

	user.Lang = uint(id)
	user.Locale = mainStruct.LegacyLocale(uint(id))
	if !db.UpdateWebUserLocale(user.Id, user.Locale) {
		return false
	}
	return true
}

func UpdateWebUserLocale(user *mainStruct.WebUser, locale string) bool {
	if user == nil || !mainStruct.IsSupportedLocale(locale) {
		return false
	}
	locale = mainStruct.NormalizeLocale(locale)
	if !db.UpdateWebUserLocale(user.Id, locale) {
		return false
	}
	user.Locale = locale
	return true
}

func UpdateWebUserSipId(user *mainStruct.WebUser, id int64) bool {
	if user == nil {
		return false
	}
	ok := db.UpdateWebUserSipId(user.Id, id)
	if !ok {
		return false
	}

	user.SipId = sql.NullInt64{Int64: id, Valid: true}
	return true
}

func UpdateWebUserWs(user *mainStruct.WebUser, ws string) bool {
	if user == nil {
		return false
	}
	ok := db.UpdateWebUserWs(user.Id, ws)
	if !ok {
		return false
	}

	user.Ws = ws
	return true
}

func UpdateWebUserVertoWs(user *mainStruct.WebUser, ws string) bool {
	if user == nil {
		return false
	}
	ok := db.UpdateWebUserVertoWs(user.Id, ws)
	if !ok {
		return false
	}

	user.VertoWs = ws
	return true
}

func UpdateWebUserWebRTCLib(user *mainStruct.WebUser, lib string) bool {
	if user == nil {
		return false
	}
	ok := db.UpdateWebUserWebRTCLib(user.Id, lib)
	if !ok {
		return false
	}

	user.WebRTCLib = lib
	return true
}

func UpdateWebUserStun(user *mainStruct.WebUser, stun string) bool {
	if user == nil {
		return false
	}
	ok := db.UpdateWebUserStun(user.Id, stun)
	if !ok {
		return false
	}

	user.Stun = stun
	return true
}

func UpdateWebUserAvatar(user *mainStruct.WebUser, avatar, avatarFormat string) bool {
	if user == nil {
		return false
	}
	ok := db.UpdateWebUserAvatar(user.Id, avatar, avatarFormat)
	if !ok {
		return false
	}

	user.Avatar = avatar
	user.AvatarFormat = avatarFormat
	return true
}

func AddWebUser(login, key string, groupId int, instanceId int64) *mainStruct.WebUser {
	if login == "" {
		return nil
	}
	id := db.AddWebUser(login, key, groupId, instanceId)
	if id == 0 {
		return nil
	}
	user := &mainStruct.WebUser{}
	user.Id = id
	user.Login = login
	user.Key = key
	user.Enabled = true
	user.Locale = mainStruct.DefaultLocale
	user.Tokens = mainStruct.NewWebUserTokens()
	user.GroupId = mainStruct.GetWebUserGroup(groupId).Id
	users.Set(user)

	return user
}

func GetWebUsers() map[int64]*mainStruct.WebUser {
	return users.GetList()
}

func GetWebUsersByDirectory() map[int64]*interface{} {
	return users.GetListByDirectory()
}

func SaveWebUserToken(ctx context.Context, user *mainStruct.WebUser, token, purpose string) (mainStruct.WebUserToken, error) {
	if user == nil {
		return mainStruct.WebUserToken{}, errors.New("user not found")
	}

	tok, err := db.SaveWebUserToken(ctx, user.Id, token, purpose)
	if err != nil {
		return mainStruct.WebUserToken{}, err
	}

	user.Tokens.Set(token)
	users.SetToken(token, user)

	return tok, err
}

func DelWebUserToken(ctx context.Context, user *mainStruct.WebUser, token string) error {
	if user == nil {
		return errors.New("user not found")
	}

	err := db.DelWebUserToken(ctx, user.Id, token)
	if err != nil {
		return err
	}

	user.Tokens.Delete(token)
	users.DeleteToken(token)

	return err
}

func DelWebUserTokenById(ctx context.Context, id, requesterUserID int64, allowAnyUser bool) (int64, string, error) {
	tokenHash, userId, err := db.DelWebUserTokenById(ctx, id, requesterUserID, allowAnyUser)
	if err != nil {
		return 0, "", err
	}

	if user := users.GetById(userId); user != nil {
		users.ClearUserTokens(user)
	}
	return userId, tokenHash, nil
}

func GetWebUserByToken(ctx context.Context, token string) (*mainStruct.WebUser, error) {
	// Token validity and user access are authoritative in PostgreSQL. The
	// in-memory map is only a lookup cache and must never bypass expiry,
	// revocation, disabled-user, or role-change checks.
	user, err := db.GetWebUserByTokenForInstance(ctx, token, cache.GetCurrentInstanceId())
	if err != nil {
		return nil, err
	}
	if user == nil || user.Id == 0 {
		users.DeleteToken(token)
		return nil, nil
	}

	user.Tokens.Set(token)
	users.Set(user)
	users.SetToken(token, user)
	return user, nil
}

func CheckUser() {

}

func ClearUser() {

}

func GetWebMetaData() *mainStruct.WebMetaData {
	return webMetaData
}

func ChangeWebUserGroup(user *mainStruct.WebUser, groupId int) bool {
	if user == nil {
		return false
	}
	ok := db.UpdateWebUserGroup(user.Id, groupId)
	if !ok {
		return false
	}

	user.GroupId = groupId
	return true
}
