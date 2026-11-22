<script setup>
const props = defineProps({
  text: {
    type: String,
    default: 'AI生成内容，需人工复核'
  },
  variant: {
    type: String,
    default: 'default', // default, warning, info
    validator: (v) => ['default', 'warning', 'info'].includes(v)
  }
})
</script>

<template>
  <div class="ai-badge" :class="`ai-badge-${variant}`">
    <span class="ai-icon">🤖</span>
    <span class="ai-text">{{ text }}</span>
  </div>
</template>

<style scoped>
.ai-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.35rem 0.75rem;
  border-radius: 16px;
  font-size: 0.8rem;
  font-weight: 600;
  margin-bottom: 0.75rem;
}

.ai-badge-default {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
}

.ai-badge-warning {
  background: #fef3c7;
  color: #92400e;
  border: 1px solid #fbbf24;
}

.ai-badge-info {
  background: #dbeafe;
  color: #1e40af;
  border: 1px solid #60a5fa;
}

.ai-icon {
  font-size: 1rem;
  line-height: 1;
}

.ai-text {
  line-height: 1;
}
</style>
