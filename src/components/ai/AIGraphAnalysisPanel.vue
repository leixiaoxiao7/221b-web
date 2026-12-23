<script setup>
import { computed } from 'vue'
import AIBadge from '../shared/AIBadge.vue'
import { getPatternLabel, getTierLabel } from '../../composables/useAIGraph.js'
import { isAgentLive } from '../../agentApi.js'

const agentLive = isAgentLive()

const props = defineProps({
  analysis: {
    type: Object,
    required: true,
  },
})

const emit = defineEmits([
  'close',
  'highlight-node',
  'highlight-path',
  'export',
  'apply-to-report',
])

const highRiskNodes = computed(() =>
  props.analysis.risk_nodes?.filter((n) => n.risk_level === 'high') || []
)

const mediumRiskNodes = computed(() =>
  props.analysis.risk_nodes?.filter((n) => n.risk_level === 'medium') || []
)

const ownerNode = computed(() =>
  props.analysis.risk_nodes?.find((n) => n.tier === 'owner') || null
)

function formatTime(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function riskClass(level) {
  return `risk-badge-${level}`
}

function highlightNode(nodeId) {
  emit('highlight-node', nodeId)
}

function highlightPath(pathId) {
  emit('highlight-path', pathId)
}

function highlightStep(step) {
  if (step.target) emit('highlight-node', step.target)
}
</script>

<template>
  <aside class="ai-panel">
    <div class="panel-header">
      <h3>AI 知识图谱解读</h3>
      <div class="panel-header-right">
        <span class="ai-m7-tag">{{ agentLive ? 'Agent' : 'Mock' }}</span>
        <button class="close-btn" title="返回基础图谱" @click="$emit('close')">×</button>
      </div>
    </div>

    <div class="panel-body">
      <AIBadge
        variant="warning"
        :text="agentLive ? 'AI生成 · 需人工复核 · Agent /graph/generate' : 'AI生成 · 需人工复核 · 待 M7 AI-Agent'"
      />

      <!-- 摘要 -->
      <section class="summary-box">
        <p class="summary-text">{{ analysis.summary }}</p>
        <span class="timestamp">构建时间: {{ formatTime(analysis.timestamp) }}</span>
      </section>

      <!-- 风险模式 -->
      <section v-if="analysis.patterns?.length">
        <h4 class="section-title">识别的风险模式 ({{ analysis.patterns.length }})</h4>
        <div
          v-for="p in analysis.patterns"
          :key="p.pattern_type"
          class="pattern-card"
          :class="`pattern-${p.severity || 'medium'}`"
        >
          <div class="pattern-header">
            <span class="pattern-name">{{ getPatternLabel(p.pattern_type) }}</span>
            <span class="confidence">{{ (p.confidence * 100).toFixed(0) }}%</span>
          </div>
          <p class="pattern-desc">{{ p.description }}</p>
        </div>
      </section>

      <!-- 主体 -->
      <section v-if="ownerNode">
        <h4 class="section-title">主体研判</h4>
        <div class="risk-node-card" @click="highlightNode(ownerNode.node_id)">
          <div class="node-header">
            <span class="node-id">{{ ownerNode.node_label }}</span>
            <span class="risk-badge" :class="riskClass(ownerNode.risk_level)">
              {{ ownerNode.risk_score }}
            </span>
          </div>
          <ul class="risk-reasons">
            <li v-for="(r, i) in ownerNode.risk_reasons" :key="i">{{ r }}</li>
          </ul>
        </div>
      </section>

      <!-- 高风险节点 -->
      <section v-if="highRiskNodes.length">
        <h4 class="section-title">高风险节点 ({{ highRiskNodes.length }})</h4>
        <div
          v-for="n in highRiskNodes"
          :key="n.node_id"
          class="risk-node-card"
          @click="highlightNode(n.node_id)"
        >
          <div class="node-header">
            <span class="node-id">{{ n.node_label }}</span>
            <span class="tier-tag">{{ getTierLabel(n.tier) }}</span>
            <span class="risk-badge" :class="riskClass(n.risk_level)">{{ n.risk_score }}</span>
          </div>
          <ul class="risk-reasons">
            <li v-for="(r, i) in n.risk_reasons" :key="i">{{ r }}</li>
          </ul>
          <div class="node-foot">
            AI置信度 {{ (n.ai_confidence * 100).toFixed(0) }}% · {{ n.suggested_action }}
          </div>
        </div>
      </section>

      <!-- 中风险节点 -->
      <section v-if="mediumRiskNodes.length">
        <h4 class="section-title">中风险节点 ({{ mediumRiskNodes.length }})</h4>
        <div
          v-for="n in mediumRiskNodes"
          :key="n.node_id"
          class="risk-node-card"
          @click="highlightNode(n.node_id)"
        >
          <div class="node-header">
            <span class="node-id">{{ n.node_label }}</span>
            <span class="tier-tag">{{ getTierLabel(n.tier) }}</span>
            <span class="risk-badge" :class="riskClass(n.risk_level)">{{ n.risk_score }}</span>
          </div>
          <ul class="risk-reasons">
            <li v-for="(r, i) in n.risk_reasons.slice(0, 2)" :key="i">{{ r }}</li>
          </ul>
        </div>
      </section>

      <!-- 智能分组 -->
      <section v-if="analysis.groups?.length">
        <h4 class="section-title">智能分组 ({{ analysis.groups.length }})</h4>
        <div
          v-for="group in analysis.groups"
          :key="group.group_id"
          class="group-card"
          @click="highlightNode(group.node_ids[0])"
        >
          <div class="group-header">
            <span class="group-label">{{ group.label }}</span>
            <span class="group-badge" :style="{ background: group.color }">
              {{ group.node_ids.length }}个节点
            </span>
          </div>
          <p class="group-desc">{{ group.description }}</p>
        </div>
      </section>

      <!-- 关键路径 -->
      <section v-if="analysis.key_paths?.length">
        <h4 class="section-title">关键资金链路</h4>
        <div
          v-for="path in analysis.key_paths"
          :key="path.path_id"
          class="path-card"
          @click="highlightPath(path.path_id)"
        >
          <div class="path-header">
            <span class="path-label">{{ path.label }}</span>
            <span class="amount">{{ path.total_amount }}</span>
          </div>
          <p class="path-desc">{{ path.hops }}跳 · {{ path.risk_reason }}</p>
        </div>
      </section>

      <!-- 下一步调查建议 -->
      <section v-if="analysis.next_steps?.length">
        <h4 class="section-title">下一步调查建议</h4>
        <div
          v-for="s in analysis.next_steps"
          :key="s.id"
          class="step-card"
          @click="highlightStep(s)"
        >
          <span class="step-tool">{{ s.tool }}</span>
          <p class="step-text">{{ s.text }}</p>
        </div>
      </section>

      <!-- 操作按钮 -->
      <div class="panel-actions">
        <button class="btn-secondary" @click="$emit('export')">导出分析 JSON</button>
        <button class="btn-primary" @click="$emit('apply-to-report')">应用到报告</button>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.ai-panel {
  width: 340px;
  flex-shrink: 0;
  background: #fff;
  border: 1px solid #dfe3ee;
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  max-height: 560px;
  overflow: hidden;
}

.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.7rem 0.9rem;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
}

.panel-header h3 {
  margin: 0;
  font-size: 0.95rem;
}

.panel-header-right {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.ai-m7-tag {
  padding: 0.05rem 0.4rem;
  background: rgba(255, 255, 255, 0.22);
  border-radius: 999px;
  font-size: 0.65rem;
  font-weight: 700;
}

.close-btn {
  background: transparent;
  border: none;
  color: #fff;
  font-size: 1.4rem;
  cursor: pointer;
  padding: 0;
  width: 26px;
  height: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
}

.close-btn:hover {
  background: rgba(255, 255, 255, 0.2);
}

.panel-body {
  padding: 0.85rem;
  overflow-y: auto;
  flex: 1;
}

.summary-box {
  background: #f0f9ff;
  border-left: 3px solid #0ea5e9;
  padding: 0.75rem;
  margin-bottom: 1rem;
  border-radius: 4px;
}

.summary-text {
  margin: 0 0 0.4rem;
  color: #0c4a6e;
  font-size: 0.8rem;
  line-height: 1.55;
  font-weight: 500;
}

.timestamp {
  font-size: 0.7rem;
  color: #64748b;
}

section {
  margin-bottom: 1rem;
}

.section-title {
  margin: 0 0 0.55rem;
  font-size: 0.85rem;
  color: #1e293b;
  font-weight: 700;
}

.pattern-card {
  background: #fef3c7;
  border: 1px solid #fbbf24;
  border-radius: 6px;
  padding: 0.6rem;
  margin-bottom: 0.55rem;
}

.pattern-card.pattern-high {
  background: #fee2e2;
  border-color: #f87171;
}

.pattern-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.35rem;
}

.pattern-name {
  font-weight: 700;
  font-size: 0.85rem;
  color: #78350f;
}

.pattern-high .pattern-name {
  color: #7f1d1d;
}

.confidence {
  font-size: 0.75rem;
  color: #92400e;
  background: #fed7aa;
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  font-weight: 700;
}

.pattern-desc {
  margin: 0;
  font-size: 0.78rem;
  color: #78350f;
  line-height: 1.45;
}

.pattern-high .pattern-desc {
  color: #7f1d1d;
}

.risk-node-card {
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  padding: 0.6rem;
  margin-bottom: 0.55rem;
  cursor: pointer;
  transition: all 0.2s;
}

.risk-node-card:hover {
  background: #f9fafb;
  border-color: #667eea;
  transform: translateX(-3px);
  box-shadow: 3px 0 8px rgba(102, 126, 234, 0.12);
}

.node-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.4rem;
  margin-bottom: 0.4rem;
  flex-wrap: wrap;
}

.node-id {
  font-family: 'Courier New', monospace;
  font-weight: 700;
  color: #1e293b;
  font-size: 0.8rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 150px;
}

.tier-tag {
  font-size: 0.66rem;
  padding: 0.05rem 0.35rem;
  background: #eef2f7;
  border-radius: 4px;
  color: #475569;
  font-weight: 600;
}

.risk-badge {
  padding: 0.12rem 0.5rem;
  border-radius: 999px;
  font-weight: 800;
  font-size: 0.75rem;
  margin-left: auto;
}

.risk-badge-high {
  background: #fee2e2;
  color: #991b1b;
}

.risk-badge-medium {
  background: #fef3c7;
  color: #92400e;
}

.risk-badge-low {
  background: #d1fae5;
  color: #065f46;
}

.risk-reasons {
  margin: 0.3rem 0 0.3rem 1.1rem;
  padding: 0;
  font-size: 0.76rem;
  color: #475569;
}

.risk-reasons li {
  margin-bottom: 0.2rem;
  line-height: 1.4;
}

.node-foot {
  font-size: 0.68rem;
  color: #64748b;
  margin-top: 0.4rem;
  padding-top: 0.4rem;
  border-top: 1px solid #f1f5f9;
  line-height: 1.4;
}

.group-card {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 0.6rem;
  margin-bottom: 0.55rem;
  cursor: pointer;
  transition: all 0.2s;
}

.group-card:hover {
  border-color: #94a3b8;
}

.group-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.35rem;
}

.group-label {
  font-weight: 700;
  color: #1e293b;
  font-size: 0.82rem;
}

.group-badge {
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  font-size: 0.68rem;
  color: #fff;
  font-weight: 700;
}

.group-desc {
  margin: 0;
  font-size: 0.76rem;
  color: #475569;
  line-height: 1.4;
}

.path-card {
  background: #fef2f2;
  border: 1px solid #fca5a5;
  border-radius: 6px;
  padding: 0.6rem;
  margin-bottom: 0.55rem;
  cursor: pointer;
  transition: all 0.2s;
}

.path-card:hover {
  background: #fee2e2;
  border-color: #ef4444;
  transform: translateX(-3px);
}

.path-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.3rem;
}

.path-label {
  font-weight: 700;
  color: #991b1b;
  font-size: 0.82rem;
}

.amount {
  font-family: 'Courier New', monospace;
  font-weight: 800;
  color: #dc2626;
  font-size: 0.78rem;
}

.path-desc {
  margin: 0;
  font-size: 0.76rem;
  color: #7f1d1d;
  line-height: 1.4;
}

.step-card {
  background: #f5f3ff;
  border: 1px solid #ddd6fe;
  border-radius: 6px;
  padding: 0.55rem 0.6rem;
  margin-bottom: 0.55rem;
  cursor: pointer;
  transition: all 0.2s;
}

.step-card:hover {
  border-color: #8b5cf6;
  background: #ede9fe;
}

.step-tool {
  display: inline-block;
  font-size: 0.66rem;
  font-weight: 800;
  padding: 0.05rem 0.4rem;
  background: #7c3aed;
  color: #fff;
  border-radius: 4px;
  margin-bottom: 0.3rem;
  font-family: monospace;
}

.step-text {
  margin: 0;
  font-size: 0.76rem;
  color: #4c1d95;
  line-height: 1.45;
}

.panel-actions {
  display: flex;
  gap: 0.5rem;
  margin-top: 1rem;
  padding-top: 0.75rem;
  border-top: 1px solid #e5e7eb;
}

.btn-secondary,
.btn-primary {
  flex: 1;
  padding: 0.5rem 0.6rem;
  border: none;
  border-radius: 6px;
  font-weight: 600;
  cursor: pointer;
  font-size: 0.8rem;
  transition: all 0.2s;
}

.btn-secondary {
  background: #f1f5f9;
  color: #475569;
  border: 1px solid #cbd5e1;
}

.btn-secondary:hover {
  background: #e2e8f0;
}

.btn-primary {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
}

.btn-primary:hover {
  box-shadow: 0 3px 8px rgba(102, 126, 234, 0.4);
}
</style>
