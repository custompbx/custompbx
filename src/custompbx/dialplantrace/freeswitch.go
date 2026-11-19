package dialplantrace

import (
	"regexp"
	"strings"

	"github.com/google/uuid"
)

var (
	processingLine = regexp.MustCompile(`\bProcessing .* <([^<>]*)>->(.*?) in context (\S+)`)
	conditionLine  = regexp.MustCompile(`Dialplan:\s+\S+ Regex \((PASS|FAIL)\) \[([^\]]*)\] (.*?)\((.*)\) =~ /(.*)/ (.*)$`)
	datetimeLine   = regexp.MustCompile(`Dialplan:\s+\S+ Date/Time ?Match \((PASS|FAIL)\) \[([^\]]*)\](?: (.*))?$`)
	absoluteLine   = regexp.MustCompile(`Dialplan:\s+\S+ Absolute Condition \[([^\]]*)\](?: (.*))?$`)
	actionLine     = regexp.MustCompile(`Dialplan:\s+\S+ (Action|ANTI-Action) ([^\s(]+)\((.*)\)(?: (INLINE))?$`)
)

func CallFromHeaders(headers map[string]string) Call {
	id := headers["Unique-ID"]
	if id == "" {
		id = headers["Channel-Unique-ID"]
	}
	if id == "" {
		id = headers["Caller-Unique-ID"]
	}
	return Call{UUID: normalizeUUID(id), From: headers["Caller-Caller-ID-Number"], To: headers["Caller-Destination-Number"], Context: headers["Caller-Context"]}
}

func (m *Monitor) FreeSWITCHLog(file, userData, body string) {
	if !m.Active() {
		return
	}
	file = file[strings.LastIndexAny(file, `/\`)+1:]
	if file != "mod_dialplan_xml.c" && file != "switch_core_session.c" {
		return
	}
	id := normalizeUUID(userData)
	if id == "" {
		return
	}
	for line := range strings.SplitSeq(body, "\n") {
		line = strings.TrimSpace(line)
		if file == "switch_core_session.c" {
			if strings.Contains(line, "EXECUTE [depth=") {
				m.Observe(id, Step{Kind: "log", Source: Static, Detail: line})
			}
			continue
		}
		if parts := processingLine.FindStringSubmatch(line); parts != nil {
			m.Routing(Call{UUID: id, From: parts[1], To: parts[2], Context: parts[3]})
			continue
		}
		if line != "" {
			m.Observe(id, parseDialplanLine(line))
		}
	}
}

func parseDialplanLine(line string) Step {
	if parts := conditionLine.FindStringSubmatch(line); parts != nil {
		return Step{Kind: "condition", Source: Static, Outcome: strings.ToLower(parts[1]), Extension: parts[2],
			Field: parts[3], Value: parts[4], Expression: parts[5], Detail: parts[6]}
	}
	if parts := datetimeLine.FindStringSubmatch(line); parts != nil {
		return Step{Kind: "condition", Source: Static, Outcome: strings.ToLower(parts[1]), Extension: parts[2], Detail: line}
	}
	if parts := absoluteLine.FindStringSubmatch(line); parts != nil {
		return Step{Kind: "condition", Source: Static, Outcome: "pass", Extension: parts[1], Detail: line}
	}
	if parts := actionLine.FindStringSubmatch(line); parts != nil {
		kind := "action"
		if parts[1] == "ANTI-Action" {
			kind = "antiaction"
		}
		return Step{Kind: kind, Source: Static, Application: parts[2], Data: parts[3], Detail: parts[4]}
	}
	return Step{Kind: "log", Source: Static, Detail: line}
}

func normalizeUUID(value string) string {
	if len(value) != 36 {
		return ""
	}
	id, err := uuid.Parse(value)
	if err != nil {
		return ""
	}
	return id.String()
}
