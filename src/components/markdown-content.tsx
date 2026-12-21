import React from "react";
import "./markdown-content.css";

type LinkPolicy = "active" | "text";

type InlineToken =
  | { type: "text"; value: string }
  | { type: "bold"; value: string }
  | { type: "code"; value: string }
  | { type: "link"; text: string; url: string };

function tokenizeInlines(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const regex = /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: "text", value: text.slice(lastIndex, match.index) });
    }
    if (match[2] !== undefined && match[3] !== undefined) {
      tokens.push({ type: "link", text: match[2], url: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ type: "bold", value: match[4] });
    } else if (match[5] !== undefined) {
      tokens.push({ type: "code", value: match[5] });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: "text", value: text.slice(lastIndex) });
  }

  return tokens;
}

export function renderInlines(text: string, links: LinkPolicy = "active"): React.ReactNode {
  const tokens = tokenizeInlines(text);
  if (tokens.length === 0) return null;
  if (tokens.length === 1 && tokens[0].type === "text") return tokens[0].value;

  return tokens.map((token, index) => {
    switch (token.type) {
      case "text":
        return <span key={index}>{token.value}</span>;
      case "bold":
        return <strong key={index}>{renderInlines(token.value, links)}</strong>;
      case "code":
        return <code key={index} className="inline-code">{token.value}</code>;
      case "link":
        if (links === "text") return <span key={index}>{token.text}（{token.url}）</span>;
        return (
          <a
            key={index}
            className="inline-link"
            href={token.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {renderInlines(token.text)}
            <span aria-hidden="true" className="ext-icon">↗</span>
          </a>
        );
    }
  });
}

function splitTableRow(line: string) {
  return line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "")
    .split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, "|"));
}

function tableHeader(lines: string[], index: number) {
  const delimiter = lines[index + 1];
  if (!delimiter || !/^[|:\s-]+$/.test(delimiter) || startsBlock(lines[index])) return;
  if (!/(?<!\\)\|/.test(lines[index]) && !delimiter.includes("|")) return;
  const headers = splitTableRow(lines[index]);
  const cells = splitTableRow(delimiter);
  if (cells.length !== headers.length || !cells.every(cell => /^:?-+:?$/.test(cell))) return;
  const alignments = cells.map(cell => cell.endsWith(":") ? (cell.startsWith(":") ? "center" : "right") : "left");
  return { headers, alignments };
}

function startsBlock(line: string): boolean {
  return !line.trim() || /^\s*(?:#{1,6}(?:\s|$)|[-*+]\s+|\d+[.)]\s+|>|`{3,}|~{3,})/.test(line);
}

function renderBlocks(lines: string[], inline: (text: string) => React.ReactNode): React.ReactNode[] {
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    const header = tableHeader(lines, i);
    if (header) {
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && !startsBlock(lines[i])) rows.push(splitTableRow(lines[i++]));
      elements.push(
        <div className="table-wrapper" key={`table-${elements.length}`}>
          <table className="markdown-table">
            <thead>
              <tr>
                {header.headers.map((h, colIdx) => (
                  <th key={colIdx} style={{ textAlign: header.alignments[colIdx] }}>
                    {inline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIdx) => (
                <tr key={rowIdx}>
                  {header.headers.map((_, colIdx) => (
                    <td key={colIdx} style={{ textAlign: header.alignments[colIdx] }}>
                      {inline(row[colIdx] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Child headings inside the current disclosure.
    const subheading = trimmed.match(/^#{3,4}\s+(.+)$/);
    if (subheading) {
      elements.push(
        <h4 className="markdown-h4" key={`h4-${elements.length}`}>
          {inline(subheading[1])}
        </h4>
      );
      i++;
      continue;
    }

    // Lists (unordered)
    if (/^\s*[-*]\s+/.test(line)) {
      const listItems: Array<{ indent: number; text: string }> = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const itemMatch = lines[i].match(/^(\s*)[-*]\s+(.+)$/);
        if (itemMatch) {
          listItems.push({ indent: itemMatch[1].length, text: itemMatch[2] });
        }
        i++;
      }
      elements.push(
        <ul className="markdown-ul" key={`ul-${elements.length}`}>
          {listItems.map((item, itemIdx) => (
            <li
              key={itemIdx}
              className={`markdown-li ${item.indent >= 2 ? "nested-li" : ""}`}
            >
              {inline(item.text)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Lists (ordered)
    if (/^\s*\d+\.\s+/.test(line)) {
      const listItems: Array<{ indent: number; text: string }> = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const itemMatch = lines[i].match(/^(\s*)\d+\.\s+(.+)$/);
        if (itemMatch) {
          listItems.push({ indent: itemMatch[1].length, text: itemMatch[2] });
        }
        i++;
      }
      elements.push(
        <ol className="markdown-ol" key={`ol-${elements.length}`}>
          {listItems.map((item, itemIdx) => (
            <li
              key={itemIdx}
              className={`markdown-li ${item.indent >= 2 ? "nested-li" : ""}`}
            >
              {inline(item.text)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph & Fallback (guaranteed to advance i by at least 1)
    const paraLines: string[] = [];
    while (i < lines.length && !startsBlock(lines[i]) && !tableHeader(lines, i)) {
      paraLines.push(lines[i]);
      i++;
    }

    if (paraLines.length === 0 && i < lines.length) {
      paraLines.push(lines[i]);
      i++;
    }

    if (paraLines.length > 0) {
      elements.push(
        <p className="markdown-p" key={`p-${elements.length}`}>
          {paraLines.map((pLine, pIdx) => (
            <React.Fragment key={pIdx}>
              {inline(pLine)}
              {pIdx < paraLines.length - 1 && <br />}
            </React.Fragment>
          ))}
        </p>
      );
    }
  }

  return elements;
}

export function MarkdownContent({ content, className = "", links = "active" }: {
  content: string;
  className?: string;
  links?: LinkPolicy;
}) {
  const inline = (text: string) => renderInlines(text, links);
  if (!content || !content.trim()) return null;

  const lines = content.replace(/\r\n/g, "\n").split("\n");
  // Keep introductory prose/tables visible; use native disclosure for named groups.
  const heading = lines.some(line => /^##\s+\S/.test(line.trim())) ? /^##\s+(.+)$/ : /^###\s+(.+)$/;
  const sections: Array<{ title?: string; lines: string[] }> = [];
  let currentTitle: string | undefined;
  let currentLines: string[] = [];

  for (const line of lines) {
    const match = line.trim().match(heading);
    if (match) {
      if (currentTitle !== undefined || currentLines.some(line => line.trim())) {
        sections.push({ title: currentTitle, lines: currentLines });
      }
      currentTitle = match[1].trim();
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }
  if (currentTitle !== undefined || currentLines.length > 0) {
    sections.push({ title: currentTitle, lines: currentLines });
  }

  const firstGroup = sections.findIndex(section => section.title !== undefined);
  return (
    <div className={`markdown-body ${className}`}>
      {sections.map((sec, idx) => {
        if (!sec.title) {
          // Introductory text before the first group
          return <div key={`intro-${idx}`}>{renderBlocks(sec.lines, inline)}</div>;
        }
        return (
          <details className="sub-section-accordion" open={idx === firstGroup} key={`sec-${idx}`}>
            <summary className="sub-section-summary">
              <span className="summary-title">{inline(sec.title)}</span>
              <span className="accordion-chevron" aria-hidden="true">▾</span>
            </summary>
            <div className="sub-section-content">{renderBlocks(sec.lines, inline)}</div>
          </details>
        );
      })}
    </div>
  );
}
