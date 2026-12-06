package hepHandler

import (
	"bytes"
	"context"
	"custompbx/cfg"
	"custompbx/mainStruct"
	"fmt"
	"log"
	"net"
	"sync/atomic"
	"time"

	"github.com/custompbx/hepparser"
)

const (
	maxPktLen     = 8192
	queueCapacity = 2048
	batchSize     = 50
	flushInterval = 300 * time.Millisecond
	writeTimeout  = 2 * time.Second
)

type collector struct {
	queue   chan []byte
	dropped atomic.Uint64
}

var activeCollector atomic.Pointer[collector]

func Snapshot() *mainStruct.HEPCollectorMetrics {
	current := activeCollector.Load()
	if current == nil {
		return nil
	}
	return &mainStruct.HEPCollectorMetrics{
		QueueDepth: len(current.queue), QueueCapacity: cap(current.queue), DroppedPackets: current.dropped.Load(),
	}
}

func StartHepListener(save func(context.Context, []*hepparser.HEP, int64) error, instanceId int64) {
	if cfg.CustomPbx.Fs.HEPCollector.Host == "" || cfg.CustomPbx.Fs.HEPCollector.Port < 1024 || cfg.CustomPbx.Fs.HEPCollector.Port > 65535 {
		log.Println("HEP collecting disabled")
		return
	}

	log.Println("HEP collecting")
	ua, err := net.ResolveUDPAddr("udp", fmt.Sprintf("%s:%d", cfg.CustomPbx.Fs.HEPCollector.Host, cfg.CustomPbx.Fs.HEPCollector.Port))
	if err != nil {
		log.Printf("%v", err)
		return
	}

	uc, err := net.ListenUDP("udp", ua)
	if err != nil {
		log.Printf("%v", err)
		return
	}

	defer uc.Close()

	current := &collector{queue: make(chan []byte, queueCapacity)}
	activeCollector.Store(current)
	defer activeCollector.CompareAndSwap(current, nil)
	defer close(current.queue)
	go current.saveBatches(save, instanceId)

	// Receive the entire UDP datagram so oversized packets cannot be accepted as truncated HEP.
	buf := make([]byte, 64*1024)
	for {
		n, err := uc.Read(buf)
		if err != nil {
			log.Printf("HEP UDP listener stopped: %v", err)
			return
		}
		current.enqueue(buf[:n])
	}
}

func (c *collector) enqueue(datagram []byte) {
	// The UDP reader is the only sender. Check capacity before allocating a copy.
	if len(datagram) > maxPktLen || len(c.queue) == cap(c.queue) {
		c.dropped.Add(1)
		return
	}
	c.queue <- bytes.Clone(datagram)
}

func (c *collector) saveBatches(save func(context.Context, []*hepparser.HEP, int64) error, instanceId int64) {
	batch := make([]*hepparser.HEP, 0, batchSize)
	ticker := time.NewTicker(flushInterval)
	defer ticker.Stop()
	var lastWriteError time.Time
	flush := func() {
		if len(batch) == 0 {
			return
		}
		ctx, cancel := context.WithTimeout(context.Background(), writeTimeout)
		err := save(ctx, batch, instanceId)
		ctxErr := ctx.Err()
		cancel()
		if err != nil {
			c.dropped.Add(uint64(len(batch)))
			if now := time.Now(); now.Sub(lastWriteError) >= time.Minute {
				lastWriteError = now
				log.Printf("HEP failed to save %d packets (error type %T, context error %v)", len(batch), err, ctxErr)
			}
		}
		clear(batch)
		batch = batch[:0]
	}

	for {
		select {
		case datagram, ok := <-c.queue:
			if !ok {
				flush()
				return
			}
			packet := decodePacket(datagram)
			if packet == nil {
				c.dropped.Add(1)
				continue
			}
			batch = append(batch, packet)
			if len(batch) == batchSize {
				flush()
			}
		case <-ticker.C:
			flush()
		}
	}
}

func decodePacket(datagram []byte) (packet *hepparser.HEP) {
	defer func() {
		if recover() != nil {
			packet = nil
		}
	}()

	packet, err := hepparser.DecodeHEP(datagram)
	if err != nil || packet == nil || packet.SIP == nil || packet.Timestamp.IsZero() {
		return nil
	}
	return packet
}
