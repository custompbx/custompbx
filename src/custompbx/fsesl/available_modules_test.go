package fsesl

import (
	"slices"
	"testing"
)

func TestModuleCompletionsReturnSortedModuleNames(t *testing.T) {
	reply := "\n\n[           mod_sofia]\t[            mod_opus]\t[            mod_opus]\n" +
		"[       custom-module]\t[../../outside.so]\n\nwrite=4:mod_"
	got, err := parseModuleCompletions(reply)
	want := []string{"custom-module", "mod_opus", "mod_sofia"}
	if err != nil || !slices.Equal(got, want) {
		t.Fatalf("got %q, %v; want %q", got, err, want)
	}
}

func TestModuleCompletionsSeparateEmptyAndUnavailableReplies(t *testing.T) {
	got, err := parseModuleCompletions("\r\n\n\n")
	if err != nil || got == nil || len(got) != 0 {
		t.Fatalf("expected an empty module list, got %q, %v", got, err)
	}
	for _, reply := range []string{"-ERR command not found", "write=0:load"} {
		if _, err := parseModuleCompletions(reply); err == nil {
			t.Errorf("accepted invalid completion %q", reply)
		}
	}
}
