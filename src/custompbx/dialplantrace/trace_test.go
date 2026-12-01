package dialplantrace

import (
	"testing"
	"time"
)

const firstUUID = "50be9a4e-c139-4529-86dc-c88311340ac6"
const otherUUID = "9612b711-bfba-43f7-8e1c-dbd419ccc54a"

func TestFirstMatchingCallAndOwnerIsolation(t *testing.T) {
	now := time.Now()
	monitor := newMonitor(func() time.Time { return now })
	if _, err := monitor.Start(1, Filter{}); err == nil {
		t.Fatal("empty filters must not arm a trace")
	}
	if _, err := monitor.Start(1, Filter{From: " 1001 ", To: "1002"}); err != nil {
		t.Fatal(err)
	}
	if _, err := monitor.Start(2, Filter{To: "1003"}); err != nil {
		t.Fatal(err)
	}

	monitor.Routing(Call{UUID: otherUUID, From: "1004", To: "1002"})
	if trace := monitor.Read(1, false); trace.State != "waiting" {
		t.Fatalf("only one field matched: %+v", trace)
	}
	call := Call{UUID: firstUUID, From: "1001", To: "1002", Context: "office"}
	evaluation := monitor.Lookup(call, Internal)
	if evaluation == nil {
		t.Fatal("matching XML request did not start trace")
	}
	evaluation.Add(Step{Kind: "condition", Outcome: "pass", ConditionID: 10})
	evaluation.Add(Step{Kind: "action", Application: "bridge"})
	evaluation.Commit()
	call.UUID = otherUUID
	monitor.Lookup(call, Static)
	monitor.Observe(otherUUID, Step{Kind: "execute", Application: "other"})
	monitor.Observe(firstUUID, Step{Kind: "condition", Source: Static, Outcome: "pass"})
	monitor.Observe(firstUUID, Step{Kind: "execute", Source: "esl", Outcome: "finished", Application: "bridge", Detail: "OK"})
	monitor.Hangup(firstUUID, "NORMAL_CLEARING")
	now = now.Add(time.Second)
	trace := monitor.Read(1, false)
	if trace.State != "complete" || trace.Call.UUID != firstUUID || trace.Mode != Internal || trace.Cause != "NORMAL_CLEARING" {
		t.Fatalf("unexpected completed trace: %+v", trace)
	}
	if len(trace.Steps) != 4 || trace.Steps[2].Kind != "action" || trace.Steps[3].Detail != "OK" {
		t.Fatalf("unexpected internal timeline: %+v", trace.Steps)
	}
	if other := monitor.Read(2, false); other.State != "waiting" || other.Call != nil || len(other.Steps) != 0 {
		t.Fatalf("trace crossed owner or filter: %+v", other)
	}
	if stopped := monitor.Read(2, true); stopped.State != "stopped" || monitor.Active() {
		t.Fatalf("stop did not clear active state: %+v", stopped)
	}
}

func TestStaticTraceUsesCorrelatedFreeSWITCHLogs(t *testing.T) {
	monitor := newMonitor(time.Now)
	if _, err := monitor.Start(1, Filter{To: "2000"}); err != nil {
		t.Fatal(err)
	}
	monitor.FreeSWITCHLog("mod_dialplan_xml.c", firstUUID, "[INFO] mod_dialplan_xml.c:613 Processing Office <1001>->2000 in context office\n")
	monitor.Observe(firstUUID, Step{Kind: "execute", Source: "esl", Outcome: "finished", Application: "set", Sequence: 42})
	monitor.Observe(firstUUID, Step{Kind: "execute", Source: "esl", Outcome: "started", Application: "set", Sequence: 41})
	monitor.FreeSWITCHLog("mod_dialplan_xml.c", otherUUID, "Dialplan: sofia/internal/test Action bridge(other)\n")
	monitor.FreeSWITCHLog("mod_dialplan_xml.c", firstUUID, "Dialplan: sofia/internal/test Regex (FAIL) [route] destination_number(2000) =~ /^3000$/ break=on-false\n"+
		"Dialplan: sofia/internal/test ANTI-Action set(fallback=true) INLINE\n"+
		"Dialplan: sofia/internal/test Date/Time Match (PASS) [opening-hours] break=on-false\n")
	trace := monitor.Read(1, false)
	if trace.Mode != Static || trace.Call == nil || trace.Call.UUID != firstUUID || len(trace.Steps) != 5 {
		t.Fatalf("unexpected static trace: %+v", trace)
	}
	check := trace.Steps[0]
	if check.Outcome != "fail" || check.Extension != "route" || check.Field != "destination_number" || check.Value != "2000" || check.Expression != "^3000$" {
		t.Fatalf("incorrect regex decision: %+v", check)
	}
	if anti := trace.Steps[2]; anti.Kind != "antiaction" || anti.Application != "set" || anti.Data != "fallback=true" || anti.Detail != "INLINE" {
		t.Fatalf("incorrect selected anti-action: %+v", anti)
	}
	if trace.Steps[3].Outcome != "started" || trace.Steps[4].Outcome != "finished" {
		t.Fatalf("execution is out of switch event order: %+v", trace.Steps[3:])
	}
}

func TestTraceExpiresAndCapsSteps(t *testing.T) {
	now := time.Now()
	monitor := newMonitor(func() time.Time { return now })
	if _, err := monitor.Start(1, Filter{To: "2000"}); err != nil {
		t.Fatal(err)
	}
	now = now.Add(waitLimit)
	monitor.Lookup(Call{UUID: firstUUID, To: "2000"}, Static)
	if trace := monitor.Read(1, false); trace.State != "expired" || trace.Call != nil {
		t.Fatalf("expired trace captured a call: %+v", trace)
	}
	if _, err := monitor.Start(1, Filter{To: "2000"}); err != nil {
		t.Fatal(err)
	}
	evaluation := monitor.Lookup(Call{UUID: firstUUID, To: "2000"}, Internal)
	for range maxSteps + 10 {
		evaluation.Add(Step{Kind: "condition", Outcome: "pass"})
	}
	evaluation.Commit()
	if trace := monitor.Read(1, false); len(trace.Steps) != maxSteps || !trace.Truncated {
		t.Fatalf("trace size limit not applied: %d steps, truncated=%t", len(trace.Steps), trace.Truncated)
	}
}
