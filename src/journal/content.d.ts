declare module "virtual:journal" {
  export const articles: import("./articles").Article[];
  export const siteUrl: string;
}
