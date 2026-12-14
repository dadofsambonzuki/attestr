import type { ReactNode } from 'react';

import type { AssertionPayload } from '@/lib/assertionDescription';

interface AssertionPayloadViewProps {
  payload: AssertionPayload;
}

/**
 * Renders the JSON payload of assertion events such as kind 30301 (app verification) and
 * kind 31870 (pump proposals) as a description, a markdown body and a compact field list,
 * instead of dumping the raw JSON at the reader.
 */
export function AssertionPayloadView({ payload }: AssertionPayloadViewProps) {
  return (
    <div className="space-y-3 text-sm">
      {payload.description ? (
        <p className="font-medium break-words">{payload.description}</p>
      ) : null}

      {payload.body ? <MarkdownText text={payload.body} /> : null}

      {payload.fields.length > 0 ? (
        <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
          {payload.fields.map((field, index) => (
            <div key={`${field.label}-${index}`} className="flex min-w-0 gap-1">
              <dt className="shrink-0 text-muted-foreground">{field.label}:</dt>
              <dd className="min-w-0 break-words">{field.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

type Block =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; lines: string[] }
  | { type: 'list'; items: string[] }
  | { type: 'quote'; lines: string[] };

/** Group markdown into headings, lists, quotes and paragraphs, one line at a time. */
function toBlocks(markdown: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];
  let quote: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length > 0) blocks.push({ type: 'paragraph', lines: paragraph });
    paragraph = [];
  };
  const flushList = () => {
    if (list.length > 0) blocks.push({ type: 'list', items: list });
    list = [];
  };
  const flushQuote = () => {
    if (quote.length > 0) blocks.push({ type: 'quote', lines: quote });
    quote = [];
  };

  for (const rawLine of markdown.split('\n')) {
    const line = rawLine.trimEnd();

    if (line.trim().length === 0) {
      flushParagraph();
      flushList();
      flushQuote();
      continue;
    }

    const heading = line.match(/^\s*#{1,6}\s+(.*)$/);
    if (heading) {
      flushParagraph();
      flushList();
      flushQuote();
      blocks.push({ type: 'heading', text: heading[1] });
      continue;
    }

    const bullet = line.match(/^\s*[-*+]\s+(.*)$/);
    if (bullet) {
      flushParagraph();
      flushQuote();
      list.push(bullet[1]);
      continue;
    }

    const quoted = line.match(/^\s*>\s?(.*)$/);
    if (quoted) {
      flushParagraph();
      flushList();
      quote.push(quoted[1]);
      continue;
    }

    flushList();
    flushQuote();
    paragraph.push(line);
  }

  flushParagraph();
  flushList();
  flushQuote();

  return blocks;
}

function MarkdownText({ text }: { text: string }) {
  const blocks = toBlocks(text);

  return (
    <div className="space-y-2">
      {blocks.map((block, index) => {
        if (block.type === 'heading') {
          return (
            <p key={index} className="font-medium break-words">
              {renderInline(block.text)}
            </p>
          );
        }

        if (block.type === 'list') {
          return (
            <ul key={index} className="list-disc space-y-1 pl-5">
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex} className="break-words">
                  {renderInline(item)}
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'quote') {
          return (
            <p key={index} className="whitespace-pre-wrap break-words border-l-2 pl-3 text-muted-foreground">
              {renderInline(block.lines.join('\n'))}
            </p>
          );
        }

        return (
          <p key={index} className="whitespace-pre-wrap break-words">
            {renderInline(block.lines.join('\n'))}
          </p>
        );
      })}
    </div>
  );
}

const INLINE_PATTERN = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
const SAFE_LINK_PATTERN = /^(https?:\/\/|mailto:|nostr:)/i;

function renderInline(text: string): ReactNode[] {
  // Images have no place in a text summary: keep their alt text, drop the URL.
  const source = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
  const nodes: ReactNode[] = [];
  let lastIndex = 0;

  for (const match of source.matchAll(INLINE_PATTERN)) {
    const index = match.index ?? 0;
    if (index > lastIndex) nodes.push(source.slice(lastIndex, index));

    const token = match[0];
    const key = `inline-${index}`;

    const link = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
    if (link) {
      const [, label, href] = link;
      nodes.push(
        SAFE_LINK_PATTERN.test(href) ? (
          <a key={key} href={href} target="_blank" rel="noreferrer noopener" className="text-blue-500 hover:underline break-all">
            {label}
          </a>
        ) : (
          label
        ),
      );
    } else if (token.startsWith('**')) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`')) {
      nodes.push(
        <code key={key} className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
          {token.slice(1, -1)}
        </code>,
      );
    } else {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    }

    lastIndex = index + token.length;
  }

  if (lastIndex < source.length) nodes.push(source.slice(lastIndex));

  return nodes;
}
