import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { BookOpen, Link2, Search, Share2 } from "lucide-react";
import { articles, siteUrl } from "virtual:journal";
import { articlePath, filterArticles, relatedArticles, type Article, type Category } from "./articles";
import { journal } from "./config";
import "./journal.css";

const Markdown = lazy(() => import("./Markdown"));
const formatDate = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" });
const featured = articles.find(article => article.featured) ?? articles[0];

function Details({ article }: { article: Article }) {
  return <div className="journal-details">
    <span className="journal-category">{article.category}</span>
    <span><time dateTime={article.date}>{formatDate.format(new Date(article.date))}</time>
      {" · "}{article.minutes} min read</span>
  </div>;
}

function Cover({ article, priority = false }: { article: Article; priority?: boolean }) {
  return article.coverImage ? <img className="journal-cover" src={article.coverImage}
    alt={article.coverImageAlt ?? ""} loading={priority ? "eager" : "lazy"} decoding="async" /> : null;
}

function StoryCard({ article }: { article: Article }) {
  return <article className="journal-card">
    <Cover article={article} />
    <div className="journal-card-copy">
      <Details article={article} />
      <h3><a href={articlePath(article)}>{article.title}</a></h3>
      <p>{article.description}</p>
      {article.sample && <p className="journal-sample">Sample article</p>}
      {article.tags.length > 0 && <ul className="journal-tags" aria-label="Tags">
        {article.tags.map(tag => <li key={tag}>{tag}</li>)}
      </ul>}
    </div>
  </article>;
}

function JournalHome() {
  const [category, setCategory] = useState<Category | "">("");
  const [query, setQuery] = useState("");
  const visible = filterArticles(articles, category, query);
  return <>
    <header className="journal-hero">
      <h1>{journal.name}</h1>
      <p className="journal-subtitle">{journal.subtitle}</p>
      <p>{journal.description}</p>
    </header>
    {!featured ? <section className="journal-welcome" aria-labelledby="journal-welcome-title">
      <BookOpen size={24} aria-hidden />
      <h2 id="journal-welcome-title">The first story is on its way.</h2>
      <p>Check back for new stories about life abroad, technology, and what I’m learning along the way.</p>
    </section> : <>
    <section className={`journal-feature ${featured.coverImage ? "journal-feature-covered" : ""}`}
      aria-labelledby="featured-title">
      <Cover article={featured} priority />
      <div className="journal-feature-copy">
        <p className="journal-eyebrow">{featured.sample ? "Featured sample" : "Featured story"}</p>
        <Details article={featured} />
        <h2 id="featured-title">{featured.title}</h2>
        <p>{featured.description}</p>
        <a className="journal-action" href={articlePath(featured)}>Read the story</a>
      </div>
    </section>
    <section className="journal-collection" aria-labelledby="stories-title">
      <div className="journal-collection-head">
        <h2 id="stories-title">Stories</h2>
        <label className="journal-search">
          <Search size={18} aria-hidden />
          <input type="search" aria-label="Search stories" placeholder="Search stories" value={query}
            onChange={event => setQuery(event.target.value)} />
        </label>
      </div>
      <div className="journal-filter" role="group" aria-label="Filter by category">
        {(["", ...journal.categories] as const).map(item => <button key={item}
          type="button" aria-pressed={category === item} onClick={() => setCategory(item)}>{item || "All Stories"}</button>)}
      </div>
      <div className="journal-sr" role="status">{visible.length} {visible.length === 1 ? "story" : "stories"}</div>
      {visible.length ? <div className="journal-grid">{visible.map(article =>
        <StoryCard article={article} key={article.slug} />)}</div> : <div className="journal-empty">
        <BookOpen size={24} aria-hidden />
        <h3>No matching stories</h3>
        <button className="journal-action" type="button"
          onClick={() => { setCategory(""); setQuery(""); }}>Clear filters</button>
      </div>}
    </section>
    </>}
  </>;
}

function Share({ article }: { article: Article }) {
  const [status, setStatus] = useState("");
  const [manual, setManual] = useState(false);
  const url = new URL(articlePath(article), siteUrl || window.location.origin).href;
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setManual(false);
      setStatus("Link copied.");
    } catch {
      setManual(true);
      setStatus("Select and copy the link below.");
    }
  }
  return <div className="journal-share">
    <div className="journal-share-buttons">
      <button className="journal-action" type="button" onClick={copy}><Link2 size={16} aria-hidden /> Copy link</button>
      <button className="journal-action" type="button" onClick={async () => {
        if (!navigator.share) { await copy(); return; }
        try { await navigator.share({ title: article.title, text: article.description, url }); }
        catch (error) {
          if (!(error instanceof DOMException && error.name === "AbortError")) await copy();
        }
      }}><Share2 size={16} aria-hidden /> Share</button>
    </div>
    <span role="status">{status}</span>
    {manual && <input readOnly value={url} aria-label="Article link" onFocus={event => event.target.select()} />}
  </div>;
}

function ArticleBody({ article }: { article: Article }) {
  const prose = useRef<HTMLDivElement>(null);
  const [headings, setHeadings] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => {
    const element = prose.current;
    if (!element) return;
    const update = () => {
      const entries = Array.from(element.querySelectorAll("h2[id], h3[id]"), heading => ({
        id: heading.id, label: heading.textContent ?? "",
      }));
      setHeadings(entries);
      const target = document.getElementById(location.hash.slice(1));
      if (target && element.contains(target)) target.scrollIntoView();
    };
    const observer = new MutationObserver(update);
    observer.observe(element, { childList: true, subtree: true });
    update();
    return () => observer.disconnect();
  }, []);

  return <>
    {headings.length >= 3 && <nav className="journal-toc journal-reading" aria-label="On this page">
      <details open><summary>On this page</summary><ul>{headings.map(heading =>
        <li key={heading.id}><a href={`#${heading.id}`}>{heading.label}</a></li>)}</ul></details>
    </nav>}
    <div ref={prose} className="journal-prose journal-reading">
      <Suspense fallback={<p role="status">Loading story…</p>}><Markdown body={article.body} /></Suspense>
    </div>
  </>;
}

function JournalArticle({ article }: { article: Article }) {
  const index = articles.indexOf(article);
  const older = articles[index + 1];
  const newer = articles[index - 1];
  const related = relatedArticles(articles, article);
  return <>
    <article>
      <header className="journal-article-head journal-reading">
        <a className="journal-back" href="/journal">Back to the journal</a>
        <Details article={article} />
        <h1>{article.title}</h1>
        <p className="journal-subtitle">{article.description}</p>
        {article.sample && <p className="journal-sample">Sample article</p>}
      </header>
      {article.coverImage && <figure className="journal-article-cover">
        <Cover article={article} priority />
        {article.coverImageCaption && <figcaption className="journal-caption">{article.coverImageCaption}</figcaption>}
      </figure>}
      <ArticleBody article={article} />
      <footer className="journal-article-footer journal-reading">
        {article.tags.length > 0 && <ul className="journal-tags" aria-label="Tags">
          {article.tags.map(tag => <li key={tag}>{tag}</li>)}
        </ul>}
        <Share article={article} />
        {(older || newer) && <nav className="journal-adjacent" aria-label="Adjacent stories">
          {older && <a href={articlePath(older)}><small>Older story</small>{older.title}</a>}
          {newer && <a href={articlePath(newer)}><small>Newer story</small>{newer.title}</a>}
        </nav>}
      </footer>
    </article>
    {related.length > 0 && <section className="journal-related" aria-labelledby="related-title">
      <h2 id="related-title">Related stories</h2>
      <div className="journal-grid">{related.map(story => <StoryCard key={story.slug} article={story} />)}</div>
    </section>}
  </>;
}

export default function Journal() {
  const path = location.pathname.replace(/\/$/, "");
  const home = path === "/journal";
  const article = articles.find(entry => articlePath(entry) === path);
  useEffect(() => {
    document.title = home ? journal.name : `${article?.title ?? "Story not found"} | ${journal.name}`;
  }, [article, home]);
  return <div className="journal">
    <a className="journal-skip" href="#journal-content">Skip to content</a>
    <header className="journal-nav">
      <nav className="journal-wrap" aria-label="Main navigation">
        <a className="journal-brand" href="/">Mikun</a>
        <div><a href="/">Portfolio</a><a href="/journal" aria-current={home ? "page" : undefined}>Journal</a></div>
      </nav>
    </header>
    <main className="journal-wrap" id="journal-content" tabIndex={-1}>
      {home ? <JournalHome /> : article ? <JournalArticle article={article} /> : <section className="journal-empty journal-missing">
        <h1>Story not found</h1>
        <p>This story may have moved or is unavailable.</p>
        <a className="journal-action" href="/journal">Back to the journal</a>
      </section>}
    </main>
    <footer className="journal-site-footer"><div className="journal-wrap">
      <a href="/journal">{journal.name}</a><a href="/">Portfolio</a>
    </div></footer>
  </div>;
}
