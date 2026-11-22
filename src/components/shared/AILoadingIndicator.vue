<script setup>
const props = defineProps({
  message: {
    type: String,
    default: 'AI分析中...'
  },
  size: {
    type: String,
    default: 'medium', // small, medium, large
    validator: (v) => ['small', 'medium', 'large'].includes(v)
  }
})
</script>

<template>
  <div class="ai-loading" :class="`ai-loading-${size}`">
    <div class="spinner-container">
      <div class="spinner"></div>
      <div class="ai-avatar">🤖</div>
    </div>
    <p class="loading-message">{{ message }}</p>
  </div>
</template>

<style scoped>
.ai-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 2rem;
}

.ai-loading-small {
  padding: 1rem;
}

.ai-loading-large {
  padding: 3rem;
}

.spinner-container {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}

.spinner {
  width: 48px;
  height: 48px;
  border: 4px solid #e5e7eb;
  border-top-color: #667eea;
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

.ai-loading-small .spinner {
  width: 32px;
  height: 32px;
  border-width: 3px;
}

.ai-loading-large .spinner {
  width: 64px;
  height: 64px;
  border-width: 5px;
}

.ai-avatar {
  position: absolute;
  font-size: 1.5rem;
  animation: pulse 2s ease-in-out infinite;
}

.ai-loading-small .ai-avatar {
  font-size: 1rem;
}

.ai-loading-large .ai-avatar {
  font-size: 2rem;
}

.loading-message {
  margin-top: 1rem;
  color: #6b7280;
  font-size: 0.95rem;
  text-align: center;
}

.ai-loading-small .loading-message {
  font-size: 0.85rem;
  margin-top: 0.5rem;
}

.ai-loading-large .loading-message {
  font-size: 1.1rem;
  margin-top: 1.5rem;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes pulse {
  0%, 100% {
    transform: scale(1);
    opacity: 1;
  }
  50% {
    transform: scale(1.1);
    opacity: 0.8;
  }
}
</style>
