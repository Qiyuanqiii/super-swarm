import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createEngine} from './lib/engine.mjs'
import {install} from './adapter/runtime.mjs'

export const name = 'local-engineering-swarm'
export const inject = ['agents', 'agentPresets', 'commands', 'subagents', 'systemPrompt', 'tools', 'workingDirectory']

// A profile can have an older npm CLI in its parent node_modules. Use the
// desktop host's own schemas, Agent scopes and message constructors together.
function desktopModule(pkg, entry = 'index') {
  const file = join(process.resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', pkg, 'lib', entry + '.js')
  return import(pathToFileURL(file).href)
}

export async function apply(ctx) {
  const [{defineTool}, {AgentToolRegistry}, {createUserMessage}] = await Promise.all([
    desktopModule('dsh-tools'), desktopModule('dsh-tools', 'pipeline'), desktopModule('dsh-llm')
  ])
  const engine = createEngine()
  ctx.effect(() => () => engine.close(), 'dsh-swarm.close')
  install(ctx, engine, {defineTool, AgentToolRegistry, createUserMessage})
}
