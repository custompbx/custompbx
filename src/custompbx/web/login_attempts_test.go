package web

import (
	"custompbx/webStruct"
	"net/netip"
	"testing"
	"time"
)

func TestLoginAttemptsReturnsCooldownBeforeCheckingPassword(t *testing.T) {
	now := time.Now()
	limiter := newLoginAttempts(func() time.Time { return now })
	checkCalls := 0
	check := func(data *webStruct.MessageData) webStruct.UserResponse {
		checkCalls++
		return codedErrorResponse(data.Event, errorCodeAuthenticationFailed, "Wrong Login", false)
	}

	for attempt := 1; attempt <= loginFailureLimit; attempt++ {
		data := &webStruct.MessageData{Event: eventLogin}
		response := limiter.authenticate(data, check)
		if attempt < loginFailureLimit && (response.ErrorCode != errorCodeAuthenticationFailed || response.RetryAfterSeconds != 0) {
			t.Fatalf("attempt %d returned %+v", attempt, response)
		}
		if attempt == loginFailureLimit && (response.ErrorCode != errorCodeLoginRateLimited || response.RetryAfterSeconds != 60) {
			t.Fatalf("threshold response = %+v", response)
		}
	}

	// A new connection uses the same peer key. Requests during cooldown do not extend it.
	data := &webStruct.MessageData{Event: eventLogin, Context: webStruct.CreateWsContext(nil)}
	now = now.Add(loginCooldown - time.Millisecond)
	response := limiter.authenticate(data, check)
	if checkCalls != loginFailureLimit || response.ErrorCode != errorCodeLoginRateLimited || response.RetryAfterSeconds != 1 {
		t.Fatalf("cooldown response = %+v, credential checks = %d", response, checkCalls)
	}
	now = now.Add(time.Millisecond)
	response = limiter.authenticate(data, check)
	if checkCalls != loginFailureLimit+1 || response.ErrorCode != errorCodeAuthenticationFailed {
		t.Fatalf("response after cooldown = %+v, credential checks = %d", response, checkCalls)
	}
}

func TestLoginAttemptsReservesSlotsAcrossParallelChecks(t *testing.T) {
	limiter := newLoginAttempts(time.Now)
	peer := netip.MustParseAddr("192.0.2.1")
	otherPeer := netip.MustParseAddr("192.0.2.2")
	waits := make(chan time.Duration, loginFailureLimit+1)
	for i := 0; i <= loginFailureLimit; i++ {
		go func() { waits <- limiter.begin(peer) }()
	}
	allowed := 0
	for i := 0; i <= loginFailureLimit; i++ {
		if <-waits == 0 {
			allowed++
		}
	}
	if allowed != loginFailureLimit {
		t.Fatalf("allowed %d simultaneous checks, want %d", allowed, loginFailureLimit)
	}
	if wait := limiter.begin(otherPeer); wait != 0 {
		t.Fatalf("another peer must wait %s", wait)
	}
	limiter.finish(peer, false)
	if wait := limiter.begin(peer); wait != 0 {
		t.Fatalf("successful check did not release a slot, wait = %s", wait)
	}
}

func TestLoginAttemptsExpiresFailureWindow(t *testing.T) {
	now := time.Now()
	limiter := newLoginAttempts(func() time.Time { return now })
	peer := netip.MustParseAddr("192.0.2.1")
	for attempt := 1; attempt <= loginFailureLimit; attempt++ {
		if attempt == loginFailureLimit {
			now = now.Add(loginFailureWindow)
		}
		if wait := limiter.begin(peer); wait != 0 {
			t.Fatalf("attempt %d must wait %s", attempt, wait)
		}
		if wait := limiter.finish(peer, true); wait != 0 {
			t.Fatalf("attempt %d triggered a cooldown of %s", attempt, wait)
		}
	}
}
