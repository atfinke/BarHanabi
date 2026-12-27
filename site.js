// Use the configured origin, never a visitor's Host header, in public metadata.
function siteFor(publicOrigin, brand = "Bar Hanabi") {
  const site = new URL(publicOrigin);
  if (site.protocol !== "https:" || site.pathname !== "/" || site.search || site.hash || site.username || site.password) {
    throw new Error("HANABI_PUBLIC_ORIGIN must be an HTTPS origin.");
  }
  const origin = site.origin;
  const pages = {
    home: {
      title: brand + " · Play Hanabi online for two",
      description: "Play a cooperative card game for two on separate phones or computers. Share a game code, give clues and build five fireworks, or add Rainbow for a sixth."
    },
    invite: {
      title: "Join a game of " + brand,
      description: "Open your invitation to play Hanabi together on two devices."
    }
  };

  function escape(value) {
    return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  }

  function renderPage(html, path) {
    const invite = /^\/join(?:\/|$)/.test(path);
    const page = invite ? pages.invite : pages.home;
    const caption = invite ? "Join my game" : page.title;
    const canonical = origin + "/";
    const image = origin + "/assets/" + (invite ? "invite" : "home") + "-preview.png";
    const alt = invite ? "Bar Hanabi beneath gold, blue and red fireworks over a lake" : "Bar Hanabi, a cooperative card game for two, under fireworks over the lake";
    const metadata = [
      ["name", "description", page.description],
      ["name", "robots", invite ? "noindex, nofollow, noarchive" : "max-image-preview:large"],
      ["property", "og:site_name", brand],
      ["property", "og:type", "website"],
      ["property", "og:title", caption],
      ["property", "og:description", page.description],
      ["property", "og:image", image],
      ["property", "og:image:type", "image/png"],
      ["property", "og:image:width", "1200"],
      ["property", "og:image:height", "630"],
      ["property", "og:image:alt", alt],
      ["name", "twitter:card", "summary_large_image"],
      ["name", "twitter:title", caption],
      ["name", "twitter:description", page.description],
      ["name", "twitter:image", image],
      ["name", "twitter:image:alt", alt]
    ];
    // An invite must keep its own destination in Messages. Never canonicalize it
    // to the lobby or put a code in the card artwork or structured data.
    if (!invite) metadata.push(["property", "og:url", canonical]);
    const head = [
      '<title>' + escape(page.title) + '</title>',
      ...metadata.map(([type, key, value]) => `<meta ${type}="${key}" content="${escape(value)}">`),
      '<link rel="image_src" href="' + image + '">'
    ];
    if (!invite) {
      head.push('<link rel="canonical" href="' + canonical + '">');
      const game = {
        "@context": "https://schema.org", "@type": "VideoGame", name: brand, url: canonical,
        description: page.description, image, inLanguage: "en", gamePlatform: "Web browser",
        genre: "Cooperative card game", numberOfPlayers: { "@type": "QuantitativeValue", value: 2 },
        playMode: "https://schema.org/CoOp", isAccessibleForFree: true
      };
      head.push('<script type="application/ld+json">' + JSON.stringify(game).replaceAll("<", "\\u003c") + "</script>");
    }
    return html.replace("<title>Bar Hanabi</title>", () => head.join("\n    "));
  }

  function discoveryFile(path) {
    if (path === "/robots.txt") {
      return ["text/plain", "User-agent: *\nDisallow: /api/\nDisallow: /events\nSitemap: " + origin + "/sitemap.xml\n"];
    }
    if (path === "/sitemap.xml") {
      return ["application/xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
        "<url><loc>" + origin + "/</loc></url></urlset>"];
    }
  }

  return { renderPage, discoveryFile };
}
module.exports = { siteFor };
