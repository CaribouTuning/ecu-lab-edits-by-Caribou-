/* SPDX-License-Identifier: GPL-3.0-or-later
 * Lets nisprog use a pseudo-terminal as a serial port in the tests: a pty has no modem
 * lines, break or UART settings, so those requests are answered here. */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdarg.h>
#include <string.h>
#include <sys/ioctl.h>
#include <linux/serial.h>
int ioctl(int fd, unsigned long req, ...) {
	static int (*real)(int, unsigned long, void *);
	va_list ap; va_start(ap, req); void *arg = va_arg(ap, void *); va_end(ap);
	if (!real) real = dlsym(RTLD_NEXT, "ioctl");
	switch (req) {
	case TIOCMGET: *(int *)arg = TIOCM_DTR; return 0;
	case TIOCMSET: case TIOCMBIS: case TIOCMBIC: case TIOCSBRK: case TIOCCBRK: case TIOCSSERIAL: return 0;
	case TIOCGSERIAL: memset(arg, 0, sizeof(struct serial_struct)); return 0;
	}
	return real(fd, req, arg);
}
