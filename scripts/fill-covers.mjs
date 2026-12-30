import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const DATA_PATH = path.resolve("data/albums.json");
const COVERS_DIR = path.resolve("assets/covers");

function decodeHtmlEntities(str) {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

async function fetchAlbumCover(albumUrl) {
  const res = await fetch(albumUrl, {
    redirect: "follow",
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${albumUrl}`);
  }
  const html = await res.text();
  const match =
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);

  if (!match) {
    throw new Error(`og:image not found in ${albumUrl}`);
  }

  // 將預設的 600x315 縮圖參數升級為高解析橫圖
  const rawImageUrl = decodeHtmlEntities(match[1]);
  const hiResUrl = rawImageUrl.replace(/=w\d+-h\d+[^"'&\s]*$/, "=w1470-h828-no");

  const imgRes = await fetch(hiResUrl, { redirect: "follow" });
  if (!imgRes.ok) {
    throw new Error(`HTTP ${imgRes.status} downloading image`);
  }

  const contentType = imgRes.headers.get("content-type") || "";
  const ext = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
  const buffer = Buffer.from(await imgRes.arrayBuffer());
  return { buffer, ext };
}

async function main() {
  const albums = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
  let updated = false;

  fs.mkdirSync(COVERS_DIR, { recursive: true });

  for (const album of albums) {
    if (album.cover || !album.url) continue;
    console.log(`Fetching cover for: ${album.title} (${album.url})`);
    try {
      const { buffer, ext } = await fetchAlbumCover(album.url);
      const hash = crypto.createHash("sha1").update(album.url).digest("hex").slice(0, 8);
      const datePrefix = (album.date || "trip").replace(/[^0-9-]/g, "");
      const filename = `${datePrefix}-${hash}.${ext}`;
      fs.writeFileSync(path.join(COVERS_DIR, filename), buffer);
      album.cover = `./assets/covers/${filename}`;
      updated = true;
      console.log(`Saved ${album.cover}`);
    } catch (err) {
      console.error(`Failed for ${album.title}:`, err.message);
    }
  }

  if (updated) {
    fs.writeFileSync(DATA_PATH, JSON.stringify(albums, null, 2) + "\n", "utf8");
    console.log("Updated data/albums.json");
  } else {
    console.log("No missing covers.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
