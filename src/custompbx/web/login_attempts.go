package web

import (
	"custompbx/webStruct"
	"net/netip"
	"sync"
	"time"
)

const (
	loginFailureLimit  = 5
	loginFailureWindow = 5 * time.Minute
	loginCooldown      = time.Minute
	loginAttemptSlots  = 16384
)

type loginAttemptState struct {
	failures  int
	inFlight  int
	expiresAt time.Time // End of the failure window, or of the cooldown at the limit.
}

type loginAttempts struct {
	mu        sync.Mutex
	peers     map[netip.Addr]*loginAttemptState
	nextSweep time.Time
	now       func() time.Time
}

func newLoginAttempts(now func() time.Time) *loginAttempts {
	return &loginAttempts{peers: make(map[netip.Addr]*loginAttemptState), now: now}
}

func (l *loginAttempts) authenticate(data *webStruct.MessageData, check func(*webStruct.MessageData) webStruct.UserResponse) (response webStruct.UserResponse) {
	peer := data.Context.PeerIP()
	if wait := l.begin(peer); wait > 0 {
		return loginCooldownResponse(data.Event, wait)
	}
	defer func() {
		if wait := l.finish(peer, response.ErrorCode == errorCodeAuthenticationFailed); wait > 0 {
			response = loginCooldownResponse(data.Event, wait)
		}
	}()
	return check(data)
}

func (l *loginAttempts) begin(peer netip.Addr) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	if !now.Before(l.nextSweep) {
		for addr, state := range l.peers {
			if state.inFlight == 0 && !now.Before(state.expiresAt) {
				delete(l.peers, addr)
			}
		}
		l.nextSweep = now.Add(time.Minute)
	}

	state := l.peers[peer]
	if state == nil {
		if len(l.peers) >= loginAttemptSlots {
			return time.Second
		}
		state = &loginAttemptState{}
		l.peers[peer] = state
	}
	if !now.Before(state.expiresAt) {
		state.failures = 0
	}
	if state.failures == loginFailureLimit {
		return state.expiresAt.Sub(now)
	}
	// Reserve a slot before checking credentials so parallel connections share the same budget.
	if state.failures+state.inFlight >= loginFailureLimit {
		return time.Second
	}
	state.inFlight++
	return 0
}

func (l *loginAttempts) finish(peer netip.Addr, failed bool) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	state := l.peers[peer]
	state.inFlight--
	if failed {
		if !now.Before(state.expiresAt) {
			state.failures = 0
			state.expiresAt = now.Add(loginFailureWindow)
		}
		state.failures++
		if state.failures == loginFailureLimit {
			state.expiresAt = now.Add(loginCooldown)
			return loginCooldown
		}
	}
	if state.inFlight == 0 && !now.Before(state.expiresAt) {
		delete(l.peers, peer)
	}
	return 0
}

func loginCooldownResponse(event string, wait time.Duration) webStruct.UserResponse {
	response := codedErrorResponse(event, errorCodeLoginRateLimited, "Too many login attempts", true)
	response.RetryAfterSeconds = int((wait + time.Second - 1) / time.Second)
	return response
}
