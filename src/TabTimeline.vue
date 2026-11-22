<script setup>
import { computed } from 'vue'
import { session, fmtTime } from './session.js'

// 事件来自 WatchCase SSE 的历史回放与实时推送（audit_events）。
// 打开案件时 connectWatchCase 已把它们灌进 session.events，
// 这里只消费，不自己发请求。
const events = computed(() =>
  session.events
    .filter((ev) => ev && ev.seq != null && ev.type)
    .sort((a, b) => Number(a.seq) - Number(b.seq))
)

function actor(ev) {
  const sub = ev.actor_sub || ev.actorSub || ''
  const act = ev.actor_act || ev.actorAct || ''
  if (sub && act) return `${sub} · ${act}`
  return sub || act || '—'
}

// SSE 侧是 protojson camelCase，unary 侧是 snake_case，两种键都认。
function payload(ev) {
  const raw = ev.payload_json || ev.payloadJson
  if (!raw) return ''
  try {
    const obj = JSON.parse(raw)
    return Object.keys(obj).length ? JSON.stringify(obj) : ''
  } catch {
    return raw
  }
}

function at(ev) {
  return fmtTime(ev.at)
}
</script>

<template>
  <section>
    <h3>审计时间线</h3>
    <table v-if="events.length">
      <thead>
        <tr>
          <th>seq</th>
          <th>时间</th>
          <th>事件</th>
          <th>actor</th>
          <th>payload</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="ev in events" :key="`${ev.seq}-${ev.type}`">
          <td>{{ ev.seq }}</td>
          <td>{{ at(ev) || '—' }}</td>
          <td>{{ ev.type }}</td>
          <td>{{ actor(ev) }}</td>
          <td class="payload-cell">{{ payload(ev) }}</td>
        </tr>
      </tbody>
    </table>
    <p v-else-if="session.caseId" class="muted">该案件暂无审计事件</p>
    <p v-else class="muted">请先从左侧选择案件</p>
  </section>
</template>

<style scoped>
.payload-cell {
  font-family: monospace;
  font-size: 0.8rem;
  max-width: 260px;
  overflow-wrap: anywhere;
}
</style>
