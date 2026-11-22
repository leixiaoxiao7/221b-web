<script setup>
import { computed } from 'vue'
import {
  session,
  CASE_STATE_OPTIONS,
  caseStateBadgeClass,
  caseStateLabel,
  PAGE_SIZE,
} from './session.js'

const emit = defineEmits(['select', 'filter-change', 'page'])

const hasPrev = computed(() => (Number(session.casePage.token) || 0) > 0)
const hasNext = computed(
  () => Boolean(session.casePage.next) || session.cases.length === PAGE_SIZE,
)

function pick(c) {
  const id = c.case_id || c.caseId
  emit('select', id)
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
        :key="c.case_id || c.caseId"
        :class="{ active: (c.case_id || c.caseId) === session.caseId }"
      >
        <button type="button" @click="pick(c)">
          {{ c.case_id || c.caseId }}
          <span class="state-badge" :class="caseStateBadgeClass(c.state)">
            {{ caseStateLabel(c.state) }}
          </span>
        </button>
      </li>
    </ul>

    <div class="pager">
      <button type="button" :disabled="!hasPrev" @click="emit('page', -1)">上一页</button>
      <button type="button" :disabled="!hasNext" @click="emit('page', 1)">下一页</button>
    </div>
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
li button {
  width: 100%;
  text-align: left;
  border: 1px solid transparent;
  background: transparent;
  padding: 0.4rem;
}
li.active button {
  background: #e8f0fe;
  border-color: #1a4d8f;
}
.state-badge {
  display: inline-block;
  margin-left: 0.35rem;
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
