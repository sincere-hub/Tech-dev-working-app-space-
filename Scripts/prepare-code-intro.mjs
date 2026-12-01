
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";

if (
    spawnSync(ffmpeg, ["-version"], {
        stdio: "ignore"
    }).status !== 0
) {
    throw new Error("FFmpeg is not available.");
}

const output = path.resolve("public/intro-media");

fs.mkdirSync(output, { recursive: true });

const temp = fs.mkdtempSync(
    path.join(os.tmpdir(), "td-code-intro-")
);

/* Original demonstration code.
   No private application data or credentials. */

const lines = [
    ["// TECHDEV DIGITAL INFRASTRUCTURE", "comment"],
    ['import { Engine } from "./core";', "keyword"],
    ["", "normal"],
    ["const platform = new Engine();", "keyword"],
    ["async function initialize() {", "function"],
    ["    await platform.connect();", "normal"],
    ["    await platform.validate();", "normal"],
    ["    await platform.deploy();", "normal"],
    ["}", "normal"],
    ["", "normal"],
    ["// Building secure digital systems", "comment"],
    ["class DigitalWorkspace {", "keyword"],
    ["    constructor(config) {", "function"],
    ["        this.config = config;", "normal"],
    ["    }", "normal"],
    ["    async synchronize() {", "function"],
    ["        return await this.update();", "normal"],
    ["    }", "normal"],
    ["}", "normal"],
    ["", "normal"],
    ["await initialize();", "keyword"],
    ["// Empower your digital journey", "comment"],
    ["", "normal"],
    ["const status = 'Operational';", "keyword"]
];

const colours = {
    normal: "D7E3ED",
    keyword: "00DFFF",
    function: "81E6B3",
    comment: "638B9D"
};

function assColour(hex) {
    return "&H00" +
        hex.slice(4, 6) +
        hex.slice(2, 4) +
        hex.slice(0, 2);
}

const variants = [
    {
        name: "mobile",
        width: 480,
        height: 854,
        font: 15,
        spacing: 24,
        bitrate: "450k"
    },
    {
        name: "desktop",
        width: 1280,
        height: 720,
        font: 23,
        spacing: 36,
        bitrate: "1000k"
    }
];

try {

    for (const v of variants) {

        const distance = lines.length * v.spacing;

        let ass = `[Script Info]
ScriptType: v4.00+
PlayResX: ${v.width}
PlayResY: ${v.height}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding
`;

        for (const [name, colour] of
            Object.entries(colours)) {

            ass +=
                `Style: ${name},Consolas,${v.font},` +
                `${assColour(colour)},&H00000000,` +
                `&H00000000,&H00000000,` +
                `0,0,0,0,100,100,0,0,1,0,0,7,10,10,10,1\n`;
        }

        ass += `
[Events]
Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text
`;

        const count = Math.ceil(
            (v.height + distance) / v.spacing
        ) + 4;

        for (let i = 0; i < count; i++) {

            const [text, style] =
                lines[i % lines.length];

            const y = i * v.spacing;
            const x = v.name === "mobile" ? 12 : 70;

            if (!text) continue;

            ass +=
                `Dialogue: 0,0:00:00.00,0:00:12.00,` +
                `${style},,0,0,0,,` +
                `{\\an7\\move(${x},${y},${x},` +
                `${y - distance},0,12000)}` +
                `${text}\n`;
        }

        fs.writeFileSync(
            path.join(temp, "code.ass"),
            ass
        );

        const destination = path.join(
            output,
            `code-${v.name}.mp4`
        );

        const result = spawnSync(ffmpeg, [

            "-hide_banner",
            "-loglevel", "error",
            "-y",

            "-f", "lavfi",
            "-i",
            `color=c=0x071322:s=${v.width}x${v.height}:r=24:d=12`,

            "-vf",
            "drawgrid=w=48:h=48:t=1:c=0x17354A@0.25,ass=code.ass",

            "-an",
            "-c:v", "libx264",
            "-preset", "fast",
            "-crf", "27",
            "-maxrate", v.bitrate,
            "-bufsize", v.bitrate,
            "-pix_fmt", "yuv420p",
            "-movflags", "+faststart",

            destination

        ], {
            cwd: temp,
            stdio: "inherit"
        });

        if (result.status !== 0) {
            throw new Error(
                `Could not generate ${v.name} video.`
            );
        }

        console.log("Created:", destination);
    }

} finally {

    fs.rmSync(temp, {
        recursive: true,
        force: true
    });
}

console.log("Animated coding videos ready.");

