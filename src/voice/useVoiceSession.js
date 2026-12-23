import { computed, onBeforeUnmount, reactive, watch } from 'vue'
import { session } from '../session.js'
import { VoiceClient } from './client.js'

export function useVoiceSession() {
  const state = reactive({
    status: 'idle',
    phase: 'idle',
    langMode: 'yue',
    transcript: '',
    sentences: [],
    sources: [],
    lastError: '',
    sessionId: null,
    currentTurnNo: null,
    providers: null,
    restored: false,
  })

  let client = null

  function ensureClient() {
    if (!client) {
      client = new VoiceClient({
        onStatus: (s) => {
          state.status = s
        },
        onMessage: (msg) => {
          handleServerMessage(msg)
        },
        onBinary: () => {},
      })
    }
    return client
  }

  function handleServerMessage(msg) {
    const { type, payload, turn_no: turnNo } = msg
    if (turnNo != null) state.currentTurnNo = turnNo

    switch (type) {
      case 'hello_ack':
        state.sessionId = payload.session_id
        state.providers = payload.providers
        state.restored = !!payload.restored
        break
      case 'state':
        state.phase = payload.phase || state.phase
        break
      case 'transcript_final':
        state.transcript = payload.text || ''
        state.sentences = []
        break
      case 'assistant_sentence':
        state.sentences.push({
          index: payload.index,
          text: payload.display_text || '',
          citations: payload.evidence_citations || [],
          turnNo,
        })
        break
      case 'sources':
        state.sources = payload.items || []
        break
      case 'turn_summary':
        state.currentTurnNo = payload.turn_no
        break
      case 'error':
        state.lastError = payload.code || payload.message || 'error'
        break
      case 'turn_cancelled':
        client?.player.setMinTurnNo((payload.turn_no || 0) + 1)
        break
      default:
        break
    }
  }

  const canConnect = computed(
    () => !!session.token && !!session.caseId && state.status !== 'disabled',
  )

  const canTalk = computed(() => {
    if (!canConnect.value || state.status === 'disabled') return false
    if (state.phase === 'transcribing') return false
    return state.status === 'ready' || state.status === 'connecting'
  })

  function connect() {
    if (!session.token) {
      state.lastError = '需要登录 JWT'
      return
    }
    if (!session.caseId) {
      state.lastError = '请先打开案件'
      return
    }
    state.lastError = ''
    const c = ensureClient()
    c.connect({ token: session.token, caseId: session.caseId, langMode: state.langMode })
    c.openSocket({ token: session.token, caseId: session.caseId })
  }

  function disconnect() {
    client?.close()
    client = null
    state.status = 'idle'
    state.phase = 'idle'
  }

  function setLangMode(mode) {
    state.langMode = mode
    client?.setLangMode(mode)
  }

  async function pttDown() {
    if (!canTalk.value) return
    if (state.status !== 'ready') {
      connect()
      await waitForReady()
    }
    await client?.startPtt()
  }

  function pttUp() {
    client?.endPtt()
  }

  function waitForReady(timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      if (state.status === 'ready') {
        resolve()
        return
      }
      const stop = watch(
        () => state.status,
        (s) => {
          if (s === 'ready') {
            stop()
            resolve()
          }
          if (s === 'disabled' || s === 'error' || s === 'closed') {
            stop()
            reject(new Error(s))
          }
        },
      )
      setTimeout(() => {
        stop()
        reject(new Error('timeout'))
      }, timeoutMs)
    })
  }

  function focusEvidence(evidenceId) {
    if (!evidenceId) return
    session.voiceFocusEvidenceId = evidenceId
  }

  watch(
    () => session.caseId,
    () => {
      disconnect()
      state.transcript = ''
      state.sentences = []
      state.sources = []
    },
  )

  onBeforeUnmount(() => {
    disconnect()
  })

  return {
    state,
    canConnect,
    canTalk,
    connect,
    disconnect,
    setLangMode,
    pttDown,
    pttUp,
    focusEvidence,
  }
}