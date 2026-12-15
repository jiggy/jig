"""Use the packed jig launcher from a terminal, with separate input decisions."""
import errno
import os
from pathlib import Path
import pty
import selectors
import signal
import subprocess
import sys
import time


CLI = sys.argv[1]
APPROVAL = b"Approve this exact revision and continue?"
DETAIL_APPROVAL = APPROVAL + b" [y/N] "
NETWORK = b"Allow fresh dependency resolution for this review?"
NETWORK_SCOPE = b"Permission covers all packages in this review."
PREPARING = b"Preparing dependencies for "
AUTHORITY = b"Allow the displayed new or changed resource grants?"
SOURCE = Path("flows/hello/FLOW.ts")
ARGS = ["run", "flow:flows/hello", "--input", '"Ada"', "--display", "plain"]
ENV = dict(os.environ, TERM="dumb", NO_COLOR="1")


def command(actions=(), args=ARGS, redirect=False):
    master, slave = pty.openpty()
    selector = selectors.DefaultSelector()
    child = None
    data = bytearray()
    try:
        child = subprocess.Popen(
            [CLI, *args], env=ENV, stdin=slave, stderr=slave,
            stdout=subprocess.PIPE if redirect else slave, start_new_session=True,
        )
        os.close(slave)
        slave = None
        os.set_blocking(master, False)
        selector.register(master, selectors.EVENT_READ)
        deadline = time.monotonic() + 150
        pending = iter(actions)
        action = next(pending, None)
        while selector.get_map() or child.poll() is None:
            if time.monotonic() >= deadline:
                raise TimeoutError(data.decode(errors="replace"))
            for key, _ in selector.select(0.05):
                try:
                    chunk = os.read(key.fd, 65536)
                except OSError as error:
                    if error.errno != errno.EIO:
                        raise
                    chunk = b""
                if not chunk:
                    selector.unregister(master)
                    continue
                data.extend(chunk)
                assert len(data) <= 512 * 1024, "interactive review output exceeded its fixture bound"
                if action is not None and action[0] in data:
                    action[1](master, child)
                    action = next(pending, None)
        assert action is None, data.decode(errors="replace")
        return child.wait(), bytes(data), child.stdout.read() if redirect else b""
    finally:
        if child is not None and child.poll() is None:
            os.killpg(child.pid, signal.SIGTERM)
            try:
                child.wait(timeout=10)
            except subprocess.TimeoutExpired:
                os.killpg(child.pid, signal.SIGKILL)
                child.wait(timeout=5)
        selector.close()
        os.close(master)
        if slave is not None:
            os.close(slave)


def enter(value):
    return lambda master, child: os.write(master, value + b"\n")


def check(result, code, *expected, absent=(), once=(), prose=()):
    actual, transcript, stdout = result
    assert (actual != 0 if code is None else actual == code), (actual, transcript, stdout)
    for text in expected:
        assert text in transcript + stdout, (text, transcript, stdout)
    # Terminal notices wrap at the current column width. Keep prompts and
    # package progress byte-exact while checking the complete warning text.
    if prose:
        words = b" ".join(transcript.split())
        for text in prose:
            assert text in words, (text, transcript)
    for text in absent:
        assert text not in transcript + stdout, (text, transcript, stdout)
    for text in once:
        assert (transcript + stdout).count(text) == 1, (text, transcript, stdout)
    return stdout


if sys.argv[2:] == ["unavailable"]:
    args = ["run", "binding:model", "--display", "plain"]
    before = Path("jig.lock").read_bytes()
    check(command([(APPROVAL, enter(b"y")), (AUTHORITY, enter(b""))], args),
          1, b"JIG_CHANGES_DECLINED", b"Resource delegation changes", absent=[NETWORK])
    assert Path("jig.lock").read_bytes() == before
    check(command([(APPROVAL, enter(b"y")), (AUTHORITY, enter(b"y"))], args),
          None, b"RUN_TARGET_UNAVAILABLE", b"No Flow was started", absent=[NETWORK])
    assert Path("jig.lock").read_bytes() != before
    check(command(args=args), None, b"RUN_TARGET_UNAVAILABLE", absent=[APPROVAL, AUTHORITY])
    print("Installed unavailable target and separate authority decisions passed.")
    sys.exit(0)

if sys.argv[2:] == ["kitchen"]:
    args = ["run", "binding:kitchen", "--input", "@tests/fixtures/weekend.json", "--display", "plain"]
    check(command([(NETWORK, enter(b""))], args), 1, b"JIG_RESOLUTION_DECLINED",
          absent=[PREPARING, APPROVAL], once=[NETWORK, NETWORK_SCOPE])
    assert not Path("jig.lock").exists()
    check(command([(NETWORK, enter(b"y")), (APPROVAL, enter(b"y"))], args),
          0, b"Saturday breakfast",
          prose=(b"Bun may contact dependency-selected public, private-network, or loopback "
                 b"services reachable from the host before graph validation.",
                 b"Requests cannot be undone. Jig may still reject unsupported dependencies.",
                 b"It grants no execution approval or Run network access."),
          once=[NETWORK, NETWORK_SCOPE, PREPARING + b'"flows/choose-cook"',
                PREPARING + b'"flows/plan-roster"'])
    print("Installed kitchen starter resolved two packages with one decision.")
    sys.exit(0)

original = SOURCE.read_bytes()
check(command([(NETWORK, enter(b""))]), 1, b"JIG_RESOLUTION_DECLINED", absent=[APPROVAL])
assert not Path("jig.lock").exists()
check(command(
    [(NETWORK, enter(b"y")), (APPROVAL, enter(b"d")),
     (DETAIL_APPROVAL, enter(b"y"))],
), 0, b"Authored source changes", b"flows/hello/FLOW.ts", b"Hello, Ada!")
check(command(), 0, b"Hello, Ada!", absent=[APPROVAL, NETWORK, b"Reviewing"])
approval_lock = Path("jig.lock").read_bytes()

try:
    SOURCE.write_bytes(original.replace(b"Hello,", b"Welcome,") + b"\n// hostile \x1b[2J\n")
    check(command([(APPROVAL, enter(b"d")), (DETAIL_APPROVAL, enter(b""))]),
          1, b"JIG_CHANGES_DECLINED", b"Welcome,", b"Additional lines are omitted from this preview.",
          b"\\u001b[2J", absent=[b"\x1b[2J", NETWORK, NETWORK_SCOPE, PREPARING])
    assert Path("jig.lock").read_bytes() == approval_lock
    check(command(redirect=True), 0, b"Hello, Ada!", absent=[APPROVAL, NETWORK, b"Welcome,"])
    check(command([(APPROVAL, lambda master, child: os.killpg(child.pid, signal.SIGINT))]),
          2, b"INTERRUPTED", absent=[b"Welcome, Ada!"])
    assert Path("jig.lock").read_bytes() == approval_lock

    def edit_after_display(master, child):
        SOURCE.write_bytes(original.replace(b"Hello,", b"Later,"))
        enter(b"y")(master, child)

    check(command([(APPROVAL, edit_after_display)]), 1, b"STALE_PLAN",
          absent=[b"Welcome, Ada!", b"Later, Ada!"])
    assert Path("jig.lock").read_bytes() == approval_lock
    check(command([(APPROVAL, enter(b"y"))]), 0, b"Later, Ada!", absent=[NETWORK])
finally:
    SOURCE.write_bytes(original)

# Return the fixture to its initial approved source for the ordinary client suite.
check(command([(APPROVAL, enter(b"y"))]), 0, b"Hello, Ada!", absent=[NETWORK])
print("Installed terminal approval, refusal, changed source, redirected output and interruption passed.")
