/** M10 wire protocol — byte layout matches services/voice/protocol.py */

export const FRAME_VERSION = 1
export const KIND_MIC = 1
export const KIND_TTS = 2
export const FLAG_LAST = 0x1
export const HEADER_SIZE = 12

export function envelope(type, payload, turnNo = null) {
  return {
    type,
    id: crypto.randomUUID().replace(/-/g, ''),
    ts: Date.now(),
    turn_no: turnNo,
    payload: payload ?? {},
  }
}

/**
 * @param {number} kind
 * @param {ArrayBuffer|Uint8Array} payload
 * @param {{ turnNo: number, seq: number, flags?: number }} opts
 */
export function packFrame(kind, payload, { turnNo, seq, flags = 0 }) {
  const bytes = payload instanceof Uint8Array ? payload : new Uint8Array(payload)
  const header = new ArrayBuffer(HEADER_SIZE)
  const view = new DataView(header)
  view.setUint8(0, FRAME_VERSION)
  view.setUint8(1, kind)
  view.setUint16(2, flags, true)
  view.setUint32(4, turnNo >>> 0, true)
  view.setUint32(8, seq >>> 0, true)
  const out = new Uint8Array(HEADER_SIZE + bytes.length)
  out.set(new Uint8Array(header), 0)
  out.set(bytes, HEADER_SIZE)
  return out.buffer
}

/**
 * @param {ArrayBuffer} buffer
 */
export function unpackFrame(buffer) {
  if (buffer.byteLength < HEADER_SIZE) {
    throw new Error('BAD_EVENT')
  }
  const view = new DataView(buffer)
  const version = view.getUint8(0)
  const kind = view.getUint8(1)
  const flags = view.getUint16(2, true)
  const turnNo = view.getUint32(4, true)
  const seq = view.getUint32(8, true)
  if (version !== FRAME_VERSION) throw new Error('BAD_EVENT')
  if (kind !== KIND_MIC && kind !== KIND_TTS) throw new Error('BAD_EVENT')
  const pcm = buffer.slice(HEADER_SIZE)
  return { kind, flags, turnNo, seq, pcm }
}