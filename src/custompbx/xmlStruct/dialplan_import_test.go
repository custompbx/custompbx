package xmlStruct

import (
	"strings"
	"testing"
)

func TestParseDialplanImport(t *testing.T) {
	input := `<?xml version="1.0"?>
	<document type="freeswitch/xml">
	  <section name="directory"><domain name="example.test"/></section>
	  <section name="dialplan">
	    <include><context name="default"><extension name="sales" continue="true">
	      <condition field="destination_number" expression="^2000$" hour="9-17" mday="1-15" regex="all">
	        <regex field="caller_id_number" expression="^10"/>
	        <action application="set" inline="true">team=sales &amp; support</action>
	        <anti-action application="hangup" data="CALL_REJECTED"/>
	      </condition>
	    </extension></context></include>
	    <context name="default"><extension name="support"/></context>
	  </section>
	</document>`
	result, err := ParseDialplanImport(input)
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Extensions) != 0 || len(result.Contexts) != 1 || result.Contexts[0].Attrname != "default" {
		t.Fatalf("incorrect context placement: %+v", result)
	}
	extensions := result.Contexts[0].Extension
	if len(extensions) != 2 || extensions[0].Attrcontinue != "true" || extensions[1].Attrname != "support" {
		t.Fatalf("extension order or attributes lost: %+v", extensions)
	}
	condition := extensions[0].Condition[0]
	if condition.Attrhour != "9-17" || condition.Attrmday != "1-15" || condition.Attrregex != "all" ||
		condition.Regex[0].Attrexpression != "^10" || condition.Action[0].Attrdata != "team=sales & support" ||
		condition.Action[0].Attrinline != "true" || condition.AntiAction[0].Attrdata != "CALL_REJECTED" {
		t.Fatalf("rule attributes or actions lost: %+v", condition)
	}
}

func TestParseDialplanExtensionFragments(t *testing.T) {
	for _, input := range []string{
		`<extension name="first"/><extension name="second"/>`,
		`<include><extension name="first"/><extension name="second"/></include>`,
	} {
		result, err := ParseDialplanImport(input)
		if err != nil || len(result.Contexts) != 0 || len(result.Extensions) != 2 ||
			result.Extensions[0].Attrname != "first" || result.Extensions[1].Attrname != "second" {
			t.Fatalf("fragment parsing returned %+v, %v", result, err)
		}
	}
}

func TestParseDialplanImportRejectsAmbiguousOrUnsupportedXML(t *testing.T) {
	for _, input := range []string{
		"",
		`<extension name="missing-close">`,
		`<context/><extension name="loose"/>`,
		`<context name="default"/><extension name="loose"/>`,
		`<include><extension name="duplicate"/><extension name="duplicate"/></include>`,
		`<context name="default"><X-PRE-PROCESS cmd="include" data="rules/*.xml"/></context>`,
		`<extension name="invalid"><condition><anti-action application="set" inline="true"/></condition></extension>`,
		`<extension name="invalid"><condition><action application="answer" loop="2"/></condition></extension>`,
		`<!DOCTYPE dialplan SYSTEM "external.xml"><context name="default"/>`,
		strings.Repeat(" ", MaxDialplanXMLBytes+1),
	} {
		if _, err := ParseDialplanImport(input); err == nil {
			t.Errorf("accepted invalid dialplan XML beginning %q", input[:min(len(input), 100)])
		}
	}
}
