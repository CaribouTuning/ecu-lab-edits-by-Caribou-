// Garage Bridge reads and writes Nissan and Infiniti engine computers over a USB K-line cable
// for an app running in the browser. The work on the wire is nisprog's and npkern's, by
// fenugrec, which this program carries and runs.
//
// SPDX-License-Identifier: GPL-3.0-or-later
package main

import (
	"embed"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
)

//go:embed all:payload
var payload embed.FS

// unpack writes nisprog and the kernels it carries into a new folder of their own.
func unpack(dir string) (binary string, err error) {
	files, err := fs.ReadDir(payload, "payload")
	if err != nil {
		return "", err
	}
	for _, f := range files {
		b, err := payload.ReadFile("payload/" + f.Name())
		if err != nil {
			return "", err
		}
		if err := os.WriteFile(filepath.Join(dir, f.Name()), b, 0o700); err != nil {
			return "", err
		}
	}
	name := "nisprog"
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	binary = filepath.Join(dir, name)
	if _, err := os.Stat(binary); err != nil {
		return "", errors.New("this build has no nisprog in it: use build.sh")
	}
	return binary, nil
}

func run() error {
	port := flag.Int("port", 8347, "local port")
	flag.Parse()
	tmp, err := os.MkdirTemp("", "garagebridge")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	binary, err := unpack(tmp)
	if err != nil {
		return err
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}
	s := &Session{binary: binary, tmp: tmp, save: filepath.Join(home, "ECU backups"),
		kernel: func(k string) string { return filepath.Join(tmp, k) }, st: Status{Phase: idle}}
	s.recall()
	l, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		return errors.New("the Garage Bridge is already running in another window")
	}
	code := newCode()
	fmt.Printf("\n  Garage Bridge %s\n\n  Type this code into the app:   %s\n\n", version, code)
	fmt.Printf("  Backups go to %s\n  Keep this window open. Never close it while the ECU is being written.\n\n", s.save)
	fmt.Print("  Free software under the GPL, version 3, without any warranty. It runs nisprog and\n  npkern by fenugrec. Source: see SOURCE.txt.\n\n")
	return http.Serve(l, handler(s, code))
}

func main() {
	if err := run(); err != nil {
		fmt.Println("\n  " + err.Error())
		if runtime.GOOS == "windows" {
			fmt.Println("\n  Press Enter to close.")
			_, _ = fmt.Scanln()
		}
		os.Exit(1)
	}
}
