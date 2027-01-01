import './contributors.css';

export type Activity = {
  sampleSize: number;
  uniqueAuthors: number;
  authors: { name: string; count: number }[];
  dates: { date: string; count: number }[];
  latest: { hash: string; message: string; author: string; date: string } | null;
  ciPath: string | null;
};

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  const first = Array.from(parts[0]);
  return ((first[0] || '?') + (parts.length > 1 ? Array.from(parts[parts.length - 1])[0] : first[1] || '')).toUpperCase();
}

const formatter = new Intl.DateTimeFormat('en-US', {
  year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC',
});
const commits = (count: number) => count === 1 ? '1 commit' : count + ' commits';

function CommitActivity({ dates }: Pick<Activity, 'dates'>) {
  const days = dates.filter(day => day.count > 0 && Number.isFinite(Date.parse(day.date)))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!days.length) return null;
  const peak = Math.max(...days.map(day => day.count));
  const first = days[0].date;
  const last = days[days.length - 1].date;
  const label = (date: string) => formatter.format(new Date(date));
  return (
    <figure className="git-activity">
      <figcaption>
        <h2>Commit activity</h2>
        <span>{days.length === 1 ? '1 active day' : days.length + ' active days'} · Peak of {commits(peak)}</span>
      </figcaption>
      <div className="git-activity-bars" role="img"
        aria-label={'Commits on active days from ' + label(first) + ' to ' + label(last) + '. Daily totals below.'}>
        {days.map(day => (
          <span key={day.date} title={label(day.date) + ' · ' + commits(day.count)}
            style={{ height: day.count / peak * 100 + '%' }} />
        ))}
      </div>
      <div className="git-activity-axis">
        <time dateTime={first}>{label(first)}</time>
        {first !== last && <time dateTime={last}>{label(last)}</time>}
      </div>
      <details>
        <summary>Daily totals (UTC)</summary>
        <dl>{days.map(day => (
          <div key={day.date}><dt><time dateTime={day.date}>{label(day.date)}</time></dt><dd>{commits(day.count)}</dd></div>
        ))}</dl>
      </details>
    </figure>
  );
}

export function Contributors({ activity, compact = false }: { activity: Activity; compact?: boolean }) {
  const { sampleSize, uniqueAuthors, authors } = activity;
  const ranked = [...authors].sort((a, b) => b.count - a.count);
  const visible = compact ? ranked.slice(0, 3) : ranked;
  return (
    <section className={'git-contributors' + (compact ? ' git-contributors-compact' : '')}>
      {!compact && sampleSize > 0 && <CommitActivity dates={activity.dates} />}
      <h2>Contributors <span>{uniqueAuthors}</span></h2>
      <p>{sampleSize ? <>
        {compact && uniqueAuthors > 3 ? 'Top 3 from the latest ' : 'Based on the latest '}{commits(sampleSize)}.
        {!compact && ' Counts group commits by author name and follow the first parent of each merge.'}
      </> : 'No commits on this ref.'}</p>
      {!!sampleSize && !!visible.length && <ol>
        {visible.map(author => {
          const share = Math.round(100 * author.count / sampleSize);
          return (
            <li key={author.name}>
              <span className="git-initials" aria-hidden="true">{initials(author.name)}</span>
              <bdi>{author.name}</bdi>
              <span className="git-author-count">{author.count}<span className={compact ? 'sr-only' : undefined}>
                {author.count === 1 ? ' commit' : ' commits'}
              </span></span>
              {!compact && <>
                <span className="git-author-track" aria-hidden="true"><span style={{ width: share + '%' }} /></span>
                <span className="git-author-share">{share}%</span>
              </>}
            </li>
          );
        })}
      </ol>}
    </section>
  );
}
