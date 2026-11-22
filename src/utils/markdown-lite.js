// 极简 Markdown 渲染（零依赖，仓库约定不引 marked 等外部库）。
// 支持：标题 h1-h4、加粗/斜体/行内代码、代码块、有序/无序列表、表格、引用、分隔线。
// 含「无证据引用」的引用块会带 no-evidence class，供外层黄底高亮（防幻觉提示）。

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function inline(s) {
  return escapeHtml(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
}

export function mdToHtml(md) {
  const lines = String(md || '').split(/\r?\n/)
  const out = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    if (/^```/.test(line)) {
      const buf = []
      i++
      while (i < lines.length && !/^```/.test(lines[i])) {
        buf.push(lines[i])
        i++
      }
      i++ // 跳过结尾 ```
      out.push(`<pre><code>${escapeHtml(buf.join('\n'))}</code></pre>`)
      continue
    }

    const heading = line.match(/^(#{1,4})\s+(.*)$/)
    if (heading) {
      const level = heading[1].length
      out.push(`<h${level + 1}>${inline(heading[2])}</h${level + 1}>`)
      i++
      continue
    }

    if (/^\s*---+\s*$/.test(line)) {
      out.push('<hr />')
      i++
      continue
    }

    if (/^\s*\|/.test(line)) {
      const rows = []
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        rows.push(lines[i])
        i++
      }
      const trs = rows
        .filter((r) => !/^\s*\|[\s:|-]+\|?\s*$/.test(r))
        .map((r) => {
          const cells = r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|')
          return `<tr>${cells.map((c) => `<td>${inline(c.trim())}</td>`).join('')}</tr>`
        })
      out.push(`<table><tbody>${trs.join('')}</tbody></table>`)
      continue
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(`<li>${inline(lines[i].replace(/^\s*[-*]\s+/, ''))}</li>`)
        i++
      }
      out.push(`<ul>${items.join('')}</ul>`)
      continue
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${inline(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>`)
        i++
      }
      out.push(`<ol>${items.join('')}</ol>`)
      continue
    }

    const quote = line.match(/^>\s?(.*)$/)
    if (quote) {
      const buf = []
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        buf.push(lines[i].replace(/^>\s?/, ''))
        i++
      }
      const text = buf.join(' ')
      const cls = text.includes('无证据引用') ? ' class="no-evidence"' : ''
      out.push(`<blockquote${cls}>${inline(text)}</blockquote>`)
      continue
    }

    if (!line.trim()) {
      i++
      continue
    }

    // 段落：连续非空行合并
    const buf = [line]
    i++
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4}\s|```|>|\s*[-*]\s|\s*\d+\.\s|\s*\||\s*---+\s*$)/.test(lines[i])
    ) {
      buf.push(lines[i])
      i++
    }
    out.push(`<p>${inline(buf.join(' '))}</p>`)
  }

  return out.join('\n')
}
