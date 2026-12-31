'use client'

import React from 'react'

interface MarkdownMessageProps {
  content: string
}

interface KeyValueItem {
  label: string
  value: string
}

type ParsedBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'summary_group'; title?: string; items: KeyValueItem[] }
  | {
      type: 'summary_sections'
      heading?: string
      sections: Array<{ title: string; items: KeyValueItem[] }>
    }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'hr' }
  | { type: 'paragraph'; text: string }

const KNOWN_CLINIC_HEADING_RE =
  /^(daily\s+clinic\s+summary|clinic\s+summary|summary|overview|patients?|appointments?|billing(?:\s*&\s*payments?)?|payments?|invoices?|inventory|laboratory|lab(?:\s+orders?)?|prescriptions?|treatments?|schedule|recommendations?|next\s+steps?|alerts?|reminders?)$/i

function cleanBulletText(raw: string): string {
  // Strip any accidental duplicated bullet prefixes such as "- • " or "• - "
  return raw.replace(/^(\s*[-*•]\s+)+/, '').trim()
}

function isBulletLine(line: string): boolean {
  return /^\s*[-*•]\s+\S/.test(line)
}

function isOrderedLine(line: string): boolean {
  return /^\s*\d+\.\s+\S/.test(line)
}

function parseHeadingLine(line: string): { level: 1 | 2 | 3; text: string } | null {
  const trimmed = line.trim()
  if (!trimmed) return null

  const mdMatch = trimmed.match(/^(#{1,4})\s+(.+)$/)
  if (mdMatch) {
    const hashes = mdMatch[1].length
    const level: 1 | 2 | 3 = hashes <= 1 ? 1 : hashes === 2 ? 2 : 3
    return { level, text: mdMatch[2].replace(/\*\*/g, '').replace(/:$/, '').trim() }
  }

  // Standalone bold heading e.g. **DAILY CLINIC SUMMARY** or **Appointments:**
  const boldMatch = trimmed.match(/^\*\*([^*]{2,70})\*\*:?$/)
  if (boldMatch) {
    const inner = boldMatch[1].trim()
    if (!inner.includes(': ')) {
      return { level: 2, text: inner }
    }
  }

  // Plain uppercase section header e.g. DAILY CLINIC SUMMARY, APPOINTMENTS, BILLING
  const withoutColon = trimmed.replace(/:$/, '').trim()
  if (
    withoutColon.length >= 3 &&
    withoutColon.length <= 60 &&
    !withoutColon.includes(': ') &&
    !isBulletLine(trimmed) &&
    !isOrderedLine(trimmed) &&
    /[A-Z]{2,}/.test(withoutColon) &&
    withoutColon === withoutColon.toUpperCase() &&
    /[A-Z]/.test(withoutColon) &&
    !/[.!?]$/.test(withoutColon)
  ) {
    return { level: 2, text: withoutColon }
  }

  // Known clinic section title ending with colon e.g. "Billing:"
  if (trimmed.endsWith(':') && KNOWN_CLINIC_HEADING_RE.test(withoutColon)) {
    return { level: 2, text: withoutColon }
  }

  return null
}

function parseKeyValueLine(line: string): KeyValueItem | null {
  const cleaned = cleanBulletText(line)
  if (!cleaned) return null

  // Match "Label: Value" or "**Label**: Value"
  const match = cleaned.match(/^\*{0,2}([^:*\n]{2,48}?)\*{0,2}\s*:\s*(.+)$/)
  if (!match) return null

  const label = match[1].replace(/\*\*/g, '').trim()
  const value = match[2].trim()

  // Ignore URLs or long prose sentences that happen to contain a colon
  if (!label || !value) return null
  if (/^https?$/i.test(label) || label.split(/\s+/).length > 6) return null

  return { label, value }
}

function isTableRow(line: string): boolean {
  const t = line.trim()
  return t.startsWith('|') && t.endsWith('|') && t.length > 2
}

function isTableSeparator(line: string): boolean {
  const t = line.trim()
  return /^\|[\s:-]+(\|[\s:-]+)+\|?$/.test(t)
}

function splitTableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim())
}

function formatInlineValue(text: string): React.ReactNode {
  // Highlight inline bold/code first via renderInline, otherwise preserve clean formatting
  return renderInline(text)
}

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = []
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)]+\))/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  let keyIdx = 0

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={keyIdx++} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>
      )
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={keyIdx++} className="italic">
          {token.slice(1, -1)}
        </em>
      )
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={keyIdx++}
          className="rounded-md border border-border/60 bg-muted/70 px-1.5 py-0.5 text-[12px] font-mono text-foreground"
        >
          {token.slice(1, -1)}
        </code>
      )
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/)
      if (linkMatch) {
        parts.push(
          <a
            key={keyIdx++}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-primary underline underline-offset-2 hover:opacity-80"
          >
            {linkMatch[1]}
          </a>
        )
      } else {
        parts.push(token)
      }
    }
    lastIndex = match.index + token.length
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex))
  }

  return parts
}

function getValueToneClass(label: string, value: string): string {
  const normalizedVal = value.replace(/\*\*/g, '').trim()
  const lowerLabel = label.toLowerCase()

  if (/^(₹|\$|€|£)?\s*0(\.0+)?$/.test(normalizedVal)) {
    return 'text-[#64748B] dark:text-[#94A3B8] font-semibold tabular-nums'
  }
  if (/(overdue|cancelled|canceled|no[- ]?shows?|low stock|critical|failed)/i.test(lowerLabel)) {
    const numMatch = normalizedVal.match(/\d+/)
    if (numMatch && Number(numMatch[0]) > 0) {
      return 'text-danger font-semibold tabular-nums'
    }
  }
  if (/(pending|waiting)/i.test(lowerLabel)) {
    const numMatch = normalizedVal.match(/\d+/)
    if (numMatch && Number(numMatch[0]) > 0) {
      return 'text-warning font-semibold tabular-nums'
    }
  }
  if (/(collected|revenue|paid|completed)/i.test(lowerLabel) || /^[₹$€£]/.test(normalizedVal)) {
    return 'text-[#0F766E] dark:text-[#14B8A6] font-semibold tabular-nums'
  }
  return 'text-[#172B2A] dark:text-[#F1F5F9] font-semibold tabular-nums'
}

function parseProseLines(prose: string): ParsedBlock[] {
  const rawLines = prose.split('\n')
  const blocks: ParsedBlock[] = []
  let i = 0

  while (i < rawLines.length) {
    const line = rawLines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' })
      i++
      continue
    }

    // Markdown table
    if (isTableRow(trimmed) && i + 1 < rawLines.length && isTableSeparator(rawLines[i + 1])) {
      const headers = splitTableCells(trimmed)
      i += 2
      const rows: string[][] = []
      while (i < rawLines.length && isTableRow(rawLines[i])) {
        rows.push(splitTableCells(rawLines[i]))
        i++
      }
      blocks.push({ type: 'table', headers, rows })
      continue
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (i < rawLines.length && rawLines[i].trim().startsWith('>')) {
        quoteLines.push(rawLines[i].trim().replace(/^>\s?/, ''))
        i++
      }
      blocks.push({ type: 'blockquote', lines: quoteLines })
      continue
    }

    // Heading (potentially starting a structured metric section)
    const heading = parseHeadingLine(trimmed)
    if (heading) {
      // Look ahead past blank lines for Key: Value bullet/line group
      let j = i + 1
      while (j < rawLines.length && !rawLines[j].trim()) j++

      const kvItems: KeyValueItem[] = []
      let k = j
      while (k < rawLines.length) {
        const candidate = rawLines[k].trim()
        if (!candidate) break
        if (parseHeadingLine(candidate)) break
        const kv = parseKeyValueLine(rawLines[k])
        if (!kv) break
        kvItems.push(kv)
        k++
      }

      if (
        kvItems.length >= 2 ||
        (kvItems.length === 1 && KNOWN_CLINIC_HEADING_RE.test(heading.text))
      ) {
        blocks.push({ type: 'summary_group', title: heading.text, items: kvItems })
        i = k
        continue
      }

      blocks.push({ type: 'heading', level: heading.level, text: heading.text })
      i++
      continue
    }

    // Unordered list
    if (isBulletLine(line)) {
      const listLines: string[] = []
      while (i < rawLines.length && isBulletLine(rawLines[i])) {
        listLines.push(rawLines[i])
        i++
      }
      const kvCandidates = listLines.map(parseKeyValueLine)
      if (kvCandidates.length >= 2 && kvCandidates.every((x): x is KeyValueItem => x !== null)) {
        blocks.push({ type: 'summary_group', items: kvCandidates })
      } else {
        blocks.push({ type: 'ul', items: listLines.map(cleanBulletText) })
      }
      continue
    }

    // Ordered list
    if (isOrderedLine(line)) {
      const items: string[] = []
      while (i < rawLines.length && isOrderedLine(rawLines[i])) {
        items.push(rawLines[i].trim().replace(/^\d+\.\s+/, ''))
        i++
      }
      blocks.push({ type: 'ol', items })
      continue
    }

    // Paragraph (stop before blank line, heading, list, table, blockquote)
    const paraLines: string[] = []
    while (i < rawLines.length) {
      const curr = rawLines[i]
      const currTrim = curr.trim()
      if (!currTrim) break
      if (
        paraLines.length > 0 &&
        (parseHeadingLine(currTrim) ||
          isBulletLine(curr) ||
          isOrderedLine(curr) ||
          currTrim.startsWith('>') ||
          isTableRow(currTrim))
      ) {
        break
      }
      paraLines.push(currTrim)
      i++
    }
    blocks.push({ type: 'paragraph', text: paraLines.join(' ') })
  }

  // Group consecutive summary cards under an optional banner heading like "DAILY CLINIC SUMMARY"
  const grouped: ParsedBlock[] = []
  let idx = 0
  while (idx < blocks.length) {
    const curr = blocks[idx]
    const next = blocks[idx + 1]

    if (
      curr.type === 'heading' &&
      next?.type === 'summary_group' &&
      next.title &&
      blocks[idx + 2]?.type === 'summary_group'
    ) {
      const sections: Array<{ title: string; items: KeyValueItem[] }> = []
      let sIdx = idx + 1
      while (sIdx < blocks.length && blocks[sIdx].type === 'summary_group') {
        const sg = blocks[sIdx] as Extract<ParsedBlock, { type: 'summary_group' }>
        if (!sg.title) break
        sections.push({ title: sg.title, items: sg.items })
        sIdx++
      }
      if (sections.length >= 2) {
        grouped.push({ type: 'summary_sections', heading: curr.text, sections })
        idx = sIdx
        continue
      }
    }

    if (
      curr.type === 'summary_group' &&
      curr.title &&
      next?.type === 'summary_group' &&
      next.title
    ) {
      const sections: Array<{ title: string; items: KeyValueItem[] }> = []
      let sIdx = idx
      while (sIdx < blocks.length && blocks[sIdx].type === 'summary_group') {
        const sg = blocks[sIdx] as Extract<ParsedBlock, { type: 'summary_group' }>
        if (!sg.title) break
        sections.push({ title: sg.title, items: sg.items })
        sIdx++
      }
      if (sections.length >= 2) {
        grouped.push({ type: 'summary_sections', sections })
        idx = sIdx
        continue
      }
    }

    grouped.push(curr)
    idx++
  }

  return grouped
}

function SummarySectionCard({ title, items }: { title?: string; items: KeyValueItem[] }) {
  return (
    <div className="rounded-xl border border-[#E2E8F0] dark:border-[#253449] bg-[#F8FAFC] dark:bg-[#0B1220]/70 px-3.5 py-2.5">
      {title && (
        <div className="mb-2 flex items-center gap-2 border-b border-[#E2E8F0] dark:border-[#253449] pb-1.5">
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#0F766E] dark:bg-[#14B8A6]"
            aria-hidden="true"
          />
          <h4 className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#0F766E] dark:text-[#14B8A6]">
            {title}
          </h4>
        </div>
      )}
      <dl className="flex flex-col gap-1.5">
        {items.map((item, idx) => (
          <div
            key={idx}
            className="flex items-baseline justify-between gap-3 text-[13px] leading-snug"
          >
            <dt className="text-[#64748B] dark:text-[#94A3B8] font-medium">{item.label}</dt>
            <dd className={getValueToneClass(item.label, item.value)}>
              {formatInlineValue(item.value.replace(/^\*\*|\*\*$/g, ''))}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function renderBlock(block: ParsedBlock, key: React.Key): React.ReactNode {
  switch (block.type) {
    case 'heading': {
      const sizeClass =
        block.level === 1
          ? 'text-[15px] font-semibold tracking-tight text-foreground pt-1'
          : block.level === 2
            ? 'text-[13px] font-semibold uppercase tracking-[0.06em] text-primary pt-1'
            : 'text-[13.5px] font-semibold text-foreground pt-0.5'
      return (
        <h3 key={key} className={sizeClass}>
          {block.text}
        </h3>
      )
    }

    case 'summary_group':
      return <SummarySectionCard key={key} title={block.title} items={block.items} />

    case 'summary_sections':
      return (
        <div key={key} className="flex flex-col gap-2.5">
          {block.heading && (
            <div className="flex items-center gap-2 pt-0.5">
              <span className="inline-block h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
              <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-foreground">
                {block.heading}
              </h3>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {block.sections.map((section, idx) => {
              const spanFull =
                idx === 0 && block.sections.length % 2 === 1 ? 'sm:col-span-2' : undefined
              return (
                <div key={idx} className={spanFull}>
                  <SummarySectionCard title={section.title} items={section.items} />
                </div>
              )
            })}
          </div>
        </div>
      )

    case 'ul':
      return (
        <ul key={key} className="flex flex-col gap-1.5 list-none pl-0">
          {block.items.map((item, idx) => {
            const kv = parseKeyValueLine(item)
            if (kv) {
              return (
                <li key={idx} className="flex items-start gap-2.5 text-[13.5px] leading-[1.55]">
                  <span
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/70"
                    aria-hidden="true"
                  />
                  <span className="flex-1">
                    <span className="font-medium text-foreground">{kv.label}:</span>{' '}
                    <span className={getValueToneClass(kv.label, kv.value)}>
                      {formatInlineValue(kv.value.replace(/^\*\*|\*\*$/g, ''))}
                    </span>
                  </span>
                </li>
              )
            }
            return (
              <li key={idx} className="flex items-start gap-2.5 text-[13.5px] leading-[1.55]">
                <span
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/70"
                  aria-hidden="true"
                />
                <span className="flex-1">{renderInline(item)}</span>
              </li>
            )
          })}
        </ul>
      )

    case 'ol':
      return (
        <ol key={key} className="flex flex-col gap-1.5 list-none pl-0">
          {block.items.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2.5 text-[13.5px] leading-[1.55]">
              <span className="mt-0.5 min-w-[1.25rem] text-xs font-semibold tabular-nums text-primary">
                {idx + 1}.
              </span>
              <span className="flex-1">{renderInline(item)}</span>
            </li>
          ))}
        </ol>
      )

    case 'table':
      return (
        <div key={key} className="overflow-x-auto rounded-xl border border-border/80">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                {block.headers.map((h, idx) => (
                  <th
                    key={idx}
                    className="px-3 py-2 font-semibold text-foreground whitespace-nowrap"
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rIdx) => (
                <tr key={rIdx} className="border-b border-border/50 last:border-b-0">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 text-muted-foreground tabular-nums">
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )

    case 'blockquote':
      return (
        <blockquote
          key={key}
          className="border-l-2 border-primary/50 pl-3 text-[13px] italic leading-relaxed text-muted-foreground"
        >
          {block.lines.map((l, idx) => (
            <p key={idx}>{renderInline(l)}</p>
          ))}
        </blockquote>
      )

    case 'hr':
      return <hr key={key} className="my-1 border-border/70" />

    case 'paragraph':
      return (
        <p key={key} className="text-[13.5px] leading-[1.6] text-foreground">
          {renderInline(block.text)}
        </p>
      )
  }
}

export function MarkdownMessage({ content }: MarkdownMessageProps) {
  const segments = content.split(/(```[\s\S]*?```)/g)

  return (
    <div className="flex flex-col gap-2.5 text-[13.5px] leading-[1.6] text-foreground break-words">
      {segments.map((seg, i) => {
        if (seg.startsWith('```') && seg.endsWith('```')) {
          const inner = seg.slice(3, -3)
          const newlineIdx = inner.indexOf('\n')
          const lang = newlineIdx > -1 ? inner.slice(0, newlineIdx).trim() : ''
          const code = newlineIdx > -1 ? inner.slice(newlineIdx + 1) : inner
          return (
            <div
              key={i}
              className="overflow-hidden rounded-xl border border-border/80 bg-muted/50 dark:bg-muted/30"
            >
              {lang && (
                <div className="border-b border-border/60 bg-muted/60 px-3 py-1 text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                  {lang}
                </div>
              )}
              <pre className="overflow-x-auto p-3 text-xs font-mono leading-relaxed text-foreground">
                <code>{code}</code>
              </pre>
            </div>
          )
        }

        const blocks = parseProseLines(seg)
        return (
          <React.Fragment key={i}>
            {blocks.map((block, bIdx) => renderBlock(block, `${i}-${bIdx}`))}
          </React.Fragment>
        )
      })}
    </div>
  )
}
