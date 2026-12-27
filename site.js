// Use the configured origin, never a visitor's Host header, in public metadata.
const site = new URL(process.env.HANABI_PUBLIC_ORIGIN || "https://bar-hanabi.onrender.com");
if (site.protocol !== "https:" || site.pathname !== "/" || site.search || site.hash || site.username || site.password) {
  throw new Error("HANABI_PUBLIC_ORIGIN must be an HTTPS origin.");
}
const origin = site.origin;
const brand = process.env.HANABI_SITE_NAME || "Bar Hanabi";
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
  const canonical = origin + "/";
  const metadata = [
    ["name", "description", page.description],
    ["name", "robots", invite ? "noindex, nofollow, noarchive" : "max-image-preview:large"]
  ];
  // An invite must keep its own destination in Messages. Never canonicalize it
  // to the lobby or put a code in the card artwork or structured data.
  const head = [
    '<title>' + escape(page.title) + '</title>',
    ...metadata.map(([type, key, value]) => `<meta ${type}="${key}" content="${escape(value)}">`)
  ];
  if (!invite) {
    head.push('<link rel="canonical" href="' + canonical + '">');
    const game = {
      "@context": "https://schema.org", "@type": "VideoGame", name: brand, url: canonical,
      description: page.description, inLanguage: "en", gamePlatform: "Web browser",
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

module.exports = { renderPage, discoveryFile };
