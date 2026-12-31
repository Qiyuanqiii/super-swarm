"""Inspect an installed plugin and optionally exercise it in an isolated CODEX_HOME."""
from host import Client, Path, ROOT, os, json
from concurrent.futures import ThreadPoolExecutor
from urllib.request import build_opener, ProxyHandler
import argparse
import time

HOME = Path(os.environ.get("CODEX_HOME") or Path.home()/".codex").resolve()
SOURCE = ROOT / "plugins/swarm"
MARKETPLACE = HOME/"local-marketplaces/swarm-local/.agents/plugins/marketplace.json"
parser = argparse.ArgumentParser()
parser.add_argument("--exercise", action="store_true", help="write a temporary test run in .check")
args = parser.parse_args()
if args.exercise and not HOME.is_relative_to((ROOT/".check").resolve()):
    raise SystemExit("Exercise requires an isolated installation inside .check")
cwd = ROOT/".check" if args.exercise else ROOT


def call(c, thread, tool, failure=False, **params):
    result = c.call(thread, "swarm", tool, **params)
    data = json.loads(result["content"][0]["text"])
    assert bool(result.get("isError")) == failure, (tool, data.get("error"), result.get("isError"))
    return data


def inspect(c):
    skills = {x["name"]:x for x in c.skills()}
    assert "swarm" in skills and "swarm:member" in skills
    for name in ["swarm","swarm:member"]:
        assert skills[name]["enabled"]
    assert Path(skills["swarm"]["path"]).read_bytes() == (SOURCE/"skills/swarm/SKILL.md").read_bytes()
    assert Path(skills["swarm:member"]["path"]).read_bytes() == (SOURCE/"members/member/SKILL.md").read_bytes()
    details = c.rpc("plugin/read",dict(pluginName="swarm",marketplacePath=str(MARKETPLACE)))["plugin"]
    item = details["summary"]
    assert item["installed"] and item["enabled"]
    manifest = json.loads((SOURCE/".codex-plugin/plugin.json").read_text(encoding="utf-8"))
    assert item["localVersion"] == manifest["version"]
    for pluginKey,skillKey,filename in [("composerIcon","iconSmall","composer.png"),("logo","iconLarge","logo.png")]:
        reference = (SOURCE/"skills/swarm/assets"/filename).read_bytes()
        assert Path(item["interface"][pluginKey]).read_bytes() == reference
        assert Path(skills["swarm"]["interface"][skillKey]).read_bytes() == reference
    tid = c.start()
    servers = c.servers(tid)
    assert len(servers)==1, c.log[-3:]
    assert set(servers[0]["tools"]) == {"start","assign","task","board","post","work","control"}
    tools = servers[0]["tools"]
    assert "also" in tools["post"]["inputSchema"]["properties"]
    assert "capacity" in tools["work"]["inputSchema"]["properties"]["action"]["enum"]
    assert "runs" in call(c,tid,"board",view="list",workspace=c.cwd)
    if args.exercise and not (HOME/"swarm/boards.sqlite").is_file():
        raise RuntimeError("Swarm did not open the isolated database. Refusing write tests.")
    print("OK: fresh Codex app-server, installed",item["id"],item["localVersion"],"enabled, swarm + swarm:member, matching plugin & skill icons, 7 tools, live board list")
    return tid


def exercise(c, main):
    with Client(cwd) as w1, Client(cwd) as w2, Client(cwd) as v:
        a,b,r=w1.start(),w2.start(),v.start()
        assert len({main,a,b,r})==4
        run = call(c,main,"start",workspace=c.cwd,title="Client integration",goal="Check distinct counts and independent review")["id"]
        def act(client,thread,tool,**kw):
            return call(client,thread,tool,id=run,**kw)
        invite_a = act(c,main,"assign",name="numbers",brief="Count A",files=["reports/a"])["invite"]
        invite_b = act(c,main,"assign",name="labels",brief="Count B",files=["reports/b"])["invite"]
        act(c,main,"work",action="join",invite=invite_a,failure=True)
        for worker in [w1,w2,v]: assert len(worker.servers({w1:a,w2:b,v:r}[worker]))==1
        def member(client,thread,invite):
            assigned = act(client,thread,"work",action="join",invite=invite)
            role = assigned["you"]["name"]
            for i in range(6):
                act(client,thread,"post",text=role+" observation "+str(i),to=["coordinator"])
            task, = assigned["tasks"]
            act(client,thread,"work",action="submit",task=task["id"],revision=task["revision"],
                text="Counted",evidence=["Measured 2 entries in "+role])
        with ThreadPoolExecutor(2) as pool:
            jobs=[pool.submit(member,*inputs) for inputs in [(w1,a,invite_a),(w2,b,invite_b)]]
            for job in jobs: job.result()
        invite_r=act(c,main,"assign",name="verifier",brief="Check A and B independently")["invite"]
        act(w1,a,"work",action="join",invite=invite_r,failure=True)
        packet=act(v,r,"work",action="join",invite=invite_r)
        assert len(packet["assignments"])==2 and "Counted" not in json.dumps(packet) and "Measured" not in json.dumps(packet)
        act(v,r,"board",view="feed",failure=True)
        act(v,r,"work",action="review",verdict="changes",round=packet["round"],text="Repeat B",fix=["labels"],evidence=["Recount requested"])
        act(c,main,"control",action="finish",text="done",failure=True)
        denied=act(w2,b,"work",action="submit",text="Late result",evidence=["Old labels"],failure=True)
        assert "revision" in denied["error"]
        task, = act(w2,b,"board",view="packet")["tasks"]
        assert task["id"]=="labels" and task["revision"]==2
        act(w2,b,"work",action="submit",task=task["id"],revision=task["revision"],
            text="Recounted",evidence=["Rechecked labels"])
        act(v,r,"work",action="review",verdict="pass",round=packet["round"],text="done",evidence=["old"],failure=True)
        current=act(v,r,"board",view="packet")
        act(v,r,"work",action="review",verdict="pass",round=current["round"],text="Rechecked",evidence=["Matched 2 and 2"])
        feed=act(c,main,"board",view="feed",after=0,limit=100)
        assert [p["seq"] for p in feed["posts"]]==list(range(1,feed["seq"]+1))
        assert len([p for p in feed["posts"] if p["kind"]=="message"])==12
        link=act(c,main,"board",view="live")["url"]
        http=build_opener(ProxyHandler({}))
        assert link.startswith("http://127.0.0.1:")
        assert http.open(link,timeout=5).status==200
        act(c,main,"control",action="finish",text="Verified the updated batch")
        data=json.load(http.open(link+"data",timeout=5))
        assert data["state"]=="finished" and data["verified"]
        print("OK: 4 independent app-server processes, 2 concurrent workers, private invitation binding, 12 ordered cross-process messages, rework, stale review denial, final pass and live dashboard")
        exercise_tasks((c,main),(w1,a),(w2,b),(v,r))


def exercise_tasks(root, left, right, reviewer):
    started=call(*root,"start",workspace=root[0].cwd,title="核对两份导出",goal="核对退款与金额，独立复核",slots=4)
    run=started["id"]
    assert started["plan"]["capacity"]==3
    def act(user,method,**kw):
        return call(*user,method,id=run,**kw)
    assert "ackThrough" in started["coordination"]
    now = time.time_ns() // 1_000_000
    capacity = act(root,"work",action="capacity",remainingPct=76,sampledAt=now,resetsAt=now//1000+600)["capacity"]
    assert capacity["runId"] == run and capacity["atLeastPct"] == 70
    for peer,role in [(left,"source"),(right,"checks")]:
        job=act(root,"assign",name=role,brief="Check "+role,memberOnly=True)
        joined=act(peer,"work",action="join",invite=job["invite"],peerTools=peer==right)
        assert joined["you"]["state"]=="idle"
        assert joined["capacity"]==capacity
    def check_delivery():
        for kind, via in [("message","send_message"),("question","followup_task"),("handoff","followup_task")]:
            result=act(right,"post",to=["source"],kind=kind,text="Delivery check")
            assert result["routes"]==[{"recipient":"source","via":via,"through":result["seq"]}]
        broadcast=act(right,"post",to=["workers"],kind="message",text="For the team")
        assert "routes" not in broadcast
    check_delivery()  # Idle peer
    act(root,"task",action="create",task="count",brief="Check refund count")
    act(root,"task",action="create",task="amount",brief="Check sum",needs=["count"],assignee="checks")
    act(root,"task",action="create",task="merge",brief="Check final export",assignee="coordinator")
    batch=act(right,"post",kind="question",to=["source"],text="First",also=["Second","Third"])
    route, = batch["routes"]
    assert route["events"]==batch["events"] and route["via"]=="followup_task"
    page=act(left,"board",view="packet",includeInbox=True)
    assert [p["seq"] for p in page["inbox"][-3:]]==route["events"]
    assert [p["text"] for p in page["inbox"][-3:]]==["First","Second","Third"]
    assert act(left,"board",view="packet",includeInbox=True,ifUnchanged=page["tag"])["unchanged"]
    claimed=act(left,"work",action="claim",task="count",ackThrough=page["through"])
    assert claimed["unread"]==0
    item=claimed["task"]
    check_delivery()  # Same peer after picking up work
    act(right,"work",action="claim",task="count",failure=True)
    fact=act(left,"post",kind="fact",task="count",text="Refund present",tags=["refund"],evidence=["record 2"])
    query=act(right,"board",view="knowledge",tag="refund",q="present")
    assert [item["seq"] for item in query["knowledge"]]==[fact["seq"]]
    released=act(left,"work",action="submit",task="count",revision=item["revision"],
                 text="Two orders",evidence=["order IDs 1, 2"])
    assert released["released"]==["amount"]
    assert released["routes"]==[{"recipient":"checks","via":"coordinator","through":released["seq"]}]
    state=act(root,"board",view="status")
    assert state["reviewable"]==["count"] and "tasks" not in state
    assert any(p["name"]=="checks" and p["relayThrough"]==released["seq"] for p in state["pending"])
    mail=act(right,"board",view="inbox")
    assert mail["inbox"][-1]["seq"]==released["seq"]
    act(right,"work",action="ack",through=mail["through"])
    assert not any(p["name"]=="checks" for p in act(root,"board",view="status")["pending"])
    reply=act(right,"post",kind="handoff",task="amount",to=["source"],text="Confirm input date")
    assert reply["routes"][0]["via"]=="followup_task"
    invitation=act(root,"assign",name="verifier",brief="Check the exported results")
    packet=act(reviewer,"work",action="join",invite=invitation["invite"])
    assert not packet["allSubmitted"] and [t["id"] for t in packet["assignments"]]==["count"]
    assert "Two orders" not in json.dumps(packet)
    assert "capacity" not in packet and "coordination" not in packet
    act(reviewer,"board",view="capacity",failure=True)
    for view in ("status","knowledge","inbox","tasks"):
        act(reviewer,"board",view=view,failure=True)
    def judge(job,verdict="pass",failure=False):
        return act(reviewer,"work",action="review",task=job["id"],revision=job["revision"],
                   text="Check record boundaries",evidence=["compared to source"],verdict=verdict,failure=failure)
    assert not judge(item)["verified"]
    act(right,"work",action="submit",task="amount",revision=1,text="Sum checked",evidence=["reconciled"])
    act(root,"work",action="submit",task="merge",revision=1,text="Joined",evidence=["two lines"])
    pending={x["id"]:x for x in act(reviewer,"board",view="packet")["assignments"]}
    assert set(pending)=={"amount","merge"}
    judge(pending["amount"])
    judge(pending["merge"],"changes")
    act(root,"control",action="finish",text="still pending",failure=True)
    assert act(root,"board",view="status")["reviewed"]==2
    merged=act(root,"board",view="packet")["tasks"][0]
    act(root,"work",action="submit",task="merge",revision=merged["revision"],text="Rechecked",evidence=["updated"])
    judge(pending["merge"],failure=True)
    assert judge(merged)["verified"]
    act(root,"control",action="finish",text="Verified")
    print("OK: run-scoped capacity, one route for 3 events, conditional packets, claim and ack, pool, knowledge, early blind review, rework, revisions and acceptance")


with Client(cwd) as c:
    thread=inspect(c)
    if args.exercise: exercise(c,thread)
