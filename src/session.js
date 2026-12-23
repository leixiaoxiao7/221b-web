import { reactive } from 'vue'

const TOKEN_KEY = 'b221_token'

export const session = reactive({
  token: '',
  claims: null,
  cases: [],
  casePage: { token: '', next: '' },
  stateFilter: '',
  caseId: '',
  caseDoc: null,
  graph: null,
  paths: [],
  hits: [],
  events: [],
  chatText: '',
  error: '',
  sseStatus: '',
  pathsTruncated: false,
  graphTruncated: false,
  // AI 知识图谱「应用到报告」时写入的解读摘要（AIReportModal 引用展示）
  aiGraphAnalysis: null,
  /** VoiceConsole 點擊證據 chip 時由 CaseDetail 消費並切換證據 tab */
  voiceFocusEvidenceId: '',
})

export function parseClaims(token) {
  if (!token) return null
  try {
    const parts = token.split('.')
    if (parts.length < 2) return null
    const json = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))
    const payload = JSON.parse(json)
    const roles = payload.roles
    return {
      sub: payload.sub,
      tenant: payload.tenant,
      roles: Array.isArray(roles) ? roles : [],
      exp: payload.exp,
    }
  } catch {
    return null
  }
}

export function loadTokenFromStorage() {
  const t = sessionStorage.getItem(TOKEN_KEY) || ''
  session.token = t
  session.claims = parseClaims(t)
  return t !== ''
}

export function saveToken(token) {
  session.token = token.trim()
  if (session.token) {
    sessionStorage.setItem(TOKEN_KEY, session.token)
  } else {
    sessionStorage.removeItem(TOKEN_KEY)
  }
  session.claims = parseClaims(session.token)
}

export function resetCaseState() {
  session.caseId = ''
  session.caseDoc = null
  session.graph = null
  session.paths = []
  session.hits = []
  session.events = []
  session.chatText = ''
  session.pathsTruncated = false
  session.graphTruncated = false
  session.sseStatus = ''
  session.aiGraphAnalysis = null
}

export function clearError() {
  session.error = ''
}

export function resetAllOnUserSwitch() {
  session.token = ''
  session.claims = null
  sessionStorage.removeItem(TOKEN_KEY)
  session.cases = []
  session.casePage = { token: '', next: '' }
  session.stateFilter = ''
  resetCaseState()
  session.error = ''
}

export function formatMoney(amountMinor, currency) {
  if (amountMinor == null || amountMinor === '') return ''
  const n = Number(amountMinor)
  if (Number.isNaN(n)) return String(amountMinor)
  const major = (n / 100).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  const cur = currency || ''
  return cur ? `${cur} ${major}` : major
}

export function caseStateValue(state) {
  if (state == null || state === '') return 0
  if (typeof state === 'number') return state
  const s = String(state)
  if (/^\d+$/.test(s)) return Number(s)
  const map = {
    CASE_STATE_UNSPECIFIED: 0,
    CASE_STATE_NEW: 1,
    CASE_STATE_INVESTIGATING: 2,
    CASE_STATE_WAITING_HUMAN: 3,
    CASE_STATE_PENDING_REVIEW: 4,
    CASE_STATE_PENDING_APPROVAL: 5,
    CASE_STATE_CLOSED_STR: 6,
    CASE_STATE_CLOSED_FP: 7,
  }
  return map[s] ?? 0
}

// 左栏分页大小（服务端上限 200，缺省 50；显式固定便于 offset 翻页）。
export const PAGE_SIZE = 20

// 列表过滤下拉与徽章共用；value 是 proto CaseState 数字（服务端 query 接受数字）。
export const CASE_STATE_OPTIONS = [
  { value: 1, label: 'NEW · 新告警' },
  { value: 2, label: 'INVESTIGATING · 调查中' },
  { value: 3, label: 'WAITING_HUMAN · 待人工' },
  { value: 4, label: 'PENDING_REVIEW · 待复核' },
  { value: 5, label: 'PENDING_APPROVAL · 待批准' },
  { value: 6, label: 'CLOSED_STR · 结案 STR' },
  { value: 7, label: 'CLOSED_FP · 结案 FP' },
]

export function caseStateLabel(state) {
  const val = caseStateValue(state)
  const opt = CASE_STATE_OPTIONS.find((o) => o.value === val)
  if (opt) return opt.label
  return state == null || state === '' ? '' : String(state)
}

export function caseStateBadgeClass(state) {
  const val = caseStateValue(state)
  if (val === 1) return 'state-new'
  if (val === 2) return 'state-investigating'
  if (val === 3) return 'state-waiting'
  if (val === 4 || val === 5) return 'state-review'
  if (val === 6 || val === 7) return 'state-closed'
  return ''
}

// protojson 时间戳（RFC3339 字符串或 {seconds,nanos}）→ 本地时间字符串。
export function fmtTime(v) {
  if (v == null || v === '') return ''
  if (typeof v === 'object' && v.seconds != null) {
    return new Date(Number(v.seconds) * 1000).toLocaleString()
  }
  const ms = Date.parse(v)
  return Number.isNaN(ms) ? String(v) : new Date(ms).toLocaleString()
}