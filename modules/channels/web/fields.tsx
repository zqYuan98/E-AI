import { Link } from "@aihot/web/lib/link";
import { useHiddenPaths } from "@aihot/web/lib/access";
import { MemberStar, useMemberStar, useSavedKeys } from "@aihot/web/features/feed/MemberBookmarks";
import { PROFESSIONS, fieldId, fieldUrl, type ChannelView, type Field } from "../channels.ts";

const target = (tag: string) => "field:" + fieldId(tag);

export function FieldStrip({ data }: { data: unknown }) {
  const { fields = [] } = data as ChannelView;
  const hidden = useHiddenPaths();
  const keys = useSavedKeys();
  const saved = Object.values(PROFESSIONS).filter(tag => keys?.has(target(tag)))
    .map(tag => fields.find(f => f.tag === tag) ?? { tag, recent: 0 });
  const business = ["/opportunities", "/procurement"].find(path => !hidden.includes(path));
  if ((!fields.length && !saved.length) || hidden.includes("/trends")) return null;
  return (
    <nav aria-label="电力专业" className="my-3 border-y border-line-soft py-2.5">
      <div className="flex items-center justify-between gap-2 text-ui-label">
        <Link to="/trends" className="py-1 font-semibold text-ink hover:text-accent">{saved.length ? "我的专业" : "电力专业"} <span className="text-ui-caption font-normal text-ink-3">近 7 天</span> <span className="ml-1 font-normal text-accent">全部 →</span></Link>
        {business && <Link to={business} className="py-1 text-ink-3 hover:text-accent">找项目、查招采 →</Link>}
      </div>
      <div className="flex gap-2 overflow-x-auto pt-1">
        {(saved.length ? saved : fields.slice(0, 5)).map(f => (
          <Link key={f.tag} to={fieldUrl(f.tag)} className="press shrink-0 rounded-full bg-bg-sunk px-3 py-2 text-ui-label text-ink-2 hover:text-accent">
            {f.tag}{(f.recent > 0 || saved.length > 0) && <span className="num ml-1.5 text-accent" aria-label={`近 7 天 ${f.recent} 条`}>{f.recent}</span>}
          </Link>
        ))}
      </div>
    </nav>
  );
}

export function SaveField({ tag }: { tag: string }) {
  const star = useMemberStar(target(tag));
  if (!star.enabled) return null;
  return (
    <button type="button" aria-pressed={star.on} aria-busy={star.pending} disabled={star.pending} onClick={star.toggle}
      className="press shrink-0 rounded-full border border-line px-3 py-2 text-ui-label font-medium text-accent hover:bg-bg-sunk">
      {star.pending ? "保存中…" : star.on ? "已收藏" : "收藏专业"}
    </button>
  );
}

export function Directory({ fields, showTopics }: { fields: Field[]; showTopics: boolean }) {
  return (
    <section className="mt-5" aria-label="按专业看进展">
      <div className="flex justify-between gap-2 pb-2 text-ui-label text-ink-3">
        <span>近 30 天有更新的专业 · 按近 7 天热度</span>
        {showTopics && <Link to="/topics" className="shrink-0 text-accent hover:underline">主题索引 →</Link>}
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {fields.map(f => (
          <li key={f.tag} className="min-w-0 rounded-card border border-line bg-surface px-4 pb-4 pt-2">
            <div className="flex items-center justify-between gap-1">
              <Link to={fieldUrl(f.tag)} className="grow py-2 text-ui-body-lg font-semibold text-ink hover:text-accent">{f.tag} <span className="text-accent">→</span></Link>
              <MemberStar target={target(f.tag)} label={f.tag} className="-mr-2" />
            </div>
            <p className="num mb-2 text-ui-caption-lg text-ink-3">近 7 天 <strong className="text-accent">{f.recent}</strong> 条 · 近 30 天 {f.total} 条</p>
            {f.lead && <Link to={"/items/" + f.lead.id} className="line-clamp-2 text-ui-label-lg leading-relaxed text-ink-2 hover:text-accent">{f.lead.title}</Link>}
          </li>
        ))}
      </ul>
    </section>
  );
}
