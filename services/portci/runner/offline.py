"""Restrict the package process and its descendants before executing Go."""
import ctypes as c
import errno
import os
import resource
import sys


def isolate():
    if os.geteuid() == 0:
        raise PermissionError("Go checks may not run as root")
    # The package process gets no inherited sockets, no new privileges, no
    # socket creation or network connections, and no asynchronous I/O rings.
    libc = c.CDLL(None, use_errno=True)
    if libc.prctl(38, 1, 0, 0, 0) != 0:  # PR_SET_NO_NEW_PRIVS
        raise OSError(c.get_errno(), "cannot disable new privileges")
    lib = c.CDLL("libseccomp.so.2")
    lib.seccomp_init.argtypes = [c.c_uint32]
    lib.seccomp_init.restype = c.c_void_p
    lib.seccomp_syscall_resolve_name.argtypes = [c.c_char_p]
    lib.seccomp_rule_add.argtypes = [c.c_void_p, c.c_uint32, c.c_int, c.c_uint]
    lib.seccomp_load.argtypes = lib.seccomp_release.argtypes = [c.c_void_p]
    lib.seccomp_release.restype = None
    ctx = lib.seccomp_init(0x7FFF0000)  # SCMP_ACT_ALLOW
    if not ctx:
        raise OSError("seccomp unavailable")
    try:
        denied = 0x00050000 | errno.EPERM  # SCMP_ACT_ERRNO
        for call in (b"socket", b"socketpair", b"connect", b"bind", b"listen",
                     b"accept", b"accept4", b"sendto", b"sendmsg", b"sendmmsg",
                     b"io_uring_setup", b"io_uring_enter", b"io_uring_register",
                     b"ptrace", b"process_vm_writev", b"pidfd_getfd",
                     b"setns", b"unshare", b"setsid", b"setpgid"):
            nr = lib.seccomp_syscall_resolve_name(call)
            if nr < 0 or lib.seccomp_rule_add(ctx, denied, nr, 0):
                raise OSError("cannot construct offline policy")
        if lib.seccomp_load(ctx) != 0:
            raise OSError("cannot enforce offline policy")
    finally:
        lib.seccomp_release(ctx)
    for kind, cap in [(resource.RLIMIT_NPROC, 128), (resource.RLIMIT_NOFILE, 512),
                      (resource.RLIMIT_CORE, 0), (resource.RLIMIT_FSIZE, 256 << 20)]:
        hard = resource.getrlimit(kind)[1]
        bounded = cap if hard == resource.RLIM_INFINITY else min(cap, hard)
        resource.setrlimit(kind, (bounded, bounded))


if __name__ == "__main__":
    isolate()
    os.execv("/usr/local/go/bin/go", ["go", *sys.argv[1:]])
