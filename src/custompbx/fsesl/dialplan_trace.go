package fsesl

import (
	"custompbx/dialplantrace"
	"strconv"
	"strings"

	"github.com/zusrut/fsock"
)

const (
	nameChannelStateEvent      = "CHANNEL_STATE"
	nameChannelExecute         = "CHANNEL_EXECUTE"
	nameChannelExecuteComplete = "CHANNEL_EXECUTE_COMPLETE"
)

func traceChannelEvent(event string, _ int) {
	if !dialplantrace.Default.Active() {
		return
	}
	headers := fsock.FSEventStrToMap(event, nil)
	call := dialplantrace.CallFromHeaders(headers)
	switch headers[EventName] {
	case nameChannelStateEvent:
		if headers[NameChannelState] == "CS_ROUTING" && strings.EqualFold(headers[NameChannelDialplan], "XML") {
			dialplantrace.Default.Routing(call)
		}
	case nameChannelExecute, nameChannelExecuteComplete:
		if headers["Application"] == "" {
			return
		}
		step := dialplantrace.Step{Kind: "execute", Source: "esl", Outcome: "started", Context: call.Context,
			Application: headers["Application"], Data: headers["Application-Data"]}
		step.Sequence, _ = strconv.ParseInt(headers["Event-Sequence"], 10, 64)
		if headers[EventName] == nameChannelExecuteComplete {
			step.Outcome = "finished"
			step.Detail = headers["Application-Response"]
			if step.Detail == "_none_" {
				step.Detail = ""
			}
		}
		dialplantrace.Default.Observe(call.UUID, step)
	}
}
