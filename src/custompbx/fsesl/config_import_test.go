package fsesl

import (
	"reflect"
	"testing"
)

func TestParseModuleConfigurationsRecognizesFreeSwitchXMLForms(t *testing.T) {
	const acl = `<configuration name="acl.conf"><network-lists/></configuration>`
	const sofia = `<configuration name="sofia.conf"><profiles/></configuration>`
	for _, test := range []struct {
		name string
		xml  string
		want []string
	}{
		{"single", acl, []string{"acl.conf"}},
		{"section", `<section name="configuration">` + acl + sofia + `</section>`, []string{"acl.conf", "sofia.conf"}},
		{"include", `<include>` + acl + sofia + `</include>`, []string{"acl.conf", "sofia.conf"}},
		{"document", `<document type="freeswitch/xml"><section name="dialplan">` + acl +
			`</section><section name="configuration">` + sofia + `</section></document>`, []string{"sofia.conf"}},
		{"wrong section", `<section name="directory">` + acl + `</section>`, nil},
		{"malformed", `<include>` + acl, nil},
	} {
		t.Run(test.name, func(t *testing.T) {
			configurations, err := parseModuleConfigurations(test.xml)
			if test.want == nil {
				if err == nil {
					t.Fatal("expected the document to be rejected")
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			var names []string
			for _, config := range configurations {
				names = append(names, config.Attrname)
			}
			if !reflect.DeepEqual(names, test.want) {
				t.Fatalf("configuration names %v, want %v", names, test.want)
			}
		})
	}
}
