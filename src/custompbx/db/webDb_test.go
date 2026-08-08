package db

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/crypto/bcrypt"
)

func TestHashToken(t *testing.T) {
	a := HashToken("one")
	b := HashToken("two")
	if len(a) != 64 || a == b || a != HashToken("one") {
		t.Fatalf("unexpected hashes: %q %q", a, b)
	}
	if a == "one" {
		t.Fatal("token stored without hashing")
	}
}

func TestGenerateInitialAdminPassword(t *testing.T) {
	first, err := generateInitialAdminPassword()
	if err != nil {
		t.Fatal(err)
	}
	second, err := generateInitialAdminPassword()
	if err != nil {
		t.Fatal(err)
	}
	if first == second {
		t.Fatal("generated identical initial administrator passwords")
	}
	if len(first) != 24 {
		t.Fatalf("unexpected generated password length: %d", len(first))
	}
	if strings.ContainsAny(first, "+/=") {
		t.Fatalf("password is not URL-safe: %q", first)
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(first), bcrypt.DefaultCost)
	if err != nil {
		t.Fatal(err)
	}
	if err = bcrypt.CompareHashAndPassword(hash, []byte(first)); err != nil {
		t.Fatalf("generated password cannot be verified: %v", err)
	}
}

func TestWriteInitialAdminPassword(t *testing.T) {
	path := filepath.Join(t.TempDir(), "bootstrap", "initial_admin_password")
	if err := writeInitialAdminPassword(path, "first-password"); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(data) != "first-password\n" {
		t.Fatalf("unexpected password file contents: %q", data)
	}

	if err = writeInitialAdminPassword(path, "replacement-password"); err != nil {
		t.Fatal(err)
	}
	data, err = os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(data) != "replacement-password\n" {
		t.Fatalf("password file was not replaced: %q", data)
	}

	if info, statErr := os.Stat(path); statErr != nil {
		t.Fatal(statErr)
	} else if info.Mode().Perm()&0077 != 0 {
		t.Fatalf("password file is accessible outside its owner: %o", info.Mode().Perm())
	}
}
