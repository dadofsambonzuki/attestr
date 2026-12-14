import type { NostrEvent } from '@nostrify/nostrify';

import { getTagValue } from './attestation';

/** Keys that hold the short, human-readable summary of an assertion payload. */
const DESCRIPTION_KEYS = ['description', 'summary', 'subject', 'title', 'name'];
/** Keys that hold the long-form body of an assertion payload. */
const BODY_KEYS = ['content', 'body', 'text', 'markdown'];
/** Payload keys that are plumbing rather than content. */
const IGNORED_KEYS = new Set(['d', 'id', 'pubkey', 'kind', 'created_at', 'sig']);

export interface AssertionPayload {
  /** Short human-readable summary. */
  description?: string;
  /** Long-form body, usually markdown. */
  body?: string;
  /** Any remaining scalar fields, in the order the payload declares them. */
  fields: { label: string; value: string }[];
}

/**
 * Human-readable description of an assertion event.
 *
 * Providers describe assertions in several places, so this checks, in order: a `content` tag,
 * a NIP-31 `alt` tag, then JSON payloads such as WalletScrutiny's `{"description": …, "content": …}`
 * (a kind 30402 listing carries `["alt", "Remedy medicine offer: Paracetamol 160 mg"]` with no
 * content at all, and a kind 30301 verification carries its summary inside the JSON). Values may
 * contain escaped whitespace (`\n`, `\t`), which is decoded.
 */
export function getAssertionDescription(event: NostrEvent): string | undefined {
  const tagDescription = [getTagValue(event, 'content'), getTagValue(event, 'alt')]
    .map(normalizeText)
    .find(Boolean);

  if (tagDescription) return tagDescription;

  const payload = parseAssertionPayload(event);
  if (!payload) return undefined;

  if (payload.description) return payload.description;

  return toPlainText(payload.body ?? '')
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean);
}

/**
 * Parsed JSON payload of an assertion event.
 *
 * Assertion kinds such as 30301 (app verification) and 31870 (pump proposals) carry a JSON
 * object in `content` instead of prose, which reads as gibberish when dumped into a card.
 * Returns null when `content` is not a JSON object.
 */
export function parseAssertionPayload(event: NostrEvent): AssertionPayload | null {
  const raw = event.content.trim();
  if (!raw.startsWith('{')) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

  const record = parsed as Record<string, unknown>;
  const description = DESCRIPTION_KEYS.map((key) => normalizeText(record[key])).find(Boolean);
  const body = BODY_KEYS.map((key) => normalizeText(record[key])).find(Boolean);

  const consumed = new Set([...DESCRIPTION_KEYS, ...BODY_KEYS]);
  const fields = Object.entries(record)
    .filter(([key]) => !consumed.has(key) && !IGNORED_KEYS.has(key))
    .map(([key, value]) => ({ label: humanizeKey(key), value: scalarText(value) }))
    .filter((field): field is { label: string; value: string } => Boolean(field.value));

  if (!description && !body && fields.length === 0) return null;

  return { description, body, fields };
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

/** Strip markdown syntax down to plain words, for one-line summaries. */
export function toPlainText(markdown: string): string {
  return interpretEscapedWhitespace(markdown)
    .replace(/```[\s\S]*?```/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*>[ \t]?/gm, '')
    .replace(/^[ \t]*[-*+][ \t]+/gm, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*)([^*]+)\1/g, '$2')
    .replace(/`([^`]*)`/g, '$1')
    .trim();
}

function normalizeText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = interpretEscapedWhitespace(value).trim();
  return text.length > 0 ? text : undefined;
}

function scalarText(value: unknown): string | undefined {
  if (typeof value === 'string') return normalizeText(value);
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : undefined;
  if (typeof value === 'boolean') return value ? 'yes' : 'no';

  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return normalizeText((value as Record<string, unknown>).name);
  }

  return undefined;
}

function humanizeKey(key: string): string {
  const words = key
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .map((word) => (word.length === 1 ? word.toUpperCase() : word));

  const [first = '', ...rest] = words;
  return [first.charAt(0).toUpperCase() + first.slice(1), ...rest].join(' ');
}
