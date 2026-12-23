<script setup>
import { computed } from 'vue'
import { session, fmtTime } from './session.js'

// GetCase 现在总是返回证据数组（空时 protojson 省略该字段），缺省视为空列表。
// proto Evidence 除 id/kind/status 外还带 ref_id（radix 即 source_id）与
// summary（content JSONB 扁平化后的键值，如 type / risk_level / details），
// 这里全部展示，避免外部检索证据只剩一行 kind。
const evidence = computed(() => session.caseDoc?.evidence ?? session.caseDoc?.evidences ?? [])

function refOf(ev) {
  return ev.ref_id || ev.refId || ''
}

function summaryOf(ev) {
  return ev.summary ?? ev.Summary ?? {}
}

function createdByOf(ev) {
  return ev.created_by || ev.createdBy || ''
}

function createdAtOf(ev) {
  return fmtTime(ev.created_at ?? ev.createdAt)
}

function riskClass(level) {
  if (level === 'high') return 'risk-high'
  if (level === 'medium') return 'risk-medium'
  if (level === 'low') return 'risk-low'
  return ''
}
</script>

<template>
  <section>
    <h3>证据</h3>
    <table v-if="evidence.length">
      <thead>
        <tr>
          <th>id</th>
          <th>kind</th>
          <th>ref (source_id)</th>
          <th>type</th>
          <th>risk</th>
          <th>status</th>
          <th>详情</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="ev in evidence"
          :key="ev.evidence_id || ev.evidenceId || ev.id"
          :data-evidence-id="ev.evidence_id || ev.evidenceId || ev.id"
        >
          <td>{{ ev.evidence_id || ev.evidenceId }}</td>
          <td>
            <span
              class="kind-badge"
              :class="{ radix: String(ev.kind || '').includes('radix') }"
            >
              {{ ev.kind }}
            </span>
          </td>
          <td class="mono">{{ refOf(ev) || '—' }}</td>
          <td>{{ summaryOf(ev).type || '—' }}</td>
          <td>
            <span
              v-if="summaryOf(ev).risk_level"
              class="risk-badge"
              :class="riskClass(summaryOf(ev).risk_level)"
            >
              {{ summaryOf(ev).risk_level }}
            </span>
            <span v-else>—</span>
          </td>
          <td>{{ ev.status }}</td>
          <td>
            <details class="ev-details">
              <summary>摘要</summary>
              <dl>
                <template v-for="(v, k) in summaryOf(ev)" :key="k">
                  <dt>{{ k }}</dt>
                  <dd>{{ v }}</dd>
                </template>
                <dt>created_by</dt>
                <dd>{{ createdByOf(ev) || '—' }}</dd>
                <dt>created_at</dt>
                <dd>{{ createdAtOf(ev) || '—' }}</dd>
              </dl>
            </details>
          </td>
        </tr>
      </tbody>
    </table>
    <p v-else class="muted">无证据</p>
    <p class="muted small">
      radix_search 行为外部 Radix 检索证据，ref 即 source_id（如 ext-60798）。
      主动检索入口在「资金」tab 的 Radix 检索表单 + 底部动作条「Search」。
    </p>
  </section>
</template>

<style scoped>
.mono {
  font-family: monospace;
  font-size: 0.8rem;
}
.small {
  font-size: 0.78rem;
  margin-top: 0.6rem;
}
.kind-badge {
  display: inline-block;
  padding: 0.1rem 0.4rem;
  border-radius: 3px;
  background: #eef2f7;
  font-size: 0.78rem;
}
.kind-badge.radix {
  background: #ede9fe;
  color: #6d28d9;
  font-weight: 600;
}
.risk-badge {
  display: inline-block;
  padding: 0.1rem 0.45rem;
  border-radius: 3px;
  font-size: 0.75rem;
  font-weight: 700;
}
.risk-high {
  background: #fee2e2;
  color: #b91c1c;
}
.risk-medium {
  background: #fef3c7;
  color: #b45309;
}
.risk-low {
  background: #d1fae5;
  color: #047857;
}
.ev-details summary {
  cursor: pointer;
  color: #1a4d8f;
  font-size: 0.8rem;
  user-select: none;
}
.ev-details dl {
  margin: 0.4rem 0 0;
  padding: 0.4rem;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 4px;
  font-size: 0.75rem;
  max-width: 320px;
}
.ev-details dt {
  color: #64748b;
  font-weight: 600;
  margin-top: 0.25rem;
}
.ev-details dd {
  margin: 0 0 0.25rem 0.5rem;
  color: #334155;
  word-break: break-all;
}
</style>
