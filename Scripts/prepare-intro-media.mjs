
import {
    mkdir,
    mkdtemp,
    readFile,
    writeFile,
    rm,
    stat
} from "node:fs/promises";

import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

const scenes = [
    [
        "flowers",
        "Purple_flowers.webm",
        "YouTube Editor",
        "3.0"
    ],
    [
        "lightning",
        "Lightning_Strike_(video).webm",
        "Bill",
        "2.0"
    ],
    [
        "bloom",
        "Time-lapse_of_a_flower_blooming.webm",
        "Ajith Samuel",
        "3.0"
    ],
    [
        "waves",
        "Overhead_view_of_waves_on_the_shore.webm",
        "MGA Photography",
        "3.0"
    ]
];

const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";

if (
    spawnSync(ffmpeg, ["-version"], {
        stdio: "ignore"
    }).status !== 0
) {
    throw new Error("FFmpeg is not installed.");
}

const output = resolve("public/intro-media");

await mkdir(output, { recursive: true });

const temp = await mkdtemp(
    join(tmpdir(), "techdev-intro-")
);

try {

    for (const [id, filename] of scenes) {

        const variants = [
            ["mobile", 480, "450k", "700k"],
            ["desktop", 960, "1000k", "1500k"]
        ];

        const missing = [];

        for (const variant of variants) {

            const info = await stat(
                join(output, `${id}-${variant[0]}.mp4`)
            ).catch(() => null);

            if (!info || info.size < 1024) {
                missing.push(variant);
            }
        }

        if (!missing.length) {
            console.log("Already prepared:", id);
            continue;
        }

        const hash = createHash("md5")
            .update(filename)
            .digest("hex");

        const url =
            "https://upload.wikimedia.org/wikipedia/commons/" +
            hash[0] + "/" +
            hash.slice(0, 2) + "/" +
            encodeURIComponent(filename);

        console.log("Downloading:", id);

        let buffer;

        for (let attempt = 0; attempt < 3; attempt++) {

            try {

                const response = await fetch(url, {
                    headers: {
                        "User-Agent":
                            "TechDevWorkforceIntroMedia/1.0"
                    },
                    signal: AbortSignal.timeout(180000)
                });

                if (!response.ok) {
                    throw new Error(
                        `Download failed: ${response.status}`
                    );
                }

                buffer = Buffer.from(
                    await response.arrayBuffer()
                );

                if (
                    buffer.length < 1024 ||
                    buffer.readUInt32BE(0) !== 0x1a45dfa3
                ) {
                    throw new Error("Invalid WebM footage");
                }

                break;

            } catch (error) {

                buffer = undefined;

                if (attempt === 2) throw error;

                await new Promise(resolve =>
                    setTimeout(resolve, 3000 * (attempt + 1))
                );
            }
        }

        const input = join(temp, `${id}.webm`);

        await writeFile(input, buffer);

        for (
            const [device, width, bitrate, maxrate]
            of missing
        ) {

            const destination = join(
                output,
                `${id}-${device}.mp4`
            );

            const working = join(
                temp,
                `${id}-${device}.mp4`
            );

            const filter =
                `scale=w='min(iw,${width})':h=-2,fps=24` +
                (
                    id === "lightning"
                    ? ",eq=brightness=-0.12:contrast=0.65"
                    : ""
                );

            const result = spawnSync(ffmpeg, [
                "-hide_banner",
                "-loglevel", "error",
                "-y",
                "-i", input,
                "-t", "10",
                "-an",
                "-vf", filter,
                "-c:v", "libx264",
                "-preset", "fast",
                "-pix_fmt", "yuv420p",
                "-crf", "27",
                "-b:v", bitrate,
                "-maxrate", maxrate,
                "-bufsize", maxrate,
                "-movflags", "+faststart",
                working
            ], {
                stdio: "inherit"
            });

            if (result.status !== 0) {
                throw new Error(
                    `Compression failed: ${id}-${device}`
                );
            }

            await writeFile(
                destination,
                await readFile(working)
            );

            console.log(
                "Created:",
                `${id}-${device}.mp4`
            );
        }
    }

    const credits = scenes.map(
        ([id, filename, author, license]) =>
            `${id}\n` +
            `Author: ${author}\n` +
            `Source: https://commons.wikimedia.org/wiki/File:${filename}\n` +
            `License: CC BY ${license}\n` +
            `https://creativecommons.org/licenses/by/${license}/\n` +
            `Changes: resized, compressed, muted and excerpted` +
            (id === "lightning" ? ", darkened" : "")
    ).join("\n\n");

    await writeFile(
        join(output, "CREDITS.txt"),
        credits
    );

    console.log("All intro backgrounds prepared.");

} finally {

    await rm(temp, {
        recursive: true,
        force: true
    });
}

