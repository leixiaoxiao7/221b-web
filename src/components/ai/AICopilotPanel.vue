<script setup>
import { computed, nextTick, ref } from 'vue'
import { session } from '../../session.js'
import EventFeed from '../../EventFeed.vue'
import VoiceConsole from './VoiceConsole.vue'
import { chatWithAI } from '../../composables/useAIMock.js'
import { chatWithAgent, isAgentLive } from '../../agentApi.js'

// AI Copilot 面板：「AI 对话」多轮对话 +「事件流」真实 SSE 事件（EventFeed 原样保留）。
// M12：VITE_AGENT_API_BASE 设置后「AI 对话」走真实 Agent /chat；未设置保持 Mock。
const agentLive = isAgentLive()
const activeTab = ref('chat')

const messages = ref([])
const userInput = ref('')
const thinking = ref(false)
const messagesEl = ref(null)

const QUICK_PROMPTS = [
  '这个案件的主要风险是什么？',
  '分析一下资金流向',
  '有哪些可疑的交易模式？',
  '需要补充哪些证据？',
  '案件的时间线是怎样的？',
]

const contextLabel = computed(() =>
  session.caseId ? `案件 ${session.caseId}` : '通用模式 · 未选案件'
)

// 真实 Agent 实时输出（Go SSE agent.text_delta）——M7 接入后同一路径直通对话面板
const liveAgentText = computed(() => session.chatText)

function scrollToBottom() {
  nextTick(() => {
    if (messagesEl.value) {
      messagesEl.value.scrollTop = messagesEl.value.scrollHeight
    }
  })
}

function usePrompt(p) {
  userInput.value = p
  sendMessage()
}

async function sendMessage() {
  const q = userInput.value.trim()
  if (!q || thinking.value) return

  if (agentLive && !session.caseId) {
    messages.value.push({
      id: Date.now(),
      role: 'assistant',
      content: '请先在左侧选择一个案件，再向 Agent 提问。',
      streaming: false,
    })
    userInput.value = ''
    scrollToBottom()
    return
  }

  messages.value.push({ id: Date.now(), role: 'user', content: q })
  userInput.value = ''
  thinking.value = true
  scrollToBottom()

  try {
    let reply
    let citations = []
    let toolsUsed = []
    if (agentLive) {
      const resp = await chatWithAgent(session.caseId, q)
      reply = resp.reply || ''
      citations = resp.evidence_citations || []
      toolsUsed = resp.tools_used || []
    } else {
      reply = await chatWithAI(session.caseId || '通用', q, messages.value)
    }
    messages.value.push({
      id: Date.now() + 1,
      role: 'assistant',
      content: '',
      streaming: true,
      citations,
      toolsUsed,
    })
    const idx = messages.value.length - 1
    scrollToBottom()

    // 模拟流式输出（每次推进 4 个字符；经响应式代理赋值确保视图逐段刷新）
    for (let i = 0; i < reply.length; i += 4) {
      messages.value[idx].content += reply.slice(i, i + 4)
      scrollToBottom()
      await new Promise((r) => setTimeout(r, 24))
    }
    messages.value[idx].streaming = false
  } catch (e) {
    messages.value.push({
      id: Date.now() + 2,
      role: 'assistant',
      content: `抱歉，出现错误：${e.message}`,
      streaming: false,
    })
  } finally {
    thinking.value = false
    scrollToBottom()
  }
}
</script>

<template>
  <aside class="copilot">
    <header class="cop-head">
      <div class="head-row">
        <span class="cop-title">AI Copilot</span>
        <span class="cop-status" :class="{ on: session.sseStatus }">
          <i class="dot" />
          {{ session.sseStatus || '未连接' }}
        </span>
      </div>
      <nav class="cop-tabs">
        <button
          type="button"
          :class="{ active: activeTab === 'chat' }"
          @click="activeTab = 'chat'"
        >
          AI 对话
        </button>
        <button
          type="button"
          :class="{ active: activeTab === 'events' }"
          @click="activeTab = 'events'"
        >
          事件流
        </button>
        <button
          type="button"
          :class="{ active: activeTab === 'voice' }"
          @click="activeTab = 'voice'"
        >
          語音
        </button>
      </nav>
      <p class="cop-context">{{ contextLabel }}</p>
    </header>

    <!-- AI 对话（live 走 Agent /chat；未配置 VITE_AGENT_API_BASE 时 Mock） -->
    <div v-show="activeTab === 'chat'" class="chat">
      <div ref="messagesEl" class="messages">
        <!-- 真实 Agent 实时输出（SSE） -->
        <div v-if="liveAgentText" class="bubble assistant live-agent">
          <div class="bubble-meta">Agent 实时输出 · SSE</div>
          <div class="bubble-text">{{ liveAgentText }}</div>
        </div>

        <template v-if="messages.length">
          <div
            v-for="m in messages"
            :key="m.id"
            class="bubble-row"
            :class="m.role"
          >
            <div class="bubble" :class="m.role">
              <div v-if="m.role === 'assistant'" class="bubble-meta">
                {{ agentLive ? 'AI生成 · Agent' : 'AI生成 · Mock' }}
              </div>
              <div class="bubble-text">
                <span>{{ m.content }}</span><span v-if="m.streaming" class="cursor">▊</span>
              </div>
              <div v-if="m.citations?.length" class="citations">
                <span v-for="c in m.citations" :key="c" class="citation-chip">{{ c }}</span>
              </div>
              <div v-if="m.toolsUsed?.length" class="tools-used">
                工具：{{ m.toolsUsed.join('、') }}
              </div>
            </div>
          </div>
        </template>

        <!-- 空态欢迎 + 快捷提问 -->
        <div v-else class="chat-empty">
          <p class="empty-title">AI 调查助手{{ agentLive ? '' : '（演示模式）' }}</p>
          <p class="empty-desc muted">
            <template v-if="agentLive">
              已连接 221b-ai-agent。选择案件后提问，回答基于真实案件数据；试试：
            </template>
            <template v-else>
              AI-Agent 后端（M7）尚未接入，当前为前端 Mock 演示。<br />
              打开案件后我会结合案件上下文回答；试试：
            </template>
          </p>
          <button
            v-for="p in QUICK_PROMPTS"
            :key="p"
            type="button"
            class="prompt-chip"
            @click="usePrompt(p)"
          >
            {{ p }}
          </button>
        </div>

        <div v-if="thinking" class="bubble-row assistant">
          <div class="bubble assistant">
            <div class="bubble-meta">AI 思考中...</div>
            <div class="typing">
              <span /><span /><span />
            </div>
          </div>
        </div>
      </div>

      <div class="chat-input">
        <textarea
          v-model="userInput"
          rows="2"
          placeholder="向 AI 助手提问..."
          :disabled="thinking"
          @keydown.enter.exact.prevent="sendMessage"
        />
        <button
          type="button"
          class="send-btn"
          :disabled="!userInput.trim() || thinking"
          @click="sendMessage"
        >
          {{ thinking ? '思考中' : '发送' }}
        </button>
      </div>
      <p class="m7-note">
        {{ agentLive ? 'AI 回复来自 221b-ai-agent /chat · 需人工复核' : 'AI 回复为 Mock 数据 · 需人工复核 · 待 M7 AI-Agent 接入' }}
      </p>
    </div>

    <!-- 事件流（真实 SSE，原样保留） -->
    <div v-show="activeTab === 'events'" class="events">
      <EventFeed />
    </div>

    <div v-show="activeTab === 'voice'" class="voice-tab-shell">
      <VoiceConsole />
    </div>
  </aside>
</template>

<style scoped>
.copilot {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: #fff;
}

.cop-head {
  border-bottom: 1px solid #e2e8f0;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
  padding: 0.6rem 0.75rem 0.5rem;
}

.head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.cop-title {
  font-weight: 800;
  font-size: 0.95rem;
  letter-spacing: 0.01em;
}

.cop-status {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.7rem;
  background: rgba(255, 255, 255, 0.14);
  border-radius: 999px;
  padding: 0.1rem 0.5rem;
  opacity: 0.95;
}

.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #cbd5e1;
}

.cop-status.on .dot {
  background: #4ade80;
}

.cop-tabs {
  display: flex;
  gap: 0.4rem;
  margin-top: 0.5rem;
}

.cop-tabs button {
  flex: 1;
  padding: 0.3rem 0.4rem;
  border: 1px solid rgba(255, 255, 255, 0.35);
  border-radius: 6px;
  background: transparent;
  color: #fff;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.cop-tabs button.active {
  background: rgba(255, 255, 255, 0.92);
  color: #4c1d95;
  border-color: transparent;
}

.cop-context {
  margin: 0.45rem 0 0;
  font-size: 0.72rem;
  opacity: 0.85;
  font-family: monospace;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 对话区 */
.chat {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.messages {
  flex: 1;
  overflow-y: auto;
  padding: 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.bubble-row {
  display: flex;
}

.bubble-row.assistant {
  justify-content: flex-start;
}

.bubble-row.user {
  justify-content: flex-end;
}

.bubble {
  max-width: 88%;
  padding: 0.5rem 0.7rem;
  border-radius: 10px;
  font-size: 0.84rem;
  line-height: 1.5;
}

.bubble.assistant {
  background: #f4f4fb;
  border: 1px solid #e3e3f5;
  border-top-left-radius: 2px;
  color: #334155;
}

.bubble.user {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
  border-top-right-radius: 2px;
  white-space: pre-wrap;
}

.bubble.live-agent {
  border-left: 3px solid #0ea5e9;
  background: #ecfeff;
}

.bubble-meta {
  font-size: 0.66rem;
  font-weight: 700;
  color: #818cf8;
  margin-bottom: 0.25rem;
}

.live-agent .bubble-meta {
  color: #0891b2;
}

.bubble-text {
  white-space: pre-wrap;
  word-break: break-word;
}

.citations {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin-top: 0.4rem;
}

.citation-chip {
  padding: 0.08rem 0.45rem;
  background: #eef2ff;
  border: 1px solid #c7d2fe;
  border-radius: 999px;
  font-size: 0.68rem;
  color: #4338ca;
  font-family: monospace;
}

.tools-used {
  margin-top: 0.3rem;
  font-size: 0.68rem;
  color: #94a3b8;
}

.cursor {
  display: inline-block;
  margin-left: 2px;
  color: #667eea;
  animation: blink 1s step-end infinite;
}

@keyframes blink {
  0%,
  50% {
    opacity: 1;
  }
  51%,
  100% {
    opacity: 0;
  }
}

/* 空态 */
.chat-empty {
  padding: 1rem 0.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.empty-title {
  margin: 0;
  font-weight: 700;
  color: #4c1d95;
  font-size: 0.95rem;
}

.empty-desc {
  margin: 0 0 0.4rem;
  font-size: 0.78rem;
  line-height: 1.6;
}

.prompt-chip {
  align-self: flex-start;
  margin: 0.15rem 0;
  padding: 0.25rem 0.7rem;
  background: #eef2ff;
  border: 1px solid #c7d2fe;
  border-radius: 999px;
  font-size: 0.78rem;
  color: #4338ca;
  cursor: pointer;
  text-align: left;
  transition: all 0.2s;
}

.prompt-chip:hover {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
  border-color: #764ba2;
}

/* 思考中 */
.typing {
  display: inline-flex;
  gap: 4px;
  padding: 0.2rem 0;
}

.typing span {
  width: 6px;
  height: 6px;
  background: #818cf8;
  border-radius: 50%;
  animation: typing-bounce 1.4s infinite;
}

.typing span:nth-child(2) {
  animation-delay: 0.2s;
}

.typing span:nth-child(3) {
  animation-delay: 0.4s;
}

@keyframes typing-bounce {
  0%,
  60%,
  100% {
    transform: translateY(0);
  }
  30% {
    transform: translateY(-5px);
  }
}

/* 输入区 */
.chat-input {
  display: flex;
  gap: 0.5rem;
  padding: 0.6rem 0.75rem 0.4rem;
  border-top: 1px solid #eef0f7;
}

.chat-input textarea {
  flex: 1;
  resize: none;
  border: 1px solid #d5d9ea;
  border-radius: 8px;
  padding: 0.45rem 0.55rem;
  font-family: inherit;
  font-size: 0.85rem;
  outline: none;
}

.chat-input textarea:focus {
  border-color: #667eea;
}

.send-btn {
  align-self: flex-end;
  padding: 0.45rem 0.85rem;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: #fff;
  border: none;
  border-radius: 8px;
  font-weight: 600;
  font-size: 0.82rem;
  cursor: pointer;
}

.send-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.m7-note {
  margin: 0;
  padding: 0 0.75rem 0.55rem;
  font-size: 0.68rem;
  color: #b45309;
}

/* 事件流 tab */
.events {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.voice-tab-shell {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
</style>
