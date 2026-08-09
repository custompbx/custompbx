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
