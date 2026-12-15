"""Exercise the Windows installer with a running 1.0.1 server and new 2.x clients.

Extract a trusted 1.0.1 release to .check/baseline-1.0.1 first. Both installs
use a fresh directory under .check. No model turns are started.
"""
from contextlib import ExitStack
import json
import os
from shutil import which
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.request import build_opener, ProxyHandler
from host import Client, ROOT

base = ROOT / ".check"
old = base / "baseline-1.0.1"
shell = which("pwsh") or which("powershell")
manifest = old / "plugins/swarm/.codex-plugin/plugin.json"
if not shell or not manifest.exists() or json.loads(manifest.read_text(encoding="utf-8"))["version"] != "1.0.1":
    raise SystemExit("Requires PowerShell and a trusted 1.0.1 release under .check/baseline-1.0.1")
intermediate = base / "baseline-2.0.0"
via_v2 = "--via-2.0.0" in sys.argv
if via_v2:
    prior = intermediate / "plugins/swarm/.codex-plugin/plugin.json"
    if not prior.is_file() or json.loads(prior.read_text(encoding="utf-8"))["version"] != "2.0.0":
        raise SystemExit("Extract a trusted 2.0.0 release to .check/baseline-2.0.0")

http = build_opener(ProxyHandler({}))


def install(source):
    subprocess.run([shell, "-NoProfile", "-File", str(source / "install.ps1")],
                   cwd=source, check=True, timeout=60, stdout=subprocess.DEVNULL)


def op(client, tid, tool, **kw):
    result = client.call(tid, "swarm", tool, **kw)
    data = json.loads(result["content"][0]["text"])
    assert not result.get("isError"), (tool, data.get("error"))
    return data


def get(url):
    with http.open(url, timeout=6) as response:
        assert response.status == 200
        return response.read()


with TemporaryDirectory(prefix="test-upgrade-", dir=base) as home:
    os.environ.update(CODEX_HOME=home, NO_PROXY="127.0.0.1,localhost")
    install(old)
    with Client(home) as coordinator, ExitStack() as stack:
        tid = coordinator.start()
        assert len(coordinator.servers(tid)[0]["tools"]) == 6
        run = op(coordinator, tid, "start", workspace=home, title="Upgrade", goal="Check one document")["id"]

        def lead(tool, **kw):
            return op(coordinator, tid, tool, id=run, **kw)

        url = lead("board", view="live")["url"]
        assets = {path: get(url + path) for path in ("", "ui.js", "style.css", "swarm.png")}
        invite = lead("assign", name="package", brief="Check quantity")["invite"]
        if via_v2:
            install(intermediate)
            middle = stack.enter_context(Client(home))
            late = stack.enter_context(Client(home))
            mid, late_id = middle.start(), late.start()
            assert len(late.servers(late_id)[0]["tools"]) == 7
            mid_run = op(middle, mid, "start", workspace=home, title="Existing 2.0", goal="Review one item")["id"]
            mid_url = op(middle, mid, "board", id=mid_run, view="live")["url"]
            mid_assets = {path: get(mid_url + path) for path in assets}
            late_invite = op(middle, mid, "assign", id=mid_run, name="late", brief="Review item")["invite"]
        install(ROOT)
        assert all(get(url + path) == content for path, content in assets.items())
        assert json.loads(get(url + "data?after=0"))["total"] == 1
        if via_v2:
            assert all(get(mid_url + path) == content for path, content in mid_assets.items())
            joined = op(late, late_id, "work", id=mid_run, action="join", invite=late_invite, guide=True)
            assert joined["you"]["name"] == "late" and joined["guide"]
            op(middle, mid, "control", id=mid_run, action="stop", text="Upgrade check done")
            print("OK: concurrent 1.0.1 and 2.0.0 live pages and delayed member join")
        with Client(home) as worker, Client(home) as reviewer:
            wid, rid = worker.start(), reviewer.start()
            for client, thread in [(worker, wid), (reviewer, rid)]:
                assert len(client.servers(thread)[0]["tools"]) == 7

            def deliver(filename):
                op(worker, wid, "work", id=run, action="submit", text="Counted", evidence=["1 row"],
                   artifacts=[filename])
                assert lead("board", view="brief")["members"][0]["artifacts"] == [filename]

            op(worker, wid, "work", id=run, action="join", invite=invite)
            deliver("one.txt")
            invite = lead("assign", name="verifier", brief="Inspect original document")["invite"]
            packet = op(reviewer, rid, "work", id=run, action="join", invite=invite)
            assert packet["assignments"][0]["artifacts"] == ["one.txt"]
            op(reviewer, rid, "work", id=run, action="review", round=packet["round"], verdict="changes",
               text="Check total", fix=["package"], evidence=["Missing row"])
            assert lead("board", view="brief")["submitted"] == 0
            deliver("two.txt")
            packet = op(reviewer, rid, "board", id=run, view="packet")
            assert packet["assignments"][0]["artifacts"] == ["two.txt"]
            op(reviewer, rid, "work", id=run, action="review", round=packet["round"], verdict="pass",
               text="Confirmed", evidence=["Checked updated total"])
            lead("control", action="finish", text="Verified")
            assert json.loads(get(url + "data?after=0"))["verified"]
            assert op(worker, wid, "board", id=run, view="brief")["state"] == "finished"
print("OK: live 1.x board during upgrade, 2.x workers, neutral materials, corrections and final acceptance")
