import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";
import { parse } from "yaml";
import { journal } from "../src/journal/config";
import { articlePath, type Article, type Category } from "../src/journal/articles";

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const contentFolders = ["src/content/journal", "journal-local/articles"];

function isImage(value: string) {
  return /^\/journal-(?:sample-)?images\/[\w%./-]+$/i.test(value)
    && !value.includes("..")
    || /^https:\/\/[^\s]+$/i.test(value);
}

export function loadArticles(samples: boolean, today = new Date().toISOString().slice(0, 10)) {
  const slugs = new Set<string>();
  const articles: Article[] = [];
  for (const [index, folder] of contentFolders.entries()) {
    if ((index === 1 && !samples) || !existsSync(folder)) continue;
    for (const name of readdirSync(folder).filter(name => name.endsWith(".md"))) {
      try {
        const source = readFileSync(join(folder, name), "utf8").replace(/^\uFEFF/, "");
        const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(source);
        if (!match) throw new Error("Missing YAML frontmatter");
        const meta = parse(match[1]) as Record<string, unknown> | null;
        if (!meta || typeof meta !== "object" || Array.isArray(meta)) throw new Error("Invalid frontmatter");
        if (meta.draft === true) continue;
        for (const key of ["draft", "featured"]) {
          if (meta[key] !== undefined && typeof meta[key] !== "boolean") throw new Error(`${key} must be a boolean`);
        }
        const required = (key: string) => {
          const value = meta[key];
          if (typeof value !== "string" || !value.trim()) throw new Error(`Missing or invalid ${key}`);
          return value.trim();
        };
        const date = required("date");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))
          || new Date(date).toISOString().slice(0, 10) !== date) throw new Error("Use a valid YYYY-MM-DD date");
        if (date > today) continue;
        const slug = typeof meta.slug === "undefined" ? name.slice(0, -3) : required("slug");
        if (!slugPattern.test(slug) || slugs.has(slug)) throw new Error(`Invalid or duplicate slug ${slug}`);
        const category = required("category") as Category;
        if (!journal.categories.includes(category)) throw new Error("Unknown category");
        const tags = meta.tags ?? [];
        if (!Array.isArray(tags) || tags.some(tag => typeof tag !== "string" || !tag.trim())) {
          throw new Error("Tags must be a list of non-empty strings");
        }
        const coverImage = meta.coverImage ? required("coverImage") : undefined;
        if (coverImage && !isImage(coverImage)) throw new Error("Use a journal image path or HTTPS URL");
        const body = match[2].trim();
        const title = required("title");
        const description = required("description");
        const coverImageAlt = coverImage ? required("coverImageAlt") : undefined;
        const coverImageCaption = meta.coverImageCaption ? required("coverImageCaption") : undefined;
        const words = body.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
        slugs.add(slug);
        articles.push({
          title, slug, description, date, category, tags: [...new Set(tags.map(tag => tag.trim()))],
          coverImage, coverImageAlt, coverImageCaption, body,
          featured: meta.featured === true,
          sample: index === 1,
          minutes: Math.max(1, Math.ceil(words / 220)),
        });
      } catch (error) {
        throw new Error(`${folder}/${name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  return articles.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}

const escape = (value: string) => value.replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]!);

function page(template: string, origin: string, article?: Article, missing = false) {
  const title = missing ? "Story not found" : article ? `${article.title} | ${journal.name}` : journal.name;
  const heading = missing ? title : article?.title ?? journal.name;
  const description = missing ? "This journal story is unavailable." : article?.description ?? journal.subtitle;
  const url = origin ? new URL(article ? articlePath(article) : "/journal", origin).href : "";
  const image = origin ? new URL(article?.coverImage ?? journal.socialImage, origin).href : "";
  const meta = [
    `<title>${escape(title)}</title>`,
    `<meta name="description" content="${escape(description)}">`,
  ];
  if (missing || article?.sample) meta.push('<meta name="robots" content="noindex">');
  if (!missing) {
    for (const [property, value] of Object.entries({
      "og:type": article ? "article" : "website",
      "og:site_name": journal.name,
      "og:title": title, "og:description": description, "og:url": url, "og:image": image,
      "og:image:alt": article?.coverImageAlt ?? journal.name,
      "article:published_time": article?.date,
    })) {
      if (value) meta.push(`<meta property="${property}" content="${escape(value)}">`);
    }
    meta.push(`<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">`);
    if (url) meta.push(`<link rel="canonical" href="${escape(url)}">`);
    if (article && url) {
      const schema = JSON.stringify({
        "@context": "https://schema.org", "@type": "BlogPosting", headline: article.title,
        description, datePublished: article.date, mainEntityOfPage: url, image,
        author: { "@type": "Person", name: journal.author },
      }).replaceAll("<", "\\u003c");
      meta.push(`<script type="application/ld+json">${schema}</script>`);
    }
  }
  return template.replace(/<title>.*?<\/title>/, () => meta.join("\n    "))
    .replace('<div id="root"></div>', () => `<div id="root"><main><h1>${escape(heading)}</h1><p>${escape(description)}</p><a href="${missing || article ? "/journal" : "/"}">${missing || article ? "Journal" : "Portfolio"}</a></main></div>`);
}

export function journalBuild(siteUrl: string, samples: boolean): Plugin {
  let output: string;
  let published: Article[] | undefined;
  const id = "\0virtual:journal";
  return {
    name: "portfolio-journal",
    configResolved(config) {
      output = join(config.root, config.build.outDir);
      if (config.command === "build" && process.env.VERCEL_ENV === "production" && !siteUrl) {
        throw new Error("Configure SITE_URL for the production journal.");
      }
      if (config.command === "build") {
        published = loadArticles(false);
        const cms = parse(readFileSync("public/admin/config.yml", "utf8"));
        const options = cms.collections[0].fields.find((field: { name: string }) => field.name === "category").options;
        if (JSON.stringify(options) !== JSON.stringify(journal.categories) || cms.backend.repo !== journal.repository) {
          throw new Error("The Decap CMS categories or repository differ from the journal configuration.");
        }
      }
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = new URL(request.url ?? "/", "http://localhost").pathname;
        if (path.startsWith("/journal-local/") || path.startsWith("/journal-sample-images/")) {
          if (samples && /^\/journal-sample-images\/[\w.-]+\.(?:jpe?g|png|webp|avif)$/i.test(path)) {
            request.url = path.replace("/journal-sample-images/", "/journal-local/images/");
          } else {
            response.statusCode = 404;
            response.end();
            return;
          }
        }
        if (/^\/admin\/?(?:\?.*)?$/.test(request.url ?? "")) {
          request.url = "/admin/index.html";
        }
        next();
      });
      const reload = (path: string) => {
        if (!/(?:src[/\\]content[/\\]journal|journal-local[/\\]articles)[/\\].+\.md$/.test(path)) return;
        const module = server.moduleGraph.getModuleById(id);
        if (module) server.moduleGraph.invalidateModule(module);
        server.ws.send({ type: "full-reload" });
      };
      for (const event of ["add", "change", "unlink"]) server.watcher.on(event, reload);
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = (request.url ?? "").split("?")[0].replace(/\/$/, "");
        if (path.startsWith("/journal-sample-images/") || path.startsWith("/journal-local/")) {
          response.statusCode = 404;
          response.end();
          return;
        }
        if (path === "/admin" || path === "/journal" || /^\/journal\/.+/.test(path)) {
          const route = /^\/(?:admin|journal(?:\/[a-z0-9-]+)?)$/.test(path) ? `${path}.html` : "";
          if (route && existsSync(join(output, route))) request.url = route;
          else {
            response.statusCode = 404;
            response.setHeader("Content-Type", "text/html; charset=utf-8");
            response.end(readFileSync(join(output, "404.html")));
            return;
          }
        }
        next();
      });
    },
    resolveId(source) {
      if (source === "virtual:journal") return id;
    },
    load(source) {
      if (source === id) return `export const articles = ${JSON.stringify(published ?? loadArticles(samples))}; export const siteUrl = ${JSON.stringify(siteUrl)};`;
    },
    writeBundle() {
      if (!published) return;
      const articles = published;
      const template = readFileSync(join(output, "index.html"), "utf8");
      if (siteUrl) {
        const homepage = escape(new URL("/", siteUrl).href);
        writeFileSync(join(output, "index.html"), template.replace("</head>", () =>
          `  <link rel="canonical" href="${homepage}">\n    <meta property="og:url" content="${homepage}">\n  </head>`
        ));
      }
      renameSync(join(output, "admin", "index.html"), join(output, "admin.html"));
      mkdirSync(join(output, "journal"), { recursive: true });
      writeFileSync(join(output, "journal.html"), page(template, siteUrl));
      for (const article of articles) {
        writeFileSync(join(output, "journal", `${article.slug}.html`), page(template, siteUrl, article));
      }
      writeFileSync(join(output, "404.html"), page(template, siteUrl, undefined, true));

      // Vite copies public assets wholesale. Remove journal media unused by published content.
      for (const folder of ["journal-images", "journal-sample-images"]) {
        const directory = join(output, folder);
        if (!existsSync(directory)) continue;
        const used = new Set(articles.flatMap(({ body, coverImage }) => [
          coverImage,
          ...Array.from(body.matchAll(/\/journal-(?:sample-)?images\/[\w%./-]+/gi), match => match[0]),
        ]).filter(Boolean).map(path => {
          try { return decodeURIComponent(path!); } catch { return path; }
        }));
        for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
          if (!entry.isFile()) continue;
          const file = join(entry.parentPath, entry.name);
          const url = file.slice(output.length).replaceAll("\\", "/");
          if (!used.has(url) && !used.has(siteUrl + url)) rmSync(file);
        }
      }
      if (siteUrl) {
        const links = ["/", "/journal", ...articles.filter(article => !article.sample).map(articlePath)];
        writeFileSync(join(output, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${links.map(path => `  <url><loc>${escape(new URL(path, siteUrl).href)}</loc></url>`).join("\n")}\n</urlset>\n`);
        writeFileSync(join(output, "robots.txt"), `User-agent: *\nDisallow: /admin\nSitemap: ${siteUrl}/sitemap.xml\n`);
      }
    },
  };
}
