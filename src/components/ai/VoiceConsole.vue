<script setup>
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { session } from '../../session.js'
import { useVoiceSession } from '../../voice/useVoiceSession.js'

const LANGS = [
  { id: 'yue', label: '粵' },
  { id: 'zh', label: '普' },
  { id: 'en', label: 'EN' },
  { id: 'auto', label: 'Auto' },
]

const {
  state,
  canConnect,
  canTalk,
  connect,
  disconnect,
  setLangMode,
  pttDown,
  pttUp,
  focusEvidence,
} = useVoiceSession()

const holding = ref(false)
const voiceWsBase = import.meta.env.VITE_VOICE_WS_BASE || 'ws://127.0.0.1:7000'

const phaseLabel = computed(() => {
  const map = {
    idle: '待命',
    listening: '錄音中',
    transcribing: '識別中',
    thinking: '思考中',
    speaking: '播報中',
  }
  return map[state.phase] || state.phase
})

const statusLabel = computed(() => {
  if (!session.token) return '未登入'
  if (!session.caseId) return '請先打開案件'
  const map = {
    idle: '未連線',
    connecting: '連線中',
    hello: '握手',
    ready: '已連線',
    closed: '已斷線',
    error: '連線錯誤',
    disabled: '語音未開啟',
    need_case: '需要案件',
  }
  return map[state.status] || state.status
})

function onPttDown(ev) {
  ev.preventDefault()
  if (!canTalk.value && !canConnect.value) return
  holding.value = true
  pttDown().catch((e) => {
    state.lastError = e.message || String(e)
    holding.value = false
  })
}

function onPttUp() {
  if (!holding.value) return
  holding.value = false
  pttUp()
}

onMounted(() => {
  if (session.token && session.caseId) connect()
})

onBeforeUnmount(() => {
  disconnect()
})
</script>

<template>
  <div class="voice-console">
    <div v-if="state.lastError" class="err-banner">
      {{ state.lastError }}
    </div>

    <div class="voice-toolbar">
      <span class="phase-chip" :data-phase="state.phase">{{ phaseLabel }}</span>
      <span class="status-chip">{{ statusLabel }}</span>
      <button
        v-if="state.status === 'ready'"
        type="button"
        class="link-btn"
        @click="disconnect"
      >
        斷開
      </button>
      <button
        v-else-if="canConnect"
        type="button"
        class="link-btn"
        @click="connect"
      >
        連線
      </button>
    </div>

    <div class="lang-row">
      <span class="lang-label">語言</span>
      <button
        v-for="l in LANGS"
        :key="l.id"
        type="button"
        class="lang-btn"
        :class="{ active: state.langMode === l.id }"
        @click="setLangMode(l.id)"
      >
        {{ l.label }}
      </button>
    </div>

    <section class="block">
      <h4>轉寫</h4>
      <p class="transcript">{{ state.transcript || '—' }}</p>
    </section>

    <section class="block">
      <h4>回覆（分句）</h4>
      <ul v-if="state.sentences.length" class="sentence-list">
        <li v-for="s in state.sentences" :key="`${s.turnNo}-${s.index}`">
          <p>{{ s.text }}</p>
          <div v-if="s.citations?.length" class="cite-row">
            <button
              v-for="cid in s.citations"
              :key="cid"
              type="button"
              class="cite-chip"
              :title="cid"
              @click="focusEvidence(cid)"
            >
              {{ cid }}
            </button>
          </div>
        </li>
      </ul>
      <p v-else class="muted">尚無回覆</p>
    </section>

    <section v-if="state.sources.length" class="block">
      <h4>證據來源</h4>
      <ul class="source-list">
        <li v-for="item in state.sources" :key="item.evidence_id">
          <button type="button" class="cite-chip" @click="focusEvidence(item.evidence_id)">
            {{ item.evidence_id }}
          </button>
          <span class="src-title">{{ item.title }}</span>
        </li>
      </ul>
    </section>

    <p v-if="state.phase === 'speaking'" class="barge-hint">
      再按住麥克風可打斷播報
    </p>

    <button
      type="button"
      class="ptt-btn"
      :class="{ holding, disabled: !session.caseId || !session.token }"
      :disabled="!session.caseId || !session.token"
      @pointerdown="onPttDown"
      @pointerup="onPttUp"
      @pointerleave="onPttUp"
      @pointercancel="onPttUp"
    >
      {{ holding ? '鬆開結束' : '按住說話' }}
    </button>

    <p v-if="!session.caseId" class="hint warn">請先在左側選擇案件後再使用語音調查。</p>
    <p v-else-if="!session.token" class="hint warn">需要開發登入 JWT。</p>
    <p class="hint muted">
      語音走 Agent WebSocket（{{ voiceWsBase }}）· 案件資料仍經 Go :8000
    </p>
  </div>
</template>

<style scoped>
.voice-console {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  padding: 0.75rem;
  min-height: 0;
  overflow-y: auto;
}

.err-banner {
  background: #fef2f2;
  border: 1px solid #fecaca;
  color: #b91c1c;
  padding: 0.35rem 0.5rem;
  border-radius: 6px;
  font-size: 0.78rem;
}

.voice-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.phase-chip {
  font-size: 0.72rem;
  font-weight: 700;
  padding: 0.15rem 0.5rem;
  border-radius: 999px;
  background: #eef2ff;
  color: #4338ca;
}

.phase-chip[data-phase='listening'] {
  background: #fee2e2;
  color: #b91c1c;
}

.phase-chip[data-phase='speaking'] {
  background: #ecfdf5;
  color: #047857;
}

.status-chip {
  font-size: 0.72rem;
  color: #64748b;
}

.link-btn {
  margin-left: auto;
  border: none;
  background: none;
  color: #4f46e5;
  font-size: 0.75rem;
  cursor: pointer;
  text-decoration: underline;
}

.lang-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.lang-label {
  font-size: 0.75rem;
  color: #64748b;
}

.lang-btn {
  border: 1px solid #c7d2fe;
  background: #fff;
  border-radius: 6px;
  padding: 0.2rem 0.55rem;
  font-size: 0.78rem;
  cursor: pointer;
}

.lang-btn.active {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
  border-color: transparent;
}

.block h4 {
  margin: 0 0 0.25rem;
  font-size: 0.78rem;
  color: #64748b;
  font-weight: 700;
}

.transcript {
  margin: 0;
  font-size: 0.86rem;
  line-height: 1.5;
  white-space: pre-wrap;
}

.sentence-list {
  margin: 0;
  padding-left: 1rem;
  font-size: 0.84rem;
}

.sentence-list li {
  margin-bottom: 0.45rem;
}

.cite-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin-top: 0.25rem;
}

.cite-chip {
  font-family: ui-monospace, monospace;
  font-size: 0.68rem;
  border: 1px solid #a5b4fc;
  background: #eef2ff;
  color: #3730a3;
  border-radius: 4px;
  padding: 0.1rem 0.35rem;
  cursor: pointer;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

.source-list {
  list-style: none;
  margin: 0;
  padding: 0;
  font-size: 0.8rem;
}

.source-list li {
  display: flex;
  gap: 0.35rem;
  align-items: center;
  margin-bottom: 0.35rem;
}

.src-title {
  color: #475569;
}

.barge-hint {
  margin: 0;
  font-size: 0.72rem;
  color: #b45309;
}

.ptt-btn {
  margin-top: auto;
  width: 100%;
  padding: 0.85rem;
  border: none;
  border-radius: 10px;
  font-size: 1rem;
  font-weight: 700;
  cursor: pointer;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
  touch-action: none;
  user-select: none;
}

.ptt-btn.holding {
  background: #dc2626;
  box-shadow: 0 0 0 3px rgba(220, 38, 38, 0.35);
}

.ptt-btn.disabled,
.ptt-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.hint {
  margin: 0;
  font-size: 0.7rem;
}

.hint.warn {
  color: #b45309;
}

.muted {
  color: #94a3b8;
}
</style>