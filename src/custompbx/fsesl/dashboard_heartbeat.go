package fsesl

import (
	"custompbx/mainStruct"
	"custompbx/webcache"
	"strconv"
	"strings"
	"time"

	"github.com/zusrut/fsock"
)

const nameHeartbeat = "HEARTBEAT"

func dashboardHeartbeat(event string, _ int) {
	webcache.SetDashboardFreeSWITCH(parseDashboardHeartbeat(fsock.FSEventStrToMap(event, nil), time.Now().UTC()))
}

func parseDashboardHeartbeat(headers map[string]string, received time.Time) mainStruct.FreeSWITCHMetrics {
	version, _, _ := strings.Cut(headers["FreeSWITCH-Version"], "\n")
	metrics := mainStruct.FreeSWITCHMetrics{
		HeartbeatAt:          &received,
		Hostname:             headers["FreeSWITCH-Hostname"],
		Version:              strings.TrimSpace(version),
		Sessions:             heartbeatUint(headers["Session-Count"]),
		SessionLimit:         heartbeatUint(headers["Max-Sessions"]),
		SessionsPeakFiveMin:  heartbeatUint(headers["Session-Peak-FiveMin"]),
		SessionsSinceStart:   heartbeatUint(headers["Session-Since-Startup"]),
		SessionsPerSecond:    heartbeatUint(headers["Session-Per-Sec-Last"]),
		SessionsPerSecLimit:  heartbeatUint(headers["Session-Per-Sec"]),
		SessionsPerSecPeak5m: heartbeatUint(headers["Session-Per-Sec-FiveMin"]),
	}
	if uptime := heartbeatUint(headers["Uptime-msec"]); uptime != nil {
		seconds := *uptime / 1000
		metrics.UptimeSeconds = &seconds
	}
	if value, err := strconv.ParseFloat(headers["Idle-CPU"], 64); err == nil && value >= 0 && value <= 100 {
		metrics.IdleCPU = &value
	}
	return metrics
}

func heartbeatUint(header string) *uint64 {
	if value, err := strconv.ParseUint(header, 10, 64); err == nil {
		return &value
	}
	return nil
}
