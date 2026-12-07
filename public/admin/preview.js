const { CMS, h, initCMS } = window;

if (CMS && h && initCMS) {
  CMS.registerPreviewStyle("/admin/preview.css");
  CMS.registerPreviewTemplate("journal", ({ entry, widgetFor, getAsset }) => {
    const data = entry.get("data");
    const cover = data.get("coverImage");
    return h("article", {},
      h("p", { className: "details" }, [data.get("category"), data.get("date")].filter(Boolean).join(" · ")),
      h("h1", {}, data.get("title") || "Untitled story"),
      h("p", { className: "description" }, data.get("description")),
      cover && h("figure", {},
        h("img", { src: getAsset(cover).toString(), alt: data.get("coverImageAlt") || "" }),
        data.get("coverImageCaption") && h("figcaption", {}, data.get("coverImageCaption"))),
      h("div", { className: "prose" }, widgetFor("body")),
    );
  });
  initCMS({ config: { backend: { base_url: location.origin } } });
} else {
  document.body.append("The journal editor could not load. Check your connection and reload.");
}
