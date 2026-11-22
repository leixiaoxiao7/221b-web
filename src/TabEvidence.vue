<script setup>
import { computed } from 'vue'
import { session } from './session.js'

// GetCase 现在总是返回证据数组（空时 protojson 省略该字段），缺省视为空列表。
const evidence = computed(() => session.caseDoc?.evidence ?? session.caseDoc?.evidences ?? [])
</script>

<template>
  <section>
    <h3>证据</h3>
    <table v-if="evidence.length">
      <thead>
        <tr>
          <th>id</th>
          <th>kind</th>
          <th>status</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="ev in evidence" :key="ev.evidence_id || ev.evidenceId">
          <td>{{ ev.evidence_id || ev.evidenceId }}</td>
          <td>{{ ev.kind }}</td>
          <td>{{ ev.status }}</td>
        </tr>
      </tbody>
    </table>
    <p v-else class="muted">无证据</p>
  </section>
</template>
