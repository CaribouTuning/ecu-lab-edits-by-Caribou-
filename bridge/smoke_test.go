// SPDX-License-Identifier: GPL-3.0-or-later

package main

import (
	"os"
	"strings"
	"testing"
)

// Runs on Windows too: nisprog's prompts come through a pipe, and a port that is not there
// is reported as that.
func TestPortThatIsNotThere(t *testing.T) {
	bin := os.Getenv("NISPROG")
	if bin == "" {
		t.Skip("set NISPROG to a built nisprog")
	}
	s := &Session{binary: bin, tmp: t.TempDir(), save: t.TempDir(), kernel: func(k string) string { return k }, st: Status{Phase: idle}}
	port := "/dev/ttyUSB99"
	if os.PathSeparator == '\\' {
		port = "COM99"
	}
	_, err := s.read(port, deviceByName("7058"))
	if err == nil || !strings.Contains(err.Error(), "port would not open") {
		t.Fatalf("%v\n%s", err, strings.Join(s.status().Log, "\n"))
	}
	t.Log(ports())
}

func TestUnpacks(t *testing.T) {
	bin, err := unpack(t.TempDir())
	if err != nil {
		t.Skip(err)
	}
	n, err := startNisprog(bin, func(string) {})
	if err != nil {
		t.Fatal(err)
	}
	n.quit()
}
