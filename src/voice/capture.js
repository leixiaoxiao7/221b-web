/** getUserMedia + AudioWorklet → 16 kHz PCM16 frames */

/**
 * @param {(frame: Int16Array) => void} onFrame
 */
export async function startMicCapture(onFrame) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
  })

  const ctx = new AudioContext()
  await ctx.audioWorklet.addModule('/pcm-capture-worklet.js')
  const source = ctx.createMediaStreamSource(stream)
  const node = new AudioWorkletNode(ctx, 'pcm-capture-processor')
  node.port.onmessage = (ev) => {
    const frame = ev.data
    if (frame instanceof Int16Array) onFrame(frame)
  }
  source.connect(node)

  return async () => {
    node.port.onmessage = null
    source.disconnect()
    node.disconnect()
    stream.getTracks().forEach((t) => t.stop())
    await ctx.close()
  }
}