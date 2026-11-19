package cache

import (
	"custompbx/altStruct"
	"testing"
)

func TestSIPRegistrationCountersResetAndDeduplicate(t *testing.T) {
	cache := NewFsDirectoryCache()
	domain := &altStruct.DirectoryDomain{Id: 1, Name: "office.example"}
	user := &altStruct.DirectoryDomainUser{Id: 2, Name: "1002", Parent: domain}
	if !cache.SetSIPRegistration(user, domain, true) || cache.SetSIPRegistration(user, domain, true) {
		t.Fatal("duplicate registration changed the count")
	}
	if count := cache.DomainCache.GetSipRegCounterList()[domain.Name]; count != 1 {
		t.Fatalf("registrations = %d", count)
	}
	cache.ReplaceSIPRegistrations(map[string]*altStruct.DirectoryDomain{domain.Name: domain}, nil)
	if count, exists := cache.DomainCache.GetSipRegCounterList()[domain.Name]; !exists || count != 0 {
		t.Fatalf("empty refresh failed: known=%t count=%d", exists, count)
	}
	cache.UserCache.ApplyToUser(user)
	if user.SipRegister {
		t.Fatal("old registration survived the refresh")
	}
	cache.ReplaceSIPRegistrations(map[string]*altStruct.DirectoryDomain{domain.Name: domain}, map[int64]*altStruct.DirectoryDomainUser{user.Id: user})
	if !user.SipRegister || cache.DomainCache.GetSipRegCounterList()[domain.Name] != 1 {
		t.Fatal("new registrations were not loaded")
	}
}
