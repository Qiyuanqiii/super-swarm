"""Check actual Codex skill selection metadata against a loopback-only provider."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import threading
from host import ROOT, Client, json, os, Path

base = ROOT/".check"
if not Path(os.environ["CODEX_HOME"]).resolve().is_relative_to(base.resolve()):
    raise SystemExit("Requires an isolated installation inside .check")
prompt = Path(os.environ["CODEX_HOME"]) / "prompts" / "swarm.md"
assert prompt.read_bytes() == (ROOT / "plugins/swarm/prompts/swarm.md").read_bytes()
prefix, header, body = prompt.read_text(encoding="utf-8").split("---\n", 2)
assert not prefix and header.startswith("description: ") and body.strip() == "$swarm"
results = []
requests_seen = threading.Event()


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_POST(self):
        assert not self.headers.get("Authorization")
        body = json.loads(self.rfile.read(int(self.headers['Content-length'])))
        catalog = "\n".join(str(x.get("content","")) for x in body["input"] if x.get("role")=="developer")
        prompt = "\n".join(str(x.get("content","")) for x in body["input"] if x.get("role")=="user")
        results.append(dict(available="skills" in catalog and "swarm" in catalog,
            route="蜂群协作" in str(body["tools"]) and "/swarm" in str(body["tools"]),
            shortcut="swarm/SKILL.md" in catalog.replace(chr(92),"/"),
            workflow="## Coordinate" in prompt,
            dispatch="Use `followup_task` for work or a required reply, `send_message` for information. Skip status lookups before delivery." in prompt,
            mentions_slash="/swarm" in prompt, mentions_chinese="蜂群协作" in prompt,
            sw_tools=any(t.get("name")=="mcp__swarm" for t in body["tools"])))
        number=len(results)
        message={"type":"message","id":f"msg_{number}","role":"assistant","content":[{"type":"output_text","text":"LOCAL_ONLY"}]}
        resp=dict(id=f"resp_{number}",object="response",model="gpt-5.4",status="completed",output=[message],
                  usage=dict(input_tokens=20,output_tokens=3,total_tokens=23))
        self.send_response(200)
        self.send_header("Content-Type","text/event-stream")
        self.end_headers()
        for name,kv in [("response.created",dict(response={**resp,"status":"in_progress","output":[]})),
                        ("response.output_item.done",dict(item=message,output_index=0)),
                        ("response.completed",dict(response=resp))]:
            self.wfile.write(("event: "+name+"\ndata: "+json.dumps(dict(type=name,**kv))+"\n\n").encode())
        requests_seen.set()


with ThreadingHTTPServer(("127.0.0.1",0), Handler) as server:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    env = {k:v for k,v in os.environ.items() if k.upper() in {
        "USERPROFILE","USERNAME","PATH","PATHEXT","SYSTEMROOT","WINDIR","APPDATA","LOCALAPPDATA","HOMEDRIVE",
        "HOMEPATH","CODEX_HOME","TEMP","TMP","PROGRAMDATA","PROGRAMFILES","COMSPEC","OS","SYSTEMDRIVE"}}
    env.update(NO_PROXY="127.0.0.1,localhost")
    provider = {"name":"LocalTest","base_url":"http://127.0.0.1:"+str(server.server_address[1])+"/v1",
                "wire_api":"responses","request_max_retries":0,"stream_max_retries":0}
    with Client(base,env) as c:
        entry = next(s for s in c.skills() if s['name']=="swarm" and s['enabled'])
        for mode,content in [
            ("picker","/swarm 分别核对 A 和 B"),
            ("typed","/swarm 分别核对 A 和 B"),
            ("implicit","请用 Swarm 蜂群协作分别核对 A 和 B"),
            ("explicit","$swarm 分别核对 A 和 B"),
            # Desktop appends the text following /prompts:swarm on a new line.
            ("desktop",body.strip()),
            ("desktop",body.strip()+"\nboard"),
            ("desktop",body.strip()+"\n分别核对 A 和 B"),
            ("ordinary","解释一个词")
        ]:
            requests_seen.clear()
            thread = c.rpc("thread/start",dict(ephemeral=True,cwd=c.cwd,modelProvider="localtest",
                model="gpt-5.4",allowProviderModelFallback=False,config={"model_providers":{"localtest":provider}}))["thread"]["id"]
            items = [{"type":"text","text":content}]
            if mode=="picker":
                items.append(dict(type="skill",name=entry["name"],path=entry["path"]))
            c.rpc("turn/start",dict(threadId=thread,input=items))
            assert requests_seen.wait(timeout=15), c.log[-2:]
            seen=results[-1]
            print(mode,seen,flush=True)
            assert seen["available"] and seen["sw_tools"] and seen["route"] and seen["shortcut"]
            if mode in ["picker","explicit","desktop"]: assert seen["workflow"] and seen["dispatch"]
            if mode=="ordinary":assert not seen["workflow"] and not seen["dispatch"]
            if mode=="typed":assert seen["mentions_slash"]
            if mode=="implicit":assert seen["mentions_chinese"]
    server.shutdown()
