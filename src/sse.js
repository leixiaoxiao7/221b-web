import { session } from './session.js'

const base = () => import.meta.env.VITE_API_BASE || 'http://127.0.0.1:8000'

let lastPersistentSeq = 0

export function resetSSEState() {
  lastPersistentSeq = 0
}

export async function connectWatchCase(caseId, token, onEvent, signal) {
  // Loop instead of recursing. The HTTP timeout closes a healthy stream,
  // and the next pass continues from lastPersistentSeq.
  for (;;) {
    if (signal?.aborted) {
      session.sseStatus = '未连接'
      return
    }
    const url = `${base()}/v1/cases/${encodeURIComponent(caseId)}/events?after_seq=${lastPersistentSeq}`
    try {
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/event-stream',
        },
        signal,
      })

      if (!res.ok) {
        session.sseStatus = '事件流待 Go 就绪'
        return
      }

      if (!(res.headers.get('content-type') || '').includes('text/event-stream')) {
        session.sseStatus = '事件流待 Go 就绪'
        return
      }

      session.sseStatus = '已连接事件流'
      const reader = res.body.getReader()
      const dec = new TextDecoder()
      let buf = ''

      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        const parts = buf.split('\n\n')
        buf = parts.pop() || ''

        for (const block of parts) {
          const data = parseSSEBlock(block)
          if (data) {
            if (data.seq && data.seq > 0) {
              lastPersistentSeq = data.seq
            }
            onEvent(data)
          }
        }
      }
    } catch (err) {
      if (signal?.aborted) {
        session.sseStatus = '未连接'
        return
      }
      // A failure before any persistent event is the old "Go not ready" path.
      if (lastPersistentSeq === 0) {
        session.sseStatus = '事件流待 Go 就绪'
        return
      }
    }

    if (signal?.aborted) {
      session.sseStatus = '未连接'
      return
    }
    session.sseStatus = '重连中…'
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
}

function parseSSEBlock(block) {
  const lines = block.split('\n')
  let dataLine = ''
  let eventId = null

  for (const line of lines) {
    if (line.startsWith('data:')) {
      dataLine += line.slice(5).trim()
    } else if (line.startsWith('id:')) {
      eventId = line.slice(3).trim()
    }
  }

  if (!dataLine) return null

  try {
    const parsed = JSON.parse(dataLine)
    // Use SSE id field as fallback if seq is missing
    if (eventId && !parsed.seq) {
      parsed.seq = parseInt(eventId, 10) || 0
    }
    return parsed
  } catch {
    return null
  }
}