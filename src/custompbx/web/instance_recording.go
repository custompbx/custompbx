package web

import (
	"custompbx/cache"
	"custompbx/webcache"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"strconv"
	"strings"
)

const InstanceRecordingPath = "/api/v1/instance-recording"
const InstancePeerRecordingPath = "/internal/instance/recording"

func ServeInstanceRecording(w http.ResponseWriter, r *http.Request) {
	requester, status := UserFromCookie(r, "token")
	if status != http.StatusOK {
		http.Error(w, http.StatusText(status), status)
		return
	}
	instanceID, err := strconv.ParseInt(r.URL.Query().Get("instance_id"), 10, 64)
	if err != nil || instanceID <= 0 {
		http.Error(w, http.StatusText(http.StatusBadRequest), http.StatusBadRequest)
		return
	}
	access, err := workspaceAccess(r.Context(), instanceID, requester.Id, eventGetCDR)
	if err != nil || access.ID == 0 {
		http.Error(w, http.StatusText(http.StatusForbidden), http.StatusForbidden)
		return
	}
	file := r.URL.Query().Get("path")
	if instanceID == cache.GetCurrentInstanceId() {
		serveRecording(w, r, file)
		return
	}
	target, ok := instanceReadPeers.targets[instanceID]
	if !ok {
		http.NotFound(w, r)
		return
	}
	values := url.Values{
		"instance_id": {strconv.FormatInt(instanceID, 10)},
		"user_id":     {strconv.FormatInt(requester.Id, 10)},
		"path":        {file},
	}
	remoteURL := strings.TrimSuffix(target.endpoint, InstancePeerReadPath) + InstancePeerRecordingPath + "?" + values.Encode()
	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, remoteURL, nil)
	if err != nil {
		http.Error(w, http.StatusText(http.StatusBadGateway), http.StatusBadGateway)
		return
	}
	req.Header.Set("Authorization", "Bearer "+target.token)
	for _, name := range []string{"Range", "If-Range", "If-Modified-Since", "If-None-Match"} {
		if value := r.Header.Get(name); value != "" {
			req.Header.Set(name, value)
		}
	}
	client := *target.client
	client.Timeout = 0 // The inbound request deadline also covers audio streaming.
	response, err := client.Do(req)
	if err != nil {
		http.Error(w, http.StatusText(http.StatusBadGateway), http.StatusBadGateway)
		return
	}
	defer response.Body.Close()
	if response.StatusCode >= 300 && response.StatusCode < 400 && response.StatusCode != http.StatusNotModified {
		http.Error(w, http.StatusText(http.StatusBadGateway), http.StatusBadGateway)
		return
	}
	for _, name := range []string{"Accept-Ranges", "Content-Length", "Content-Range", "Content-Type", "Last-Modified", "ETag"} {
		if value := response.Header.Get(name); value != "" {
			w.Header().Set(name, value)
		}
	}
	w.Header().Set("Cache-Control", "private, no-store")
	w.WriteHeader(response.StatusCode)
	_, _ = io.Copy(w, response.Body)
}

func ServeInstancePeerRecording(w http.ResponseWriter, r *http.Request) {
	if !instanceReadPeers.authenticPeer(r) {
		http.Error(w, http.StatusText(http.StatusUnauthorized), http.StatusUnauthorized)
		return
	}
	instanceID, instanceErr := strconv.ParseInt(r.URL.Query().Get("instance_id"), 10, 64)
	userID, userErr := strconv.ParseInt(r.URL.Query().Get("user_id"), 10, 64)
	if instanceErr != nil || userErr != nil || instanceID != cache.GetCurrentInstanceId() || userID <= 0 {
		http.NotFound(w, r)
		return
	}
	access, err := workspaceAccess(r.Context(), instanceID, userID, eventGetCDR)
	if err != nil || access.ID == 0 {
		http.Error(w, http.StatusText(http.StatusForbidden), http.StatusForbidden)
		return
	}
	serveRecording(w, r, r.URL.Query().Get("path"))
}

func ServeLocalRecording(w http.ResponseWriter, r *http.Request, segments ...string) {
	requester, status := UserFromCookie(r, "token")
	if status == http.StatusOK {
		status = RequireGroups(requester, adminOnly()...)
	}
	if status != http.StatusOK {
		http.Error(w, http.StatusText(status), status)
		return
	}
	serveRecording(w, r, strings.TrimRight(strings.Join(segments, "/"), "/"))
}

func serveRecording(w http.ResponseWriter, r *http.Request, file string) {
	rootPath := webcache.GetWebSetting(webcache.CdrFileServerPath)
	if rootPath == "" || rootPath == "/" || file == "" || path.Clean(file) != file ||
		strings.HasPrefix(file, "/") || strings.Contains(file, "\\") {
		http.NotFound(w, r)
		return
	}
	root, err := os.OpenRoot(rootPath)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer root.Close()
	recording, err := root.Open(file)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer recording.Close()
	info, err := recording.Stat()
	if err != nil || !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	w.Header().Del("Content-Type") // The application router defaults to JSON.
	w.Header().Set("Cache-Control", "private, no-store")
	http.ServeContent(w, r, info.Name(), info.ModTime(), recording)
}
