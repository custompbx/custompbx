package hepHandler

import (
	"context"
	"encoding/binary"
	"errors"
	"testing"
	"time"

	"github.com/custompbx/hepparser"
)

func TestCollectorDropsNewPacketsWhileWriteIsPending(t *testing.T) {
	c := &collector{queue: make(chan []byte, 3)}
	activeCollector.Store(c)
	defer activeCollector.Store(nil)
	started := make(chan int, 3)
	finished := make(chan struct{})
	release := make(chan struct{})
	defer func() {
		close(c.queue)
		<-finished
	}()
	go func() {
		defer close(finished)
		attempts := 0
		c.saveBatches(func(ctx context.Context, batch []*hepparser.HEP, instanceId int64) error {
			if deadline, ok := ctx.Deadline(); !ok || time.Until(deadline) > writeTimeout {
				t.Errorf("unexpected write deadline: %v", deadline)
			}
			if instanceId != 7 {
				t.Errorf("wrong instance: %d", instanceId)
			}
			started <- len(batch)
			attempts++
			if attempts == 1 {
				select {
				case <-release:
					return errors.New("test write failed")
				case <-ctx.Done():
					return ctx.Err()
				}
			}
			return nil
		}, 7)
	}()

	nextBatchSize := func() int {
		t.Helper()
		select {
		case got := <-started:
			return got
		case <-time.After(5 * time.Second):
			t.Fatal("timed out waiting for batch")
			return 0
		}
	}

	datagram := hepOptionsPacket()
	c.enqueue(datagram)
	if got := nextBatchSize(); got != 1 {
		t.Fatalf("first batch size = %d, want 1", got)
	}
	for range 5 {
		c.enqueue(datagram)
	}
	if got := Snapshot(); got.QueueDepth != 3 || got.QueueCapacity != 3 || got.DroppedPackets != 2 {
		t.Fatalf("unexpected stats with a blocked write: %+v", got)
	}
	close(release)
	var saved int
	for saved < 3 {
		saved += nextBatchSize()
	}
	if got := Snapshot(); got.QueueDepth != 0 || got.DroppedPackets != 3 {
		t.Fatalf("unexpected stats after the write failed: %+v", got)
	}
}

func hepOptionsPacket() []byte {
	packet := []byte{'H', 'E', 'P', '3', 0, 0}
	appendChunk := func(kind uint16, data []byte) {
		packet = binary.BigEndian.AppendUint16(packet, 0)
		packet = binary.BigEndian.AppendUint16(packet, kind)
		packet = binary.BigEndian.AppendUint16(packet, uint16(6+len(data)))
		packet = append(packet, data...)
	}
	appendChunk(hepparser.ProtoType, []byte{1})
	appendChunk(hepparser.Tsec, binary.BigEndian.AppendUint32(nil, uint32(time.Now().Unix())))
	appendChunk(hepparser.Payload, []byte("OPTIONS sip:pbx.example.test SIP/2.0\r\n"+
		"Via: SIP/2.0/UDP phone.example.test;branch=z9hG4bK-1\r\n"+
		"From: <sip:phone@example.test>;tag=1\r\n"+
		"To: <sip:pbx@example.test>\r\n"+
		"Call-ID: hep-collector-test@example.test\r\n"+
		"CSeq: 1 OPTIONS\r\n"+
		"Content-Length: 0\r\n\r\n"))
	binary.BigEndian.PutUint16(packet[4:6], uint16(len(packet)))
	return packet
}
