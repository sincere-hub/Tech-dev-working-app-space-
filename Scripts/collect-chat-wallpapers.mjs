
import fs from "node:fs";
import path from "node:path";

const TARGET_PER_PERIOD = 10000;

const REQUEST_BUDGET =
  Math.min(
    400,
    Math.max(1, Number(process.argv[2]) || 24)
  );

const DIRECTORY = "public/chat-wallpapers";

const PROGRESS_FILE =
  "scripts/.chat-wallpaper-progress-v6.json";

const API =
  "https://commons.wikimedia.org/w/api.php";

const USER_AGENT =
  "TechDevWorkforceWallpaperCollector/2.0 " +
  "(https://www.techdevsolutions.co.za/)";

const SEARCHES = {

  morning: [

    "sunrise mountain landscape",
    "sunrise lake",
    "morning fog forest",
    "misty meadow",
    "wildflower meadow",
    "morning garden flowers",
    "sunrise ocean",
    "morning dew flowers",
    "sunrise countryside",
    "misty green hills",
    "sunrise national park",
    "early morning river"

  ],

  afternoon: [

    "green mountain landscape",
    "forest waterfall",
    "tropical forest",
    "green meadow",
    "mountain lake",
    "forest river",
    "botanical garden flowers",
    "green countryside",
    "forest hiking landscape",
    "African green mountains",
    "waterfall nature",
    "alpine meadow"

  ],

  evening: [

    "sunset ocean",
    "sunset mountain",
    "sunset lake",
    "golden hour landscape",
    "dramatic sunset clouds",
    "evening countryside",
    "sunset forest",
    "sunset river",
    "African sunset",
    "orange sunset sky",
    "evening mountain landscape",
    "storm clouds sunset"

  ],

  night: [

    'moonlight mountain lake hastemplate:"Quality image"',

    'moonrise clouds mountain landscape',

    'moonlit forest landscape',

    'night sky calm lake reflection',

    'moonlight over ocean clouds',

    'distant lightning mountain landscape',

    'lightning over sea dark clouds',

    'thunderstorm over mountain valley',

    'night thunderstorm countryside',

    'moonlit snow mountains',

    'blue hour mountain lake',

    'night clouds over forest',

    'starry sky mountain reflection',

    'moonrise countryside',

    'distant lightning over ocean',

    'night landscape hastemplate:"Quality image"',

    'moon clouds landscape hastemplate:"Quality image"',

    'storm landscape hastemplate:"Quality image"'

  ]
};

const periods = Object.keys(SEARCHES);

function readJSON(file, fallback) {

  if (!fs.existsSync(file)) return fallback;

  return JSON.parse(
    fs.readFileSync(file, "utf8")
  );
}

function writeJSON(file, data) {

  const temporary = file + ".tmp";

  fs.writeFileSync(
    temporary,
    JSON.stringify(data)
  );

  fs.renameSync(temporary, file);
}

function plain(value) {

  return String(value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const pause = ms =>
  new Promise(resolve => setTimeout(resolve, ms));

fs.mkdirSync(DIRECTORY, {
  recursive: true
});

const catalogue = {};

const known = new Set(
    readJSON(
      "scripts/.night-wallpaper-exclusions.json",
      []
    )
  );

for (const period of periods) {

  const file = path.join(
    DIRECTORY,
    period + ".json"
  );

  catalogue[period] = readJSON(file, []);

  for (const photo of catalogue[period]) {
    known.add(photo.id);
  }

  writeJSON(file, catalogue[period]);
}

const progress = readJSON(
  PROGRESS_FILE,
  { pointer: 0, jobs: {} }
);

const jobs = periods.flatMap(period =>

  SEARCHES[period].map((query, index) => ({

    period,
    query,
    key: period + ":" + index

  }))
);

jobs.sort((a, b) => {

    const indexA = Number(a.key.split(":")[1]);
    const indexB = Number(b.key.split(":")[1]);

    return indexA - indexB ||
      periods.indexOf(a.period) -
      periods.indexOf(b.period);
  });


const requestedPeriod =
  process.env.TD_WALLPAPER_PERIOD;

if (requestedPeriod) {

  if (!periods.includes(requestedPeriod)) {
    throw new Error("Invalid wallpaper period.");
  }

  const selected = jobs.filter(
    job => job.period === requestedPeriod
  );

  jobs.splice(0, jobs.length, ...selected);
}

const rejected = {};

function reject(reason) {

  rejected[reason] =
    (rejected[reason] || 0) + 1;

  return null;
}

function getPhoto(page, period) {

  const info = page.imageinfo?.[0];

  if (!info) return reject("Missing image information");

  if (info.mime !== "image/jpeg") return reject("Not a JPEG photograph");

  if (
    Number(info.width) < 600 ||
    Number(info.height) < 600
  ) {
    return reject("Image resolution too small");
  }

  // Require evidence of a physical camera.

  const originalWidth = Number(info.width);
  const originalHeight = Number(info.height);

  if (
    !Number.isFinite(originalWidth) ||
    !Number.isFinite(originalHeight) ||
    Math.max(originalWidth, originalHeight) < 3840 ||
    Math.min(originalWidth, originalHeight) < 2160
  ) {
    return reject("Below native 4K resolution");
  }

  const cameraMetadata = new Map(

    (info.metadata || []).map(item => [

      String(item.name).toLowerCase(),

      item.value

    ])
  );

  if (
    !(
      cameraMetadata.get("make") &&
      cameraMetadata.get("model")
    ) &&
    !(
      cameraMetadata.get("exposuretime") &&
      cameraMetadata.get("focallength") &&
      cameraMetadata.get("fnumber")
    )
  ) {

    return reject("Missing camera evidence");
  }

  const metadata = info.extmetadata || {};

  const field = name =>
    plain(metadata[name]?.value);

  const licenseUrl = field("LicenseUrl");

  // Accept reusable Creative Commons photographs.

  if (

    !/^https?:\/\/creativecommons\.org\/(?:licenses\/by(?:-sa)?\/|publicdomain\/zero\/)/i
      .test(licenseUrl)

  ) {
    return reject("Unsupported licence");
  }

  const restrictions = field("Restrictions");

  if (
    restrictions &&
    !/^none$/i.test(restrictions)
  ) {
    return reject("Usage restrictions");
  }

  const title = plain(
    page.title?.replace(/^File:/, "")
  );

  const description = [

    title,
    field("ImageDescription"),
    field("Categories")

  ].join(" ");

  // Exclude obvious generated or unsuitable imagery.

  if (

    /\b(ai.generated|artificial intelligence|midjourney|stable diffusion|dall.e|synthetic image|illustration|rendering|screenshot|collage|nudity|pornography|blood|corpse|injury|war)\b/i
      .test(description)

  ) {

    return reject("Excluded content");
  }

  
  if (period === "night") {

    const visualDescription = [

      title,
      field("ImageDescription")

    ].join(" ");

    if (
      /purple|magenta|neon|oversaturated|false.colou?r|infrared|light.painting|plasma.ball|close.up|abstract|composite|photomontage|fireworks|cityscape|street.light|light.pollution|power.line/i
        .test(visualDescription)
    ) {

      return reject("Unsuitable nighttime style");
    }

    if (
      !/mountain|landscape|lake|ocean|sea|forest|valley|cloud|countryside|coast|river|meadow|hill|field/i
        .test(visualDescription)
    ) {

      return reject("Not a scenic nature photograph");
    }

    if (
      /lightning|thunderstorm/i.test(visualDescription) &&
      !/mountain|ocean|sea|lake|forest|valley|countryside|coast|field|landscape/i
        .test(visualDescription)
    ) {

      return reject("Storm without natural scenery");
    }

    if (
      Number(info.width) < 1000 ||
      Number(info.height) < 700
    ) {

      return reject("Insufficient wallpaper resolution");
    }

  }

  const artist =
    field("Attribution") ||
    field("Artist");

  if (!artist) return reject("Missing photographer credit");

  const id = info.sha1;

  if (!id || known.has(id)) return reject("Duplicate or missing hash");

  const url =
    typeof info.thumburl === "string" &&
    info.thumburl.startsWith("//")
      ? "https:" + info.thumburl
      : info.thumburl;

  if (!url || !info.descriptionurl) {
    return reject("Missing image URL");
  }

  try {

    const imageURL = new URL(url);

    if (
      imageURL.protocol !== "https:" ||
      ![
    "upload.wikimedia.org",
    "thumb.wikimedia.org"
  ].includes(imageURL.hostname)
    ) {
      return reject("Unsupported image host");
    }

  } catch {
    return reject("Invalid image URL");
  }

  return {

    id,

    url,

    title,

    artist,

    credit: field("Credit"),

    license: field("LicenseShortName"),

    licenseUrl,

    source: info.descriptionurl,

    originalWidth,
    originalHeight,

    camera: plain(
      cameraMetadata.get("make") + " " +
      cameraMetadata.get("model")
    )

  };
}

let requests = 0;

console.log("Starting nature photograph collection...");

while (requests < REQUEST_BUDGET) {

  const eligible = jobs.some(job =>

    catalogue[job.period].length < TARGET_PER_PERIOD &&

    !progress.jobs[job.key]?.done

  );

  if (!eligible) break;

  const index =
    progress.pointer % jobs.length;

  const job = jobs[index];

  progress.pointer =
    (index + 1) % jobs.length;

  if (
    catalogue[job.period].length >= TARGET_PER_PERIOD ||
    progress.jobs[job.key]?.done
  ) {

    continue;
  }

  const cursor =
    progress.jobs[job.key]?.cursor || {};

  const params = new URLSearchParams({

    action: "query",

    format: "json",

    formatversion: "2",

    generator: "search",

    gsrnamespace: "6",

    gsrlimit: "10",

    gsrsearch:
      (job.query.includes("hastemplate:")
    ? job.query
    : job.query + ' hastemplate:"Quality image"'
  ) + " filetype:bitmap",

    prop: "imageinfo",

    iiprop:
      "url|mime|size|sha1|metadata|extmetadata",

    iiextmetadatafilter:
      "Artist|Attribution|Credit|LicenseUrl|" +
      "LicenseShortName|Restrictions|" +
      "ImageDescription|Categories",

    iiurlwidth: "3840",

    iilimit: "1",

    maxlag: "5",

    ...cursor

  });

  try {

    requests++;

    const response = await fetch(

      API + "?" + params.toString(),

      {

        headers: {
          "User-Agent": USER_AGENT
        },

        signal: AbortSignal.timeout(45000)

      }
    );

    if (!response.ok) {

      console.warn(
        "API stopped with HTTP",
        response.status
      );

      console.warn(
        "Retry-After:",
        response.headers.get("retry-after") ||
        "Not specified"
      );

      break;
    }

    const data = await response.json();

    if (data.error) {

      console.warn(
        "API response:",
        data.error.code,
        data.error.info
      );

      break;
    }

    let added = 0;

    console.log(
      "Search returned:",
      data.query?.pages?.length || 0,
      "candidates"
    );

    for (const page of data.query?.pages || []) {

      if (
        catalogue[job.period].length >= TARGET_PER_PERIOD
      ) {
        break;
      }

      const photo = getPhoto(page, job.period);

      if (!photo) continue;

      known.add(photo.id);

      catalogue[job.period].push(photo);

      added++;
    }

    progress.jobs[job.key] = {

      cursor: data.continue || {},

      done: !data.continue

    };

    writeJSON(

      path.join(
        DIRECTORY,
        job.period + ".json"
      ),

      catalogue[job.period]

    );

    writeJSON(PROGRESS_FILE, progress);

    console.log(

      `[${job.period}]`,

      `Added ${added} photographs.`,

      `${catalogue[job.period].length}/${TARGET_PER_PERIOD}`

    );

    // Sequential requests and a deliberate delay.

    await pause(3000);

  } catch (error) {

    console.warn(
      "Collection paused:",
      error.message
    );

    break;
  }
}

writeJSON(PROGRESS_FILE, progress);

console.log("\n======================================");
console.log(" TECHDEV PHOTOGRAPH COLLECTION");
console.log("======================================");

let total = 0;

for (const period of periods) {

  const count = catalogue[period].length;

  total += count;

  console.log(
    `${period}: ${count}/${TARGET_PER_PERIOD}`
  );
}

console.log(`TOTAL: ${total}/40000`);

console.log(`API requests used: ${requests}`);

console.log(
  "\nRun the collector again to continue."
);

console.log(
  "Existing photographs and search progress are preserved."
);



console.log("\nREJECTION DIAGNOSTICS:");

console.table(rejected);

// TD_COLLECTOR_FIX_V3


// TD_WALLPAPER_HOST_V4

// TD_SCENIC_NIGHT_V5

// TD_ULTRA_HD_V6
