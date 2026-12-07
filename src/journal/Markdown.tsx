import { Children, isValidElement, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import "highlight.js/styles/github-dark.css";

function Media({ src, alt, title }: { src?: string; alt?: string; title?: string }) {
  if (!src || !(src.startsWith("/") && !src.startsWith("//") || src.startsWith("https://"))) return null;
  return <span className="journal-media">
    <a href={src} target="_blank" rel="noopener noreferrer" aria-label={alt ? `Open image: ${alt}` : "Open image"}>
      <img src={src} alt={alt ?? ""} loading="lazy" decoding="async" />
    </a>
    {title && <span className="journal-caption">{title}</span>}
  </span>;
}

function Video({ value }: { value: string }) {
  const [id, ...title] = value.trim().split(/\s+/);
  if (!/^[\w-]{11}$/.test(id)) return <p>Video unavailable.</p>;
  const label = title.join(" ") || "YouTube video";
  return <figure className="journal-video">
    <iframe src={`https://www.youtube-nocookie.com/embed/${id}`} title={label}
      loading="lazy" referrerPolicy="strict-origin-when-cross-origin"
      allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
    <figcaption className="journal-caption">{label}</figcaption>
  </figure>;
}

export default function Markdown({ body }: { body: string }) {
  let headingCount = 0;
  const components: Components = {
    img: ({ src, alt, title }) => <Media src={src} alt={alt} title={title} />,
    h2: ({ children }) => <h2 id={`section-${++headingCount}`}>{children}</h2>,
    h3: ({ children }) => <h3 id={`section-${++headingCount}`}>{children}</h3>,
    table: ({ children }) => <div className="journal-table" tabIndex={0} role="region" aria-label="Scrollable table">
      <table>{children}</table>
    </div>,
    pre: ({ children }) => {
      const elements = Children.toArray(children);
      const child = elements[0];
      if (!isValidElement<{ className?: string; children?: ReactNode }>(child)) return <pre>{children}</pre>;
      const classes = child.props.className?.split(/\s+/) ?? [];
      const content = child.props.children;
      const value = typeof content === "string" ? content : Children.toArray(content).join("");
      if (classes.includes("language-youtube")) return <Video value={value} />;
      if (classes.includes("language-gallery")) {
        return <div className="journal-gallery" role="group" aria-label="Image gallery">
          {value.trim().split("\n").filter(Boolean).map((line, index) => <ReactMarkdown
            key={index} allowedElements={["p", "img"]} unwrapDisallowed skipHtml
            components={{ img: components.img }}>{line}</ReactMarkdown>)}
        </div>;
      }
      return <pre>{children}</pre>;
    },
  };
  return <ReactMarkdown skipHtml remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}
    components={components}>{body}</ReactMarkdown>;
}
