package dialplantrace

import (
	"cmp"
	"errors"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode/utf8"
)

const (
	waitLimit    = 90 * time.Second
	captureLimit = 3 * time.Minute
	retention    = 15 * time.Minute
	maxTraces    = 24
	maxSteps     = 180
	maxLogLines  = 32
	maxText      = 512
)

const (
	Internal = "internal"
	Static   = "static"
)

var Default = newMonitor(time.Now)

type Call struct {
	UUID    string `json:"uuid"`
	From    string `json:"from"`
	To      string `json:"to"`
	Context string `json:"context"`
}

type Filter struct {
	From string `json:"from"`
	To   string `json:"to"`
}

type Step struct {
	Kind        string `json:"kind"`
	Source      string `json:"source"`
	Outcome     string `json:"outcome,omitempty"`
	Context     string `json:"context,omitempty"`
	Extension   string `json:"extension,omitempty"`
	ConditionID int64  `json:"condition_id,omitempty"`
	Field       string `json:"field,omitempty"`
	Value       string `json:"value,omitempty"`
	Expression  string `json:"expression,omitempty"`
	Application string `json:"application,omitempty"`
	Data        string `json:"data,omitempty"`
	Detail      string `json:"detail,omitempty"`
	Sequence    int64  `json:"-"`
}

type Snapshot struct {
	State     string    `json:"state"`
	Filter    Filter    `json:"filter"`
	Call      *Call     `json:"call,omitempty"`
	Mode      string    `json:"mode,omitempty"`
	Deadline  time.Time `json:"deadline,omitempty"`
	Steps     []Step    `json:"steps,omitempty"`
	Cause     string    `json:"cause,omitempty"`
	Truncated bool      `json:"truncated,omitempty"`
}

type capture struct {
	Snapshot
	finished time.Time
	ending   time.Time
	logLines int
}

type Monitor struct {
	mu     sync.Mutex
	now    func() time.Time
	traces map[int64]*capture
	active atomic.Bool
}

func newMonitor(now func() time.Time) *Monitor {
	return &Monitor{now: now, traces: make(map[int64]*capture)}
}

func (m *Monitor) Active() bool { return m.active.Load() }

func (m *Monitor) Start(owner int64, filter Filter) (Snapshot, error) {
	filter.From = strings.TrimSpace(filter.From)
	filter.To = strings.TrimSpace(filter.To)
	if owner <= 0 || (filter.From == "" && filter.To == "") || len(filter.From) > 128 || len(filter.To) > 128 {
		return Snapshot{}, errors.New("enter From or To, up to 128 bytes per field")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	now := m.now()
	m.prune(now)
	if m.traces[owner] == nil && len(m.traces) >= maxTraces {
		return Snapshot{}, errors.New("too many dialplan traces")
	}
	trace := &capture{Snapshot: Snapshot{State: "waiting", Filter: filter, Deadline: now.Add(waitLimit)}}
	m.traces[owner] = trace
	m.active.Store(true)
	return trace.Snapshot, nil
}

func (m *Monitor) Read(owner int64, stop bool) Snapshot {
	m.mu.Lock()
	defer m.mu.Unlock()
	now := m.now()
	m.prune(now)
	trace := m.traces[owner]
	if trace == nil {
		return Snapshot{State: "idle"}
	}
	if stop && (trace.State == "waiting" || trace.State == "capturing") {
		trace.finish("stopped", now)
		m.prune(now)
	}
	result := trace.Snapshot
	result.Steps = slices.Clone(result.Steps)
	slices.SortStableFunc(result.Steps, compareSteps)
	return result
}

// Lookup is called only when a call requests the dialplan. Routing provides a
// fallback for FreeSWITCH configurations that resolve XML without this request.
func (m *Monitor) Lookup(call Call, mode string) *Evaluation {
	if !m.Active() || call.UUID == "" {
		return nil
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	now := m.now()
	m.prune(now)
	var evaluation *Evaluation
	for owner, trace := range m.traces {
		if !trace.selectCall(call, now) {
			continue
		}
		trace.Mode = mode
		trace.append(Step{Kind: "lookup", Source: mode, Context: call.Context})
		if mode == Internal {
			if evaluation == nil {
				evaluation = &Evaluation{monitor: m, targets: make(map[int64]*capture)}
			}
			evaluation.targets[owner] = trace
		}
	}
	return evaluation
}

func (m *Monitor) Routing(call Call) {
	if !m.Active() || call.UUID == "" {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	now := m.now()
	m.prune(now)
	for _, trace := range m.traces {
		if trace.State == "waiting" && trace.selectCall(call, now) {
			trace.Mode = Static
		}
	}
}

func (m *Monitor) Observe(uuid string, step Step) {
	if !m.Active() || uuid == "" {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.prune(m.now())
	for _, trace := range m.traces {
		if !trace.hasCall(uuid) {
			continue
		}
		// The FreeSWITCH parser also sees the one synthetic extension produced
		// by the Go matcher. Keep its execution events and the real Go decisions.
		if step.Source == Static && trace.Mode == Internal && step.Kind != "log" {
			continue
		}
		trace.append(step)
	}
}

func (m *Monitor) Hangup(uuid, cause string) {
	if !m.Active() || uuid == "" {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	now := m.now()
	m.prune(now)
	for _, trace := range m.traces {
		if trace.hasCall(uuid) && trace.ending.IsZero() {
			trace.Cause = clip(cause)
			// ESL dispatches callbacks concurrently. Allow pending log and app
			// events to arrive before freezing the result.
			trace.ending = now.Add(time.Second)
		}
	}
}

func (m *Monitor) prune(now time.Time) {
	active := false
	for owner, trace := range m.traces {
		if trace.finished.IsZero() {
			switch {
			case !trace.ending.IsZero() && !now.Before(trace.ending):
				trace.finish("complete", trace.ending)
			case !now.Before(trace.Deadline):
				trace.finish("expired", trace.Deadline)
			default:
				active = true
			}
		}
		if !trace.finished.IsZero() && now.Sub(trace.finished) >= retention {
			delete(m.traces, owner)
		}
	}
	m.active.Store(active)
}

func (c *capture) finish(state string, now time.Time) {
	c.State = state
	c.finished = now
}

func (c *capture) selectCall(call Call, now time.Time) bool {
	if c.State != "waiting" {
		return c.hasCall(call.UUID)
	}
	if (c.Filter.From != "" && c.Filter.From != call.From) || (c.Filter.To != "" && c.Filter.To != call.To) {
		return false
	}
	call.From, call.To, call.Context = clip(call.From), clip(call.To), clip(call.Context)
	c.Call = &call
	c.State = "capturing"
	c.Deadline = now.Add(captureLimit)
	return true
}

func (c *capture) hasCall(uuid string) bool {
	return c.State == "capturing" && c.Call.UUID == uuid
}

func (c *capture) append(step Step) {
	if len(c.Steps) >= maxSteps || (step.Kind == "log" && c.logLines >= maxLogLines) {
		c.Truncated = true
		return
	}
	if step.Kind == "log" {
		c.logLines++
	}
	c.Steps = append(c.Steps, limitStep(step))
}

// The log and event callbacks are asynchronous. Keep routing decisions and
// execution in separate groups and order execution by the switch's sequence.
func compareSteps(left, right Step) int {
	if group := cmp.Compare(stepGroup(left), stepGroup(right)); group != 0 {
		return group
	}
	if left.Kind == "execute" {
		return cmp.Compare(left.Sequence, right.Sequence)
	}
	return 0
}

func stepGroup(step Step) int {
	switch step.Kind {
	case "condition":
		if step.Source == Static {
			return 1
		}
	case "action", "antiaction":
		if step.Source == Static {
			return 2
		}
	case "execute":
		return 3
	case "log":
		return 4
	}
	return 0
}

// Evaluation records one Go routing pass before the XML response is sent.
type Evaluation struct {
	monitor   *Monitor
	targets   map[int64]*capture
	steps     []Step
	truncated bool
}

func (e *Evaluation) Add(step Step) {
	if e == nil {
		return
	}
	if len(e.steps) >= maxSteps {
		e.truncated = true
		return
	}
	step.Source = Internal
	e.steps = append(e.steps, limitStep(step))
}

func (e *Evaluation) Commit() {
	if e == nil {
		return
	}
	m := e.monitor
	m.mu.Lock()
	defer m.mu.Unlock()
	m.prune(m.now())
	for owner, trace := range e.targets {
		if m.traces[owner] == trace && trace.State == "capturing" {
			for _, step := range e.steps {
				trace.append(step)
			}
			trace.Truncated = trace.Truncated || e.truncated
		}
	}
}

func limitStep(step Step) Step {
	step.Context, step.Extension, step.Field = clip(step.Context), clip(step.Extension), clip(step.Field)
	step.Value, step.Expression = clip(step.Value), clip(step.Expression)
	step.Application, step.Data, step.Detail = clip(step.Application), clip(step.Data), clip(step.Detail)
	return step
}

func clip(value string) string {
	if len(value) <= maxText {
		return value
	}
	end := maxText
	for end > 0 && !utf8.RuneStart(value[end]) {
		end--
	}
	return value[:end] + "…"
}
