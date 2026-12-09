import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
const ffprobe = process.env.FFPROBE_PATH || "ffprobe";
const directory = "public/intro-media";

const scenes = JSON.parse(
  fs.readFileSync(
    "src/intro-video-catalog.json", "utf8"
  )
);

function run(command, args) {
  const result = spawnSync(command, args, {
    stdio: "inherit"
  });

  if (result.status !== 0) {
    throw new Error(`Failed: ${command}`);
  }
}

run(ffmpeg, ["-version"]);

for (const scene of scenes) {

  const source = path.join(
    directory,
    `${scene.id}-desktop.mp4`
  );

  if (!fs.existsSync(source)) {
    throw new Error(`Missing video: ${source}`);
  }

  const desktop = path.join(
    directory,
    `${scene.id}-desktop-v2.mp4`
  );

  const mobile = path.join(
    directory,
    `${scene.id}-mobile-v2.mp4`
  );

  console.log(`Optimising ${scene.id}...`);

  const probe = spawnSync(ffprobe, [
    "-v", "error",
    "-show_entries", "format=bit_rate",
    "-of", "default=noprint_wrappers=1:nokey=1",
    source
  ], { encoding: "utf8" });

  const bitrate = Number(probe.stdout?.trim());

  // Preserve desktop quality when already efficient.
  if (bitrate > 0 && bitrate <= 2300000) {

    run(ffmpeg, [
      "-hide_banner", "-loglevel", "error",
      "-y", "-i", source,
      "-an",
      "-c:v", "copy",
      "-movflags", "+faststart",
      desktop
    ]);

  } else {

    run(ffmpeg, [
      "-hide_banner", "-loglevel", "error",
      "-y", "-i", source,
      "-an",
      "-c:v", "libx264",
      "-preset", "fast",
      "-crf", "20",
      "-maxrate", "2300k",
      "-bufsize", "4600k",
      "-pix_fmt", "yuv420p",
      "-movflags", "+faststart",
      desktop
    ]);

  }

  // Produce a portrait version from the better source.
  // Avoid stretching low-resolution landscape videos.

  run(ffmpeg, [
    "-hide_banner", "-loglevel", "error",
    "-y", "-i", source,
    "-an",
    "-vf",
    "crop=2*trunc(min(iw\\,ih*9/16)/2):2*trunc(min(ih\\,iw*16/9)/2),setsar=1",
    "-c:v", "libx264",
    "-preset", "fast",
    "-crf", "20",
    "-maxrate", "1400k",
    "-bufsize", "2800k",
    "-pix_fmt", "yuv420p",
    "-movflags", "+faststart",
    mobile
  ]);

  console.log(`Completed: ${scene.id}`);
}

console.log("All intro videos optimised.");
