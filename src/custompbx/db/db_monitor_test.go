package db

import (
	"context"
	"custompbx/daemonCache"
	"custompbx/mainStruct"
	"errors"
	"sync/atomic"
	"testing"
	"time"
)

func TestDatabaseRetryDelayIsBounded(t *testing.T) {
	if got := databaseRetryDelay(0); got != time.Second {
		t.Fatalf("first delay=%s", got)
	}
	if got := databaseRetryDelay(100); got != databaseRetryMaximum {
		t.Fatalf("maximum delay=%s want=%s", got, databaseRetryMaximum)
	}
}

func TestMonitorDatabasePublishesOnlyTransitions(t *testing.T) {
	original := *daemonCache.Snapshot()
	defer daemonCache.SetState(original)
	daemonCache.SetState(mainStruct.DaemonState{DatabaseConnection: true})

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	var checks atomic.Int32
	notifications := make(chan *mainStruct.DaemonState, 3)
	check := func(context.Context) error {
		switch checks.Add(1) {
		case 1, 2:
			return errors.New("offline")
		default:
			return nil
		}
	}
	go monitorDatabase(ctx, time.Millisecond, check, func(state *mainStruct.DaemonState) {
		notifications <- state
	})

	first := waitForDatabaseState(t, notifications)
	second := waitForDatabaseState(t, notifications)
	if first.DatabaseConnection || !second.DatabaseConnection {
		t.Fatalf("unexpected transitions: first=%+v second=%+v", first, second)
	}
	select {
	case extra := <-notifications:
		t.Fatalf("unexpected duplicate transition: %+v", extra)
	case <-time.After(5 * time.Millisecond):
	}
}

func waitForDatabaseState(t *testing.T, states <-chan *mainStruct.DaemonState) *mainStruct.DaemonState {
	t.Helper()
	select {
	case state := <-states:
		return state
	case <-time.After(time.Second):
		t.Fatal("timed out waiting for database state transition")
		return nil
	}
}
