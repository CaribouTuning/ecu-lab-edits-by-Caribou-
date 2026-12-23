// SPDX-License-Identifier: GPL-3.0-or-later

package main

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"os/exec"
	"strings"
	"sync"
	"time"
)

// Nisprog is a running nisprog, given one command at a time.
type Nisprog struct {
	cmd  *exec.Cmd
	in   io.WriteCloser
	mu   sync.Mutex
	buf  bytes.Buffer
	news chan struct{}
	done chan struct{}
	log  func(string)
}

var errGone = errors.New("nisprog stopped")

const mainPrompt = "nisprog> "

func startNisprog(path string, log func(string)) (*Nisprog, error) {
	n := &Nisprog{cmd: exec.Command(path), news: make(chan struct{}, 1), done: make(chan struct{}), log: log}
	hideWindow(n.cmd)
	in, err := n.cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	n.in = in
	n.cmd.Stdout, n.cmd.Stderr = n, n
	if err := n.cmd.Start(); err != nil {
		return nil, fmt.Errorf("nisprog would not start: %w", err)
	}
	go func() { _ = n.cmd.Wait(); close(n.done) }()
	_, err = n.wait(15*time.Second, nil, mainPrompt)
	return n, err
}

// Write takes what nisprog prints.
func (n *Nisprog) Write(p []byte) (int, error) {
	n.mu.Lock()
	n.buf.Write(p)
	n.mu.Unlock()
	select {
	case n.news <- struct{}{}:
	default:
	}
	return len(p), nil
}

// wait returns everything printed up to one of the prompts. `quiet` is how long nisprog may
// print nothing: a long job keeps talking, a hung one does not.
func (n *Nisprog) wait(quiet time.Duration, progress func(string), prompts ...string) (string, error) {
	timer := time.NewTimer(quiet)
	defer timer.Stop()
	for {
		n.mu.Lock()
		text := n.buf.String()
		for _, p := range prompts {
			if strings.HasSuffix(text, p) {
				n.buf.Reset()
				n.mu.Unlock()
				for _, l := range strings.FieldsFunc(text, func(r rune) bool { return r == '\n' }) {
					// A progress line overwrites itself; the last one is enough.
					l = strings.TrimRight(l, "\r ")
					l = l[strings.LastIndex(l, "\r")+1:]
					if strings.TrimSpace(l) != "" {
						n.log(l)
					}
				}
				return text, nil
			}
		}
		n.mu.Unlock()
		if progress != nil {
			tail := text[max(0, len(text)-200):]
			progress(tail[strings.LastIndex(tail, "\r")+1:])
		}
		select {
		case <-n.news:
			timer.Reset(quiet)
		case <-n.done:
			return text, errGone
		case <-timer.C:
			return text, errors.New("nisprog stopped answering")
		}
	}
}

// run sends one line and returns what it printed. The answer to a question ends in the
// question's own prompt, "\n> ".
func (n *Nisprog) run(line string, quiet time.Duration, progress func(string), extra ...string) (string, error) {
	if strings.ContainsAny(line, "\r\n\x00") {
		return "", errors.New("a command must be one line")
	}
	if _, err := io.WriteString(n.in, line+"\n"); err != nil {
		return "", errGone
	}
	return n.wait(quiet, progress, append([]string{mainPrompt}, extra...)...)
}

func (n *Nisprog) quit() {
	_, _ = io.WriteString(n.in, "quit\n")
	_ = n.in.Close()
	select {
	case <-n.done:
	case <-time.After(3 * time.Second):
		_ = n.cmd.Process.Kill()
	}
}
