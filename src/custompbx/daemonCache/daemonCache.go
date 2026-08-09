package daemonCache

import (
	"custompbx/mainStruct"
	"sync"
	"time"
)

// Metrics captures dependency transitions without exposing connection details or
// credentials. The values are process-local and reset when CustomPBX restarts.
type Metrics struct {
	DatabaseTransitions uint64    `json:"database_transitions"`
	ESLTransitions      uint64    `json:"esl_transitions"`
	CDRTransitions      uint64    `json:"cdr_transitions"`
	ESLReconnects       uint64    `json:"esl_reconnect_attempts"`
	LastChangedAt       time.Time `json:"last_changed_at,omitempty"`
}

var (
	mu      sync.RWMutex
	state   mainStruct.DaemonState
	metrics Metrics
)

func InitDaemonState() {
	mu.Lock()
	state = mainStruct.DaemonState{}
	metrics = Metrics{}
	mu.Unlock()
}

// Snapshot returns a stable copy safe to pass to JSON encoders and WebSocket
// broadcasts while dependency goroutines continue updating their state.
func Snapshot() *mainStruct.DaemonState {
	mu.RLock()
	copy := state
	mu.RUnlock()
	return &copy
}

func MetricsSnapshot() Metrics {
	mu.RLock()
	copy := metrics
	mu.RUnlock()
	return copy
}

// SetState is primarily useful for startup and tests that need a complete,
// deterministic dependency state.
func SetState(next mainStruct.DaemonState) {
	mu.Lock()
	state = next
	metrics.LastChangedAt = time.Now().UTC()
	mu.Unlock()
}

func DatabaseConnected() bool {
	mu.RLock()
	connected := state.DatabaseConnection
	mu.RUnlock()
	return connected
}

func SetDatabase(connected bool, err error) {
	mu.Lock()
	if state.DatabaseConnection != connected {
		metrics.DatabaseTransitions++
		metrics.LastChangedAt = time.Now().UTC()
	}
	state.DatabaseConnection = connected
	state.DataBaseError = err
	mu.Unlock()
}

func ESLConnected() bool {
	mu.RLock()
	connected := state.ESLConnection
	mu.RUnlock()
	return connected
}

func SetESL(connected bool, err error) {
	mu.Lock()
	if state.ESLConnection != connected {
		metrics.ESLTransitions++
		metrics.LastChangedAt = time.Now().UTC()
	}
	state.ESLConnection = connected
	state.ESLError = err
	mu.Unlock()
}

func RecordESLReconnect() {
	mu.Lock()
	metrics.ESLReconnects++
	mu.Unlock()
}

func CDRConnected() bool {
	mu.RLock()
	connected := state.CdrDatabaseConnection
	mu.RUnlock()
	return connected
}

func SetCDR(connected bool, err error) {
	mu.Lock()
	if state.CdrDatabaseConnection != connected {
		metrics.CDRTransitions++
		metrics.LastChangedAt = time.Now().UTC()
	}
	state.CdrDatabaseConnection = connected
	state.CdrDataBaseError = err
	mu.Unlock()
}

func StunAvailable() bool {
	mu.RLock()
	available := state.StunServerStatus
	mu.RUnlock()
	return available
}

func SetStun(available bool) {
	mu.Lock()
	state.StunServerStatus = available
	mu.Unlock()
}
