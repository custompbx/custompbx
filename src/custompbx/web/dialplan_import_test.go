package web

import (
	"custompbx/webStruct"
	"strings"
	"testing"
)

func TestDialplanImportRejectsMissingOrUnexpectedContext(t *testing.T) {
	for _, tc := range []struct {
		xml    string
		target int64
		detail string
	}{
		{xml: `<extension name="bare"/>`, detail: "select a target context"},
		{xml: `<context name="named"><extension name="inbound"/></context>`, target: 7, detail: "use their XML names"},
		{xml: `<extension name="incomplete">`, target: 7, detail: "XML"},
	} {
		response := importDialplanXML(&webStruct.MessageData{Event: eventDialplanImportXML, Id: tc.target, File: tc.xml})
		if response.MessageType != eventDialplanImportXML || response.ErrorCode != errorCodeInvalidRequest ||
			!strings.Contains(response.Error, tc.detail) {
			t.Fatalf("unexpected XML import response: %+v", response)
		}
	}
}
