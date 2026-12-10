package xmlcurl

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"testing"
)

func TestAccessUsesTheDirectPeer(t *testing.T) {
	access, err := NewAccess("", "freeswitch-host", true)
	if err != nil {
		t.Fatal(err)
	}
	lookups := 0
	access.lookup = func(_ context.Context, network, host string) ([]netip.Addr, error) {
		if network != "ip" || host != "freeswitch-host" {
			t.Fatalf("unexpected peer lookup: %q, %q", network, host)
		}
		lookups++
		return []netip.Addr{netip.MustParseAddr("172.20.0.4")}, nil
	}
	handler := access.Protect(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	for _, test := range []struct {
		peer      string
		forwarded string
		want      int
	}{
		{"127.0.0.1:12345", "", http.StatusNoContent},
		{"[::1]:12345", "", http.StatusNoContent},
		{"172.20.0.4:12345", "", http.StatusNoContent},
		{"[::ffff:172.20.0.4]:12345", "", http.StatusNoContent},
		{"172.20.0.6:12345", "172.20.0.4", http.StatusForbidden},
	} {
		req := httptest.NewRequest(http.MethodPost, "https://pbx.example.test/conf/config", nil)
		req.RemoteAddr = test.peer
		req.Header.Set("X-Forwarded-For", test.forwarded)
		resp := httptest.NewRecorder()
		handler.ServeHTTP(resp, req)
		if resp.Code != test.want {
			t.Fatalf("peer %s: got status %d, want %d", test.peer, resp.Code, test.want)
		}
	}
	if lookups != 1 {
		t.Fatalf("trusted host looked up %d times, want 1", lookups)
	}
}

func TestAccessWithPasswordRequiresHTTPSAndCredentials(t *testing.T) {
	if _, err := NewAccess("test-password", "", false); err == nil {
		t.Fatal("accepted password authentication with TLS disabled")
	}
	access, err := NewAccess("test-password", "freeswitch-host", true)
	if err != nil {
		t.Fatal(err)
	}
	handler := access.Protect(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	for _, test := range []struct {
		scheme, user, password string
		want                   int
	}{
		{"https", "", "", http.StatusUnauthorized},
		{"https", "another-user", "test-password", http.StatusUnauthorized},
		{"https", "freeswitch", "another-password", http.StatusUnauthorized},
		{"http", "freeswitch", "test-password", http.StatusForbidden},
		{"https", "freeswitch", "test-password", http.StatusNoContent},
	} {
		req := httptest.NewRequest(http.MethodPost, test.scheme+"://pbx.example.test/conf/config", nil)
		req.RemoteAddr = "127.0.0.1:12345"
		if test.user != "" {
			req.SetBasicAuth(test.user, test.password)
		}
		resp := httptest.NewRecorder()
		handler.ServeHTTP(resp, req)
		if resp.Code != test.want {
			t.Fatalf("%s %s: got status %d, want %d", test.scheme, test.user, resp.Code, test.want)
		}
		if test.want == http.StatusUnauthorized && resp.Header().Get("WWW-Authenticate") == "" {
			t.Fatal("missing HTTP authentication challenge")
		}
	}
}
