/** WebSocket lifecycle for /ws/voice */

import { envelope, KIND_MIC, packFrame, unpackFrame } from './protocol.js'
import { startMicCapture } from './capture.js'
import { VoicePlayer } from './player.js'

const DEFAULT_WS_BASE = 'ws://127.0.0.1:7000'

function wsUrl() {
  const base = (import.meta.env.VITE_VOICE_WS_BASE || DEFAULT_WS_BASE).replace(/\/$/, '')
  return `${base}/ws/voice`
}

export class VoiceClient {
  /**
   * @param {{ onMessage: (msg: object) => void, onBinary: (frame: object) => void, onStatus: (s: string) => void }} hooks
   */
  constructor(hooks) {
    this._hooks = hooks
    this._ws = null
    this._sessionId = null
    this._langMode = 'yue'
    this._micSeq = 0
    this._stopMic = null
    this._recording = false
    this._playbackTurnNo = null
    this._player = new VoicePlayer((type, payload) => this._sendJson(type, payload))
  }

  get sessionId() {
    return this._sessionId
  }

  get player() {
    return this._player
  }

  get playbackTurnNo() {
    return this._playbackTurnNo
  }

  connect({ token, caseId, langMode = 'yue' }) {
    if (!token || !caseId) {
      this._hooks.onStatus('need_case')
      return
    }
    this._langMode = langMode
    this._hooks.onStatus('connecting')
  }

  openSocket({ token, caseId }) {
    if (this._ws) this.close()
    const ws = new WebSocket(wsUrl())
    ws.binaryType = 'arraybuffer'
    this._ws = ws

    ws.onopen = () => {
      this._hooks.onStatus('hello')
      this._sendJson('hello', {
        token,
        case_id: caseId,
        session_id: this._sessionId || undefined,
        lang_mode: this._langMode,
        client: {
          ua: navigator.userAgent,
          sample_rate: 16000,
        },
      })
    }

    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        try {
          const msg = JSON.parse(ev.data)
          this._dispatchJson(msg)
        } catch {
          /* ignore */
        }
        return
      }
      if (ev.data instanceof ArrayBuffer) {
        try {
          const frame = unpackFrame(ev.data)
          if (frame.kind === 2) {
            this._playbackTurnNo = frame.turnNo
            this._player.enqueueTts(frame)
          }
          this._hooks.onBinary(frame)
        } catch {
          /* bad frame */
        }
      }
    }

    ws.onclose = () => {
      this._hooks.onStatus('closed')
      this._ws = null
    }

    ws.onerror = () => {
      this._hooks.onStatus('error')
    }

    return ws
  }

  close() {
    this._stopMicCapture()
    this._player.stopAndClear()
    this._ws?.close()
    this._ws = null
    this._hooks.onStatus('closed')
  }

  setLangMode(langMode) {
    this._langMode = langMode
    this._sendJson('set_lang_mode', { lang_mode: langMode })
  }

  async startPtt() {
    if (!this._ws || this._ws.readyState !== WebSocket.OPEN) return
    if (this._playbackTurnNo != null) {
      this._player.stopAndClear()
      this._sendJson('barge_in', { turn_no: this._playbackTurnNo })
    }
    this._sendJson('audio_start', { format: 'pcm16', sample_rate: 16000 })
    this._micSeq = 0
    this._recording = true
    this._stopMic = await startMicCapture((frame) => {
      if (!this._recording || !this._ws || this._ws.readyState !== WebSocket.OPEN) return
      const bytes = new Uint8Array(frame.buffer, frame.byteOffset, frame.byteLength)
      const buf = packFrame(KIND_MIC, bytes, { turnNo: 0, seq: this._micSeq })
      this._micSeq += 1
      this._ws.send(buf)
    })
  }

  endPtt() {
    if (!this._ws || this._ws.readyState !== WebSocket.OPEN) return
    this._recording = false
    this._stopMicCapture()
    this._sendJson('audio_end', {})
  }

  cancelPtt() {
    this._recording = false
    this._stopMicCapture()
    this._sendJson('audio_cancel', {})
  }

  _stopMicCapture() {
    if (this._stopMic) {
      const stop = this._stopMic
      this._stopMic = null
      stop().catch(() => {})
    }
  }

  _sendJson(type, payload) {
    if (!this._ws || this._ws.readyState !== WebSocket.OPEN) return
    this._ws.send(JSON.stringify(envelope(type, payload)))
  }

  _dispatchJson(msg) {
    const type = msg.type
    if (type === 'hello_ack') {
      this._sessionId = msg.payload?.session_id || null
      this._hooks.onStatus('ready')
    }
    if (type === 'assistant_sentence') {
      const t = msg.turn_no
      if (t != null) {
        this._playbackTurnNo = t
        this._player.beginTurn(t)
      }
    }
    if (type === 'turn_cancelled') {
      const t = msg.payload?.turn_no
      if (t != null) this._player.onTurnCancelled(t)
    }
    if (type === 'state' && msg.payload?.phase === 'speaking') {
      const t = msg.turn_no
      if (t != null) this._player.beginTurn(t)
    }
    if (type === 'error' && msg.payload?.code === 'VOICE_DISABLED') {
      this._hooks.onStatus('disabled')
    }
    this._hooks.onMessage(msg)
  }
}