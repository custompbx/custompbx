package xmlcurl

import (
	"context"
	"crypto/rand"
	"custompbx/cache"
	"custompbx/db"
	"custompbx/mainStruct"
	"custompbx/pbxcache"
	"errors"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

const (
	callMonitorPrefix = "cpbx-monitor-"
	callMonitorTTL    = 30 * time.Second
	maxMonitorGrants  = 1024
)

var (
	ErrMonitorCallEnded = errors.New("call is no longer active")
	ErrMonitorAccess    = errors.New("call monitoring requires an administrator session on this FreeSWITCH instance")
	callMonitorGrants   = monitorGrants{byDestination: make(map[string]monitorGrant)}
)

type monitorGrant struct {
	channelID  string
	userID     int64
	instanceID int64
	tokenHash  string
	expiresAt  time.Time
	delegated  bool
}

type monitorGrants struct {
	mu            sync.Mutex
	byDestination map[string]monitorGrant
}

func (g *monitorGrants) issue(grant monitorGrant, now time.Time) (string, error) {
	destination := callMonitorPrefix + strings.ToLower(rand.Text())
	g.mu.Lock()
	defer g.mu.Unlock()
	for destination, existing := range g.byDestination {
		if !now.Before(existing.expiresAt) {
			delete(g.byDestination, destination)
		}
	}
	if len(g.byDestination) >= maxMonitorGrants {
		return "", errors.New("too many pending call monitoring requests")
	}
	grant.expiresAt = now.Add(callMonitorTTL)
	g.byDestination[destination] = grant
	return destination, nil
}

func (g *monitorGrants) take(destination string, now time.Time) (monitorGrant, bool) {
	g.mu.Lock()
	defer g.mu.Unlock()
	grant, ok := g.byDestination[destination]
	delete(g.byDestination, destination)
	return grant, ok && now.Before(grant.expiresAt)
}

func activeMonitorChannel(channelID string) bool {
	channels := pbxcache.GetChannelsCache()
	return channels != nil && channels.GetByUuid(channelID) != nil
}

func monitorSessionAllowed(ctx context.Context, grant monitorGrant) (bool, error) {
	if grant.instanceID == 0 || grant.instanceID != cache.GetCurrentInstanceId() {
		return false, nil
	}
	if grant.delegated {
		_, valid, err := db.LookupWebSessionGroup(ctx, grant.tokenHash, grant.userID)
		if err != nil || !valid {
			return false, err
		}
		access, err := db.InstanceAccess(ctx, grant.userID, grant.instanceID)
		return access.ID > 0 && !access.ReadOnly && access.GroupID == mainStruct.GetAdminId(), err
	}
	group, valid, err := db.LookupWebSessionGroupForInstance(ctx, grant.tokenHash, grant.userID, grant.instanceID)
	return valid && group == mainStruct.GetAdminId(), err
}

// PrepareCallMonitor authorizes one browser call to the system application.
// The phone dials an opaque destination and cannot supply an application argument.
func PrepareCallMonitor(ctx context.Context, channelID uuid.UUID, userID int64, tokenHash string) (string, error) {
	grant := monitorGrant{channelID: channelID.String(), userID: userID, instanceID: cache.GetCurrentInstanceId(), tokenHash: tokenHash}
	return issueMonitorGrant(ctx, grant)
}

func PrepareDelegatedCallMonitor(ctx context.Context, channelID uuid.UUID, userID int64, tokenHash string) (string, error) {
	grant := monitorGrant{channelID: channelID.String(), userID: userID, instanceID: cache.GetCurrentInstanceId(),
		tokenHash: tokenHash, delegated: true}
	return issueMonitorGrant(ctx, grant)
}

func issueMonitorGrant(ctx context.Context, grant monitorGrant) (string, error) {
	allowed, err := monitorSessionAllowed(ctx, grant)
	if err != nil {
		return "", err
	}
	if !allowed {
		return "", ErrMonitorAccess
	}
	if !activeMonitorChannel(grant.channelID) {
		return "", ErrMonitorCallEnded
	}
	return callMonitorGrants.issue(grant, time.Now())
}

func callMonitorActions(ctx context.Context, destination string) ([]mainStruct.Action, bool) {
	if !strings.HasPrefix(destination, callMonitorPrefix) {
		return nil, false
	}
	grant, ok := callMonitorGrants.take(destination, time.Now())
	if !ok {
		return []mainStruct.Action{{Application: "hangup", Data: "CALL_REJECTED"}}, true
	}
	checkCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	allowed, err := monitorSessionAllowed(checkCtx, grant)
	if err != nil || !allowed {
		return []mainStruct.Action{{Application: "hangup", Data: "CALL_REJECTED"}}, true
	}
	if !activeMonitorChannel(grant.channelID) {
		return []mainStruct.Action{{Application: "hangup", Data: "NO_ROUTE_DESTINATION"}}, true
	}
	return []mainStruct.Action{
		{Application: "set", Data: "eavesdrop_enable_dtmf=false"},
		{Application: "set", Data: "eavesdrop_whisper_aleg=false"},
		{Application: "set", Data: "eavesdrop_whisper_bleg=false"},
		{Application: "answer"},
		{Application: "eavesdrop", Data: grant.channelID},
	}, true
}
