import fs from "node:fs";
import { spawnSync } from "node:child_process";

const scenes = JSON.parse(
  fs.readFileSync("src/intro-video-catalog.json", "utf8")
);

for (const scene of scenes) {

  const input =
    `public/intro-media/${scene.id}-desktop.mp4`;

  const output =
    `public/intro-media/${scene.id}-mobile-smooth-v3.mp4`;

  console.log(`Optimising ${scene.id}...`);

  const result = spawnSync(
    process.env.FFMPEG_PATH || "ffmpeg",
    [
      "-hide_banner",
      "-loglevel", "error",
      "-y",
      "-i", input,
      "-an",
      "-vf",
      "crop=2*trunc(min(iw\\,ih*9/16)/2):2*trunc(min(ih\\,iw*16/9)/2),scale=w=min(432\\,iw):h=-2,fps=24,setsar=1",
      "-c:v", "libx264",
      "-profile:v", "baseline",
      "-level:v", "3.0",
      "-preset", "fast",
      "-crf", "23",
      "-maxrate", "650k",
      "-bufsize", "1300k",
      "-pix_fmt", "yuv420p",
      "-g", "48",
      "-bf", "0",
      "-movflags", "+faststart",
      output
    ],
    { stdio: "inherit" }
  );

  if (result.status !== 0) {
    throw new Error(`Encoding failed: ${scene.id}`);
  }

  console.log(
    `Completed: ${scene.id} — ${
      (fs.statSync(output).size / 1024 / 1024).toFixed(2)
    } MB`
  );
}

// Update mobile videos without changing desktop videos.

const file = "src/ExpandedIntroBackdrop.jsx";
let source = fs.readFileSync(file, "utf8");

const updated = source.replace(
  /\$\{scene\.id\}-\$\{quality\}(-v2)?\.mp4/g,
  (_, suffix = "") =>
    '${scene.id}-${mobile ? "mobile-smooth-v3" : "desktop' +
    suffix + '"}.mp4'
);

if (updated !== source) {
  fs.writeFileSync(file, updated);
} else if (!source.includes("mobile-smooth-v3")) {
  throw new Error("Could not locate intro video URL.");
}

console.log("Mobile intro optimisation completed.");
