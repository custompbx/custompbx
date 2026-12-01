package fsesl

import (
	"encoding/json"
	"errors"
	"slices"
	"strings"
)

type InterfaceInfo struct {
	Name        string `json:"name"`
	Module      string `json:"module,omitempty"`
	Description string `json:"description,omitempty"`
	Syntax      string `json:"syntax,omitempty"`
}

func GetDialplanApplications() ([]InterfaceInfo, error) {
	return getInterfaceCatalog("show application as json")
}

func GetAPICommands() ([]InterfaceInfo, error) {
	return getInterfaceCatalog("show api as json")
}

func getInterfaceCatalog(command string) ([]InterfaceInfo, error) {
	if esl == nil || !esl.Connected() {
		return nil, errors.New("no esl connection")
	}
	response, err := esl.SendApiCmd(command)
	if err != nil {
		return nil, err
	}
	return parseInterfaceCatalog(response)
}

func parseInterfaceCatalog(raw string) ([]InterfaceInfo, error) {
	var response struct {
		RowCount *int `json:"row_count"`
		Rows     []struct {
			Name        string `json:"name"`
			Module      string `json:"ikey"`
			Description string `json:"description"`
			Syntax      string `json:"syntax"`
		} `json:"rows"`
	}
	if err := json.Unmarshal([]byte(raw), &response); err != nil ||
		response.RowCount == nil || *response.RowCount != len(response.Rows) {
		return nil, errors.New("invalid FreeSWITCH interface catalog")
	}

	entries := make([]InterfaceInfo, 0, len(response.Rows))
	seen := make(map[string]bool, len(response.Rows))
	for _, row := range response.Rows {
		name := strings.TrimSpace(row.Name)
		key := strings.ToLower(name)
		if key == "" || seen[key] {
			continue
		}
		seen[key] = true
		entries = append(entries, InterfaceInfo{
			Name:        name,
			Module:      strings.TrimSpace(row.Module),
			Description: strings.TrimSpace(row.Description),
			Syntax:      strings.TrimSpace(row.Syntax),
		})
	}
	slices.SortFunc(entries, func(a, b InterfaceInfo) int {
		return strings.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name))
	})
	return entries, nil
}
