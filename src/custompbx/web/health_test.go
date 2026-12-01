package web

import (
	"context"
	"custompbx/daemonCache"
	"custompbx/mainStruct"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHealthIsIndependentOfDependencies(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	rr := httptest.NewRecorder()
	Health(rr, req)
	if rr.Code != http.StatusOK || !strings.Contains(rr.Body.String(), `"status":"ok"`) {
		t.Fatalf("unexpected health response: status=%d body=%q", rr.Code, rr.Body.String())
	}
}

func TestReadinessRequiresDatabaseAndESL(t *testing.T) {
	originalPing := databasePing
	originalState := *daemonCache.Snapshot()
	defer func() {
		databasePing = originalPing
		daemonCache.SetState(originalState)
	}()

	tests := []struct {
		name       string
		pingError  error
		esl        bool
		wantStatus int
	}{
		{name: "ready", esl: true, wantStatus: http.StatusOK},
		{name: "database unavailable", pingError: errors.New("unavailable"), esl: true, wantStatus: http.StatusServiceUnavailable},
		{name: "ESL unavailable", wantStatus: http.StatusServiceUnavailable},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			databasePing = func(context.Context) error { return tt.pingError }
			daemonCache.SetState(mainStruct.DaemonState{ESLConnection: tt.esl})
			req := httptest.NewRequest(http.MethodGet, "/readyz", nil)
			rr := httptest.NewRecorder()
			Readiness(rr, req)
			if rr.Code != tt.wantStatus {
				t.Fatalf("status=%d want=%d body=%q", rr.Code, tt.wantStatus, rr.Body.String())
			}
			if strings.Contains(rr.Body.String(), "unavailable") {
				t.Fatalf("readiness leaked dependency error: %q", rr.Body.String())
			}
		})
	}
}
