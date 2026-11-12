import { splitEmphasis } from '@/lib/inline-text';

/** Renders copy with *emphasis* markers as italic accent text. */
export function Inline({ text }: { text: string }) {
  return <>{splitEmphasis(text).map((part, index) => (part.emphasis ? <em key={index}>{part.text}</em> : part.text))}</>;
}
