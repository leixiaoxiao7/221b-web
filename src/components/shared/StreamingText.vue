<script setup>
import { ref, watch, onMounted } from 'vue'

const props = defineProps({
  text: {
    type: String,
    required: true
  },
  speed: {
    type: Number,
    default: 20 // ms per character
  }
})

const displayedText = ref('')
let currentIndex = 0
let intervalId = null

watch(() => props.text, () => {
  startStreaming()
})

function startStreaming() {
  displayedText.value = ''
  currentIndex = 0

  if (intervalId) {
    clearInterval(intervalId)
  }

  intervalId = setInterval(() => {
    if (currentIndex < props.text.length) {
      displayedText.value += props.text[currentIndex]
      currentIndex++
    } else {
      clearInterval(intervalId)
    }
  }, props.speed)
}

onMounted(() => {
  if (props.text) {
    startStreaming()
  }
})
</script>

<template>
  <span class="streaming-text">{{ displayedText }}<span class="cursor">▊</span></span>
</template>

<style scoped>
.streaming-text {
  display: inline;
}

.cursor {
  display: inline-block;
  margin-left: 2px;
  animation: blink 1s step-end infinite;
  color: #667eea;
}

@keyframes blink {
  0%, 50% {
    opacity: 1;
  }
  51%, 100% {
    opacity: 0;
  }
}
</style>
