#!/usr/bin/env python3
"""Linux control: adopt and reap descendants of the supplied test invocation."""
import ctypes
import errno
import os
import sys
import time

PR_SET_CHILD_SUBREAPER = 36
libc = ctypes.CDLL(None, use_errno=True)
if libc.prctl(PR_SET_CHILD_SUBREAPER, 1, 0, 0, 0) == -1:
    raise OSError(ctypes.get_errno(), "PR_SET_CHILD_SUBREAPER")

root = os.fork()
if root == 0:
    os.execvp(sys.argv[1], sys.argv[1:])

# Always let Jest and its normal parents reap their own children. waitpid here
# sees only our direct children and orphans Linux has adopted into this scope.
root_status = None
expires = None
while True:
    try:
        pid, status = os.waitpid(-1, os.WNOHANG)
    except ChildProcessError:
        break
    except OSError as exc:
        if exc.errno != errno.EINTR:
            raise
        continue
    if pid == root:
        root_status = os.waitstatus_to_exitcode(status)
        expires = time.monotonic() + 1
    elif pid == 0:
        if expires is not None and time.monotonic() >= expires:
            raise SystemExit("Subreaper still has children one second after Jest exited")
        time.sleep(0.005)
    else:
        print(f"subreaper waited pid={pid} status={os.waitstatus_to_exitcode(status)}", file=sys.stderr, flush=True)

if root_status is None:
    raise SystemExit("Could not obtain Jest's exit status")
raise SystemExit(root_status if root_status >= 0 else 128 - root_status)
