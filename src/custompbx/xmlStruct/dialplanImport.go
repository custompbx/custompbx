package xmlStruct

import (
	"encoding/xml"
	"fmt"
	"io"
	"slices"
	"strings"
)

const MaxDialplanXMLBytes = 1 << 20

type DialplanImport struct {
	Contexts   []*Context
	Extensions []*Extension
}

const importRoot = "dialplan-import"

var dialplanImportAttrs = map[string][]string{
	importRoot:  {},
	"document":  {"type"},
	"section":   {"name", "description"},
	"dialplan":  {},
	"include":   {},
	"context":   {"name", "description"},
	"extension": {"name", "continue", "description"},
	"condition": {"break", "field", "expression", "hour", "mday", "mon", "mweek", "wday",
		"date-time", "time-of-day", "year", "minute", "week", "yday", "minday", "tz-offset", "dst", "regex"},
	"regex":       {"field", "expression"},
	"action":      {"application", "data", "inline", "loop"},
	"anti-action": {"application", "data", "inline", "loop"},
}

func ParseDialplanImport(raw string) (DialplanImport, error) {
	parsed := DialplanImport{}
	if len(raw) > MaxDialplanXMLBytes {
		return parsed, fmt.Errorf("dialplan XML exceeds %d KiB", MaxDialplanXMLBytes/1024)
	}
	raw = strings.TrimSpace(strings.TrimPrefix(raw, "\uFEFF"))
	if strings.HasPrefix(raw, "<?xml ") || strings.HasPrefix(raw, "<?xml\n") || strings.HasPrefix(raw, "<?xml\t") || strings.HasPrefix(raw, "<?xml\r") {
		end := strings.Index(raw, "?>")
		if end < 0 {
			return parsed, fmt.Errorf("unterminated XML declaration")
		}
		raw = raw[end+2:]
	}
	wrapped := "<" + importRoot + ">" + raw + "</" + importRoot + ">"
	if err := validateDialplanImport(wrapped); err != nil {
		return parsed, err
	}

	decoder := xml.NewDecoder(strings.NewReader(wrapped))
	targets := make(map[string]*Context)
	for {
		token, err := decoder.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			return DialplanImport{}, err
		}
		start, ok := token.(xml.StartElement)
		if !ok {
			continue
		}
		switch start.Name.Local {
		case "section":
			if nonDialplanSection(start) {
				if err := decoder.Skip(); err != nil {
					return DialplanImport{}, err
				}
			}
		case "context":
			var value Context
			if err := decoder.DecodeElement(&value, &start); err != nil {
				return DialplanImport{}, err
			}
			value.Attrname = strings.TrimSpace(value.Attrname)
			if target := targets[value.Attrname]; target != nil {
				target.Extension = append(target.Extension, value.Extension...)
			} else {
				targets[value.Attrname] = &value
				parsed.Contexts = append(parsed.Contexts, &value)
			}
		case "extension":
			var value Extension
			if err := decoder.DecodeElement(&value, &start); err != nil {
				return DialplanImport{}, err
			}
			parsed.Extensions = append(parsed.Extensions, &value)
		}
	}
	if len(parsed.Contexts) == 0 && len(parsed.Extensions) == 0 {
		return DialplanImport{}, fmt.Errorf("XML must contain a dialplan context or extension")
	}
	if len(parsed.Contexts) != 0 && len(parsed.Extensions) != 0 {
		return DialplanImport{}, fmt.Errorf("XML mixes named contexts with extensions outside any context")
	}
	for _, context := range parsed.Contexts {
		if err := normalizeImportedExtensions(context.Extension, context.Attrname); err != nil {
			return DialplanImport{}, err
		}
	}
	if err := normalizeImportedExtensions(parsed.Extensions, "target context"); err != nil {
		return DialplanImport{}, err
	}
	return parsed, nil
}

func importAttr(element xml.StartElement, name string) string {
	for _, attr := range element.Attr {
		if attr.Name.Local == name {
			return attr.Value
		}
	}
	return ""
}

func nonDialplanSection(element xml.StartElement) bool {
	name := importAttr(element, "name")
	return name != "" && name != "dialplan"
}

func validImportChild(parent, child string) bool {
	switch parent {
	case "":
		return child == importRoot
	case importRoot, "include", "dialplan", "section", "document":
		return slices.Contains([]string{"document", "include", "dialplan", "section", "context", "extension"}, child)
	case "context":
		return child == "extension"
	case "extension":
		return child == "condition"
	case "condition":
		return child == "action" || child == "anti-action" || child == "regex"
	default:
		return false
	}
}

func validateDialplanImport(wrapped string) error {
	decoder := xml.NewDecoder(strings.NewReader(wrapped))
	var stack []string
	seenRoot := false
	for {
		token, err := decoder.Token()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
		parent := ""
		if len(stack) != 0 {
			parent = stack[len(stack)-1]
		}
		switch value := token.(type) {
		case xml.StartElement:
			name := value.Name.Local
			if name == "X-PRE-PROCESS" || name == "X-NO-PRE-PROCESS" {
				return fmt.Errorf("FreeSWITCH preprocessing directives require expanded dialplan XML")
			}
			if value.Name.Space != "" || !validImportChild(parent, name) || len(stack) >= 32 {
				return fmt.Errorf("unsupported dialplan element <%s>", name)
			}
			if parent == "" {
				if seenRoot {
					return fmt.Errorf("unexpected dialplan document boundary")
				}
				seenRoot = true
			}
			if name == "section" && nonDialplanSection(value) {
				if parent != "document" {
					return fmt.Errorf("the XML section is not a dialplan")
				}
				if err := decoder.Skip(); err != nil {
					return err
				}
				continue
			}
			if err := validateImportAttrs(value); err != nil {
				return err
			}
			stack = append(stack, name)
		case xml.EndElement:
			stack = stack[:len(stack)-1]
		case xml.CharData:
			if parent != "action" && parent != "anti-action" && strings.TrimSpace(string(value)) != "" {
				return fmt.Errorf("unexpected text in dialplan XML")
			}
		case xml.Directive, xml.ProcInst:
			return fmt.Errorf("XML directives are not supported; use expanded dialplan XML")
		}
	}
}

func validateImportAttrs(element xml.StartElement) error {
	name := element.Name.Local
	seen := make(map[string]bool, len(element.Attr))
	for _, attr := range element.Attr {
		key := attr.Name.Local
		if attr.Name.Space != "" || seen[key] || !slices.Contains(dialplanImportAttrs[name], key) {
			return fmt.Errorf("unsupported or repeated attribute %q on <%s>", key, name)
		}
		seen[key] = true
		switch key {
		case "continue", "inline":
			flag := strings.ToLower(strings.TrimSpace(attr.Value))
			if flag != "true" && flag != "false" {
				return fmt.Errorf("%s on <%s> must be true or false", key, name)
			}
			if name == "anti-action" && flag == "true" {
				return fmt.Errorf("inline anti-actions are not supported")
			}
		case "loop":
			if attr.Value != "1" {
				return fmt.Errorf("action loops are not supported")
			}
		}
	}
	required := map[string]string{"context": "name", "extension": "name", "regex": "field", "action": "application", "anti-action": "application"}
	if key := required[name]; key != "" && strings.TrimSpace(importAttr(element, key)) == "" {
		return fmt.Errorf("<%s> requires a %s attribute", name, key)
	}
	return nil
}

func normalizeImportedExtensions(extensions []*Extension, context string) error {
	names := make(map[string]bool, len(extensions))
	for _, extension := range extensions {
		extension.Attrname = strings.TrimSpace(extension.Attrname)
		if names[extension.Attrname] {
			return fmt.Errorf("duplicate extension %q in %s", extension.Attrname, context)
		}
		names[extension.Attrname] = true
		extension.Attrcontinue = strings.ToLower(strings.TrimSpace(extension.Attrcontinue))
		for _, condition := range extension.Condition {
			for _, action := range condition.Action {
				action.Attrapplication = strings.TrimSpace(action.Attrapplication)
				action.Attrinline = strings.ToLower(strings.TrimSpace(action.Attrinline))
				if text := strings.TrimSpace(action.Text); text != "" {
					action.Attrdata = text
				}
			}
			for _, action := range condition.AntiAction {
				action.Attrapplication = strings.TrimSpace(action.Attrapplication)
				if text := strings.TrimSpace(action.Text); text != "" {
					action.Attrdata = text
				}
			}
		}
	}
	return nil
}
