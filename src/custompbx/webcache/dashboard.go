package webcache

import (
	"custompbx/mainStruct"
	"sync"
)

var dashboardSamples struct {
	sync.RWMutex
	local         mainStruct.DashboardData
	switchRuntime mainStruct.FreeSWITCHMetrics
}

func SetDashboardLocal(sample mainStruct.DashboardData) {
	dashboardSamples.Lock()
	dashboardSamples.local = sample
	dashboardSamples.Unlock()
}

func SetDashboardFreeSWITCH(sample mainStruct.FreeSWITCHMetrics) {
	dashboardSamples.Lock()
	dashboardSamples.switchRuntime = sample
	dashboardSamples.Unlock()
}

// The collectors replace complete samples and never modify their fields after
// publication. Snapshot copies are safe to encode while new samples arrive.
func DashboardSnapshot() *mainStruct.Dashboard {
	dashboardSamples.RLock()
	local, switchRuntime := dashboardSamples.local, dashboardSamples.switchRuntime
	dashboardSamples.RUnlock()
	return &mainStruct.Dashboard{DashboardData: &local, FSMetrics: &mainStruct.FSMetrics{FreeSWITCH: &switchRuntime}}
}
