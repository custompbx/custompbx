package web

import (
	"context"
	"custompbx/daemonCache"
	"custompbx/db"
	"encoding/json"
	"net/http"
	"time"
)

var databasePing = db.Ping

type dependencyHealth struct {
	Status   string `json:"status"`
	Database bool   `json:"database"`
	ESL      bool   `json:"esl"`
}

// Health is a process liveness probe. It intentionally does not depend on
// PostgreSQL or FreeSWITCH so orchestration can distinguish a live but
// temporarily unready process from a crashed process.
func Health(w http.ResponseWriter, _ *http.Request) {
	writeHealth(w, http.StatusOK, dependencyHealth{Status: "ok"})
}

// Readiness reports only safe dependency booleans. Connection strings,
// credentials, and raw driver errors are deliberately omitted.
func Readiness(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()

	databaseReady := databasePing(ctx) == nil
	daemonCache.SetDatabase(databaseReady, nil)
	status := http.StatusOK
	result := dependencyHealth{
		Status:   "ready",
		Database: databaseReady,
		ESL:      daemonCache.ESLConnected(),
	}
	if !result.Database || !result.ESL {
		status = http.StatusServiceUnavailable
		result.Status = "not_ready"
	}
	writeHealth(w, status, result)
}

func writeHealth(w http.ResponseWriter, status int, result dependencyHealth) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(result)
}
