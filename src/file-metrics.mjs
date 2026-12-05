export function textMetrics(text) {
  const lines = text ? text.split(/\r\n|\r|\n/) : [];
  if (/[\r\n]$/.test(text)) lines.pop();
  return { bytes: Buffer.byteLength(text), characters: [...text].length, lines: lines.length, nonBlankLines: lines.filter(line => line.trim()).length };
}
