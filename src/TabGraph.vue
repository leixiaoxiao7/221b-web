<script setup>
import { computed } from 'vue'
import { session, formatMoney } from './session.js'

const W = 560
const H = 380
const R = 150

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

// 确定性布局：subject 居中，其余节点绕圈。无第三方图库依赖。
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
</script>

<template>
  <section>
    <h3>
      图 · 子图
      <span v-if="session.graphTruncated" class="warn">结果被截断</span>
    </h3>
    <p class="muted small-src">数据源：Neo4j 优先，PG graph 表兜底</p>

    <svg
      v-if="layout.nodes.length"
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
        <text
          :x="n.p.x"
          :y="n.p.y + 34"
          text-anchor="middle"
          class="node-label"
        >
          {{ shortLabel(n.label || n.id) }}
        </text>
        <text
          :x="n.p.x"
          :y="n.p.y + 46"
          text-anchor="middle"
          class="node-kind"
        >
          {{ n.kind }}
        </text>
      </g>
    </svg>
    <p v-else class="muted">无节点</p>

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
</style>
