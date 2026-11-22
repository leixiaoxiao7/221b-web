<script setup>
import { session } from './session.js'

defineProps({
  form: { type: Object, required: true }, // App 持有的 traceForm 响应式对象
  name: { type: Object, required: true }, // App 持有的 searchName 响应式对象
})
</script>

<template>
  <section>
    <h3>
      资金路径
      <span v-if="session.pathsTruncated" class="warn">结果被截断</span>
    </h3>
    <div class="form trace">
      <label>from <input v-model="form.from_account" /></label>
      <label>to <input v-model="form.to_account" /></label>
      <label>since <input v-model="form.since" /></label>
      <label>until <input v-model="form.until" /></label>
      <label>max_hops <input v-model.number="form.max_hops" type="number" /></label>
    </div>
    <p class="muted small">表单填好后，用底部动作条「追踪资金」执行。</p>
    <table v-if="session.paths.length">
      <tbody>
        <tr v-for="(p, i) in session.paths" :key="i">
          <td>{{ (p.txn_ids || p.txnIds || []).join(' → ') }}</td>
        </tr>
      </tbody>
    </table>
    <p v-else class="muted">尚无路径结果</p>

    <h3 style="margin-top: 1rem">Radix 检索</h3>
    <label>
      姓名
      <input v-model="name.value" />
    </label>
    <p class="muted small">填好后用底部动作条「Search」执行。</p>
    <table v-if="session.hits.length">
      <thead>
        <tr>
          <th>hit</th>
          <th>title</th>
          <th>kind</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="h in session.hits" :key="h.hit_id || h.hitId">
          <td>{{ h.hit_id || h.hitId }}</td>
          <td>{{ h.title }}</td>
          <td>{{ h.kind }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
.trace {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 0.5rem;
  margin-bottom: 0.5rem;
}
.trace input {
  width: 100%;
}
.small {
  font-size: 0.8rem;
}
</style>
