<script setup>
import { computed, onMounted, reactive, ref, shallowRef } from 'vue'
import Login from './Login.vue'
import CaseList from './CaseList.vue'
import CaseDetail from './CaseDetail.vue'
import AICopilotPanel from './components/ai/AICopilotPanel.vue'
import * as api from './api.js'
import { ApiError, setUnauthorizedHandler } from './api.js'
import {
  session,
  loadTokenFromStorage,
  resetAllOnUserSwitch,
  resetCaseState,
  clearError,
  PAGE_SIZE,
} from './session.js'
import { visibleActions } from './actions.js'
import { connectWatchCase, resetSSEState } from './sse.js'

const loggedIn = ref(false)
const sseAbort = shallowRef(null)
const pendingCaseAbort = shallowRef(null)

const reviewRec = ref('STR')
const approveDecision = ref('APPROVE')
const reviewNote = ref('')
const approveNote = ref('')

// 表单状态上移到 App：TabTrace 只做展示，runTrace/runSearch 直接读这里的响应式对象。
const traceForm = reactive({
  from_account: 'HK001',
  to_account: 'TH004',
  since: '2026-03-15T00:00:00+08:00',
  until: '2026-03-16T00:00:00+08:00',
  min_amount_minor: '',
  currency: '',
  max_hops: 4,
  max_paths: 20,
})
const searchName = reactive({ value: '张伟' })

const actions = computed(() => visibleActions(session.claims, session.caseDoc))

onMounted(() => {
  if (loadTokenFromStorage()) {
    loggedIn.value = true
    refreshCases()
  }
  setUnauthorizedHandler(() => {
    abortSSE()
    resetAllOnUserSwitch()
    loggedIn.value = false
  })
})

function abortSSE() {
  sseAbort.value?.abort()
  sseAbort.value = null
  resetSSEState()
}

function abortPendingCase() {
  pendingCaseAbort.value?.abort()
  pendingCaseAbort.value = null
}

function mapError(err) {
  if (!(err instanceof ApiError)) {
    session.error = String(err)
    return
  }
  const { status, reason, message } = err
  if (status === 501) {
    session.error = '该功能待 Go 就绪'
    return
  }
  switch (reason) {
    case 'FORBIDDEN_CASE':
      session.error = '无权查看该案件'
      session.graph = null
      session.caseDoc = null
      break
    case 'ROLE_REQUIRED':
      session.error = message || '需要相应角色'
      break
    case 'FOUR_EYES_VIOLATION':
      session.error = '四眼原则：提交人不能批准自己的复核'
      break
    case 'CASE_NOT_FOUND':
      session.error = '案件不存在或不可见'
      session.graph = null
      session.caseDoc = null
      break
    case 'AGENT_UNAVAILABLE':
      session.error = 'Agent 服务不可用'
      session.events.push({ _kind: 'system', text: message || 'Agent 不可用', tone: 'bad' })
      break
    case 'ILLEGAL_STATE_TRANSITION':
      session.error = '状态转换不合法'
      break
    case 'CASE_VERSION_CONFLICT':
      session.error = '案件版本冲突，请刷新'
      break
    case 'QUERY_BUDGET_EXCEEDED':
      session.error = '查询预算超限，请减小 hops/paths 参数'
      break
    case 'HIT_NOT_FOUND':
      session.error = '命中记录不存在'
      break
    case 'INVALID_ALERT':
      session.error = '告警数据无效'
      break
    case 'RADIX_UNAVAILABLE':
      session.error = '外部检索暂不可用'
      break
    case 'INTERNAL':
      session.error = '服务暂不可用（Go 接线中）'
      break
    default:
      if (status === 500) {
        session.error = '服务暂不可用（Go 接线中）'
      } else {
        session.error = message || reason || `HTTP ${status}`
      }
  }
}

async function onLoggedIn() {
  loggedIn.value = true
  clearError()
  await refreshCases()
}

async function refreshCases() {
  if (!session.token) return
  try {
    const res = await api.listCases(session.token, {
      state: session.stateFilter || undefined,
      pageSize: PAGE_SIZE,
      pageToken: session.casePage.token || undefined,
    })
    session.cases = res.cases || []
    session.casePage.next = res.next_page_token ?? res.nextPageToken ?? ''
    clearError()
  } catch (err) {
    session.cases = []
    session.casePage.next = ''
    mapError(err)
  }
}

function onFilterChange() {
  session.casePage.token = ''
  session.casePage.next = ''
  refreshCases()
}

// page_token 是数字 offset 串（服务端 investigation.go 的 offset 分页）。
function goPage(delta) {
  const cur = Number(session.casePage.token) || 0
  const target = cur + delta * PAGE_SIZE
  if (target < 0 || target === cur) return
  session.casePage.token = String(target)
  refreshCases()
}

async function selectCase(caseId) {
  if (!caseId) return
  abortSSE()
  abortPendingCase()
  const ac = new AbortController()
  pendingCaseAbort.value = ac
  resetCaseState()
  session.caseId = caseId
  clearError()

  try {
    const doc = await api.getCase(session.token, caseId)
    if (ac.signal.aborted) return
    session.caseDoc = doc
  } catch (err) {
    if (ac.signal.aborted) return
    mapError(err)
    return // 403 / 404：卷宗拿不到，不拉图、不开流
  } finally {
    if (pendingCaseAbort.value === ac) pendingCaseAbort.value = null
  }

  // 图在 Go 半接线期返回 500（nil usecase）：非致命，错误条提示，卷宗照常展示。
  try {
    const graph = await api.getGraph(session.token, caseId, 2)
    if (ac.signal.aborted) return
    session.graph = graph
    session.graphTruncated = Boolean(graph.truncated)
  } catch (err) {
    if (!ac.signal.aborted) mapError(err)
  }

  startSSE(caseId)
}

let graphRefreshDebounce = null

function onSSEEvent(ev) {
  if (!ev) return
  const t = ev.type

  // Handle ephemeral text_delta
  if (t === 'agent.text_delta' && ev.ephemeral) {
    let text = ''
    try {
      const p = JSON.parse(ev.payload_json || '{}')
      text = p.text ?? ev.payload_json
    } catch {
      text = ev.payload_json || ''
    }
    session.chatText += text
    return
  }

  // Flush any accumulated chat text before processing persistent events
  if (session.chatText) {
    session.events.push({ _kind: 'assistant', text: session.chatText })
    session.chatText = ''
  }

  // Handle specific event types
  if (t === 'finding.accepted') {
    session.events.push({ _kind: 'system', text: '✓ finding.accepted', tone: 'good' })
    selectCase(session.caseId)
    return
  }
  if (t === 'finding.rejected') {
    session.events.push({ _kind: 'system', text: `✗ finding.rejected: ${ev.payload_json || ''}`, tone: 'bad' })
    return
  }
  if (t === 'state.changed') {
    session.events.push({ _kind: 'system', text: `state.changed → ${ev.payload_json || ''}` })
    selectCase(session.caseId)
    return
  }
  if (t === 'graph.patched' || t === 'evidence.added') {
    session.events.push({ _kind: 'system', text: t })
    // Debounce graph refresh for 300ms
    if (graphRefreshDebounce) clearTimeout(graphRefreshDebounce)
    graphRefreshDebounce = setTimeout(async () => {
      if (!session.caseId) return
      try {
        const graph = await api.getGraph(session.token, session.caseId, 2)
        session.graph = graph
        session.graphTruncated = Boolean(graph.truncated)
        const doc = await api.getCase(session.token, session.caseId)
        session.caseDoc = doc
      } catch (err) {
        // Silent fail for background refresh
      }
    }, 300)
    return
  }
  if (t === 'agent.tool_called') {
    try {
      const p = JSON.parse(ev.payload_json || '{}')
      session.events.push({ _kind: 'tool', tool: p.tool || 'unknown', actor: ev.actor_act })
    } catch {
      session.events.push(ev)
    }
    return
  }
  if (t === 'heartbeat') {
    // Don't display heartbeat events
    return
  }

  // Generic fallback for any other event type
  session.events.push(ev)
}

function startSSE(caseId) {
  abortSSE()
  const ac = new AbortController()
  sseAbort.value = ac
  connectWatchCase(caseId, session.token, onSSEEvent, ac.signal)
}

function switchUser() {
  abortSSE()
  abortPendingCase()
  resetAllOnUserSwitch()
  loggedIn.value = false
}

async function runTrace() {
  if (!session.caseId) return
  const form = traceForm
  clearError()
  try {
    const res = await api.traceFunds(session.token, session.caseId, form)
    session.paths = res.paths || []
    session.pathsTruncated = Boolean(res.truncated)
  } catch (err) {
    mapError(err)
    if (err instanceof ApiError && err.reason === 'CASE_VERSION_CONFLICT') {
      await selectCase(session.caseId)
    }
  }
}

async function runSearch() {
  if (!session.caseId) return
  const name = searchName.value
  clearError()
  try {
    const res = await api.search(session.token, session.caseId, name)
    session.hits = res.hits || []
  } catch (err) {
    mapError(err)
  }
}

async function runAdopt() {
  const hit = session.hits[0]
  if (!session.caseId || !hit) {
    session.error = '请先检索并确保有命中'
    return
  }
  const hitId = hit.hit_id || hit.hitId
  clearError()
  try {
    await api.adoptHit(session.token, session.caseId, hitId)
    await selectCase(session.caseId)
    await refreshCases()
  } catch (err) {
    mapError(err)
  }
}

const DEMO_ALERT = {
  alert_id: 'AL-demo-ui',
  tenant_id: 'bank-hk-01',
  source: 'payment_message',
  case_key: 'HK001',
  subjects: [
    {
      names: [
        { text: '张伟', lang: 'zh' },
        { text: 'ZHANG Wei', lang: 'en' },
      ],
      accounts: ['HK001'],
    },
  ],
  txns: [
    {
      txn_id: 't1',
      from_account: 'HK001',
      to_account: 'HK002',
      amount_minor: 5000000,
      currency: 'HKD',
      booked_at: { seconds: 1773540000 },
    },
  ],
}

async function runIngest() {
  clearError()
  try {
    await api.ingest(session.token, DEMO_ALERT)
    session.error = '告警已灌入（请切换 analyst_david 查看新案件）'
    await refreshCases()
  } catch (err) {
    mapError(err)
  }
}

async function runInvestigate() {
  clearError()
  try {
    await api.startInvestigation(session.token, session.caseId)
  } catch (err) {
    mapError(err)
  }
}

async function runSubmitReview() {
  if (!session.caseDoc) return
  clearError()
  try {
    await api.submitReview(
      session.token,
      session.caseId,
      reviewRec.value,
      session.caseDoc.version,
      reviewNote.value.trim() || undefined,
    )
    await selectCase(session.caseId)
  } catch (err) {
    mapError(err)
  }
}

async function runApprove() {
  if (!session.caseDoc) return
  clearError()
  try {
    await api.approveReview(
      session.token,
      session.caseId,
      approveDecision.value,
      session.caseDoc.version,
      approveNote.value.trim() || undefined,
    )
    await selectCase(session.caseId)
  } catch (err) {
    mapError(err)
  }
}

async function runVerifyAudit() {
  clearError()
  try {
    const res = await api.verifyAudit(session.token, session.caseId)
    session.error = `审计校验 ok=${res.ok} events=${res.events}`
  } catch (err) {
    mapError(err)
  }
}
</script>

<template>
  <Login v-if="!loggedIn" @logged-in="onLoggedIn" />
  <div v-else class="shell">
    <header class="top">
      <strong>221b 调查白板</strong>
      <span v-if="session.claims">
        {{ session.claims.sub }} @ {{ session.claims.tenant }}
        <span v-for="r in session.claims.roles" :key="r" class="role">{{ r }}</span>
      </span>
      <button type="button" class="link" @click="switchUser">切换用户</button>
    </header>

    <div class="cols">
      <CaseList @select="selectCase" @filter-change="onFilterChange" @page="goPage" />
      <CaseDetail
        :trace-form="traceForm"
        :search-name="searchName"
        @open-case-id="selectCase"
      />
      <AICopilotPanel />
    </div>

    <footer class="actions">
      <p v-if="session.error" class="err-bar">{{ session.error }}</p>
      <hr />
      <div class="btn-row">
        <button v-if="actions.ingestDemo" type="button" @click="runIngest">
          灌一条演示告警
        </button>
        <button v-if="actions.trace" type="button" @click="runTrace">追踪资金</button>
        <button v-if="actions.search" type="button" @click="runSearch">Search</button>
        <button v-if="actions.adopt" type="button" @click="runAdopt">Adopt 首条命中</button>
        <button v-if="actions.startInvestigation" type="button" @click="runInvestigate">
          开始调查
        </button>
        <template v-if="actions.submitReview">
          <select v-model="reviewRec">
            <option value="STR">STR</option>
            <option value="FP">FP</option>
          </select>
          <input v-model="reviewNote" class="note-input" placeholder="note（可选）" />
          <button type="button" @click="runSubmitReview">提交复核</button>
        </template>
        <template v-if="actions.approveReview">
          <select v-model="approveDecision">
            <option value="APPROVE">APPROVE</option>
            <option value="RETURN">RETURN</option>
          </select>
          <input v-model="approveNote" class="note-input" placeholder="note（可选）" />
          <button type="button" @click="runApprove">批准 / 退回</button>
        </template>
        <button v-if="actions.verifyAudit" type="button" @click="runVerifyAudit">
          校验审计
        </button>
      </div>
    </footer>
  </div>
</template>

<style>
* {
  box-sizing: border-box;
}
body {
  margin: 0;
  font-family: system-ui, sans-serif;
  font-size: 14px;
}
.shell {
  display: flex;
  flex-direction: column;
  height: 100vh;
}
.top {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.5rem 1rem;
  border-bottom: 1px solid #ddd;
  background: #f5f5f5;
}
.role {
  display: inline-block;
  margin-left: 0.25rem;
  padding: 0.1rem 0.35rem;
  background: #ddd;
  border-radius: 4px;
  font-size: 0.75rem;
}
.cols {
  display: flex;
  flex: 1;
  min-height: 0;
}
.cols > :first-child {
  width: 220px;
  flex-shrink: 0;
}
.cols > :last-child {
  width: 340px;
  flex-shrink: 0;
  border-left: 1px solid #ddd;
}
.actions {
  border-top: 1px solid #ddd;
  padding: 0.5rem 1rem;
  background: #fafafa;
}
.err-bar {
  color: #a00;
  margin: 0 0 0.5rem;
}
.btn-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}
.note-input {
  width: 160px;
  padding: 0.3rem 0.4rem;
}
button.link {
  margin-left: auto;
  background: none;
  border: none;
  color: #1a4d8f;
  cursor: pointer;
  text-decoration: underline;
}
/* 中栏 tab 组件共享的表格与徽章样式（App 的 style 块是全局的） */
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.85rem;
}
th,
td {
  border: 1px solid #ddd;
  padding: 0.25rem 0.4rem;
  text-align: left;
}
.muted {
  color: #666;
}
.warn {
  color: #a60;
  font-size: 0.85rem;
}
.state-badge {
  display: inline-block;
  padding: 0.2rem 0.6rem;
  border-radius: 4px;
  font-size: 0.85rem;
  font-weight: 500;
}
.state-badge.state-new {
  background: #d0e8ff;
  color: #1a5490;
}
.state-badge.state-investigating {
  background: #fff3cd;
  color: #856404;
}
.state-badge.state-waiting {
  background: #f8d7da;
  color: #721c24;
}
.state-badge.state-review {
  background: #ffe5b4;
  color: #8b5a00;
}
.state-badge.state-closed {
  background: #d4edda;
  color: #155724;
}
</style>