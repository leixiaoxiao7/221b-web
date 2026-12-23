<script setup>
import { ref, computed } from 'vue'
import {
  session,
  CASE_STATE_OPTIONS,
  caseStateBadgeClass,
  caseStateLabel,
  fmtTime,
  PAGE_SIZE,
} from './session.js'
import AIQuickPreview from './components/ai/AIQuickPreview.vue'
import { isAgentLive } from './agentApi.js'

const agentLive = isAgentLive()

const emit = defineEmits(['select', 'filter-change', 'page'])

const showPreview = ref(false)
const previewCaseId = ref(null)

const hasPrev = computed(() => (Number(session.casePage.token) || 0) > 0)
const hasNext = computed(
  () => Boolean(session.casePage.next) || session.cases.length === PAGE_SIZE,
)

function caseId(c) {
  return c.case_id || c.caseId
}

// 卡片第二行：案件 key + 更新时间（有则显示）
function caseSub(c) {
  const key = c.case_key || c.caseKey
  const time = fmtTime(c.updated_at ?? c.updatedAt)
  const parts = []
  if (key) parts.push(`key ${key}`)
  if (time) parts.push(time)
  return parts.join(' · ')
}

function pick(c) {
  emit('select', caseId(c))
}

function showAIPreview(id) {
  previewCaseId.value = id
  showPreview.value = true
}

function handleOpenFullCase(caseIdToOpen) {
  emit('select', caseIdToOpen)
}
</script>

<template>
  <aside class="col list">
    <h2>案件列表</h2>

    <select
      class="state-filter"
      :value="session.stateFilter"
      @change="session.stateFilter = $event.target.value; emit('filter-change')"
    >
      <option value="">全部状态</option>
      <option v-for="o in CASE_STATE_OPTIONS" :key="o.value" :value="o.value">
        {{ o.label }}
      </option>
    </select>

    <p v-if="!session.cases.length" class="muted">无案件或无权列表</p>
    <ul>
      <li
        v-for="c in session.cases"
        :key="caseId(c)"
        :class="{ active: caseId(c) === session.caseId }"
      >
        <div class="case-item">
          <button type="button" @click="pick(c)" class="case-button">
            <span class="case-row">
              <span class="case-id">{{ caseId(c) }}</span>
              <span class="state-badge" :class="caseStateBadgeClass(c.state)">
                {{ caseStateLabel(c.state) }}
              </span>
            </span>
            <span v-if="caseSub(c)" class="case-sub muted">{{ caseSub(c) }}</span>
          </button>
          <button
            type="button"
            class="ai-chip"
            :title="agentLive ? 'AI 快速预判（Agent 真实数据）' : 'AI 快速预判（Mock · 待 M7）'"
            @click.stop="showAIPreview(caseId(c))"
          >
            AI
          </button>
        </div>
      </li>
    </ul>

    <div class="pager">
      <button type="button" :disabled="!hasPrev" @click="emit('page', -1)">上一页</button>
      <button type="button" :disabled="!hasNext" @click="emit('page', 1)">下一页</button>
    </div>

    <!-- AI 快速预判抽屉（Mock） -->
    <AIQuickPreview
      :show="showPreview"
      :case-id="previewCaseId"
      @close="showPreview = false"
      @open-full-case="handleOpenFullCase"
    />
  </aside>
</template>

<style scoped>
.col {
  padding: 0.75rem;
  border-right: 1px solid #ddd;
  overflow: auto;
  display: flex;
  flex-direction: column;
}
.state-filter {
  margin-bottom: 0.5rem;
}
ul {
  list-style: none;
  margin: 0;
  padding: 0;
  flex: 1;
}
li {
  margin-bottom: 0.3rem;
}
.case-item {
  display: flex;
  align-items: stretch;
  gap: 0.3rem;
}
.case-button {
  flex: 1;
  min-width: 0;
  text-align: left;
  border: 1px solid transparent;
  background: transparent;
  padding: 0.4rem;
  cursor: pointer;
  transition: all 0.2s;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}
.case-button:hover {
  background: #f5f5f5;
}
li.active .case-button {
  background: #e8f0fe;
  border-color: #1a4d8f;
}
.case-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.3rem;
}
.case-id {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.case-sub {
  font-size: 0.72rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.state-badge {
  display: inline-block;
  flex-shrink: 0;
  padding: 0.05rem 0.3rem;
  border-radius: 3px;
  font-size: 0.7rem;
}
.state-badge.state-new {
  background: #d0e8ff;
  color: #1a5490;
}
.state-badge.state-investigating {
  background: #fff3cd;
  color: #856404;
}
.state-badge.state-waiting {
  background: #f8d7da;
  color: #721c24;
}
.state-badge.state-review {
  background: #ffe5b4;
  color: #8b5a00;
}
.state-badge.state-closed {
  background: #d4edda;
  color: #155724;
}
.pager {
  display: flex;
  gap: 0.5rem;
  justify-content: center;
  padding-top: 0.5rem;
  border-top: 1px solid #eee;
}
.pager button:disabled {
  opacity: 0.4;
  cursor: default;
}
.muted {
  color: #666;
  font-size: 0.9rem;
}
</style>
