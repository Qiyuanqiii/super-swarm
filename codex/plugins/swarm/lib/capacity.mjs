import {check} from './validation.mjs'

// A run-local scheduling hint. Never share account identifiers, raw responses,
// balances, exact reset dates or plan data. The host remains authoritative.
export function capacity(b, now) {
  const sample = b.coordination?.sample
  return b.state === 'running' && sample && now >= sample.sampledAt && now < sample.expiresAt
    ? {runId:b.id,...sample} : undefined
}

export function publishCapacity(b, sender, a, now) {
  check(sender === 'coordinator', 'Only the coordinator can publish a capacity hint')
  const {remainingPct, sampledAt, resetsAt} = a
  const previous = capacity(b,now)
  if (remainingPct === undefined) {
    check(sampledAt === undefined && resetsAt === undefined, 'Omit all sample fields to invalidate')
    delete b.coordination.sample
    return
  }
  check(Number.isSafeInteger(remainingPct) && remainingPct>=0 && remainingPct<=100 &&
    Number.isSafeInteger(sampledAt) && sampledAt>0 && sampledAt<=now+2 && now-sampledAt<30000 &&
    Number.isSafeInteger(resetsAt) && resetsAt>0, 'Use a fresh quota sample and Unix reset time')
  // Independent Windows clocks can differ by a millisecond. Clamp forward
  // skew to the receiver time so it can never extend the 30-second window.
  const at = Math.min(sampledAt,now)
  check(!previous || at > previous.sampledAt, 'Out-of-order quota sample')
  delete b.coordination.sample
  if (remainingPct <= 10 || resetsAt*1000 <= now+30000) return
  b.coordination.sample = {atLeastPct:Math.floor(remainingPct/10)*10,sampledAt:at,expiresAt:at+30000}
}

export function capacityHint(sender) {
  return sender === 'coordinator'
    ? ' For routine scheduling only, use the bundled coordination reference to share one short-lived get_usage_limits estimate per team. Never post account data. Explicit monitoring and critical decisions require live readings.'
    : ' Leave routine quota checks to the coordinator. Use only current estimates from this run. Keep required host calls and skip discretionary retries after an inactive-turn Up Next error.'
}
