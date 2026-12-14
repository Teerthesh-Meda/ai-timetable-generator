import { Fragment, createElement } from "react";
import { decodeMarkdownText, parseMarkdownBlocks } from "../utils/markdown.js";
import "./MarkdownMessage.css";

export default function MarkdownMessage({ content }) {
  return <div className="markdown-message">{parseMarkdownBlocks(content).map((block, index) => renderBlock(block, index))}</div>;
}

function renderBlock(block, key) {
  if (block.type === "heading") return createElement(`h${Math.min(block.level, 4)}`, { key }, renderInline(block.text));
  if (block.type === "paragraph") return <p key={key}>{renderInline(block.text)}</p>;
  if (block.type === "code") return <pre key={key}><code className={block.language ? `language-${block.language}` : undefined}>{block.text}</code></pre>;
  if (block.type === "rule") return <hr key={key}/>;
  if (block.type === "quote") return <blockquote key={key}>{renderInline(block.text)}</blockquote>;
  if (block.type === "unordered-list" || block.type === "ordered-list") {
    const Tag = block.type === "ordered-list" ? "ol" : "ul";
    return <Tag key={key}>{block.items.map((item, index) => <li key={index}>{renderInline(item)}</li>)}</Tag>;
  }
  if (block.type === "table") return <div className="markdown-table-wrap" key={key}><table><thead><tr>{block.headers.map((cell, index) => <th key={index}>{renderInline(cell)}</th>)}</tr></thead><tbody>{block.rows.map((row, rowIndex) => <tr key={rowIndex}>{block.headers.map((_, cellIndex) => <td key={cellIndex}>{renderInline(row[cellIndex] || "")}</td>)}</tr>)}</tbody></table></div>;
  return null;
}

function renderInline(value) {
  const text = decodeMarkdownText(value);
  const pattern = /(\[([^\]]+)\]\(([^\s)]+)\)|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|`([^`]+)`|\*(.+?)\*|_(.+?)_)/g;
  const nodes = [];
  let cursor = 0; let match; let key = 0;
  while ((match = pattern.exec(text))) {
    if (match.index > cursor) nodes.push(text.slice(cursor, match.index));
    const content = match[2] || match[4] || match[5] || match[6] || match[7] || match[8] || match[9];
    if (match[1] && isSafeLink(match[3])) nodes.push(<a key={key++} href={match[3]} target="_blank" rel="noreferrer">{renderInline(content)}</a>);
    else if (match[1]) nodes.push(content);
    else if (match[4] || match[5]) nodes.push(<strong key={key++}>{renderInline(content)}</strong>);
    else if (match[6]) nodes.push(<del key={key++}>{renderInline(content)}</del>);
    else if (match[7]) nodes.push(<code key={key++}>{content}</code>);
    else if (match[8] || match[9]) nodes.push(<em key={key++}>{renderInline(content)}</em>);
    cursor = pattern.lastIndex;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes.map((node, index) => typeof node === "string" ? <Fragment key={`text-${index}`}>{node}</Fragment> : node);
}

function isSafeLink(value) {
  try { const url = new URL(value, window.location.origin); return ["http:", "https:", "mailto:"].includes(url.protocol); }
  catch { return false; }
}
