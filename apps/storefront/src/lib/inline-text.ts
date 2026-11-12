/**
 * Page copy marks a word or phrase for italic emphasis with asterisks: "Two sides. *One person.*".
 * Pure helpers shared by the renderer and by metadata (which needs the plain text).
 */
export interface TextPart { text: string; emphasis: boolean }

export function splitEmphasis(copy: string): TextPart[] {
  const parts: TextPart[] = [];
  copy.split(/\*([^*]+)\*/g).forEach((text, index) => {
    if (text) parts.push({ text, emphasis: index % 2 === 1 });
  });
  return parts;
}

export function stripEmphasis(copy: string): string {
  return splitEmphasis(copy).map(part => part.text).join('');
}
