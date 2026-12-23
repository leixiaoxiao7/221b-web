<script setup>
import { computed, ref, watch } from 'vue'
import AIBadge from '../shared/AIBadge.vue'
import AILoadingIndicator from '../shared/AILoadingIndicator.vue'
import { generateAIQuickPreview } from '../../composables/useAIMock.js'
import { isAgentLive, quickCaseBrief } from '../../agentApi.js'

// M12：VITE_AGENT_API_BASE 设置后走 Agent /query/quick（0 LLM，真实案件数据）。
const agentLive = isAgentLive()

const props = defineProps({
  show: Boolean,
  caseId: String,
})

const emit = defineEmits(['close', 'open-full-case'])

const loading = ref(false)
const preview = ref(null)
const error = ref(null)

watch(
  () => props.show,
  async (show) => {
    if (show && props.caseId) {
      await loadPreview()
    }
  }
)

// 把 /query/quick 的 case_brief 映射成真实数据视图（不编造风险分）。
function briefToPreview(brief) {
  const evidence = brief?.evidence || []
  const members = brief?.members || []
  const txnCount = evidence.filter((e) => String(e.kind).toUpperCase() === 'TXN').length
  const kindCounts = {}
  for (const e of evidence) {
    const k = e.kind || 'UNKNOWN'
    kindCounts[k] = (kindCounts[k] || 0) + 1
  }
  return {
    live: true,
    state: brief?.state || '',
    evidence_count: evidence.length,
    transaction_count: txnCount,
    kind_counts: kindCounts,
    members,
    evidence,
    generated_at: new Date().toISOString(),
  }
}

async function loadPreview() {
  loading.value = true
  error.value = null
  preview.value = null

  try {
    if (agentLive) {
      const resp = await quickCaseBrief(props.caseId)
      if (resp.error) throw new Error(resp.error)
      preview.value = briefToPreview(resp.result)
    } else {
      preview.value = await generateAIQuickPreview(props.caseId)
    }
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

async function retry() {
  await loadPreview()
}

function formatTime(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const LEVEL_LABELS = { high: '高风险', medium: '中风险', low: '低风险' }
const LEVEL_COLORS = { high: '#dc2626', medium: '#ea580c', low: '#16a34a' }
const SEVERITY_WIDTH = { high: '92%', medium: '62%', low: '32%' }
const SEVERITY_COLORS = { high: '#dc2626', medium: '#f59e0b', low: '#10b981' }

const levelColor = computed(() => LEVEL_COLORS[preview.value?.risk_level] || '#64748b')

// 评分环：conic-gradient 按分数填充
const ringStyle = computed(() => {
  const score = preview.value?.risk_score ?? 0
  return {
    background: `conic-gradient(${levelColor.value} calc(${score} * 1%), #e5e7eb 0)`,
  }
})
</script>

<template>
  <div v-if="show" class="drawer-overlay" @click.self="$emit('close')">
    <aside class="drawer">
      <header class="drawer-head">
        <div class="head-title">
          <span class="head-mark">AI</span>
          <div>
            <h3>AI 快速预判</h3>
            <p class="head-case">{{ caseId }}</p>
          </div>
        </div>
        <button class="close-btn" @click="$emit('close')" title="关闭">×</button>
      </header>

      <div class="drawer-body">
        <AIBadge
          variant="warning"
          :text="agentLive ? '真实案件数据 · Agent /query/quick（0 LLM）' : 'AI生成摘要 · Mock · 待 M7 AI-Agent'"
        />

        <AILoadingIndicator v-if="loading" message="AI 分析中..." />

        <!-- live：真实案件概要（/query/quick case_brief） -->
        <div v-else-if="preview && preview.live" class="preview-content">
          <div class="score-block">
            <div class="score-info">
              <p class="level">案件状态：{{ preview.state }}</p>
              <p class="primary-risk">
                {{ preview.evidence_count }} 条证据（{{ preview.transaction_count }} 笔交易）·
                {{ preview.members.length }} 个图谱成员
              </p>
            </div>
          </div>

          <section v-if="Object.keys(preview.kind_counts).length">
            <h4 class="sec-title">证据构成</h4>
            <div v-for="(count, kind) in preview.kind_counts" :key="kind" class="signal">
              <span class="signal-name">{{ kind }}</span>
              <span class="signal-value">{{ count }}</span>
              <span class="signal-bar">
                <i
                  :style="{
                    width: `${Math.min(100, (count / preview.evidence_count) * 100)}%`,
                    background: '#667eea',
                  }"
                />
              </span>
            </div>
          </section>

          <section v-if="preview.members.length">
            <h4 class="sec-title">图谱成员</h4>
            <ul class="key-points">
              <li v-for="m in preview.members" :key="m.id">{{ m.label || m.id }}（{{ m.kind }}）</li>
            </ul>
          </section>

          <footer class="preview-footer">
            <p>来自 Go MCP get_case_brief · 生成于 {{ formatTime(preview.generated_at) }}</p>
          </footer>
        </div>

        <!-- Mock：原演示视图 -->
        <div v-else-if="preview" class="preview-content">
          <!-- 风险评分 -->
          <div class="score-block">
            <div class="score-ring" :style="ringStyle">
              <div class="score-inner">
                <span class="score-num" :style="{ color: levelColor }">{{ preview.risk_score }}</span>
                <span class="score-cap">风险分</span>
              </div>
            </div>
            <div class="score-info">
              <p class="level" :style="{ color: levelColor }">
                {{ LEVEL_LABELS[preview.risk_level] || preview.risk_level }}
              </p>
              <p class="primary-risk">{{ preview.primary_risk }}</p>
            </div>
          </div>

          <!-- 风险信号 -->
          <section>
            <h4 class="sec-title">风险信号</h4>
            <div v-for="ind in preview.risk_indicators" :key="ind.name" class="signal">
              <span class="signal-name">{{ ind.name }}</span>
              <span class="signal-value" :style="{ color: SEVERITY_COLORS[ind.severity] }">
                {{ ind.value }}
              </span>
              <span class="signal-bar">
                <i
                  :style="{
                    width: SEVERITY_WIDTH[ind.severity],
                    background: SEVERITY_COLORS[ind.severity],
                  }"
                />
              </span>
            </div>
          </section>

          <!-- 案件要点 -->
          <section>
            <h4 class="sec-title">案件要点</h4>
            <ul class="key-points">
              <li v-for="(point, i) in preview.key_points" :key="i">{{ point }}</li>
            </ul>
          </section>

          <!-- 建议下一步 -->
          <section>
            <h4 class="sec-title">建议下一步</h4>
            <div class="action-chips">
              <span v-for="a in preview.next_actions" :key="a" class="action-chip">{{ a }}</span>
            </div>
            <p class="recommendation">{{ preview.recommendation }}</p>
          </section>

          <footer class="preview-footer">
            <p>
              基于 {{ preview.evidence_count }} 条证据 · {{ preview.transaction_count }} 笔交易 ·
              生成于 {{ formatTime(preview.generated_at) }}
            </p>
          </footer>
        </div>

        <div v-else-if="error" class="error-box">
          <p class="error-message">AI 分析失败：{{ error }}</p>
          <button @click="retry" class="btn-retry">重试</button>
        </div>
      </div>

      <footer class="drawer-foot">
        <button @click="$emit('close')" class="btn btn-plain">关闭</button>
        <button @click="$emit('open-full-case', caseId); $emit('close')" class="btn btn-ai-primary">
          打开完整案件 →
        </button>
      </footer>
    </aside>
  </div>
</template>

<style scoped>
.drawer-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.45);
  z-index: 2000;
  animation: ai-fade-in 0.2s ease-out;
}

.drawer {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 420px;
  max-width: 92vw;
  background: #fff;
  box-shadow: 8px 0 32px rgba(0, 0, 0, 0.25);
  display: flex;
  flex-direction: column;
  animation: slide-in-left 0.28s ease-out;
}

@keyframes slide-in-left {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(0);
  }
}

.drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1rem 1.25rem;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
}

.head-title {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}

.head-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.2);
  font-weight: 800;
  font-size: 0.85rem;
  letter-spacing: 0.02em;
}

.head-title h3 {
  margin: 0;
  font-size: 1.05rem;
  line-height: 1.2;
}

.head-case {
  margin: 0.15rem 0 0;
  font-size: 0.8rem;
  opacity: 0.85;
  font-family: monospace;
}

.close-btn {
  background: transparent;
  border: none;
  color: #fff;
  font-size: 1.6rem;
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

.drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: 1rem 1.25rem;
}

.preview-content {
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}

/* 评分块 */
.score-block {
  display: flex;
  gap: 1rem;
  align-items: center;
  padding: 0.9rem;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
}

.score-ring {
  width: 76px;
  height: 76px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.score-inner {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  background: #fff;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.score-num {
  font-size: 1.35rem;
  font-weight: 800;
  line-height: 1;
}

.score-cap {
  font-size: 0.62rem;
  color: #94a3b8;
  margin-top: 0.15rem;
}

.score-info {
  flex: 1;
  min-width: 0;
}

.level {
  margin: 0 0 0.3rem;
  font-size: 1.05rem;
  font-weight: 700;
}

.primary-risk {
  margin: 0;
  font-size: 0.85rem;
  color: #475569;
  line-height: 1.5;
}

/* 风险信号 */
.sec-title {
  margin: 0 0 0.5rem;
  font-size: 0.9rem;
  color: #1e293b;
  font-weight: 700;
}

.signal {
  display: grid;
  grid-template-columns: 64px 1fr 56px;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 0;
}

.signal-name {
  font-size: 0.78rem;
  color: #64748b;
}

.signal-value {
  font-size: 0.82rem;
  font-weight: 600;
}

.signal-bar {
  height: 6px;
  background: #eef2f7;
  border-radius: 3px;
  overflow: hidden;
  display: block;
}

.signal-bar i {
  display: block;
  height: 100%;
  border-radius: 3px;
}

/* 要点 */
.key-points {
  margin: 0;
  padding: 0;
  list-style: none;
}

.key-points li {
  position: relative;
  padding: 0.15rem 0 0.15rem 1rem;
  font-size: 0.84rem;
  color: #334155;
  line-height: 1.5;
}

.key-points li::before {
  content: '▸';
  position: absolute;
  left: 0;
  color: #667eea;
}

/* 下一步 */
.action-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-bottom: 0.6rem;
}

.action-chip {
  padding: 0.18rem 0.55rem;
  background: #eef2ff;
  border: 1px solid #c7d2fe;
  border-radius: 999px;
  font-size: 0.75rem;
  color: #4338ca;
}

.recommendation {
  margin: 0;
  padding: 0.7rem;
  background: #eff6ff;
  border-left: 3px solid #3b82f6;
  border-radius: 4px;
  font-size: 0.85rem;
  color: #1e3a5f;
  line-height: 1.55;
}

.preview-footer {
  border-top: 1px solid #e2e8f0;
  padding-top: 0.6rem;
}

.preview-footer p {
  margin: 0;
  font-size: 0.75rem;
  color: #94a3b8;
}

.error-box {
  padding: 2rem 1rem;
  text-align: center;
}

.error-message {
  color: #dc2626;
  margin-bottom: 1rem;
}

.btn-retry {
  padding: 0.45rem 1rem;
  background: #dc2626;
  color: #fff;
  border: none;
  border-radius: 6px;
  font-weight: 600;
  cursor: pointer;
}

.drawer-foot {
  display: flex;
  gap: 0.6rem;
  justify-content: flex-end;
  padding: 0.9rem 1.25rem;
  border-top: 1px solid #e2e8f0;
  background: #f8fafc;
}

.btn {
  padding: 0.55rem 1.1rem;
  border: none;
  border-radius: 6px;
  font-weight: 600;
  cursor: pointer;
  font-size: 0.9rem;
  transition: all 0.2s;
}

.btn-plain {
  background: #fff;
  color: #475569;
  border: 1px solid #cbd5e1;
}

.btn-plain:hover {
  background: #e2e8f0;
}

.btn-ai-primary {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
}

.btn-ai-primary:hover {
  box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4);
}
</style>
