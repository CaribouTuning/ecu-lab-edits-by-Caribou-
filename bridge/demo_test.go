// SPDX-License-Identifier: GPL-3.0-or-later

//go:build linux

package main

import (
	"net/http"
	"os"
	"testing"
	"time"
)

// With DEMO_ROM set to a 1 MB ROM file, serves the bridge on its usual port with a simulated
// ECU holding that file, code DEMO-DEMO, so an app can be tried end to end without a car. The
// ECU's memory is written to DEMO_ROM.after every second.
func TestDemo(t *testing.T) {
	file := os.Getenv("DEMO_ROM")
	if file == "" {
		t.Skip("set DEMO_ROM to try an app against a simulated ECU")
	}
	rom, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	s, e := session(t), plug(t, rom)
	listPorts = func() []string { return []string{e.path} }
	go func() {
		for range time.Tick(time.Second) {
			e.mu.Lock()
			_ = os.WriteFile(file+".after", e.rom, 0o600)
			e.mu.Unlock()
		}
	}()
	t.Fatal(http.ListenAndServe("127.0.0.1:8347", handler(s, "DEMO-DEMO")))
}
