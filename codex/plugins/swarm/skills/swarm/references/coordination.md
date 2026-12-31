# One quota reader per Swarm run

Only use the following helper in Codex code mode when the current board's start or join packet advertises coordination, the caller has the corresponding role and an actual routine scheduling decision needs a shared quota estimate. Do not start a board to get an estimate. Use the original workflow with older boards. If code mode, the host quota tool or the new Swarm fields are missing, keep the value unknown and follow the host’s standard workflow. No separate skill is required.

- The coordinator calls `read({id,leader:true})` on demand. Pass a current packet or status reply’s `capacity` as `hint`, or explicit `null` if that reply has no hint. When there is no current reply, omit `hint`. Retain the last fresh hint across calls in the same code-mode session. If a switch of user, account, host or quota bucket is possible, discard the hint, invalidate with `work(action="capacity",id)` and read afresh. After an authorization error, stop and report it.
- Workers use the `capacity` already attached to a current packet or normal write response. A null, missing or expired value means unknown. No separate polling. Let the coordinator handle the next necessary update. A verifier receives no shared quota data.
- Hints represent a conservative lower bound for the lowest applicable percentage, rounded down to tens. They are for scheduling only, never a permission or a guarantee. At 10 percent or below or near a reset, no hint is shared. Exact answers or required live monitoring use the host's current limit result directly. Do not cache unknowns, credits, account IDs, plans or raw host results.
- When a fresh scheduling sample is needed, `refresh:true` disregards stale hints. Keep one coordinator. A concurrent explicit refresh returns unknown. Do not infer success after a tool error.

Run this JavaScript in the host code cell, with its real `tools`, `load` and `store`. Use `const read=teamCapacity({tools,load,store})`, then `await read({id,leader:true})` only when applicable. The helper never invokes account tools for a worker.

```js
function teamCapacity({tools,load,store,now=Date.now}) {
  const inflight = new Map()
  const fresh = (id,c) => c && c.runId === id &&
    Number.isSafeInteger(c.atLeastPct) && c.atLeastPct>=10 && c.atLeastPct<=100 && c.atLeastPct%10===0 &&
    Number.isSafeInteger(c.sampledAt) && Number.isSafeInteger(c.expiresAt) &&
    c.sampledAt <= now() && now() < c.expiresAt && c.expiresAt-c.sampledAt <= 30000
  function decode(r) {
    if (r?.isError) throw Error('Tool returned an error')
    return r.structuredContent ?? JSON.parse(r.content[0].text)
  }
  return async function read({id,leader=false,hint,refresh=false}) {
    if (!/^sw_[a-f0-9]{16}$/.test(id)) throw Error('Use a real current Swarm run')
    const clean=c=>fresh(id,c) ? {runId:id,atLeastPct:c.atLeastPct,sampledAt:c.sampledAt,expiresAt:c.expiresAt} : null
    const key='swarm-capacity/'+id
    if (!leader) return refresh ? null : clean(hint)
    if (inflight.has(id)) return refresh ? null : inflight.get(id)
    if (hint!==undefined) store(key,clean(hint))
    const cached=load(key)
    const current=clean(cached)
    if (!refresh && current) return current
    async function sample() {
      const mayNeedClear=cached===undefined || current!==null
      store(key,null)
      const sampledAt=now()
      let fields={},failure
      try {
        const data=decode(await tools.mcp__codex_app__get_usage_limits({}))
        const buckets=Object.values(data.rateLimitsByLimitId ?? {})
        if (!buckets.length && data.rateLimits) buckets.push(data.rateLimits)
        const windows=buckets.flatMap(b=>[b?.primary,b?.secondary]).filter(w=>w!=null)
        if (data.ordinaryUsageAllowed===true && buckets.length &&
            buckets.every(b=>b && (b.primary || b.secondary) && !b.spendControlReached && !b.rateLimitReachedType) &&
            windows.length && windows.every(w=>Number.isFinite(w.usedPercent) && w.usedPercent>=0 &&
              w.usedPercent<=100 && Number.isSafeInteger(w.resetsAt))) {
          const remainingPct=Math.floor(100-Math.max(...windows.map(w=>w.usedPercent)))
          const resetsAt=Math.min(...windows.map(w=>w.resetsAt))
          if (remainingPct>10 && resetsAt*1000>now()+30000 && now()-sampledAt<30000)
            fields={sampledAt,remainingPct,resetsAt}
        }
      } catch(error) { failure=error }
      if (!fields.sampledAt && !mayNeedClear) {
        if (failure) throw failure
        return null
      }
      const reply=decode(await tools.mcp__swarm__work({id,action:'capacity',...fields}))
      if (failure) throw failure
      const capacity=clean(reply.capacity)
      store(key,capacity)
      return capacity
    }
    const result=sample()
    inflight.set(id,result)
    try { return await result } finally { inflight.delete(id) }
  }
}
```

## Active waits

The host decides whether an update is required. Set Up Next immediately before a real wait and clear it on return as instructed. Use a fresh turn key for each turn, never a thread ID or a run ID shared across turns. If no such key is available, keep state in the current turn only. Use `turnStatus({tools,load,store},turnKey)` in code mode only for the current caller. A failure stays a failure. Skip discretionary duplicate attempts only after a specific inactive-turn response. A mandatory operation, a clear, and the one-time ready handoff always reach the host. Never send an update to test availability.

```js
function turnStatus({tools,load,store},turnKey) {
  if (!turnKey) throw Error('Use a key unique to this turn')
  const key='up-next/inactive/'+turnKey
  return async function update(args,{mandatory=true}={}) {
    if (args.status!==null && (typeof args.status!=='string' || args.status.length>90))
      throw RangeError('Shorten the status to 90 characters')
    if (args.history_summary!=null && args.history_summary.length>300)
      throw RangeError('Shorten the summary to 300 characters')
    if (!mandatory && args.status!==null && !args.result_ready && load(key)===true)
      return {skipped:true,reason:'inactive host turn',sent:false}
    const record=msg=>{
      if (/Up Next is only available during an active regular turn/i.test(msg))
        store(key,true)
    }
    try {
      const res=await tools.mcp__codex_app__update_up_next(args)
      if (res?.isError) record((res.content||[]).map(i=>i.text||'').join('\n'))
      else if (res) store(key,false)
      return res
    } catch(e) {
      record(e.message||'')
      throw e
    }
  }
}
```

## Usage counts

From this skill's directory use `python -B scripts/task-counts.py --run RUN_ID` only when an audit was requested. Replace RUN_ID with one known board ID. The script reads only the local board and retained Codex state and history databases. Use `--home` for a non-default Codex home and `--sqlite-home` for a separate history directory. No data is sent to the host or a network service. Missing or archived-only items are outside the count. Board names, messages, tool arguments and thread IDs are omitted. Task and member labels are local operational data. Counts measure calls, never charges or tokens.
