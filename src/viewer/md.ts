export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Small inline Markdown subset: code, bold, emphasis, links (rendered as text). */
export function inline(text: string): string {
  let s = escapeHtml(text);
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^\w*])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<em>$2</em>');
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1');
  return s;
}

/** Renders one paragraph string. Bullet paragraphs become lists. */
export function paragraph(p: string): string {
  const lines = p.split('\n');
  const bullet = /^\s*(?:[-*+]|\d+[.)])\s+/;
  if (lines.every((l) => bullet.test(l) || /^\s{2,}\S/.test(l))) {
    const items: string[] = [];
    for (const l of lines) {
      if (bullet.test(l)) items.push(l.replace(bullet, ''));
      else if (items.length) items[items.length - 1] += ' ' + l.trim();
    }
    return `<ul>${items.map((i) => `<li>${inline(i)}</li>`).join('')}</ul>`;
  }
  return `<p>${inline(lines.join(' '))}</p>`;
}

export function paragraphs(ps: string[]): string {
  return ps.map(paragraph).join('');
}
