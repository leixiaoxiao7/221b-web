/**
 * Downsample mic input to 16 kHz mono PCM16, ~20 ms (320 samples) per message.
 */
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this._targetRate = 16000
    this._ratio = sampleRate / this._targetRate
    this._phase = 0
    this._chunk = []
    this._frameSamples = 320
  }

  process(inputs) {
    const channel = inputs[0]?.[0]
    if (!channel) return true

    for (let i = 0; i < channel.length; i += 1) {
      this._phase += 1
      if (this._phase < this._ratio) continue
      this._phase -= this._ratio
      const s = Math.max(-1, Math.min(1, channel[i]))
      const v = s < 0 ? s * 0x8000 : s * 0x7fff
      this._chunk.push(v)
      if (this._chunk.length >= this._frameSamples) {
        const frame = new Int16Array(this._chunk)
        this._chunk = []
        this.port.postMessage(frame, [frame.buffer])
      }
    }
    return true
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor)