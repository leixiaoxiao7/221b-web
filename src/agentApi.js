// Agent HTTP API（221b-ai-agent，默认 :7000）—— M12 live 模式。
// VITE_AGENT_API_BASE 未设置时 isAgentLive() 为 false，各入口保持 Mock 路径；
// 设置后走真实 Agent，错误显式抛出，不静默回落 Mock。
import { session } from './session.js'

const base = () => (import.meta.env.VITE_AGENT_API_BASE || '').replace(/\/$/, '')

export function isAgentLive() {
  return base() !== ''
}

export class AgentApiError extends Error {
  constructor(status, detail) {
    super(detail || String(status))
    this.status = status
    this.detail = detail
  }
}

async function parseError(res) {
  const text = await res.text()
  try {
    const body = JSON.parse(text)
    const detail =
      typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail ?? body)
    return new AgentApiError(res.status, detail)
  } catch {
    return new AgentApiError(res.status, text || res.statusText)
  }
}

export async function agentRequest(method, path, { body } = {}) {
  const headers = {}
  if (body != null) headers['Content-Type'] = 'application/json'
  // Agent 端 HTTP_JWT_SECRET 开启时校验此 token；未开启时透传无害。
  if (session.token) headers.Authorization = `Bearer ${session.token}`
  const res = await fetch(`${base()}${path}`, {
    method,
    headers,
    body: body != null ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) throw await parseError(res)
  return res.json()
}

// 与 Agent 路由的 body 默认值对齐；HTTP_JWT_SECRET 开启时以 token claims 为准。
function identity() {
  return {
    tenant: session.claims?.tenant || 'bank-hk-01',
    user_id: session.claims?.sub || 'analyst_david',
  }
}

export function chatWithAgent(caseId, message, extra = {}) {
  return agentRequest('POST', '/chat', {
    body: { case_id: caseId, message, output_language: 'zh-HK', ...identity(), ...extra },
  })
}

export function quickCaseBrief(caseId) {
  return agentRequest('POST', '/query/quick', {
    body: { case_id: caseId, query_type: 'case_brief', ...identity() },
  })
}

export function generateAgentReport(caseId, extra = {}) {
  return agentRequest('POST', '/report/analysis', {
    body: { case_id: caseId, output_language: 'zh-HK', ...identity(), ...extra },
  })
}

export function generateAgentGraph(caseId, extra = {}) {
  return agentRequest('POST', '/graph/generate', {
    body: { case_id: caseId, max_hops: 2, ...identity(), ...extra },
  })
}

export function proposeAgentFinding(caseId, { typology = 'mule', reportDraftMd } = {}) {
  return agentRequest('POST', '/findings/propose', {
    body: { case_id: caseId, typology, report_draft_md: reportDraftMd, ...identity() },
  })
}
