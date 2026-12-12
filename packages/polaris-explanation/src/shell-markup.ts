// Markup shared by publication and the run's source and disclosure pages.
export const SHELL_STYLESHEET = 'shell.css';

export const escapeHtml = (text: string): string =>
  text.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;').replace(/'/gu, '&#39;');

/** The closed recipe admits neither overflow-wrap nor wbr. Give long tokens a break every 16 characters between natural breaks
 * (even wide letters must fit a phone), without changing copied hashes or source. Split before
 * escaping to keep character references intact. Only for element text, never an attribute. */
export function wrappingText(text: string, context: 'page' | 'table' = 'page'): string {
  // An evidence label in a narrow column can otherwise set the minimum width of the entire table.
  const breaks = context === 'table' ? /\S{4}(?=\S)/gu : /[^\s-]{16}(?=[^\s-])/gu;
  let html = '';
  let start = 0;
  for (const match of text.matchAll(breaks)) {
    const end = match.index + match[0].length;
    html += escapeHtml(text.slice(start, end)) + '<span data-pex="wrap"></span>';
    start = end;
  }
  return html + escapeHtml(text.slice(start));
}
