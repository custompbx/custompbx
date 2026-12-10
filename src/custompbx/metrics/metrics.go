package metrics

import (
	"custompbx/cfg"
	"custompbx/hepHandler"
	"custompbx/mainStruct"
	"custompbx/webcache"
	"os"
	"path/filepath"
	"runtime"
	"time"

	"github.com/shirou/gopsutil/cpu"
	"github.com/shirou/gopsutil/disk"
	"github.com/shirou/gopsutil/host"
	"github.com/shirou/gopsutil/mem"
	"github.com/shirou/gopsutil/process"
)

var startedAt = time.Now()

func UpdateMetrics() {
	local := mainStruct.DashboardData{OS: runtime.GOOS}
	local.Hostname, _ = os.Hostname()
	if info, err := host.Info(); err == nil && info != nil {
		local.Platform = info.Platform
	}
	if info, err := cpu.Info(); err == nil && len(info) > 0 {
		local.CPUModel, local.CPUFrequency = info[0].ModelName, info[0].Mhz
	}
	config, _ := cfg.ConfigPath()
	diskPath := filepath.Dir(config)
	self, _ := process.NewProcess(int32(os.Getpid()))

	sample := func(cpuIntervalReady bool) {
		local.Timestamp = time.Now()
		local.DynamicMetrics = systemMetrics(diskPath)
		runtimeSample := mainStruct.CustomPBXMetrics{
			Version: mainStruct.Version, UptimeSeconds: uint64(time.Since(startedAt) / time.Second), Goroutines: runtime.NumGoroutine(),
			HEPCollector: hepHandler.Snapshot(),
		}
		if self != nil {
			if value, err := self.Percent(0); err == nil && cpuIntervalReady && value >= 0 {
				runtimeSample.CPUPercent = &value
			}
			if memory, err := self.MemoryInfo(); err == nil && memory != nil {
				runtimeSample.RSSBytes = &memory.RSS
			}
		}
		local.CustomPBX = &runtimeSample
		webcache.SetDashboardLocal(local)
	}

	sample(false)
	tick := time.NewTicker(2 * time.Second)
	defer tick.Stop()
	for range tick.C {
		sample(true)
	}
}

func systemMetrics(diskPath string) mainStruct.DynamicMetrics {
	var data mainStruct.DynamicMetrics
	if info, err := mem.VirtualMemory(); err == nil && info != nil {
		data.TotalMemory, data.FreeMemory, data.PercentageUsedMemory = info.Total, info.Free, info.UsedPercent
	}
	if info, err := disk.Usage(diskPath); err == nil && info != nil {
		data.TotalDiscSpace, data.FreeDiskSpace, data.PercentageDiskUsage = info.Total, info.Free, info.UsedPercent
	}
	if values, err := cpu.Percent(0, true); err == nil {
		data.CoreUtilization = values
	}
	return data
}
