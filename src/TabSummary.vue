<script setup>
import { ref } from 'vue'
import { session, caseStateBadgeClass, caseStateLabel, fmtTime } from './session.js'
import AIReportModal from './components/ai/AIReportModal.vue'
import AIRiskReassessment from './components/ai/AIRiskReassessment.vue'

const showReport = ref(false)
const showReassess = ref(false)

function createdAt() {
  return fmtTime(session.caseDoc?.created_at ?? session.caseDoc?.createdAt)
}
function updatedAt() {
  return fmtTime(session.caseDoc?.updated_at ?? session.caseDoc?.updatedAt)
}
</script>

<template>
  <section class="summary">
    <h2>卷宗 {{ session.caseId }}</h2>
    <p>
      <span class="state-badge" :class="caseStateBadgeClass(session.caseDoc.state)">
        {{ caseStateLabel(session.caseDoc.state) }}
      </span>
      · 版本 {{ session.caseDoc.version ?? 0 }} · key
      {{ session.caseDoc.case_key || session.caseDoc.caseKey || '—' }}
    </p>
    <p class="meta">
      立案 {{ createdAt() || '—' }} · 更新 {{ updatedAt() || '—' }}
    </p>
    <p
      v-if="session.caseDoc.submitted_by || session.caseDoc.submittedBy"
      class="meta"
    >
      提交人: {{ session.caseDoc.submitted_by || session.caseDoc.submittedBy }}
      <span v-if="session.caseDoc.recommendation">
        · 建议: {{ session.caseDoc.recommendation }}
      </span>
    </p>
    <p v-else class="muted small">提交人 / 建议：待 Go 补全</p>

    <!-- AI 操作行（live 走 Agent；未配置 VITE_AGENT_API_BASE 时 Mock） -->
    <div class="ai-actions">
      <button type="button" class="ai-btn" @click="showReport = true">
        📄 AI生成研判报告
      </button>
      <button type="button" class="ai-btn" @click="showReassess = true">
        ⚠️ AI重新评估案件风险
      </button>
      <span v-if="session.aiGraphAnalysis" class="ai-ref-hint">
        已引用图谱解读 · 报告含「图谱解读引用」段
      </span>
    </div>
    <AIReportModal :show="showReport" :case-id="session.caseId" @close="showReport = false" />
    <AIRiskReassessment :show="showReassess" :case-id="session.caseId" @close="showReassess = false" />

    <section>
      <h3>调查结论 (Finding)</h3>
      <div v-if="session.caseDoc.finding" class="finding-box">
        <p><strong>Typology:</strong> {{ session.caseDoc.finding.typology }}</p>
        <p>
          <strong>Run ID:</strong>
          {{ session.caseDoc.finding.run_id || session.caseDoc.finding.runId }}
        </p>

        <h4>Claims</h4>
        <ol v-if="session.caseDoc.finding.claims?.length">
          <li
            v-for="(claim, i) in session.caseDoc.finding.claims"
            :key="i"
            class="claim-item"
          >
            <p>{{ claim.text }}</p>
            <div v-if="claim.refs?.length" class="refs">
              <strong>引用:</strong>
              <span v-for="(ref, j) in claim.refs" :key="j" class="ref-tag">
                {{ ref.kind }}:{{ ref.id }}
              </span>
            </div>
          </li>
        </ol>
        <p v-else class="muted">无 claims</p>

        <h4
          v-if="
            session.caseDoc.finding.report_draft_md ||
            session.caseDoc.finding.reportDraftMd
          "
        >
          Report Draft
        </h4>
        <pre
          v-if="
            session.caseDoc.finding.report_draft_md ||
            session.caseDoc.finding.reportDraftMd
          "
          class="report-draft"
        >{{
          session.caseDoc.finding.report_draft_md || session.caseDoc.finding.reportDraftMd
        }}</pre>
      </div>
      <p v-else class="muted">待 Go 补全（当前 GetCase 不返回 finding）</p>
    </section>

    <section>
      <h3>告警</h3>
      <p class="muted">
        告警列表待 Go 暴露（ListAlerts 已冻结在 proto，尚未接线）
      </p>
    </section>

    <section>
      <h3>复核链</h3>
      <p class="muted">复核记录待 Go 暴露</p>
    </section>
  </section>
</template>

<style scoped>
.ai-actions {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  margin: 0.9rem 0 1rem;
  flex-wrap: wrap;
}
.ai-ref-hint {
  font-size: 0.72rem;
  color: #4c1d95;
  background: #f5f3ff;
  border: 1px solid #ddd6fe;
  border-radius: 6px;
  padding: 0.2rem 0.5rem;
}
.meta {
  font-size: 0.9rem;
  color: #666;
}
.small {
  font-size: 0.85rem;
}
.finding-box {
  background: #f0f8ff;
  border: 1px solid #b0d4ff;
  border-radius: 4px;
  padding: 1rem;
  margin-top: 0.5rem;
}
.finding-box h4 {
  margin-top: 1rem;
  margin-bottom: 0.5rem;
  color: #1a4d8f;
}
.claim-item {
  margin-bottom: 0.75rem;
  padding-bottom: 0.75rem;
  border-bottom: 1px solid #e0e0e0;
}
.claim-item:last-child {
  border-bottom: none;
}
.refs {
  margin-top: 0.25rem;
  font-size: 0.85rem;
  color: #555;
}
.ref-tag {
  display: inline-block;
  margin: 0 0.25rem;
  padding: 0.1rem 0.4rem;
  background: #e8e8e8;
  border-radius: 3px;
  font-family: monospace;
  font-size: 0.8rem;
}
.report-draft {
  background: #fff;
  border: 1px solid #ddd;
  border-radius: 4px;
  padding: 0.75rem;
  white-space: pre-wrap;
  font-family: monospace;
  font-size: 0.85rem;
  max-height: 300px;
  overflow: auto;
}
</style>
