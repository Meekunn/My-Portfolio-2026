import { journal } from "./config";

export type Category = typeof journal.categories[number];
export interface Article {
  title: string;
  slug: string;
  description: string;
  date: string;
  category: Category;
  tags: string[];
  coverImage?: string;
  coverImageAlt?: string;
  coverImageCaption?: string;
  featured: boolean;
  sample: boolean;
  body: string;
  minutes: number;
}

export const articlePath = (article: Article) => `/journal/${article.slug}`;

export function filterArticles(
  articles: Article[],
  category: Category | "",
  query: string,
  tag?: string,
) {
  const terms = query.toLowerCase().trim().split(/\s+/);
  return articles.filter(article => {
    const text = [article.title, article.description, ...article.tags].join(" ").toLowerCase();
    return (!category || article.category === category)
      && (!tag || article.tags.includes(tag))
      && terms.every(term => text.includes(term));
  });
}

export function relatedArticles(articles: Article[], current: Article) {
  return articles.filter(article => article.slug !== current.slug)
    .map(article => ({
      article,
      score: Number(article.category === current.category)
        + article.tags.filter(tag => current.tags.some(value => value.toLowerCase() === tag.toLowerCase())).length,
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ article }) => article);
}
