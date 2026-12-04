// Deliberately not a markdown library: the assistant is asked for short plain
// answers, and only four constructs are ever rendered. Everything else shows as
// literal text, and nothing is injected as HTML.
const INLINE = /\*\*(.+?)\*\*|`(.+?)`|\[([^\]]{1,80})\]\((https?:\/\/[^\s)]{1,300})\)/g;

function inline(text, keyBase) {
  const nodes = [];
  let cursor = 0;
  let match;
  INLINE.lastIndex = 0;

  while ((match = INLINE.exec(text)) !== null) {
    if (match.index > cursor) nodes.push(text.slice(cursor, match.index));
    const key = `${keyBase}-${match.index}`;
    if (match[1]) {
      nodes.push(
        <strong key={key} className="font-semibold text-white">
          {match[1]}
        </strong>,
      );
    } else if (match[2]) {
      nodes.push(
        <code key={key} className="rounded bg-slate-800 px-1 py-0.5 text-[0.85em] text-slate-200">
          {match[2]}
        </code>,
      );
    } else {
      nodes.push(
        <a
          key={key}
          href={match[4]}
          target="_blank"
          rel="noreferrer noopener"
          className="text-indigo-300 underline decoration-indigo-500/40 hover:text-indigo-200"
        >
          {match[3]}
        </a>,
      );
    }
    cursor = match.index + match[0].length;
  }

  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

function blocks(text) {
  const out = [];
  let list = [];

  const flush = () => {
    if (!list.length) return;
    out.push(
      <ul key={`ul-${out.length}`} className="my-1 space-y-1 pl-1">
        {list.map((item, index) => (
          <li key={index} className="flex gap-2">
            <span aria-hidden className="text-slate-600">
              •
            </span>
            <span className="min-w-0 break-words">{inline(item, `li-${out.length}-${index}`)}</span>
          </li>
        ))}
      </ul>,
    );
    list = [];
  };

  text.split('\n').forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) return flush();
    const bullet = trimmed.match(/^[-*•]\s+(.*)$/);
    if (bullet) {
      list.push(bullet[1]);
      return;
    }
    flush();
    out.push(
      <p key={`p-${index}`} className="min-w-0 break-words">
        {inline(trimmed, `p-${index}`)}
      </p>,
    );
  });

  flush();
  return out;
}

export function AssistantMessage({ role, children }) {
  const mine = role === 'user';
  return (
    <div className={mine ? 'flex justify-end' : 'flex justify-start'}>
      <div
        className={
          mine
            ? 'max-w-[85%] rounded-2xl rounded-br-sm bg-indigo-500/20 px-3 py-2 text-sm text-indigo-50'
            : 'max-w-[92%] space-y-1.5 rounded-2xl rounded-bl-sm border border-slate-800 bg-slate-900/70 px-3 py-2 text-sm text-slate-200'
        }
      >
        {mine ? <p className="min-w-0 break-words">{children}</p> : blocks(String(children ?? ''))}
      </div>
    </div>
  );
}
