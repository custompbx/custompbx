package xmlcurl

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"net"
	"net/http"
	"net/netip"
	"slices"
	"strings"
	"sync"
	"time"
)

const (
	PasswordEnv    = "CUSTOMPBX_XML_CURL_PASSWORD"
	TrustedHostEnv = "CUSTOMPBX_XML_CURL_TRUSTED_HOST"
	basicUser      = "freeswitch"
)

// Access authenticates remote clients or restricts access to loopback and an
// explicitly trusted peer, such as the FreeSWITCH service on the Compose network.
type Access struct {
	requirePassword bool
	passwordHash    [sha256.Size]byte
	trustedHost     string
	lookup          func(context.Context, string, string) ([]netip.Addr, error)
	mu              sync.Mutex
	peers           []netip.Addr
	peersUntil      time.Time
}

func NewAccess(password, trustedHost string, secure bool) (*Access, error) {
	if password != "" && !secure {
		return nil, errors.New(PasswordEnv + " requires xml_curl_server.secure=true")
	}
	return &Access{
		requirePassword: password != "",
		passwordHash:    sha256.Sum256([]byte(password)),
		trustedHost:     strings.TrimSpace(trustedHost),
		lookup:          net.DefaultResolver.LookupNetIP,
	}, nil
}

// Protect must run before middleware that rewrites the direct peer address.
func (a *Access) Protect(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if a.requirePassword {
			if r.TLS == nil {
				http.Error(w, "XML Curl credentials require HTTPS", http.StatusForbidden)
				return
			}
			user, password, ok := r.BasicAuth()
			gotUser := sha256.Sum256([]byte(user))
			wantUser := sha256.Sum256([]byte(basicUser))
			gotPassword := sha256.Sum256([]byte(password))
			match := subtle.ConstantTimeCompare(gotUser[:], wantUser[:]) &
				subtle.ConstantTimeCompare(gotPassword[:], a.passwordHash[:])
			if !ok || match != 1 {
				w.Header().Set("WWW-Authenticate", `Basic realm="CustomPBX XML Curl"`)
				http.Error(w, "XML Curl credentials required", http.StatusUnauthorized)
				return
			}
		} else if !a.trusts(r.Context(), r.RemoteAddr) {
			http.Error(w, "XML Curl peer is not allowed", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (a *Access) trusts(ctx context.Context, remoteAddr string) bool {
	peer, err := netip.ParseAddrPort(remoteAddr)
	if err != nil {
		return false
	}
	ip := peer.Addr().Unmap().WithZone("")
	if ip.IsLoopback() {
		return true
	}
	if a.trustedHost == "" {
		return false
	}
	if trustedIP, err := netip.ParseAddr(a.trustedHost); err == nil {
		return trustedIP.Unmap().WithZone("") == ip
	}

	a.mu.Lock()
	defer a.mu.Unlock()
	if !time.Now().Before(a.peersUntil) {
		lookupCtx, cancel := context.WithTimeout(ctx, time.Second)
		peers, err := a.lookup(lookupCtx, "ip", a.trustedHost)
		cancel()
		if err != nil {
			a.peers = nil
			a.peersUntil = time.Now().Add(time.Second)
			return false
		}
		a.peers = peers
		a.peersUntil = time.Now().Add(5 * time.Second)
	}
	return slices.ContainsFunc(a.peers, func(peer netip.Addr) bool {
		return peer.Unmap().WithZone("") == ip
	})
}
