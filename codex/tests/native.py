"""Run real Codex tools, including fresh subagent threads, with a scripted local Responses provider.
This checks the transport and orchestration API. It cannot assess a live model's choices.
"""
import itertools
import json
import os
from pathlib import Path
import re
from shutil import which
import subprocess
import sys
import threading
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT/".check"
HOME = Path(os.environ["CODEX_HOME"]).resolve()
if not HOME.is_relative_to(BASE.resolve()):
    raise SystemExit("Run only in the isolated test installation.")

seq = itertools.count(1)
runid = None
invites = {}
steps = {}
events = {key:threading.Event() for key in ['first','second','verifier']}
failed = []
covered = set()
read_member = set()
lock = threading.Lock()
namespace = None


def decode(output):
    if isinstance(output, list):
        output="\n".join(item.get("text","") for item in output)
    parts=output.split("Output:",1)
    try:
        return json.loads(parts[-1].strip())
    except Exception:
        return None


def decide(body, serial):
    global namespace, runid
    inputs=body["input"]
    messages="\n".join(str(it.get("content","")) for it in inputs
                       if it.get("role")=="user" or it.get("type")=="agent_message")
    role=re.search(r'SWARM_TEST_MEMBER=(first|second|verifier)',messages)
    actor=role[1] if role else "coordinator"
    with lock:
        step=steps[actor]=steps.get(actor,0)+1
    tools={t.get("name"):t.get("tools",[]) for t in body["tools"]}
    assert "mcp__swarm" in tools, "no MCP tools"
    namespaces=[name for name,items in tools.items() if name and any(
        t['name'] in ('spawn_agent','send_message','followup_task','send_input') for t in items)]
    if step==1:
        print(actor,"native tools",{n:[t["name"] for t in tools[n]] for n in namespaces},flush=True)
    if actor=="coordinator":
        assert "SWARM_TEST_PARENT" in messages, "unknown request"
        assert "## Coordinate" in messages and "Skip status lookups before delivery." in messages, "launcher dispatch rules not activated"
        namespace=next((n for n in namespaces if any(t["name"]=="spawn_agent" for t in tools[n])),None)
        assert namespace, "spawn_agent unavailable in "+str(list(tools))
    else:
        assert "SWARM_TEST_PARENT" not in messages, "context leaked"
        assert "## Coordinate" not in messages, "parent skill leaked"
        if "Assigned member" in messages:
            covered.add(actor+"_skill")
    outputs = [decode(t["output"]) for t in inputs if t.get("type")=="function_call_output"]
    result=outputs[-1] if outputs else None
    print(actor,step, list(result.keys())[:7] if isinstance(result,dict) else 'no object', flush=True)
    if isinstance(result,dict) and "error" in result:
        raise RuntimeError("MCP rejected: "+str(result["error"])[:160])

    def function(method, args, ns="mcp__swarm", suffix=""):
        return dict(type="function_call",id=f"fc_{serial}{suffix}",call_id=f"call_{serial}{suffix}",
                    name=method,namespace=ns,arguments=json.dumps(args))

    def spawn(who):
        message=f"SWARM_TEST_MEMBER={who} Use $swarm:member to join {runid} with {invites[who]} and check the sample."
        args={"message":message}
        params=next(t for t in tools[namespace] if t['name']=='spawn_agent')['parameters']['properties']
        if "fork_context" in params:args["fork_context"]=False
        if "fork_turns" in params:args["fork_turns"]="none"
        if "task_name" in params:args["task_name"]=who
        return function("spawn_agent",args,namespace,who)

    def done(content):
        return dict(type="message",id=f"msg_{serial}",role="assistant",content=[dict(type="output_text",text=content)])

    if actor=="coordinator":
        if step==1: return [function("start",dict(workspace=str(BASE),title="Native integration",goal="Check two counts"))]
        if step==2:
            runid=result["id"]
            return [function("assign",dict(id=runid,name="first",brief="Count sample A"))]
        if step==3:
            invites["first"]=result["invite"]
            return [function("assign",dict(id=runid,name="second",brief="Count sample B"))]
        if step==4:
            invites["second"]=result["invite"]
            return [spawn("first"),spawn("second")]
        if step==5:
            for who in ["first","second"]:
                assert events[who].wait(timeout=25),f"timeout: {who}"
            return [function("assign",dict(id=runid,name="verifier",brief="Independently check the counts"))]
        if step==6:
            invites["verifier"]=result["invite"]
            return [spawn("verifier")]
        if step==7:
            assert events["verifier"].wait(timeout=25),"timeout: verifier"
            return [function("control",dict(id=runid,action="finish",text="Finished both checks"))]
        if step==8:
            assert result["state"]=="finished"
            covered.add("finished")
        return [done("LOCAL_NATIVE_OK")]
    if step==1:
        assert invites[actor] in messages and runid in messages
        # Some hosts route new tasks as agent_message, without skill expansion.
        guide="Assigned member" not in messages
        if guide:
            assert namespace=="collaboration", "legacy launcher did not inject the member skill"
            assert "members/member/SKILL.md" in str(inputs).replace(chr(92),"/")
            read_member.add(actor)
        available={tool["name"] for ns in namespaces for tool in tools[ns]}
        return [function("work",dict(id=runid,action="join",invite=invites[actor],
            guide=guide,peerTools={"send_message","followup_task"}<=available))]
    if step==2:
        if actor in read_member:
            expected=(ROOT/"plugins/swarm/members/member/SKILL.md").read_text(encoding="utf-8")
            assert result.get("guide","").replace("\r\n","\n")==expected, "member guide unavailable"
            covered.add(actor+"_skill")
        else:
            assert "guide" not in result
        assert result["you"]["name"]==actor
        covered.add(actor+"_join")
        if actor=="verifier":
            assert len(result["assignments"])==2 and "summary" not in str(result["assignments"])
            assert "row count" not in str(result["assignments"])
            args=dict(id=runid,action="review",round=result["round"],verdict="pass",text="Checked results",evidence=["both A and B have 2 rows"])
        else:
            task, = result["tasks"]
            args=dict(id=runid,action="submit",task=task["id"],revision=task["revision"],
                      text="Found 2 rows",evidence=[actor+" row count 2"])
        return [function("work",args)]
    if step==3:
        assert result["state"]=="running"
        events[actor].set()
    return [done("MEMBER_OK")]


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_POST(self):
        serial=next(seq)
        try:
            assert self.path == "/v1/responses"
            assert "Authorization" not in self.headers
            raw=self.rfile.read(int(self.headers['Content-length']))
            body=json.loads(raw)
            items=decide(body,serial)
        except Exception as exc:
            import traceback
            failed.append(str(exc)[:160])
            for event in events.values():event.set()
            traceback.print_exc(limit=3)
            items=[dict(type="message",id=f"msg_{serial}",role="assistant",content=[dict(type="output_text",text="LOCAL_NATIVE_FAILURE")])]
        self.send_response(200)
        self.send_header("Content-Type","text/event-stream")
        self.end_headers()
        def event(t,**kw):
            self.wfile.write(("event: "+t+"\ndata: "+json.dumps(dict(type=t,**kw))+"\n\n").encode())
        response=dict(id=f"resp_{serial}",object="response",model="gpt-5.4",status="completed",output=items,
                      usage=dict(input_tokens=20,output_tokens=4,total_tokens=24))
        event("response.created",response={**response,"status":"in_progress","output":[]})
        for i,item in enumerate(items):event("response.output_item.done",item=item,output_index=i)
        event("response.completed",response=response)


with ThreadingHTTPServer(("127.0.0.1",0),Handler) as server:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    env={k:v for k,v in os.environ.items() if k.upper() in {
        "USERPROFILE","USERNAME","PATH","PATHEXT","SYSTEMROOT","WINDIR","APPDATA","LOCALAPPDATA","HOMEDRIVE",
        "HOMEPATH","CODEX_HOME","TEMP","TMP","PROGRAMDATA","PROGRAMFILES","COMSPEC","OS","SYSTEMDRIVE"}}
    env.update(NO_PROXY="127.0.0.1,localhost")
    provider='model_providers.localtest={name="LocalTest",base_url="http://127.0.0.1:'+str(server.server_address[1])+'/v1",wire_api="responses",request_max_retries=0,stream_max_retries=0}'
    args=[which("codex"),"exec","--skip-git-repo-check","--json","--ephemeral","-c",'approval_policy="never"',
          "-m","gpt-5.4","-c",'model_provider="localtest"',"-c",provider,
          "$swarm SWARM_TEST_PARENT Use native subagents to check both counts, with independent verification."]
    if "--v2" in sys.argv:
        args[2:2]=["--enable","multi_agent_v2"]
    proc=subprocess.run(args,env=env,cwd=BASE,stdin=subprocess.DEVNULL,capture_output=True,timeout=105,encoding="utf-8",errors="replace")
    server.shutdown()
    ok=not failed and proc.returncode==0 and "LOCAL_NATIVE_OK" in proc.stdout and {"first_join","second_join","verifier_join","first_skill","second_skill","verifier_skill","finished"} <= covered
    if not ok:
        print('exit',proc.returncode,'errors',failed, 'coverage',sorted(covered))
        for line in proc.stdout.splitlines():
            item=json.loads(line).get('item',{})
            if item.get('type')=='error' or item.get('status')=='failed':
                print(re.sub(r'swi_[a-zA-Z0-9_-]+','[invite]',str(item.get('message') or item.get('error')))[:220])
        raise SystemExit(1)
    print("PASS: real",namespace,"native worker pair and independent verifier, scripted loopback provider. Guides via join:",sorted(read_member),"Coverage:",sorted(covered))
