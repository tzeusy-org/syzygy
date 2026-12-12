// Markup shared by publication and the run's source and disclosure pages.
export const SHELL_STYLESHEET = 'shell.css';

export const escapeHtml = (text: string): string =>
  text.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;').replace(/'/gu, '&#39;');

/** The closed recipe admits neither overflow-wrap nor wbr. Give long tokens a break every 24 characters
 * (about 230px in the shell's monospace face), without changing copied hashes or source. Split before
 * escaping to keep character references intact. Only for element text, never an attribute. */
export function wrappingText(text: string): string {
  let html = '';
  let start = 0;
  for (const match of text.matchAll(/\S{24}(?=\S)/gu)) {
    const end = match.index + match[0].length;
    html += escapeHtml(text.slice(start, end)) + '<span data-pex="wrap"></span>';
    start = end;
  }
  return html + escapeHtml(text.slice(start));
}
