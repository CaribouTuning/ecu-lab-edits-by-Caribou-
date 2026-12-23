// SPDX-License-Identifier: GPL-3.0-or-later

package main

import (
	"os/exec"
	"runtime"
	"sort"
	"syscall"
	"unsafe"
)

func hideWindow(c *exec.Cmd) { c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true} }

// ports lists the serial ports Windows has now.
func ports() []string {
	list := []string{}
	var key syscall.Handle
	path, _ := syscall.UTF16PtrFromString(`HARDWARE\DEVICEMAP\SERIALCOMM`)
	if syscall.RegOpenKeyEx(syscall.HKEY_LOCAL_MACHINE, path, 0, syscall.KEY_READ, &key) != nil {
		return list
	}
	defer syscall.RegCloseKey(key)
	enum := syscall.NewLazyDLL("advapi32.dll").NewProc("RegEnumValueW")
	for i := 0; ; i++ {
		name := make([]uint16, 256)
		data := make([]uint16, 128)
		nl, dl := uint32(len(name)), uint32(2*len(data))
		r, _, _ := enum.Call(uintptr(key), uintptr(i), uintptr(unsafe.Pointer(&name[0])), uintptr(unsafe.Pointer(&nl)), 0, 0, uintptr(unsafe.Pointer(&data[0])), uintptr(unsafe.Pointer(&dl)))
		if r != 0 {
			break
		}
		list = append(list, syscall.UTF16ToString(data))
	}
	sort.Strings(list)
	return list
}

// stayAwake keeps the laptop from going to sleep in the middle of a job.
func stayAwake() func() {
	set := syscall.NewLazyDLL("kernel32.dll").NewProc("SetThreadExecutionState")
	const continuous, system, display = 0x80000000, 0x1, 0x2
	stop := make(chan struct{})
	// The setting belongs to a thread, so one is kept for it.
	go func() {
		runtime.LockOSThread()
		_, _, _ = set.Call(continuous | system | display)
		<-stop
		_, _, _ = set.Call(continuous)
	}()
	return func() { close(stop) }
}
