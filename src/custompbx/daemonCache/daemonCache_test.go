package daemonCache

import (
	"errors"
	"sync"
	"testing"
)

func TestSnapshotIsIndependentAndTracksTransitions(t *testing.T) {
	InitDaemonState()
	SetDatabase(true, nil)
	SetDatabase(true, nil)
	SetESL(true, nil)
	RecordESLReconnect()

	snapshot := Snapshot()
	snapshot.DatabaseConnection = false

	if !DatabaseConnected() {
		t.Fatal("mutating snapshot changed stored state")
	}
	got := MetricsSnapshot()
	if got.DatabaseTransitions != 1 || got.ESLTransitions != 1 || got.ESLReconnects != 1 {
		t.Fatalf("unexpected metrics: %+v", got)
	}
}

func TestConcurrentDependencyStateAccess(t *testing.T) {
	InitDaemonState()
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func(n int) {
			defer wg.Done()
			SetDatabase(n%2 == 0, errors.New("test"))
			SetESL(n%2 != 0, nil)
			SetCDR(n%3 == 0, nil)
			_ = Snapshot()
			_ = MetricsSnapshot()
		}(i)
	}
	wg.Wait()
}
