/** Ordered TTS playback; drops stale turn_no; reports playback_done */

import { FLAG_LAST } from './protocol.js'

const SENTENCE_WAIT_MS = 3000
const SAMPLE_RATE = 16000

export class VoicePlayer {
  constructor(sendJson) {
    this._sendJson = sendJson
    this._ctx = null
    this._minTurnNo = 0
    this._playTurnNo = null
    this._queues = new Map()
    this._playing = false
    this._firstAudioMs = null
    this._turnStart = 0
    this._interrupted = false
  }

  setMinTurnNo(turnNo) {
    if (turnNo > this._minTurnNo) {
      this._minTurnNo = turnNo
      for (const key of [...this._queues.keys()]) {
        const t = Number(key.split(':')[0])
        if (t < turnNo) this._queues.delete(key)
      }
    }
  }

  stopAndClear() {
    this._interrupted = true
    this._queues.clear()
    this._playing = false
    this._playTurnNo = null
    if (this._ctx) {
      this._ctx.close().catch(() => {})
      this._ctx = null
    }
  }

  onTurnCancelled(turnNo) {
    this.setMinTurnNo(turnNo + 1)
    if (this._playTurnNo != null && this._playTurnNo <= turnNo) {
      this.stopAndClear()
    }
  }

  beginTurn(turnNo) {
    this._playTurnNo = turnNo
    this._turnStart = performance.now()
    this._firstAudioMs = null
    this._interrupted = false
  }

  /**
   * @param {{ turnNo: number, seq: number, flags: number, pcm: ArrayBuffer }} frame
   */
  enqueueTts(frame) {
    const { turnNo, seq, flags, pcm } = frame
    if (turnNo < this._minTurnNo) return
    if (this._playTurnNo != null && turnNo < this._playTurnNo) return
    const key = `${turnNo}:${seq}`
    this._queues.set(key, { pcm, flags, turnNo, seq })
    this._drain()
  }

  async _ensureCtx() {
    if (!this._ctx) this._ctx = new AudioContext({ sampleRate: SAMPLE_RATE })
    if (this._ctx.state === 'suspended') await this._ctx.resume()
    return this._ctx
  }

  _pcmToBuffer(ctx, pcm) {
    const view = new DataView(pcm)
    const samples = pcm.byteLength / 2
    const buf = ctx.createBuffer(1, samples, SAMPLE_RATE)
    const ch = buf.getChannelData(0)
    for (let i = 0; i < samples; i += 1) {
      ch[i] = view.getInt16(i * 2, true) / 0x8000
    }
    return buf
  }

  async _drain() {
    if (this._playing) return
    this._playing = true
    try {
      while (true) {
        const turnNo = this._playTurnNo
        if (turnNo == null) break
        const nextKey = [...this._queues.keys()]
          .filter((k) => k.startsWith(`${turnNo}:`))
          .sort((a, b) => Number(a.split(':')[1]) - Number(b.split(':')[1]))[0]
        if (!nextKey) break
        const item = this._queues.get(nextKey)
        if (!item) break
        this._queues.delete(nextKey)

        const started = performance.now()
        let played = false
        const playPromise = (async () => {
          const ctx = await this._ensureCtx()
          const buffer = this._pcmToBuffer(ctx, item.pcm)
          await new Promise((resolve, reject) => {
            const src = ctx.createBufferSource()
            src.buffer = buffer
            src.connect(ctx.destination)
            src.onended = () => resolve()
            src.onerror = () => reject(new Error('playback failed'))
            if (this._firstAudioMs == null) {
              this._firstAudioMs = Math.round(performance.now() - this._turnStart)
            }
            src.start()
            played = true
          })
        })()

        const timeout = new Promise((_, rej) => {
          setTimeout(() => rej(new Error('timeout')), SENTENCE_WAIT_MS)
        })

        try {
          await Promise.race([playPromise, timeout])
        } catch {
          if (!played) continue
        }

        const interrupted = this._interrupted
        this._sendJson('playback_done', {
          turn_no: item.turnNo,
          first_audio_ms: this._firstAudioMs,
          interrupted,
        })

        if (interrupted) break
        if (item.flags & FLAG_LAST) {
          // wait for next seq or end of turn handled by idle state
        }
        if (performance.now() - started < 1) continue
      }
    } finally {
      this._playing = false
    }
  }
}