import { isValidElement } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AceCode } from './AceCode';

export function StatusMarkdown({ text, resolve }: { text: string; resolve?: (href: string) => string | null }) {
  return (
    <div className="ask-md status-markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
        a: ({ href, children }) => {
          const url = href && (/^https?:\/\//i.test(href) ? href : resolve?.(href));
          if (!url) return <>{children}</>;
          const outbound = /^https?:\/\//i.test(url);
          return <a href={url} {...(outbound ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{children}</a>;
        },
        img: ({ alt }) => <>{alt}</>,
        pre: ({ children }) => {
          if (isValidElement<{ className?: string; children?: unknown }>(children)
            && /^language-(?:go|golang)$/.test(children.props.className ?? '')
            && typeof children.props.children === 'string') {
            return <AceCode language="golang" label="Go" text={children.props.children} />;
          }
          return <pre>{children}</pre>;
        },
      }}>{text}</ReactMarkdown>
    </div>
  );
}
