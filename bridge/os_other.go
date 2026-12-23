// SPDX-License-Identifier: GPL-3.0-or-later

//go:build !windows

package main

import (
	"os/exec"
	"path/filepath"
	"sort"
)

func hideWindow(*exec.Cmd) {}

func ports() []string {
	list := []string{}
	for _, g := range []string{"/dev/ttyUSB*", "/dev/ttyACM*", "/dev/cu.usb*"} {
		m, _ := filepath.Glob(g)
		list = append(list, m...)
	}
	sort.Strings(list)
	return list
}

func stayAwake() func() { return func() {} }
