package cfg

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sync"
)

var configurationWrite sync.Mutex

func ReadInstanceConnection() (Esl, error) {
	conf, err := RD()
	return conf.Fs.Esl, err
}

// SaveInstanceConnection stages the next ESL connection in the worker's own
// configuration. The running ESL client keeps its verified switch identity.
func SaveInstanceConnection(esl Esl) (Esl, error) {
	configurationWrite.Lock()
	defer configurationWrite.Unlock()
	path, err := ConfigPath()
	if err != nil {
		return Esl{}, err
	}
	content, err := os.ReadFile(path)
	if err != nil {
		return Esl{}, err
	}
	var conf GeneralCfg
	if err := json.Unmarshal(content, &conf); err != nil {
		return Esl{}, err
	}
	if esl.Pass == "" {
		esl.Pass = conf.Fs.Esl.Pass
	}
	if esl.Pass == "" {
		return Esl{}, errors.New("ESL password is required")
	}
	conf.Fs.Esl = esl
	return esl, writeConfiguration(path, conf)
}

func writeConfiguration(path string, conf GeneralCfg) error {
	content, err := json.MarshalIndent(conf, "", "    ")
	if err != nil {
		return err
	}
	file, err := os.CreateTemp(filepath.Dir(path), ".custompbx-config-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	if _, err := file.Write(content); err != nil {
		_ = file.Close()
		return err
	}
	if err := file.Close(); err != nil {
		return err
	}
	return os.Rename(file.Name(), path)
}
