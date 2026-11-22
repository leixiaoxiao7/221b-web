<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { session, formatMoney } from './session.js'
import {
  useAIGraph,
  computeAITieredLayout,
  calculateGroupLayouts,
  getRiskColor,
  getTierLabel,
} from './composables/useAIGraph.js'
import AIGraphAnalysisPanel from './components/ai/AIGraphAnalysisPanel.vue'
import AILoadingIndicator from './components/shared/AILoadingIndicator.vue'

// 基础图谱画布（保持原有布局与渲染不变）
const W = 560
const H = 380
const R = 150

// AI 知识图谱画布（分层布局，更宽）
const AI_W = 760
const AI_H = 470

const {
  aiGraph,
  loading: aiLoading,
  error: aiError,
  subLayers,
  analyzeGraph,
  resetAnalysis,
  exportAnalysis,
} = useAIGraph()

const viewMode = ref('base') // 'base' | 'ai'
const highlightedNodeId = ref(null)
const highlightedPathId = ref(null)
const applyNote = ref('')

const LAYERS = [
  { key: 'risk', label: '风险标注' },
  { key: 'groups', label: '分组圈选' },
  { key: 'inferred', label: '推断链路' },
  { key: 'keyPaths', label: '关键路径' },
]

const KIND_COLORS = {
  subject: '#1a4d8f',
  account: '#0f766e',
  event: '#8b5a00',
  device: '#555555',
}
const EDGE_COLORS = {
  transacted: '#b45309',
  owns: '#64748b',
}

// ---------------------------------------------------------------------------
// 基础图谱：确定性环形布局（原有逻辑，原样保留）
// ---------------------------------------------------------------------------
const layout = computed(() => {
  const nodes = session.graph?.nodes || []
  const edges = session.graph?.edges || []
  const pos = new Map()
  const cx = W / 2
  const cy = H / 2

  const subjects = nodes.filter((n) => n.kind === 'subject')
  const others = nodes.filter((n) => n.kind !== 'subject')

  subjects.forEach((n, i) => {
    const dy = subjects.length === 1 ? 0 : (i - (subjects.length - 1) / 2) * 100
    pos.set(n.id, { x: cx, y: cy + dy })
  })
  others.forEach((n, i) => {
    const angle = (2 * Math.PI * i) / others.length - Math.PI / 2
    pos.set(n.id, { x: cx + R * Math.cos(angle), y: cy + R * Math.sin(angle) })
  })

  const laid = nodes
    .filter((n) => pos.has(n.id))
    .map((n) => ({
      ...n,
      p: pos.get(n.id),
      fill: KIND_COLORS[n.kind] || '#555555',
    }))

  const laidEdges = edges
    .filter((e) => pos.has(e.from) && pos.has(e.to))
    .map((e) => {
      const a = pos.get(e.from)
      const b = pos.get(e.to)
      const dx = b.x - a.x
      const dy = b.y - a.y
      const len = Math.hypot(dx, dy) || 1
      const r = 20 // 节点半径 + 间距，箭头落在圆边上
      const amount = formatMoney(e.amount_minor ?? e.amountMinor, e.currency)
      return {
        ...e,
        amount,
        color: EDGE_COLORS[e.kind] || '#999999',
        line: {
          x1: a.x + (dx / len) * r,
          y1: a.y + (dy / len) * r,
          x2: b.x - (dx / len) * r,
          y2: b.y - (dy / len) * r,
          mx: a.x + dx / 2,
          my: a.y + dy / 2,
        },
      }
    })

  return { nodes: laid, edges: laidEdges }
})

function shortLabel(s) {
  const t = String(s || '')
  return t.length > 20 ? `${t.slice(0, 19)}…` : t
}

// ---------------------------------------------------------------------------
// AI 知识图谱：派生视图（不修改基础数据）
// ---------------------------------------------------------------------------
const aiLayout = computed(() =>
  aiGraph.value ? computeAITieredLayout(aiGraph.value, AI_W, AI_H) : null
)

const aiDbEdges = computed(() =>
  (aiLayout.value?.edges || []).filter((e) => e.origin === 'db')
)
const aiInferredEdges = computed(() =>
  (aiLayout.value?.edges || []).filter((e) => e.origin === 'ai')
)

const keyPathEdgeIds = computed(() => {
  if (!subLayers.keyPaths || !aiGraph.value) return new Set()
  return new Set(aiGraph.value.key_paths.flatMap((p) => p.edge_ids || []))
})

const highlightedPathEdgeIds = computed(() => {
  if (!highlightedPathId.value || !aiGraph.value) return new Set()
  const path = aiGraph.value.key_paths.find((p) => p.path_id === highlightedPathId.value)
  return new Set(path?.edge_ids || [])
})

const groupLayouts = computed(() => {
  if (!subLayers.groups || !aiLayout.value || !aiGraph.value) return []
  return calculateGroupLayouts(aiLayout.value.nodes, aiGraph.value.groups)
})

function isKeyPathEdge(e) {
  return keyPathEdgeIds.value.has(e.id)
}

// ---------------------------------------------------------------------------
// 视图切换与交互
// ---------------------------------------------------------------------------
function enterAIView() {
  viewMode.value = 'ai'
  // 首次进入自动分析；基础图谱不受影响
  if (!aiGraph.value && !aiLoading.value && session.graph) {
    handleAIAnalyze()
  }
}

async function handleAIAnalyze() {
  if (!session.graph) return
  await analyzeGraph(session.graph)
}

function handleHighlightNode(nodeId) {
  highlightedNodeId.value = nodeId
  setTimeout(() => {
    highlightedNodeId.value = null
  }, 3000)
}

function handleHighlightPath(pathId) {
  highlightedPathId.value = pathId
  setTimeout(() => {
    highlightedPathId.value = null
  }, 3000)
}

function handleApplyToReport() {
  if (!aiGraph.value) return
  session.aiGraphAnalysis = {
    summary: aiGraph.value.summary,
    patterns: aiGraph.value.patterns,
    key_paths: aiGraph.value.key_paths,
    timestamp: aiGraph.value.timestamp,
  }
  applyNote.value = '已引用到 AI 研判报告（摘要 tab → AI生成研判报告 可见）'
  setTimeout(() => {
    applyNote.value = ''
  }, 4000)
}

// 节点点击详情浮层
const canvasWrapEl = ref(null)
const popover = reactive({ show: false, x: 0, y: 0, node: null })

function selectAINode(n, evt) {
  const wrap = canvasWrapEl.value
  if (!wrap) return
  const rect = wrap.getBoundingClientRect()
  let x = evt.clientX - rect.left + 14
  let y = evt.clientY - rect.top + 14
  if (x + 250 > rect.width) x = Math.max(8, rect.width - 260)
  if (y + 230 > rect.height) y = Math.max(8, rect.height - 240)
  popover.show = true
  popover.x = x
  popover.y = y
  popover.node = n
}

function closePopover() {
  popover.show = false
  popover.node = null
}

// 切案件 / 图谱刷新：退出 AI 模式并清空分析
watch(
  () => session.graph,
  () => {
    resetAnalysis()
    viewMode.value = 'base'
    closePopover()
  },
)

watch(
  () => session.caseId,
  () => {
    resetAnalysis()
    viewMode.value = 'base'
    closePopover()
  },
)
</script>

<template>
  <section>
    <h3>
      图 · 子图
      <span v-if="session.graphTruncated" class="warn">结果被截断</span>
    </h3>
    <p class="muted small-src">数据源：Neo4j 优先，PG graph 表兜底</p>

    <!-- 工具栏：视图切换 + AI 控制 -->
    <div class="graph-toolbar">
      <div class="view-switch">
        <button
          type="button"
          :class="{ active: viewMode === 'base' }"
          @click="viewMode = 'base'"
        >
          基础图谱
        </button>
        <button
          type="button"
          :class="{ active: viewMode === 'ai' }"
          :disabled="!session.graph"
          title="AI 派生视图，不修改基础图谱"
          @click="enterAIView"
        >
          AI 知识图谱
        </button>
      </div>

      <template v-if="viewMode === 'ai'">
        <button
          type="button"
          class="ai-btn ai-btn-sm"
          :disabled="aiLoading || !session.graph"
          @click="handleAIAnalyze"
        >
          {{ aiGraph ? '重新分析' : '开始 AI 分析' }}
        </button>

        <label v-for="l in LAYERS" :key="l.key" class="layer-toggle">
          <input v-model="subLayers[l.key]" type="checkbox" />
          {{ l.label }}
        </label>

        <span v-if="aiGraph" class="ai-stats">
          {{ aiGraph.stats.entity_count }} 实体 ·
          {{ aiGraph.stats.inferred_entity_count }} AI推断 ·
          {{ aiGraph.stats.edge_count }} 边 ·
          {{ aiGraph.stats.high_risk_count }} 高风险
        </span>
        <span v-else class="ai-hint muted">AI 视图由基础图谱派生，不覆盖基础数据</span>
      </template>
    </div>

    <p v-if="applyNote" class="apply-note">{{ applyNote }}</p>

    <AILoadingIndicator
      v-if="aiLoading"
      message="AI 正在构建知识图谱（识别资金角色、推断关系）..."
      size="small"
    />
    <p v-else-if="aiError" class="err-bar">AI 分析失败：{{ aiError }}</p>

    <div class="graph-workspace">
      <div ref="canvasWrapEl" class="canvas-wrap" @click="closePopover">
        <!-- 基础图谱：Go GetGraph 原始节点/边，渲染保持原样 -->
        <svg
          v-if="viewMode === 'base' && layout.nodes.length"
          :viewBox="`0 0 ${W} ${H}`"
          class="graph-svg"
          role="img"
          aria-label="案件关系图"
        >
          <defs>
            <marker
              id="graph-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#b45309" />
            </marker>
          </defs>
          <g class="base-layer">
            <g v-for="e in layout.edges" :key="e.id">
              <line
                :x1="e.line.x1"
                :y1="e.line.y1"
                :x2="e.line.x2"
                :y2="e.line.y2"
                :stroke="e.color"
                stroke-width="1.5"
                marker-end="url(#graph-arrow)"
              />
              <text
                v-if="e.amount"
                :x="e.line.mx"
                :y="e.line.my - 4"
                text-anchor="middle"
                class="edge-label"
              >
                {{ e.amount }}
              </text>
            </g>

            <g v-for="n in layout.nodes" :key="n.id">
              <circle :cx="n.p.x" :cy="n.p.y" r="18" :fill="n.fill" />
              <text :x="n.p.x" :y="n.p.y + 34" text-anchor="middle" class="node-label">
                {{ shortLabel(n.label || n.id) }}
              </text>
              <text :x="n.p.x" :y="n.p.y + 46" text-anchor="middle" class="node-kind">
                {{ n.kind }}
              </text>
            </g>
          </g>
        </svg>

        <!-- AI 知识图谱：分层布局 + 推断实体 + 推断边 + 风险标注 -->
        <svg
          v-else-if="viewMode === 'ai' && aiLayout && aiLayout.nodes.length"
          :viewBox="`0 0 ${aiLayout.canvas.W} ${aiLayout.canvas.H}`"
          class="graph-svg ai-mode"
          role="img"
          aria-label="AI 知识图谱"
        >
          <defs>
            <marker
              id="ai-arrow-db"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#b45309" />
            </marker>
            <marker
              id="ai-arrow-owns"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8" />
            </marker>
            <marker
              id="ai-arrow-inferred"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#7c3aed" />
            </marker>
            <marker
              id="ai-arrow-path"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="8"
              markerHeight="8"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#ef4444" />
            </marker>
          </defs>

          <!-- 分层标题 -->
          <g>
            <text
              v-for="th in aiLayout.tierHeaders"
              :key="th.tier"
              :x="th.x"
              y="36"
              text-anchor="middle"
              class="tier-header"
              :fill="th.color"
            >
              {{ th.label }}
            </text>
          </g>

          <!-- 分组圈选（AI 集群） -->
          <g v-if="subLayers.groups">
            <g v-for="group in groupLayouts" :key="group.group_id">
              <ellipse
                :cx="group.layout.cx"
                :cy="group.layout.cy"
                :rx="group.layout.rx"
                :ry="group.layout.ry"
                :fill="group.color"
                fill-opacity="0.08"
                :stroke="group.color"
                stroke-width="1.8"
                stroke-dasharray="6,4"
                class="group-ellipse"
              />
              <text
                :x="group.layout.cx"
                :y="group.layout.cy - group.layout.ry - 8"
                text-anchor="middle"
                class="group-label"
                :fill="group.color"
              >
                {{ group.label }}
              </text>
            </g>
          </g>

          <!-- 真实边（DB） -->
          <g v-for="e in aiDbEdges" :key="e.id">
            <line
              :x1="e.line.x1"
              :y1="e.line.y1"
              :x2="e.line.x2"
              :y2="e.line.y2"
              :stroke="e.kind === 'owns' ? '#94a3b8' : '#b45309'"
              :stroke-width="e.kind === 'owns' ? 1.2 : 1.6"
              :marker-end="e.kind === 'owns' ? 'url(#ai-arrow-owns)' : 'url(#ai-arrow-db)'"
              :opacity="isKeyPathEdge(e) ? 0.35 : 0.85"
            />
            <text
              v-if="e.amount_minor != null"
              :x="e.line.mx"
              :y="e.line.my - 5"
              text-anchor="middle"
              class="edge-label"
            >
              {{ formatMoney(e.amount_minor, e.currency) }}
            </text>
          </g>

          <!-- 关键链路高亮（红色流动） -->
          <g v-if="subLayers.keyPaths">
            <line
              v-for="e in aiDbEdges.filter((x) => isKeyPathEdge(x))"
              :key="`kp-${e.id}`"
              :x1="e.line.x1"
              :y1="e.line.y1"
              :x2="e.line.x2"
              :y2="e.line.y2"
              stroke="#ef4444"
              :stroke-width="highlightedPathEdgeIds.has(e.id) ? 5 : 3"
              opacity="0.75"
              marker-end="url(#ai-arrow-path)"
              class="animated-path"
            />
          </g>

          <!-- 推断边（AI，虚线紫） -->
          <g v-if="subLayers.inferred">
            <g v-for="e in aiInferredEdges" :key="e.id">
              <line
                :x1="e.line.x1"
                :y1="e.line.y1"
                :x2="e.line.x2"
                :y2="e.line.y2"
                stroke="#7c3aed"
                stroke-width="1.8"
                stroke-dasharray="7,5"
                marker-end="url(#ai-arrow-inferred)"
                class="inferred-edge"
              />
              <text
                :x="e.line.mx"
                :y="e.line.my + 12"
                text-anchor="middle"
                class="inferred-label"
              >
                {{ e.label }} {{ (e.confidence * 100).toFixed(0) }}%
              </text>
            </g>
          </g>

          <!-- 节点 -->
          <g v-for="n in aiLayout.nodes" :key="n.id" class="ai-node">
            <!-- AI 元节点（推断实体，虚线矩形） -->
            <g v-if="n.kind === 'meta'">
              <rect
                :x="n.p.x - 100"
                :y="n.p.y - 23"
                width="200"
                height="46"
                rx="9"
                fill="#f5f3ff"
                fill-opacity="0.9"
                stroke="#7c3aed"
                stroke-width="1.6"
                stroke-dasharray="5,3"
                class="meta-node"
                @click.stop="selectAINode(n, $event)"
              />
              <text :x="n.p.x - 88" :y="n.p.y - 6" class="meta-tag">AI 推断</text>
              <text
                :x="n.p.x"
                :y="n.p.y + 10"
                text-anchor="middle"
                class="meta-label"
                @click.stop="selectAINode(n, $event)"
              >
                {{ shortLabel(n.label) }}
              </text>
            </g>

            <!-- 真实节点 -->
            <template v-else>
              <!-- 风险光晕 -->
              <circle
                v-if="subLayers.risk && n.risk_score != null"
                :cx="n.p.x"
                :cy="n.p.y"
                :r="highlightedNodeId === n.id ? 30 : 26"
                :fill="getRiskColor(n.risk_level)"
                fill-opacity="0.16"
                :class="{ pulsing: highlightedNodeId === n.id }"
              />
              <circle
                :cx="n.p.x"
                :cy="n.p.y"
                :r="18"
                :fill="n.fill"
                :stroke="highlightedNodeId === n.id ? '#1e293b' : 'none'"
                :stroke-width="highlightedNodeId === n.id ? 2.5 : 0"
                class="node-circle"
                @click.stop="selectAINode(n, $event)"
              />
              <!-- AI 标记（中高风险） -->
              <text
                v-if="subLayers.risk && n.risk_score != null && n.risk_score >= 70"
                :x="n.p.x + 12"
                :y="n.p.y - 12"
                class="ai-badge-icon"
              >
                AI
              </text>
              <text :x="n.p.x" :y="n.p.y + 34" text-anchor="middle" class="node-label">
                {{ shortLabel(n.label || n.id) }}
              </text>
              <text
                v-if="subLayers.risk && n.risk_score != null"
                :x="n.p.x"
                :y="n.p.y + 47"
                text-anchor="middle"
                class="risk-score-label"
                :fill="getRiskColor(n.risk_level)"
              >
                风险 {{ n.risk_score }}
              </text>
              <text
                v-else
                :x="n.p.x"
                :y="n.p.y + 47"
                text-anchor="middle"
                class="node-kind"
              >
                {{ n.kind }}
              </text>
            </template>
          </g>
        </svg>

        <p v-else-if="viewMode === 'ai' && !aiLoading" class="muted">
          AI 知识图谱暂无内容（需先选择有图谱的案件）
        </p>
        <p v-else-if="viewMode === 'base' && !layout.nodes.length" class="muted">无节点</p>

        <!-- AI 视图图例 -->
        <div
          v-if="viewMode === 'ai' && aiLayout && aiLayout.nodes.length"
          class="ai-legend"
        >
          <span class="lg"><i class="lg-dot" style="background: #b45309" /> 源头</span>
          <span class="lg"><i class="lg-dot" style="background: #0f766e" /> 中转</span>
          <span class="lg"><i class="lg-dot" style="background: #64748b" /> 关联</span>
          <span class="lg"><i class="lg-dot" style="background: #6d28d9" /> 归集</span>
          <span class="lg"><i class="lg-dot" style="background: #dc2626" /> 出口</span>
          <span class="lg"><i class="lg-line" /> 推断关系</span>
          <span class="lg"><i class="lg-line lg-key" /> 关键链路</span>
          <span class="lg"><i class="lg-rect" /> AI 推断实体</span>
        </div>

        <!-- 节点详情浮层 -->
        <div
          v-if="popover.show && popover.node"
          class="node-popover"
          :style="{ left: popover.x + 'px', top: popover.y + 'px' }"
          @click.stop
        >
          <div class="pop-head">
            <span class="pop-title">{{ popover.node.label || popover.node.id }}</span>
            <button class="pop-close" @click="closePopover">×</button>
          </div>
          <div v-if="popover.node.kind === 'meta'" class="pop-body">
            <span class="pop-tag ai">AI 推断实体 · 未观测</span>
            <p class="pop-desc">{{ popover.node.description }}</p>
            <p class="pop-hint muted">推断依据与下一步建议见右侧解读面板</p>
          </div>
          <div v-else class="pop-body">
            <div class="pop-tags">
              <span class="pop-tag">{{ getTierLabel(popover.node.tier) }}</span>
              <span class="pop-tag db">真实数据节点</span>
            </div>
            <p v-if="popover.node.risk_score != null" class="pop-score">
              风险分
              <strong :style="{ color: getRiskColor(popover.node.risk_level) }">
                {{ popover.node.risk_score }}
              </strong>
              （{{ popover.node.risk_level === 'high' ? '高' : popover.node.risk_level === 'medium' ? '中' : '低' }}）
              · AI置信度 {{ ((popover.node.ai_confidence || 0) * 100).toFixed(0) }}%
            </p>
            <ul class="pop-reasons">
              <li v-for="(r, i) in popover.node.risk_reasons || []" :key="i">{{ r }}</li>
            </ul>
            <p class="pop-action">{{ popover.node.suggested_action }}</p>
          </div>
        </div>
      </div>

      <!-- AI 解读面板（内嵌右侧，不再全屏覆盖） -->
      <AIGraphAnalysisPanel
        v-if="viewMode === 'ai' && aiGraph"
        class="graph-side"
        :analysis="aiGraph"
        @close="viewMode = 'base'"
        @highlight-node="handleHighlightNode"
        @highlight-path="handleHighlightPath"
        @export="exportAnalysis"
        @apply-to-report="handleApplyToReport"
      />
    </div>

    <details style="margin-top: 0.75rem">
      <summary class="muted">节点 / 边明细</summary>
      <table v-if="session.graph?.nodes?.length" style="margin-top: 0.5rem">
        <thead>
          <tr>
            <th>id</th>
            <th>kind</th>
            <th>label</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="n in session.graph.nodes" :key="n.id">
            <td>{{ n.id }}</td>
            <td>{{ n.kind }}</td>
            <td>{{ n.label }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="muted">无节点</p>

      <table v-if="session.graph?.edges?.length" style="margin-top: 0.5rem">
        <thead>
          <tr>
            <th>from</th>
            <th>to</th>
            <th>kind</th>
            <th>txn</th>
            <th>amount</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="e in session.graph.edges" :key="e.id">
            <td>{{ e.from }}</td>
            <td>{{ e.to }}</td>
            <td>{{ e.kind }}</td>
            <td>{{ e.txn_id || e.txnId }}</td>
            <td>{{ formatMoney(e.amount_minor ?? e.amountMinor, e.currency) }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="muted">无边</p>
    </details>
  </section>
</template>

<style scoped>
.graph-svg {
  width: 100%;
  max-width: 640px;
  background: #fbfbfd;
  border: 1px solid #ddd;
  border-radius: 6px;
}
.graph-svg.ai-mode {
  max-width: none;
}
.node-label {
  font-size: 11px;
  fill: #222;
}
.node-kind {
  font-size: 9px;
  fill: #888;
}
.edge-label {
  font-size: 10px;
  fill: #b45309;
}
.small-src {
  font-size: 0.8rem;
  margin: 0 0 0.5rem;
}

/* 工具栏 */
.graph-toolbar {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  margin-bottom: 0.75rem;
  flex-wrap: wrap;
}

.view-switch {
  display: inline-flex;
  border: 1.5px solid #667eea;
  border-radius: 6px;
  overflow: hidden;
}

.view-switch button {
  padding: 0.4rem 0.85rem;
  border: none;
  background: #fff;
  color: #667eea;
  font-weight: 600;
  font-size: 0.85rem;
  cursor: pointer;
  transition: all 0.2s;
}

.view-switch button + button {
  border-left: 1.5px solid #667eea;
}

.view-switch button.active {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
}

.view-switch button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.layer-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.8rem;
  color: #475569;
  cursor: pointer;
  user-select: none;
}

.ai-stats {
  font-size: 0.78rem;
  color: #4c1d95;
  font-weight: 600;
  padding: 0.4rem 0.7rem;
  background: #f5f3ff;
  border: 1px solid #ddd6fe;
  border-radius: 6px;
}

.ai-hint {
  font-size: 0.8rem;
}

.apply-note {
  margin: 0 0 0.6rem;
  font-size: 0.8rem;
  color: #059669;
  font-weight: 600;
}

.err-bar {
  color: #a00;
  font-size: 0.85rem;
  margin: 0 0 0.5rem;
}

/* 工作区：画布 + 内嵌解读面板 */
.graph-workspace {
  display: flex;
  gap: 0.75rem;
  align-items: stretch;
  margin-bottom: 0.5rem;
}

.canvas-wrap {
  position: relative;
  flex: 1;
  min-width: 0;
}

/* AI 视图元素 */
.tier-header {
  font-size: 12px;
  font-weight: 800;
}

.group-ellipse {
  animation: group-pulse 2s ease-in-out infinite;
}

@keyframes group-pulse {
  0%,
  100% {
    stroke-opacity: 0.7;
  }
  50% {
    stroke-opacity: 1;
  }
}

.group-label {
  font-size: 11px;
  font-weight: 700;
  text-shadow: 0 0 3px #fff, 0 0 6px #fff;
}

.ai-badge-icon {
  font-size: 9px;
  font-weight: 800;
  fill: #7c3aed;
  text-shadow: 0 0 2px #fff, 0 0 4px #fff;
}

.risk-score-label {
  font-size: 10px;
  font-weight: 800;
  text-shadow: 0 0 2px #fff;
}

.animated-path {
  stroke-dasharray: 10;
  animation: dash-flow 2s linear infinite;
}

@keyframes dash-flow {
  to {
    stroke-dashoffset: -20;
  }
}

.inferred-edge {
  opacity: 0.85;
}

.inferred-label {
  font-size: 9.5px;
  fill: #7c3aed;
  font-weight: 700;
  text-shadow: 0 0 2px #fff, 0 0 4px #fff;
}

.meta-node {
  cursor: pointer;
}

.meta-tag {
  font-size: 9px;
  font-weight: 800;
  fill: #7c3aed;
}

.meta-label {
  font-size: 11px;
  font-weight: 700;
  fill: #4c1d95;
}

.node-circle {
  cursor: pointer;
}

.pulsing {
  animation: halo-pulse 1.5s ease-in-out 3;
}

@keyframes halo-pulse {
  0%,
  100% {
    fill-opacity: 0.16;
  }
  50% {
    fill-opacity: 0.4;
  }
}

/* 图例 */
.ai-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 0.9rem;
  margin-top: 0.5rem;
  padding: 0.45rem 0.6rem;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  font-size: 0.72rem;
  color: #475569;
}

.lg {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.lg-dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.lg-line {
  display: inline-block;
  width: 18px;
  border-top: 2px dashed #7c3aed;
}

.lg-line.lg-key {
  border-top: 2.5px solid #ef4444;
}

.lg-rect {
  display: inline-block;
  width: 16px;
  height: 9px;
  border: 1.5px dashed #7c3aed;
  border-radius: 2px;
  background: #f5f3ff;
}

/* 节点详情浮层 */
.node-popover {
  position: absolute;
  z-index: 30;
  width: 246px;
  background: #fff;
  border: 1px solid #c7d2fe;
  border-radius: 8px;
  box-shadow: 0 8px 24px rgba(76, 29, 149, 0.18);
  animation: ai-fade-in 0.15s ease-out;
}

.pop-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.5rem 0.7rem;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  border-radius: 8px 8px 0 0;
  color: #fff;
}

.pop-title {
  font-weight: 700;
  font-size: 0.82rem;
  font-family: monospace;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pop-close {
  background: transparent;
  border: none;
  color: #fff;
  font-size: 1.1rem;
  cursor: pointer;
  line-height: 1;
}

.pop-body {
  padding: 0.6rem 0.7rem;
}

.pop-tags {
  display: flex;
  gap: 0.35rem;
  margin-bottom: 0.4rem;
}

.pop-tag {
  font-size: 0.66rem;
  font-weight: 700;
  padding: 0.08rem 0.4rem;
  border-radius: 4px;
  background: #e2e8f0;
  color: #475569;
}

.pop-tag.ai {
  background: #f5f3ff;
  color: #7c3aed;
}

.pop-tag.db {
  background: #ecfdf5;
  color: #047857;
}

.pop-score {
  margin: 0 0 0.4rem;
  font-size: 0.78rem;
  color: #475569;
}

.pop-score strong {
  font-size: 1rem;
}

.pop-reasons {
  margin: 0 0 0.45rem 0.95rem;
  padding: 0;
  font-size: 0.74rem;
  color: #475569;
}

.pop-reasons li {
  margin-bottom: 0.18rem;
  line-height: 1.4;
}

.pop-action {
  margin: 0;
  padding-top: 0.4rem;
  border-top: 1px dashed #e2e8f0;
  font-size: 0.72rem;
  color: #4c1d95;
  font-weight: 600;
  line-height: 1.4;
}

.pop-desc {
  margin: 0 0 0.4rem;
  font-size: 0.76rem;
  color: #475569;
  line-height: 1.5;
}

.pop-hint {
  margin: 0;
  font-size: 0.68rem;
}
</style>
