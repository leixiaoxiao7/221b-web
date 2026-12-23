<script setup>
import { computed, ref, watch } from 'vue'
import AIBadge from '../shared/AIBadge.vue'
import AILoadingIndicator from '../shared/AILoadingIndicator.vue'
import { session } from '../../session.js'
import { generateAIReport } from '../../composables/useAIMock.js'
import { generateAgentReport, isAgentLive, proposeAgentFinding } from '../../agentApi.js'
import { mdToHtml } from '../../utils/markdown-lite.js'

// M12：VITE_AGENT_API_BASE 设置后走 Agent /report/analysis + /findings/propose。
const agentLive = isAgentLive()

const props = defineProps({
  show: Boolean,
  caseId: String,
})

const emit = defineEmits(['close'])

const loading = ref(false)
const rawMd = ref('')
const copiedNote = ref(false)
const citations = ref([])
const submitting = ref(false)
const verdict = ref(null)
const submitError = ref('')
const loadError = ref('')
const graphRef = computed(() => session.aiGraphAnalysis)

const html = computed(() => (rawMd.value ? mdToHtml(rawMd.value) : ''))

// 图 tab「应用到报告」写入的解读摘要 → 附加引用段
const graphRefMarkdown = computed(() => {
  const ref = graphRef.value
  if (!ref) return ''
  const patternLines = (ref.patterns || [])
    .map((p) => `- ${p.description}（置信度 ${(p.confidence * 100).toFixed(0)}%）`)
    .join('\n')
  const pathLines = (ref.key_paths || [])
    .map((p) => `- ${p.label}：${p.hops} 跳，${p.total_amount}，${p.risk_reason}`)
    .join('\n')
  return (
    `> 本段引用自「图」tab 的 AI 知识图谱解读${agentLive ? '' : '（Mock，待 M7 接入后自动同步）'}：\n\n` +
    `${ref.summary}\n\n${patternLines ? `**识别模式**\n${patternLines}\n\n` : ''}` +
    `${pathLines ? `**关键链路**\n${pathLines}\n\n` : ''}`
  )
})

watch(
  () => props.show,
  async (show) => {
    if (show && props.caseId) {
      await loadReport()
    }
  }
)

async function loadReport() {
  loading.value = true
  rawMd.value = ''
  citations.value = []
  verdict.value = null
  submitError.value = ''
  loadError.value = ''
  try {
    let md
    if (agentLive) {
      const resp = await generateAgentReport(props.caseId)
      if (resp.error) throw new Error(resp.error)
      md = resp.report_markdown || ''
      citations.value = resp.evidence_citations || []
    } else {
      md = await generateAIReport(props.caseId, 'full')
    }
    if (graphRefMarkdown.value) {
      md = `## 〇、图谱解读引用\n\n${graphRefMarkdown.value}\n---\n\n${md}`
    }
    rawMd.value = md
  } catch (e) {
    loadError.value = e.message
  } finally {
    loading.value = false
  }
}

// 人工确认 → Agent /findings/propose → Go Gate 校验 → verdict
async function submitFinding() {
  if (!rawMd.value || submitting.value) return
  submitting.value = true
  verdict.value = null
  submitError.value = ''
  try {
    verdict.value = await proposeAgentFinding(props.caseId, { reportDraftMd: rawMd.value })
  } catch (e) {
    submitError.value = e.status === 409 ? '案件不在调查中（INVESTIGATING），请先在白板开始调查' : e.message
  } finally {
    submitting.value = false
  }
}

async function copyReport() {
  if (!rawMd.value) return
  try {
    await navigator.clipboard.writeText(rawMd.value)
  } catch {
    // 剪贴板权限不可用时降级
    const ta = document.createElement('textarea')
    ta.value = rawMd.value
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    document.body.removeChild(ta)
  }
  copiedNote.value = true
  setTimeout(() => {
    copiedNote.value = false
  }, 2000)
}

function downloadReport() {
  if (!rawMd.value) return
  const blob = new Blob([rawMd.value], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `ai-report-${props.caseId || 'case'}.md`
  a.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <div v-if="show" class="modal-overlay" @click.self="$emit('close')">
    <div class="modal-content">
      <header class="modal-head">
        <h3>AI 研判报告预览</h3>
        <span class="head-case">{{ caseId }}</span>
        <button class="close-btn" @click="$emit('close')" title="关闭">×</button>
      </header>

      <div class="modal-toolbar">
        <AIBadge
          variant="warning"
          :text="agentLive ? 'AI生成 · 需人工复核 · Agent /report/analysis' : 'AI生成 · 需人工复核 · Mock · 待 M7 AI-Agent'"
        />
        <div class="toolbar-actions">
          <button class="tool-btn" :disabled="loading" @click="copyReport">
            {{ copiedNote ? '已复制' : '复制' }}
          </button>
          <button class="tool-btn" :disabled="loading" @click="downloadReport">下载 .md</button>
          <button
            v-if="agentLive"
            class="tool-btn"
            :disabled="loading || submitting || !rawMd || verdict?.accepted"
            title="人工确认后提交 Go Gate 校验（propose_finding）"
            @click="submitFinding"
          >
            {{ submitting ? '提交中...' : verdict?.accepted ? '已入库待复核' : '提交为调查发现' }}
          </button>
          <button
            v-else
            class="tool-btn tool-disabled"
            disabled
            title="待 M7 AI-Agent 接入后可提交（propose_finding）"
          >
            提交为调查发现
          </button>
        </div>
      </div>

      <div v-if="agentLive && (verdict || submitError)" class="verdict-bar">
        <p v-if="verdict?.accepted" class="verdict-ok">
          调查发现已通过 Gate 校验（{{ verdict.claims_count }} 条 claims），案件进入待复核。
        </p>
        <template v-else-if="verdict">
          <p class="verdict-reject">Gate 校验拒绝（{{ verdict.issues.length }} 个问题）：</p>
          <ul class="verdict-issues">
            <li v-for="(issue, i) in verdict.issues" :key="i">
              claim #{{ issue.claim_index }}：{{ issue.reason }}{{ issue.detail ? `（${issue.detail}）` : '' }}
            </li>
          </ul>
        </template>
        <p v-else class="verdict-reject">提交失败：{{ submitError }}</p>
      </div>

      <div class="modal-body">
        <AILoadingIndicator v-if="loading" message="AI 正在生成研判报告..." />
        <div v-else-if="loadError" class="error-box">
          <p class="error-message">报告生成失败：{{ loadError }}</p>
          <button class="btn-retry" @click="loadReport">重试</button>
        </div>
        <!-- eslint-disable-next-line vue/no-v-html -- markdown-lite 已做 HTML 转义 -->
        <article v-else class="md-body" v-html="html" />
        <div v-if="!loading && citations.length" class="citations">
          <span v-for="c in citations" :key="c" class="citation-chip">{{ c }}</span>
        </div>
      </div>

      <footer class="modal-foot">
        <span class="foot-note">无证据引用的段落以黄底标出（防幻觉提示）</span>
        <button class="btn-plain" @click="$emit('close')">关闭</button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2100;
  animation: ai-fade-in 0.2s ease-out;
}

.modal-content {
  background: #fff;
  border-radius: 12px;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.3);
  width: min(780px, 94vw);
  height: 82vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: ai-slide-up 0.25s ease-out;
}

.modal-head {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.85rem 1.25rem;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
}

.modal-head h3 {
  margin: 0;
  font-size: 1.05rem;
}

.head-case {
  font-family: monospace;
  font-size: 0.8rem;
  opacity: 0.85;
  margin-right: auto;
}

.close-btn {
  background: transparent;
  border: none;
  color: #fff;
  font-size: 1.7rem;
  cursor: pointer;
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
}

.close-btn:hover {
  background: rgba(255, 255, 255, 0.2);
}

.modal-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding: 0.6rem 1.25rem;
  border-bottom: 1px solid #eef0f7;
  background: #fafbff;
}

.toolbar-actions {
  display: flex;
  gap: 0.45rem;
}

.tool-btn {
  padding: 0.32rem 0.75rem;
  border: 1px solid #c7d2fe;
  background: #fff;
  color: #4338ca;
  border-radius: 6px;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.tool-btn:hover:not(:disabled) {
  background: #eef2ff;
}

.tool-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.tool-disabled {
  color: #94a3b8;
  border-color: #e2e8f0;
}

.modal-body {
  flex: 1;
  overflow-y: auto;
  padding: 1rem 1.4rem;
}

/* markdown-lite 输出（v-html 需用 :deep） */
.md-body {
  font-size: 0.86rem;
  line-height: 1.65;
  color: #334155;
}

.md-body :deep(h2) {
  font-size: 1.05rem;
  color: #1e293b;
  border-bottom: 1px solid #e2e8f0;
  padding-bottom: 0.3rem;
  margin: 1.4rem 0 0.7rem;
}

.md-body :deep(h3) {
  font-size: 0.95rem;
  color: #334155;
  margin: 1rem 0 0.5rem;
}

.md-body :deep(h4) {
  font-size: 0.9rem;
  color: #475569;
  margin: 0.8rem 0 0.4rem;
}

.md-body :deep(h5) {
  font-size: 0.86rem;
  color: #475569;
  margin: 0.7rem 0 0.3rem;
}

.md-body :deep(strong) {
  color: #1e293b;
}

.md-body :deep(code) {
  background: #eef2f7;
  padding: 0.05rem 0.3rem;
  border-radius: 3px;
  font-size: 0.8rem;
}

.md-body :deep(pre) {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 0.6rem 0.8rem;
  overflow-x: auto;
}

.md-body :deep(pre code) {
  background: none;
  padding: 0;
}

.md-body :deep(blockquote) {
  margin: 0.7rem 0;
  padding: 0.55rem 0.8rem;
  background: #f8fafc;
  border-left: 3px solid #94a3b8;
  border-radius: 4px;
  color: #475569;
}

/* 无证据引用段落：黄底防幻觉提示 */
.md-body :deep(.no-evidence) {
  background: #fef9c3;
  border-left-color: #f59e0b;
  color: #854d0e;
}

.md-body :deep(table) {
  width: 100%;
  margin: 0.7rem 0;
}

.md-body :deep(hr) {
  border: none;
  border-top: 1px solid #e2e8f0;
  margin: 1.2rem 0;
}

.md-body :deep(ul),
.md-body :deep(ol) {
  margin: 0.5rem 0;
  padding-left: 1.4rem;
}

.md-body :deep(li) {
  margin-bottom: 0.25rem;
}

.modal-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.7rem 1.25rem;
  border-top: 1px solid #eef0f7;
  background: #fafbff;
}

.foot-note {
  font-size: 0.72rem;
  color: #b45309;
}

.btn-plain {
  padding: 0.45rem 1rem;
  background: #fff;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  color: #475569;
  font-weight: 600;
  cursor: pointer;
}

.btn-plain:hover {
  background: #e2e8f0;
}
</style>
