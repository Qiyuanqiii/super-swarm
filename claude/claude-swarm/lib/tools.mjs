const str = (description, maxLength = 1200) => ({type:'string', description, maxLength})
const list = description => ({type:'array', items:{type:'string'}, description})
const choice = (...items) => ({type:'string', enum:items})
const integer = (description,minimum=0,maximum=Number.MAX_SAFE_INTEGER) => ({type:'integer',description,minimum,maximum})
const id = str('sw_ run ID',19)
const workspace = str('Absolute project directory shared by the team',1024)
const name = str('Short ASCII member ID. Use verifier for the independent reviewer.',32)
const task = str('Short ASCII task ID, separate from member ID',32)
const brief = str('Neutral deliverable, boundaries and observable acceptance criteria')
const text = str('Concise public update. No secrets, invites or private reasoning.')
const files = list('Literal relative paths reserved for shared deliverable edits. Empty means no edits to shared deliverables. Paths must not overlap other tasks on open boards in this workspace, including parent or child paths.')
const needs = list('Earlier task IDs that must submit first')
const evidence = {type:'array', minItems:1, maxItems:8, items:{type:'string', minLength:1, maxLength:480},
  description:'Required for facts, submissions and reviews. Use 1 to 8 nonblank references or checks with observed results, up to 480 UTF-16 code units each. Redact secrets.'}
const artifacts = list('Neutral project-relative artifact paths, without results.')
const ackThrough = integer('Optionally acknowledge the last fully processed personal inbox page with this write. Use its through only. Failure rolls both changes back.',1)
const includeInbox = {type:'boolean',description:'Include a personal inbox page on a notification. Works on status, packet and writes. Process before acknowledging. No reviewer inbox.'}
const findings = ['fact','lead','hypothesis','decision','failure','reference']
const kinds = ['message','question','handoff',...findings]
const tools = []
function define(name, description, properties, required, readOnlyHint = false) {
  if(name !== 'start') {
    properties.roleKey = str('Private key from start or your own work(join). Omit for join. Never post it or give it to a peer.',32)
    if(name !== 'work' && name !== 'board') required.push('roleKey')
  }
  tools.push({name, description, inputSchema:{type:'object', properties, required, additionalProperties:false},
    annotations:{readOnlyHint, destructiveHint:false, openWorldHint:false, idempotentHint:readOnlyHint}})
}

define('start', 'Only for explicit Swarm work, including /super-swarm:swarm. Create the board and get a private roleKey and staffing plan. Use Claude Code Agent separately.',
  {workspace, title:str('Short run title',90), goal:str('Objective, constraints and acceptance criteria',2000),
    profile:choice('auto','frontend','backend','research','bugfix','refactor','general'),
    slots:integer('Available concurrent agents including the coordinator',1,33),
    complexity:choice('auto','small','standard','large')}, ['workspace','title','goal'])
define('assign', 'Coordinator invites a fresh native worker with a first task of the same ID, or a reusable memberOnly worker. Invite verifier once a task is submitted.',
  {id,name,brief,files,needs,ackThrough,includeInbox,label:str('Short human-readable job title, e.g. 前端工程师',32),
    specialty:choice('design','engineer','test','research','analysis','integration','general'),
    memberOnly:{type:'boolean',description:'Invite without initial task, for claiming pooled tasks.'},
    replace:{type:'boolean',description:'Replace a stopped thread. Preserve dependencies.'}},
  ['id','name','brief'])
define('task', 'Coordinator manages independent tasks. Create with brief, optional assignee, files and needs. Omit assignee to queue for claim. Give a reason for changes.',
  {id,task,ackThrough,includeInbox,action:choice('create','reassign','reopen','retire'),brief,files,needs,
    assignee:str('Worker ID or coordinator. Omit on reassign to return to the pool.',32),text},
  ['id','task','action'])
define('work', 'Join or acknowledge inbox. Use assigned tasks directly. Claim only unassigned ready tasks when you have no working or blocked tasks. Task progress, block, submit and individual review require task + current revision from packet or claim. Use round for batch review.',
  {id,action:choice('join','claim','progress','block','submit','review','ack'), ackThrough,includeInbox,
    invite:str('One-time join code only',64),
    guide:{type:'boolean',description:'Join only. Include the bundled member instructions if your host did not load them.'},
    peerTools:{type:'boolean',description:'Join only. Set false when this agent has no direct sibling messaging and wake tools.'},
    task,text,evidence,revision:integer('Current task revision from packet'),round:integer('Current batch round from packet'),
    through:integer('Use through from your own inbox page after processing it in order. Skip empty pages.',1),artifacts,
    verdict:choice('pass','changes'),fix:list('Task IDs requiring corrections in a batch review')}, ['id','action'])
define('post', 'Record a message. Use handoff for work, question for a reply, message for information. Facts need evidence. Route via available Claude Code messaging or the coordinator.',
  {id,ackThrough,includeInbox,
    also:{type:'array',minItems:1,maxItems:7,items:{type:'string',minLength:1,maxLength:1200},
      description:'Up to 7 extra notes for the same recipients, kind and task. Only message, handoff or question without evidence or artifacts.'},
    to:list('Members, all, workers or a numbered group like test-*. Never address verifier directly. It receives only a neutral packet.'),kind:choice(...kinds),text,evidence,
    task,tags:list('Up to 12 short search terms'),artifacts,supersedes:integer('Sequence of the record being corrected',1)},
  ['id','text'])
define('board', 'Read status, brief, tasks, knowledge, inbox, feed, neutral packet or live dashboard. Use demo alone for an in-memory example, list with workspace. Other views require id and your own roleKey.',
  {id,workspace,includeInbox,
    ifUnchanged:str('For status or packet, pass the tag from the same prior response to omit unchanged data. Read inbox on notification or unread messages. Do not poll.',32),
    view:choice('status','brief','feed','packet','live','demo','list','tasks','knowledge','inbox'),task,
    q:str('Search current knowledge',200),tag:str('Knowledge tag',40),kind:choice(...findings),
    after:integer('Exclusive event cursor'),limit:integer('Page size',1,100)},[],true)
define('control', 'Coordinator lifecycle. Finish only after independent approval. Use task for individual corrections. Manage actual threads separately.',
  {id,ackThrough,action:choice('checkpoint','pause','resume','reopen','retire','stop','finish'),text,name},
  ['id','action','text'])
export {tools}

export function validate(name, args) {
  const tool = tools.find(t => t.name === name)
  if (!tool) throw new Error('Unknown Swarm tool')
  const {properties,required} = tool.inputSchema
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Expected an object')
  for (const key of required) if (!Object.hasOwn(args,key)) throw new Error('Missing ' + key)
  if (name==='work' && args.action!=='join' && (args.peerTools!==undefined || args.guide!==undefined || args.invite!==undefined))
    throw new Error('Use invite, guide and peerTools only when joining')
  if (name === 'board' && args.view === 'demo' && (args.includeInbox || args.ifUnchanged !== undefined))
    throw new Error('Use the demo view alone')
  for (const [key,v] of Object.entries(args)) {
    const p = Object.hasOwn(properties,key) && properties[key]
    if (!p) throw new Error('Unexpected field ' + key)
    const ok = p.type === 'integer' ? Number.isSafeInteger(v) && v >= p.minimum && v <= p.maximum
      : p.type === 'array' ? Array.isArray(v) && v.every(s => typeof s === 'string') : typeof v === p.type
    if (!ok || (p.enum && !p.enum.includes(v)) || (p.maxLength && v.length > p.maxLength)) throw new Error('Invalid ' + key)
  }
}
