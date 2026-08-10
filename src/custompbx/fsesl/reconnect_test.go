package fsesl

import (
	"testing"
	"time"
)

func TestESLReconnectDelayIsBounded(t *testing.T) {
	tests := []struct {
		failures int
		want     time.Duration
	}{
		{failures: -1, want: time.Second},
		{failures: 0, want: time.Second},
		{failures: 1, want: 2 * time.Second},
		{failures: 2, want: 4 * time.Second},
		{failures: 5, want: 30 * time.Second},
		{failures: 100, want: 30 * time.Second},
	}
	for _, tt := range tests {
		if got := eslReconnectDelay(tt.failures); got != tt.want {
			t.Fatalf("failures=%d delay=%s want=%s", tt.failures, got, tt.want)
		}
	}
}

func TestESLReconnectStateDisconnectRetryAndRecovery(t *testing.T) {
	now := time.Unix(100, 0)
	state := newESLReconnectState(true, now)

	disconnected, attempt := state.observe(now.Add(time.Second), false)
	if !disconnected || !attempt {
		t.Fatalf("disconnect observation = (%t, %t), want transition and immediate attempt", disconnected, attempt)
	}

	failedAt := now.Add(time.Second)
	state.recordAttempt(failedAt, false)
	if state.failures != 1 {
		t.Fatalf("failures=%d want=1", state.failures)
	}
	if _, attempt = state.observe(failedAt.Add(time.Second), false); attempt {
		t.Fatal("reconnect attempted before backoff elapsed")
	}
	if _, attempt = state.observe(failedAt.Add(2*time.Second), false); !attempt {
		t.Fatal("reconnect not attempted when backoff elapsed")
	}

	recoveredAt := failedAt.Add(2 * time.Second)
	state.recordAttempt(recoveredAt, true)
	if !state.connected || state.failures != 0 {
		t.Fatalf("recovered state=%+v", state)
	}
	if disconnected, attempt = state.observe(recoveredAt.Add(time.Second), true); disconnected || attempt {
		t.Fatalf("healthy observation = (%t, %t), want no action", disconnected, attempt)
	}
}

func TestESLReconnectStateFailedInitialConnectionWaits(t *testing.T) {
	now := time.Unix(200, 0)
	state := newESLReconnectState(false, now)

	if _, attempt := state.observe(now, false); attempt {
		t.Fatal("initial reconnect attempted without minimum delay")
	}
	if _, attempt := state.observe(now.Add(eslReconnectMinimum), false); !attempt {
		t.Fatal("initial reconnect not attempted after minimum delay")
	}
}
