package fsesl

import (
	"testing"
	"time"
)

func TestParseDashboardHeartbeatUsesRemoteMetrics(t *testing.T) {
	received := time.Date(2026, 11, 19, 12, 0, 0, 0, time.UTC)
	metrics := parseDashboardHeartbeat(map[string]string{
		"FreeSWITCH-Hostname": "switch-node", "FreeSWITCH-Version": "1.10.12\n",
		"Uptime-msec": "21040", "Session-Count": "0", "Max-Sessions": "1000",
		"Session-Peak-FiveMin": "17", "Session-Since-Startup": "2222",
		"Session-Per-Sec": "30", "Session-Per-Sec-Last": "0", "Session-Per-Sec-FiveMin": "7",
		"Idle-CPU": "91.45",
	}, received)
	if metrics.Hostname != "switch-node" || metrics.Version != "1.10.12" || !metrics.HeartbeatAt.Equal(received) {
		t.Fatalf("unexpected remote identity: %+v", metrics)
	}
	if metrics.UptimeSeconds == nil || *metrics.UptimeSeconds != 21 || metrics.Sessions == nil || *metrics.Sessions != 0 ||
		metrics.SessionsPerSecond == nil || *metrics.SessionsPerSecond != 0 || metrics.SessionsPerSecLimit == nil || *metrics.SessionsPerSecLimit != 30 ||
		metrics.IdleCPU == nil || *metrics.IdleCPU != 91.45 {
		t.Fatalf("unexpected remote counters: %+v", metrics)
	}
}

func TestParseDashboardHeartbeatPreservesUnknownMetrics(t *testing.T) {
	metrics := parseDashboardHeartbeat(map[string]string{"Session-Count": "-1", "Idle-CPU": "NaN"}, time.Now())
	if metrics.Sessions != nil || metrics.SessionLimit != nil || metrics.UptimeSeconds != nil || metrics.IdleCPU != nil {
		t.Fatalf("invalid headers became measurements: %+v", metrics)
	}
}
