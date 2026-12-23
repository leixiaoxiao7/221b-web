<script setup>
import { computed, ref, watch } from 'vue'
import AIBadge from '../shared/AIBadge.vue'
import AILoadingIndicator from '../shared/AILoadingIndicator.vue'
import { reassessRisk } from '../../composables/useAIMock.js'
import { chatWithAgent, isAgentLive } from '../../agentApi.js'
import { mdToHtml } from '../../utils/markdown-lite.js'

// M12：VITE_AGENT_API_BASE 设置后走 Agent /chat（风险重评估意图）。
const agentLive = isAgentLive()

const RISK_PROMPT =
  '请重新评估这个案件的风险等级：结合案件概要和图谱给出风险等级（高/中/低）、' +
  '主要风险因子、评分理由和处置建议。只依据案件数据，不要推测。'

const props = defineProps({
  show: Boolean,
  caseId: String,
})

const emit = defineEmits(['close'])

const loading = ref(false)
const result = ref(null)
const liveResult = ref(null)
const error = ref(null)

const liveHtml = computed(() => (liveResult.value?.reply ? mdToHtml(liveResult.value.reply) : ''))

watch(
  () => props.show,
  async (show) => {
    if (show && props.caseId) {
      await assess()
    }
  }
)

async function assess() {
  loading.value = true
  error.value = null
  result.value = null
  liveResult.value = null
  try {
    if (agentLive) {
      const resp = await chatWithAgent(props.caseId, RISK_PROMPT)
      if (resp.error) throw new Error(resp.error)
      liveResult.value = resp
    } else {
      result.value = await reassessRisk(props.caseId)
    }
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

function levelLabel(level) {
  return { high: '高风险', medium: '中风险', low: '低风险' }[level] || level
}

function levelColor(level) {
  return { high: '#dc2626', medium: '#ea580c', low: '#16a34a' }[level] || '#64748b'
}

function factorWidth(f) {
  return `${Math.round(f.weight * 100)}%`
}
</script>

<template>
  <div v-if="show" class="modal-overlay" @click.self="$emit('close')">
    <div class="modal-content">
      <header class="modal-head">
        <h3>AI 风险重评估</h3>
        <span class="head-case">{{ caseId }}</span>
        <button class="close-btn" @click="$emit('close')" title="关闭">×</button>
      </header>

      <div class="modal-body">
        <AIBadge
          variant="warning"
          :text="agentLive ? 'AI生成 · 需人工复核 · Agent /chat' : 'AI生成 · 需人工复核 · Mock · 待 M7 AI-Agent'"
        />

        <AILoadingIndicator v-if="loading" message="AI 正在重评估案件风险..." />

        <div v-else-if="error" class="error-box">
          <p class="error-message">评估失败：{{ error }}</p>
          <button class="btn-retry" @click="assess">重试</button>
        </div>

        <!-- live：Agent /chat 的风险重评估回复 -->
        <div v-else-if="liveResult" class="assess-content">
          <!-- eslint-disable-next-line vue/no-v-html -- markdown-lite 已做 HTML 转义 -->
          <article class="md-body" v-html="liveHtml" />
          <div v-if="liveResult.evidence_citations?.length" class="citations">
            <span v-for="c in liveResult.evidence_citations" :key="c" class="citation-chip">
              {{ c }}
            </span>
          </div>
        </div>

        <!-- Mock：原演示视图 -->
        <div v-else-if="result" class="assess-content">
          <!-- 分数变化 -->
          <div class="score-transition">
            <div class="score-side">
              <span class="score-cap">原评估</span>
              <span class="score-num old">{{ result.old_risk_score }}</span>
            </div>
            <div class="score-arrow">
              <span class="delta" :class="result.new_risk_score >= result.old_risk_score ? 'up' : 'down'">
                {{ result.new_risk_score >= result.old_risk_score ? '↑' : '↓' }}
                {{ Math.abs(result.new_risk_score - result.old_risk_score) }}
              </span>
            </div>
            <div class="score-side">
              <span class="score-cap">AI 新评估</span>
              <span class="score-num" :style="{ color: levelColor(result.risk_level) }">
                {{ result.new_risk_score }}
              </span>
            </div>
            <div class="level-chip" :style="{ background: levelColor(result.risk_level) }">
              {{ levelLabel(result.risk_level) }}
            </div>
          </div>

          <!-- 风险因子权重 -->
          <section>
            <h4 class="sec-title">风险因子构成</h4>
            <div v-for="f in result.key_factors" :key="f.factor" class="factor">
              <span class="factor-name">{{ f.factor }}</span>
              <span class="factor-bar">
                <i
                  :style="{
                    width: factorWidth(f),
                    background: f.score >= 85 ? '#dc2626' : f.score >= 70 ? '#f59e0b' : '#10b981',
                  }"
                />
              </span>
              <span class="factor-meta">
                权重 {{ (f.weight * 100).toFixed(0) }}% · 得分 {{ f.score }}
              </span>
            </div>
          </section>

          <!-- 变更理由 -->
          <section>
            <h4 class="sec-title">评分变更理由</h4>
            <ul class="reasons">
              <li v-for="(r, i) in result.change_reason" :key="i">{{ r }}</li>
            </ul>
          </section>

          <!-- 建议 -->
          <div class="recommendation">{{ result.recommendation }}</div>
        </div>
      </div>

      <footer class="modal-foot">
        <span class="foot-note">
          {{ agentLive ? '风险等级变更需走案件复核流程，本面板不直接写库' : '更新案件风险等级需人工确认（M7 接入 propose 流程后生效）' }}
        </span>
        <div class="foot-actions">
          <button class="btn-plain" @click="$emit('close')">关闭</button>
          <button
            class="btn-confirm"
            disabled
            title="风险等级变更走复核流程，不在此直接更新"
          >
            人工确认更新（待 M7）
          </button>
        </div>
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
  width: min(600px, 94vw);
  max-height: 84vh;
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

.modal-body {
  padding: 1rem 1.4rem;
  overflow-y: auto;
}

.assess-content {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

/* 分数变化 */
.score-transition {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 1rem;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
}

.score-side {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.score-cap {
  font-size: 0.72rem;
  color: #94a3b8;
  margin-bottom: 0.15rem;
}

.score-num {
  font-size: 1.9rem;
  font-weight: 900;
  line-height: 1;
}

.score-num.old {
  color: #94a3b8;
}

.score-arrow {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.delta.up {
  color: #dc2626;
  font-weight: 800;
  font-size: 1rem;
}

.delta.down {
  color: #16a34a;
  font-weight: 800;
  font-size: 1rem;
}

.level-chip {
  margin-left: auto;
  padding: 0.3rem 0.8rem;
  border-radius: 999px;
  color: #fff;
  font-weight: 800;
  font-size: 0.85rem;
}

.sec-title {
  margin: 0 0 0.55rem;
  font-size: 0.88rem;
  color: #1e293b;
  font-weight: 700;
}

/* 因子 */
.factor {
  display: grid;
  grid-template-columns: 110px 1fr;
  gap: 0.25rem 0.6rem;
  align-items: center;
  padding: 0.25rem 0;
}

.factor-name {
  font-size: 0.8rem;
  color: #475569;
}

.factor-bar {
  grid-column: 2;
  height: 8px;
  background: #eef2f7;
  border-radius: 4px;
  overflow: hidden;
}

.factor-bar i {
  display: block;
  height: 100%;
  border-radius: 4px;
}

.factor-meta {
  grid-column: 2;
  font-size: 0.68rem;
  color: #94a3b8;
}

.reasons {
  margin: 0;
  padding-left: 1.2rem;
  font-size: 0.82rem;
  color: #475569;
}

.reasons li {
  margin-bottom: 0.3rem;
  line-height: 1.5;
}

.recommendation {
  padding: 0.7rem 0.9rem;
  background: #eff6ff;
  border-left: 3px solid #3b82f6;
  border-radius: 4px;
  font-size: 0.85rem;
  color: #1e3a5f;
  line-height: 1.55;
}

.md-body {
  font-size: 0.86rem;
  line-height: 1.65;
  color: #334155;
}

.md-body :deep(h2) {
  font-size: 1.02rem;
  color: #1e293b;
  border-bottom: 1px solid #e2e8f0;
  padding-bottom: 0.3rem;
  margin: 1.1rem 0 0.6rem;
}

.md-body :deep(h3) {
  font-size: 0.92rem;
  color: #334155;
  margin: 0.9rem 0 0.4rem;
}

.md-body :deep(strong) {
  color: #1e293b;
}

.md-body :deep(ul),
.md-body :deep(ol) {
  margin: 0.4rem 0;
  padding-left: 1.4rem;
}

.md-body :deep(.no-evidence) {
  background: #fef9c3;
}

.citations {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin-top: 0.6rem;
}

.citation-chip {
  padding: 0.08rem 0.45rem;
  background: #eef2ff;
  border: 1px solid #c7d2fe;
  border-radius: 999px;
  font-size: 0.68rem;
  color: #4338ca;
  font-family: monospace;
}

.error-box {
  padding: 1.5rem;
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

.foot-actions {
  display: flex;
  gap: 0.5rem;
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

.btn-confirm {
  padding: 0.45rem 0.9rem;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  color: #94a3b8;
  font-weight: 600;
  font-size: 0.82rem;
  cursor: not-allowed;
}
</style>
