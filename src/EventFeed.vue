<script setup>
import { session } from './session.js'
import { onUpdated, ref } from 'vue'

const feedRef = ref(null)

onUpdated(() => {
  if (feedRef.value) {
    feedRef.value.scrollTop = feedRef.value.scrollHeight
  }
})
</script>

<template>
  <aside ref="feedRef" class="col feed">
    <h2>Copilot / 事件流</h2>
    <p class="status">{{ session.sseStatus || '未连接' }}</p>
    <p v-if="session.chatText" class="bubble live">{{ session.chatText }}</p>
    <ul>
      <li v-for="(ev, i) in session.events" :key="i" class="event-line">
        <template v-if="ev._kind === 'system'">
          <span :class="['sys', ev.tone]">{{ ev.text }}</span>
        </template>
        <template v-else-if="ev._kind === 'assistant'">
          <div class="bubble assistant">{{ ev.text }}</div>
        </template>
        <template v-else-if="ev._kind === 'tool'">
          <span class="tool">🔧 {{ ev.tool }}</span>
          <span class="muted"> by {{ ev.actor }}</span>
        </template>
        <template v-else>
          <span class="seq">{{ ev.seq }}</span> ·
          <span class="type">{{ ev.type }}</span>
          <div v-if="ev.payload_json || ev.payloadJson" class="payload">{{ ev.payload_json || ev.payloadJson }}</div>
        </template>
      </li>
    </ul>
  </aside>
</template>

<style scoped>
.col {
  padding: 0.75rem;
  border-left: 1px solid #ddd;
  overflow: auto;
  min-width: 220px;
}
.feed {
  background: #f9f9f9;
}
.status {
  font-size: 0.85rem;
  color: #444;
}
.bubble {
  background: #eef;
  padding: 0.5rem;
  margin: 0.5rem 0;
  border-radius: 6px;
  white-space: pre-wrap;
  font-size: 0.9rem;
}
.bubble.live {
  animation: pulse 1.5s ease-in-out infinite;
}
.bubble.assistant {
  background: #e6f3ff;
  border-left: 3px solid #4a90e2;
}
@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.7; }
}
.event-line {
  font-size: 0.8rem;
  margin: 0.35rem 0;
  word-break: break-word;
}
.sys {
  font-weight: 500;
}
.sys.bad {
  color: #a00;
}
.sys.good {
  color: #060;
}
.tool {
  color: #f90;
  font-weight: 500;
}
.seq {
  color: #666;
  font-size: 0.75rem;
}
.type {
  color: #1a4d8f;
  font-weight: 500;
}
.payload {
  margin-top: 0.25rem;
  padding: 0.25rem;
  background: #fff;
  border-radius: 3px;
  font-family: monospace;
  font-size: 0.7rem;
  max-height: 80px;
  overflow: auto;
}
.muted {
  color: #999;
  font-size: 0.75rem;
}
</style>