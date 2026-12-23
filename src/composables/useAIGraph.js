// 图谱 AI 知识图谱：构建状态 + 分层布局计算。
// 双视图约定：基础图谱（Go GetGraph）渲染保持原样；「AI 知识图谱」是独立视图，
// 不修改/覆盖基础数据。M12：VITE_AGENT_API_BASE 设置后来自 Agent /graph/generate
// 的 render_spec（规则风险分，0 LLM）；未设置时由 useAIMock 派生 Mock 视图。
import { reactive, ref } from 'vue'
import { generateAIKnowledgeGraph } from './useAIMock'
import { generateAgentGraph, isAgentLive } from '../agentApi.js'
import { session } from '../session.js'

// 分层顺序：主体 → 源头 → 中转 → 未分层 → 归集 → 出口（AI 元节点放底部带）
export const TIER_ORDER = ['owner', 'source', 'relay', 'isolated', 'hub', 'exit']

export const TIER_META = {
  owner: { label: '主体层', color: '#1a4d8f' },
  source: { label: '源头层', color: '#b45309' },
  relay: { label: '中转层', color: '#0f766e' },
  isolated: { label: '关联账户', color: '#64748b' },
  hub: { label: '归集层', color: '#6d28d9' },
  exit: { label: '出口层', color: '#dc2626' },
  meta: { label: 'AI 推断', color: '#7c3aed' },
  other: { label: '其他', color: '#555555' },
}

const RISK_COLORS = {
  high: '#ef4444',
  medium: '#f59e0b',
  low: '#10b981',
}

const PATTERN_LABELS = {
  layering: '分层洗钱',
  structuring: '化整为零',
  rapid_movement: '快速流转',
  smurfing: 'Smurfing',
  round_tripping: '资金回流',
  fan_in: '资金归集（入度≥2）',
  fan_out: '资金分散（出度≥2）',
  multi_hop: '多跳转账链路',
}

export function getRiskColor(level) {
  return RISK_COLORS[level] || '#6b7280'
}

export function getPatternLabel(patternType) {
  return PATTERN_LABELS[patternType] || patternType
}

export function getTierLabel(tier) {
  return TIER_META[tier]?.label || tier
}

/**
 * AI 知识图谱分层布局：真实节点按资金角色从左到右排列，AI 元节点放底部带。
 * 返回 { nodes, edges, tierHeaders, canvas }——节点带 p:{x,y} 布局坐标。
 */
export function computeAITieredLayout(aiGraph, W = 760, H = 470) {
  const nodes = aiGraph?.view?.nodes || []
  const edges = aiGraph?.view?.edges || []
  if (!nodes.length) return { nodes: [], edges: [], tierHeaders: [], canvas: { W, H } }

  const pos = new Map()
  const metaNodes = nodes.filter((n) => n.kind === 'meta')
  const dbNodes = nodes.filter((n) => n.kind !== 'meta')

  // TIER_ORDER 之外的零散 kind（event/device 等）排到最后一列，避免静默丢失
  const order = [...TIER_ORDER]
  if (dbNodes.some((n) => n.tier === 'other')) order.push('other')

  const presentTiers = order.filter((t) => dbNodes.some((n) => n.tier === t))
  const colCount = Math.max(presentTiers.length, 1)
  const padX = 100
  const gap = colCount > 1 ? (W - padX * 2) / (colCount - 1) : 0
  const topY = 86
  const bottomY = H - (metaNodes.length ? 150 : 60)

  const tierHeaders = presentTiers.map((t, ci) => ({
    tier: t,
    label: TIER_META[t].label,
    color: TIER_META[t].color,
    x: colCount > 1 ? padX + ci * gap : W / 2,
  }))

  presentTiers.forEach((t, ci) => {
    const colNodes = dbNodes.filter((n) => n.tier === t)
    const x = colCount > 1 ? padX + ci * gap : W / 2
    const span = Math.max(bottomY - topY, 0)
    const rowGap =
      colNodes.length > 1 ? Math.min(92, span / (colNodes.length - 1)) : 0
    colNodes.forEach((n, i) => {
      const y =
        colNodes.length > 1
          ? topY + span / 2 + (i - (colNodes.length - 1) / 2) * rowGap
          : topY + span / 2
      pos.set(n.id, { x, y })
    })
  })

  // AI 元节点：底部带，横向展开
  metaNodes.forEach((n, i) => {
    const x = W / 2 + (i - (metaNodes.length - 1) / 2) * 270
    pos.set(n.id, { x, y: H - 78 })
  })

  const metaIds = new Set(metaNodes.map((n) => n.id))
  const laidNodes = dbNodes
    .filter((n) => pos.has(n.id))
    .map((n) => ({ ...n, p: pos.get(n.id), fill: TIER_META[n.tier]?.color || '#555' }))
    .concat(
      metaNodes
        .filter((n) => pos.has(n.id))
        .map((n) => ({ ...n, p: pos.get(n.id), fill: TIER_META.meta.color })),
    )

  const laidEdges = edges
    .filter((e) => pos.has(e.from) && pos.has(e.to))
    .map((e) => {
      const a = pos.get(e.from)
      const b = pos.get(e.to)
      const dx = b.x - a.x
      const dy = b.y - a.y
      const len = Math.hypot(dx, dy) || 1
      // 元节点是矩形（约 200x46），终点靠近元节点的边多裁一段，避免线压到矩形
      const trimFrom = metaIds.has(e.from) ? 100 : 24
      const trimTo = metaIds.has(e.to) ? 100 : 24
      return {
        ...e,
        line: {
          x1: a.x + (dx / len) * trimFrom,
          y1: a.y + (dy / len) * trimFrom,
          x2: b.x - (dx / len) * trimTo,
          y2: b.y - (dy / len) * trimTo,
          mx: a.x + dx / 2,
          my: a.y + dy / 2,
        },
      }
    })

  return { nodes: laidNodes, edges: laidEdges, tierHeaders, canvas: { W, H } }
}

/**
 * 分组圈选：按成员布局位置计算椭圆包围圈（成员跨列时椭圆变大，但保持包住）。
 */
export function calculateGroupLayouts(layoutNodes, groups) {
  if (!groups?.length) return []
  const posMap = new Map(layoutNodes.map((n) => [n.id, n.p]))

  return groups
    .map((group) => {
      const nodePositions = group.node_ids.map((id) => posMap.get(id)).filter(Boolean)
      if (nodePositions.length < 2) return null

      const cx = nodePositions.reduce((s, p) => s + p.x, 0) / nodePositions.length
      const cy = nodePositions.reduce((s, p) => s + p.y, 0) / nodePositions.length
      const maxDist = Math.max(
        ...nodePositions.map((p) => Math.hypot(p.x - cx, p.y - cy)),
      )
      return {
        ...group,
        layout: { cx, cy, rx: maxDist + 46, ry: maxDist + 40 },
      }
    })
    .filter(Boolean)
}

export function useAIGraph() {
  // generateAIKnowledgeGraph 的完整结果（view + 分析数据）
  const aiGraph = ref(null)
  const loading = ref(false)
  const error = ref(null)
  // AI 视图子图层开关
  const subLayers = reactive({
    risk: true,
    groups: true,
    inferred: true,
    keyPaths: true,
  })

  async function analyzeGraph(graphData) {
    loading.value = true
    error.value = null
    try {
      aiGraph.value = await generateAIKnowledgeGraph(graphData)
    } catch (e) {
      error.value = e.message
      console.error('AI 知识图谱构建失败:', e)
    } finally {
      loading.value = false
    }
  }

  function resetAnalysis() {
    aiGraph.value = null
    error.value = null
  }

  function exportAnalysis() {
    if (!aiGraph.value) return
    const data = {
      ...aiGraph.value,
      exported_at: new Date().toISOString(),
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `ai-knowledge-graph-${Date.now()}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  return {
    aiGraph,
    loading,
    error,
    subLayers,
    analyzeGraph,
    resetAnalysis,
    exportAnalysis,
  }
}
