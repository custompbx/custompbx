package fsesl

import (
	"errors"
	"regexp"
	"slices"
	"strings"
)

var moduleCompletionMatch = regexp.MustCompile(`\[[[:blank:]]*([A-Za-z0-9_][A-Za-z0-9_.-]*)[[:blank:]]*\]`)

func GetAvailableModules() ([]string, error) {
	if esl == nil || !esl.Connected() {
		return nil, errors.New("no esl connection")
	}
	// Ask the console to complete "load " at byte 5. The final character
	// keeps the space from being trimmed by Event Socket command handling.
	reply, err := esl.SendApiCmd("console_complete c=5;load _")
	if err != nil {
		return nil, err
	}
	return parseModuleCompletions(reply)
}

func parseModuleCompletions(reply string) ([]string, error) {
	reply = strings.TrimSpace(reply)
	if strings.HasPrefix(reply, "-") {
		return nil, errors.New("FreeSWITCH module completion is unavailable")
	}
	// The console adds a write= instruction after its bracketed matches.
	matches, _, _ := strings.Cut(reply, "\nwrite=")
	names := []string{}
	for _, match := range moduleCompletionMatch.FindAllStringSubmatch(matches, -1) {
		names = append(names, match[1])
	}
	if len(names) == 0 && reply != "" {
		return nil, errors.New("invalid FreeSWITCH module list")
	}
	slices.Sort(names)
	return slices.Compact(names), nil
}
