package web

import (
	"custompbx/altData"
	"custompbx/cache"
	"custompbx/cfg"
	"custompbx/daemonCache"
	"custompbx/dataSourceAdapter"
	"custompbx/mainStruct"
	"custompbx/pbxcache"
	"custompbx/webStruct"
	"custompbx/webcache"
)

func getDashboardData(data *webStruct.MessageData) webStruct.UserResponse {
	profiles, gateways := altData.GetSofiaProfilesAndGateways()
	profiles = dataSourceAdapter.UpdateSofiaProfileStatuses(profiles)
	gateways = dataSourceAdapter.UpdateSofiaGatewayStatuses(gateways)
	dashboard := dashboardSnapshot()
	dashboard.SofiaProfiles = profiles
	dashboard.SofiaGateways = gateways
	dashboard.SofiaSnapshot = true
	return webStruct.UserResponse{MessageType: data.Event, Dashboard: dashboard}
}

func dashboardSnapshot() *mainStruct.Dashboard {
	dashboard := webcache.DashboardSnapshot()
	daemon := daemonCache.Snapshot()
	dashboard.Services = &mainStruct.DashboardServices{PostgreSQL: daemon.DatabaseConnection, ESL: daemon.ESLConnection}
	if !daemon.ESLConnection {
		dashboard.FreeSWITCH = &mainStruct.FreeSWITCHMetrics{}
	}
	if dashboard.FreeSWITCH.Hostname == "" {
		dashboard.FreeSWITCH.Hostname = cfg.CustomPbx.Fs.Esl.Host
	}
	if !dashboard.Timestamp.IsZero() {
		registrations := cache.GetDomainSipRegsCounter()
		dashboard.DomainSipRegs = &registrations
		total, answered := pbxcache.GetChannelsCounter()
		dashboard.CallsCounter = map[string]int{"total": total, "answered": answered}
	}
	return dashboard
}
