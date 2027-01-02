export type PortCIRecord = {
  label: string
  command?: string
  durationMs?: number
  exitCode?: number | null
  status: 'done' | 'failed'
  log?: string
  truncated?: boolean
  error?: string
}

export const goChecks: ReadonlyMap<string, string>

export type PortCINode = {
  id: string
  code: string
  label: string
  sub: string
  detail: string
  kind: 'input' | 'runner' | 'compare' | 'publish'
  status: 'planned' | 'waiting' | 'running' | 'done' | 'failed' | 'skipped' | 'unknown'
  column: number
  row: number
  trace?: PortCIRecord[]
  durationMs?: number
  error?: string
  commands?: string[]
}

export type PortCIEdge = { from: string; to: string }
export type PortCIModel = {
  traceId?: string
  title: string
  summary: string
  mode: 'run' | 'plan'
  nodes: PortCINode[]
  edges: PortCIEdge[]
}

export type PortCIRun = {
  id?: string
  traced?: boolean | 0 | 1
  repo: string
  version: string
  sha: string
  state?: string
  label?: string
  module?: string
  dry: boolean | 0 | 1
  updated?: number
  approved?: number | null
  digest?: string | null
  error?: string | null
}

export type PortCIPlan = {
  name: string
  go: string
  stages: readonly { id: string; timeout: number; steps: readonly string[] }[]
}

export function runModel(run: PortCIRun, entries?: Array<PortCIRecord & { node: string }>): PortCIModel
export function planModel(config: PortCIPlan, repo?: string): PortCIModel
