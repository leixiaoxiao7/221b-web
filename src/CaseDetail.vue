<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { session } from './session.js'
import TabSummary from './TabSummary.vue'
import TabEvidence from './TabEvidence.vue'
import TabGraph from './TabGraph.vue'
import TabTrace from './TabTrace.vue'
import TabTimeline from './TabTimeline.vue'

defineProps({
  traceForm: { type: Object, required: true },
  searchName: { type: Object, required: true },
})

const emit = defineEmits(['open-case-id'])

const manualId = ref('')
const activeTab = ref('summary')
// external_client 没有 Search/Trace 权限，隐藏「资金」tab 避免出现死表单。
const TABS = computed(() => {
  const roles = session.claims?.roles || []
  const showTrace = roles.some((r) => ['analyst', 'mlro', 'supervisor'].includes(r))
  const tabs = [
    { id: 'summary', label: '摘要' },
    { id: 'evidence', label: '证据' },
    { id: 'graph', label: '图' },
  ]
  if (showTrace) tabs.push({ id: 'trace', label: '资金' })
  tabs.push({ id: 'timeline', label: '时间线' })
  return tabs
})

// 切案件回到摘要 tab（切用户时整个组件回到未选中态）
watch(
  () => session.caseId,
  () => {
    activeTab.value = 'summary'
  },
)

watch(
  () => session.voiceFocusEvidenceId,
  (id) => {
    if (!id) return
    activeTab.value = 'evidence'
    nextTick(() => {
      const esc =
        typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id.replace(/"/g, '')
      const el = document.querySelector(`[data-evidence-id="${esc}"]`)
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      session.voiceFocusEvidenceId = ''
    })
  },
)

function submitManual() {
  const id = manualId.value.trim()
  if (id) emit('open-case-id', id)
}
</script>

<template>
  <main class="col detail">
    <div class="manual-open">
      <label>打开 case_id（跨租户演示）</label>
      <input v-model="manualId" placeholder="case-1" @keyup.enter="submitManual" />
      <button type="button" @click="submitManual">打开</button>
    </div>

    <template v-if="session.caseId && session.caseDoc">
      <nav class="tabs">
        <button
          v-for="t in TABS"
          :key="t.id"
          type="button"
          :class="{ active: activeTab === t.id }"
          @click="activeTab = t.id"
        >
          {{ t.label }}
        </button>
      </nav>

      <TabSummary v-show="activeTab === 'summary'" />
      <TabEvidence v-show="activeTab === 'evidence'" />
      <TabGraph v-show="activeTab === 'graph'" />
      <TabTrace
        v-show="activeTab === 'trace'"
        :form="traceForm"
        :name="searchName"
      />
      <TabTimeline v-show="activeTab === 'timeline'" />
    </template>

    <p v-else-if="session.error && !session.caseDoc" class="forbidden">
      {{ session.error }}
    </p>
    <p v-else class="muted">请从左侧选择案件，或输入 case_id</p>
  </main>
</template>

<style scoped>
.col {
  padding: 0.75rem;
  overflow: auto;
  flex: 1;
}
.manual-open {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  margin-bottom: 1rem;
  flex-wrap: wrap;
}
.manual-open input {
  width: 160px;
}
.tabs {
  display: flex;
  gap: 0.25rem;
  border-bottom: 1px solid #ddd;
  margin-bottom: 0.75rem;
}
.tabs button {
  border: 1px solid transparent;
  border-bottom: none;
  background: transparent;
  padding: 0.35rem 0.7rem;
  cursor: pointer;
  border-radius: 4px 4px 0 0;
}
.tabs button.active {
  background: #e8f0fe;
  border-color: #1a4d8f;
  font-weight: 600;
}
.forbidden {
  color: #a00;
}
</style>
