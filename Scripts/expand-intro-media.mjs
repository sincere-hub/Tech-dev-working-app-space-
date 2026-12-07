import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";

const output = "public/intro-media";
await fs.mkdir(output, { recursive: true });

const scenes = [
  ["forest", "Aerial views of forest in Russia.webm"],
  ["green-hills", "Slovenia - Litija - Hill Sitarjevec Drone DJI Mini.webm"],
  ["aurora", "Aurora borealis timelapse.webm"],
  ["waterfall", "Small waterfall.webm"],
  ["sunrise", "Sunrise time lapse.webm"],
  ["clouds", "Clouds time lapse.webm"],
  ["sunset", "Clouds at sunset (time lapse).webm"],
  ["misty-river", "Misty river 47 seconds.webm"],
  ["garden", "Spring Time in the Park.webm"],
  ["grass", "Wind blowing into grass and plants on a sunny day 2024-05-09.webm"]
];

const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";

if (spawnSync(ffmpeg, ["-version"], {
  stdio: "ignore"
}).status !== 0) {
  throw new Error("FFmpeg is not installed.");
}

const headers = {
  "User-Agent":
    "TechDevWorkforce/1.0 (https://www.techdevsolutions.co.za/)"
};

const catalog = [];

for (const [id, filename] of scenes) {
  console.log(`Preparing ${id}...`);

  const temp = path.join(output, `${id}.source.webm`);

  try {
    const params = new URLSearchParams({
      action: "query",
      titles: `File:${filename}`,
      prop: "imageinfo",
      iiprop: "url|size|extmetadata",
      format: "json"
    });

    const response = await fetch(
      `https://commons.wikimedia.org/w/api.php?${params}`,
      {
        headers,
        signal: AbortSignal.timeout(30000)
      }
    );

    if (!response.ok) {
      throw new Error(`Metadata HTTP ${response.status}`);
    }

    const json = await response.json();
    const page = Object.values(json.query.pages)[0];
    const info = page.imageinfo?.[0];

    if (!info) throw new Error("Video unavailable");

    const metadata = info.extmetadata || {};

    const license =
      metadata.LicenseShortName?.value || "";

    const licenseUrl =
      metadata.LicenseUrl?.value || "";

    if (!/^CC BY(?:-SA)? \d/.test(license)) {
      throw new Error("License requires manual review");
    }

    if (!licenseUrl.startsWith(
      "https://creativecommons.org/"
    )) {
      throw new Error("Missing license information");
    }

    if (info.size > 120 * 1024 * 1024) {
      throw new Error("Source file exceeds download limit");
    }

    const author = (
      metadata.Artist?.value || ""
    ).replace(/<[^>]*>/g, "").trim();

    if (!author) throw new Error("Missing attribution");

    const variants = [
      ["mobile", 960, 540, "1500k"],
      ["desktop", 1920, 1080, "3500k"]
    ];

    const media = await fetch(info.url, {
      headers,
      signal: AbortSignal.timeout(240000)
    });

    if (!media.ok) {
      throw new Error(`Video HTTP ${media.status}`);
    }

    await fs.writeFile(
      temp,
      Buffer.from(await media.arrayBuffer())
    );

    for (const [device, width, height, rate] of variants) {
      const dest = path.join(
        output,
        `${id}-${device}.mp4`
      );

      const filter =
        `scale=${width}:${height}:` +
        "force_original_aspect_ratio=decrease:" +
        "force_divisible_by=2,fps=24";

      const result = spawnSync(ffmpeg, [
        "-hide_banner",
        "-loglevel", "error",
        "-y",
        "-i", temp,
        "-t", "12",
        "-an",
        "-vf", filter,
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "21",
        "-maxrate", rate,
        "-bufsize", rate,
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        dest
      ], { stdio: "inherit" });

      if (result.status !== 0) {
        throw new Error(`Encoding failed: ${device}`);
      }
    }

    catalog.push({
      id,
      title: filename.replace(/\.webm$/i, ""),
      author,
      license,
      licenseUrl,
      source: info.descriptionurl,
      mobile: `${id}-mobile.mp4`,
      desktop: `${id}-desktop.mp4`,
      changes: "Excerpted, resized, muted and re-encoded"
    });

    console.log(`SUCCESS: ${id}`);

  } catch (error) {
    console.warn(`SKIPPED ${id}: ${error.message}`);
  } finally {
    await fs.rm(temp, { force: true });
  }
}

await fs.writeFile(
  path.join(output, "catalog.json"),
  JSON.stringify(catalog, null, 2)
);

console.log(`New videos prepared: ${catalog.length}`);
