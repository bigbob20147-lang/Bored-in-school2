// Allowlist-only web proxy.
// Needs Node 18+ and the packages express and cheerio (package.json installs them).

const express = require("express");
const cheerio = require("cheerio");

const app = express();
const PORT = process.env.PORT || 3000;

// ONLY these sites can ever be proxied. To add a site to your page later,
// add its hostname here too (no https://, no path). Every entry also gets a
// "www." version automatically.
// Anything not on this list gets a 403, so this can't be used to open
// arbitrary sites.
const BASE_HOSTS = [
  "neal.fun",
  "chromedino.com",
  "en.akinator.com",
  "vole.wtf",
  "datacenter.fm",
  "stopormy.mom",
  "nytimes.com",
  "worldle.teuteuf.fr",
  "pokecardmaker.net",
  "jspaint.app",
  "smashreliefgames.com",
  "lasergrid.app",
  "adultswim.com",
  "quickdraw.withgoogle.com",
  "bored.com",
  "pokemon.alexonsager.net",
  "tiermaker.com",
  "bloxd.io",
  "musical.toys",
  "play.tetris.com",
  "famousbirthdays.com",
  "littlealchemy2.com",
  "geoguessr.com",
  "boringballs.com",
  "solveformula.com",
  "camerastart.com",
  "pointerpointer.com",
  "pizzzza.lol",
  "boredinoffice.com",
  "jigsawexplorer.com",
  "ncase.me",
  "ncase.itch.io",
  "radio.garden",
  "patatap.com",
  "stars.chromeexperiments.com",
  "flightradar24.com",
  "blitzortung.org",
  "window-swap.com",
  "albumpuritytest.com",
  "busysimulator.com",
  "corpomode.com",
  "iamworking.app",
  "scorchball.tv",
  "poople.io",
  "cringebot3000.com",
  "playdaily.org",
];

const ALLOWED_HOSTS = new Set(BASE_HOSTS.flatMap((h) => [h, "www." + h]));

function isAllowed(urlStr) {
  try {
    const u = new URL(urlStr);
    return ["http:", "https:"].includes(u.protocol) && ALLOWED_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

// Turn any link on a proxied page into a link back through this proxy.
function proxify(base, link) {
  try {
    if (/^(#|javascript:|mailto:|data:)/i.test(link)) return link;
    const abs = new URL(link, base).href;
    return "/go?url=" + encodeURIComponent(abs);
  } catch {
    return link;
  }
}

app.get("/", (req, res) => {
  const links = BASE_HOSTS
    .map((h) => `<li><a href="/go?url=${encodeURIComponent("https://" + h + "/")}">${h}</a></li>`)
    .join("");
  res.send(`<h1>Fun sites proxy is running</h1><ul>${links}</ul>`);
});

app.get("/go", async (req, res) => {
  const target = req.query.url;
  if (!target || !isAllowed(target)) {
    return res.status(403).send("That site isn't on the allowed list.");
  }

  try {
    const upstream = await fetch(target, {
      redirect: "manual", // handle redirects ourselves so they can't escape the allowlist
      headers: { "User-Agent": "Mozilla/5.0 (compatible; FunSitesProxy/1.0)" },
    });

    const location = upstream.headers.get("location");
    if (upstream.status >= 300 && upstream.status < 400 && location) {
      const next = new URL(location, target).href;
      if (!isAllowed(next)) return res.status(403).send("Redirect to a non-allowed site blocked.");
      return res.redirect("/go?url=" + encodeURIComponent(next));
    }

    const type = upstream.headers.get("content-type") || "application/octet-stream";
    res.status(upstream.status).set("Content-Type", type);

    if (type.includes("text/html")) {
      const $ = cheerio.load(await upstream.text());
      const rewrite = (selector, attr) =>
        $(selector).each((_, el) => {
          const v = $(el).attr(attr);
          if (v) $(el).attr(attr, proxify(target, v));
        });

      rewrite("a[href]", "href");
      rewrite("link[href]", "href");
      rewrite("script[src]", "src");
      rewrite("img[src]", "src");
      rewrite("source[src]", "src");
      rewrite("iframe[src]", "src");
      rewrite("form[action]", "action");
      res.send($.html());
    } else {
      // images, CSS, JS, etc. pass through untouched
      res.send(Buffer.from(await upstream.arrayBuffer()));
    }
  } catch (err) {
    res.status(502).send("Couldn't reach that site.");
  }
});

app.listen(PORT, () => console.log(`Proxy running on port ${PORT}`));
