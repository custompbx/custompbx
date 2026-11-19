package fsesl

import (
	"reflect"
	"testing"
)

func TestParseInterfaceCatalogUsesRegisteredNamesAndMetadata(t *testing.T) {
	raw := `{"row_count":4,"rows":[
		{"name":" playback ","ikey":"mod_dptools","description":" Play audio ","syntax":" <file> "},
		{"name":"answer","ikey":"mod_dptools","syntax":null},
		{"name":"PLAYBACK","ikey":"another_module"},
		{"name":""}
	]}`
	got, err := parseInterfaceCatalog(raw)
	if err != nil {
		t.Fatal(err)
	}
	want := []InterfaceInfo{
		{Name: "answer", Module: "mod_dptools"},
		{Name: "playback", Module: "mod_dptools", Description: "Play audio", Syntax: "<file>"},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %#v, want %#v", got, want)
	}
}

func TestParseInterfaceCatalogDistinguishesEmptyAndInvalidReplies(t *testing.T) {
	got, err := parseInterfaceCatalog(`{"row_count":0}`)
	if err != nil || got == nil || len(got) != 0 {
		t.Fatalf("expected an empty application list, got %#v, %v", got, err)
	}
	for _, reply := range []string{`-ERR SQL Error`, `{}`, `{"row_count":2,"rows":[{"name":"answer"}]}`} {
		if _, err := parseInterfaceCatalog(reply); err == nil {
			t.Errorf("accepted malformed application reply %q", reply)
		}
	}
}
