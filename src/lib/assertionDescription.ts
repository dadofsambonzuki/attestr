import type { NostrEvent } from '@nostrify/nostrify';

import { getTagValue } from './attestation';

/**
 * Human-readable description of an assertion event.
 *
 * Providers often leave `content` empty (or use it for structured data) and put the
 * summary in a `content` tag or a NIP-31 `alt` tag instead — a kind 30402 listing, for
 * example, carries `["alt", "Remedy medicine offer: Paracetamol 160 mg"]` and no content.
 * Tag values may also contain escaped whitespace (`\n`, `\t`), which is decoded so the
 * text renders the way its author wrote it.
 */
export function getAssertionDescription(event: NostrEvent): string | undefined {
  const candidates = [getTagValue(event, 'content'), getTagValue(event, 'alt')];

  for (const candidate of candidates) {
    if (!candidate) continue;

    const description = interpretEscapedWhitespace(candidate).trim();
    if (description.length > 0) return description;
  }

  return undefined;
}

const ESCAPED_WHITESPACE: Record<string, string> = {
  '\\r\\n': '\n',
  '\\n': '\n',
  '\\r': '\n',
  '\\t': '\t',
};

/** Turn literal `\r\n`, `\n`, `\r` and `\t` sequences into real whitespace. */
export function interpretEscapedWhitespace(value: string): string {
  return value.replace(/\\r\\n|\\n|\\r|\\t/g, (match) => ESCAPED_WHITESPACE[match] ?? match);
}
