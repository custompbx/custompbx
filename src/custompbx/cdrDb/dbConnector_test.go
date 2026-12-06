package cdrDb

import (
	"context"
	"custompbx/mainStruct"
	"errors"
	"testing"
	"time"
)

func TestCDRRequestCanTimeOutWhileWaitingForPool(t *testing.T) {
	sourceGate <- struct{}{}
	defer func() { <-sourceGate }()
	ctx, cancel := context.WithTimeout(t.Context(), 50*time.Millisecond)
	defer cancel()

	finished := make(chan error, 1)
	go func() {
		_, _, err := GetList(ctx, 10, 0, nil, mainStruct.Order{})
		finished <- err
	}()
	select {
	case err := <-finished:
		if !errors.Is(err, context.DeadlineExceeded) {
			t.Fatalf("waiting for pool returned %v", err)
		}
	case <-time.After(time.Second):
		t.Fatal("CDR request still waiting for the pool after its deadline")
	}
}
