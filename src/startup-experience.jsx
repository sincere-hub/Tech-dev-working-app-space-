import { useEffect, useRef, useState } from "react";
import "./startup-experience.css";

const wordmark = `${import.meta.env.BASE_URL}techdev-wordmark.svg`;
const columns = 12;
const rows = 2;

export function StartupWordmark() {
  return (
    <div className="td-startup-wordmark">
      <img
        src={wordmark}
        alt="Tech Dev"
        width={401}
        height={51}
        fetchPriority="high"
        draggable={false}
      />

      <span
        className="td-startup-pixels"
        aria-hidden="true"
        style={{ "--wordmark": `url("${wordmark}")` }}
      >
        {Array.from({ length: columns * rows }, (_, i) => (
          <span
            key={i}
            style={{
              "--px": `${(i % columns) * 100 / (columns - 1)}%`,
              "--py": `${Math.floor(i / columns) * 100 / (rows - 1)}%`,
              "--dx": `${((i * 67) % 101) - 50}px`,
              "--dy": `${((i * 43) % 65) - 32}px`,
              "--delay": `${(i * 53) % 181}ms`,
            }}
          />
        ))}
      </span>
    </div>
  );
}

const avatarCacheKey = "techdev-startup-avatar-v1";

export function clearStartupAvatarCache() {
  try {
    sessionStorage.removeItem(avatarCacheKey);
  } catch {}
}

export function useStartupAvatar(supabase, owner, path) {
  const key =
    owner && typeof path === "string" && path.startsWith(`${owner}/`)
      ? `${owner}:${path}`
      : "";

  const [photo, setPhoto] = useState(null);

  useEffect(() => {
    if (!key) return;

    let active = true;
    let timer;

    function usePhoto(record) {
      if (!active) return;

      const preload = new Image();
      preload.fetchPriority = "high";
      preload.src = record.url;

      setPhoto(record);
      timer = window.setTimeout(
        refresh,
        Math.max(1_000, record.refreshAt - Date.now())
      );
    }

    async function refresh() {
      try {
        const { data, error } = await supabase.storage
          .from("employee-avatars")
          .createSignedUrl(path, 3600);

        if (!active) return;
        if (error || !data?.signedUrl) {
          throw error || new Error("Missing avatar URL");
        }

        const record = {
          key,
          url: data.signedUrl,
          refreshAt: Date.now() + 45 * 60_000,
        };

        try {
          sessionStorage.setItem(avatarCacheKey, JSON.stringify(record));
        } catch {}

        usePhoto(record);
      } catch {
        if (active) timer = window.setTimeout(refresh, 60_000);
      }
    }

    let cached;
    try {
      cached = JSON.parse(sessionStorage.getItem(avatarCacheKey));
    } catch {}

    if (
      cached?.key === key &&
      typeof cached.url === "string" &&
      cached.refreshAt > Date.now()
    ) {
      usePhoto(cached);
    } else {
      refresh();
    }

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [key, path, supabase]);

  return photo?.key === key ? photo.url : "";
}
const introScenes = [
    {
        id: "code",
        title: "TechDev Digital Infrastructure",
        author: "TechDev",
        source: null,
        license: null
    },

    {
        id: "flowers",
        title: "Purple flowers",
        author: "YouTube Editor",
        source: "Purple_flowers.webm",
        license: "3.0"
    },
    {
        id: "lightning",
        title: "Lightning strike",
        author: "Bill",
        source: "Lightning_Strike_(video).webm",
        license: "2.0"
    },
    {
        id: "bloom",
        title: "Flower blooming",
        author: "Ajith Samuel",
        source: "Time-lapse_of_a_flower_blooming.webm",
        license: "3.0"
    },
    {
        id: "waves",
        title: "Ocean waves",
        author: "MGA Photography",
        source: "Overhead_view_of_waves_on_the_shore.webm",
        license: "3.0"
    }
];

function chooseIntroScene(previous) {

    const options = introScenes.filter(
        scene => scene.id !== previous && scene.id !== "code"
    );

    return options[
        Math.floor(Math.random() * options.length)
    ];
}

export function StartupBackdrop() {

    const [scene, setScene] = useState(() => {

        let previous = "";

        try {
            previous = localStorage.getItem(
                "td-last-intro-scene"
            );
        } catch {}

        return chooseIntroScene(previous);
    });

    const initialScene = useRef(scene.id);
    const video = useRef(null);

    const [ready, setReady] = useState(false);
    const [failed, setFailed] = useState(false);

    const [mobile] = useState(() =>
        window.matchMedia("(max-width: 767px)").matches
    );

    const [reduced] = useState(() =>
        window.matchMedia(
            "(prefers-reduced-motion: reduce)"
        ).matches ||
        navigator.connection?.saveData === true
    );

    useEffect(() => {

        if (reduced) return;

        try {
            localStorage.setItem(
                "td-last-intro-scene",
                initialScene.current
            );
        } catch {}

        const timer = window.setTimeout(() => {

            if (document.hidden) return;

            setReady(false);
            setFailed(false);

            setScene(previous =>
                chooseIntroScene(previous.id)
            );

        }, 7500);

        return () => window.clearTimeout(timer);

    }, [scene, reduced]);

    useEffect(() => {

        function updatePlayback() {

            if (!video.current) return;

            if (document.hidden || reduced) {
                video.current.pause();
            } else {
                video.current.play().catch(() => {});
            }
        }

        document.addEventListener(
            "visibilitychange",
            updatePlayback
        );

        return () =>
            document.removeEventListener(
                "visibilitychange",
                updatePlayback
            );

    }, [scene, reduced]);

    if (reduced) return null;

    const url =
        import.meta.env.BASE_URL +
        "intro-media/" +
        scene.id +
        "-" +
        (mobile ? "mobile" : "desktop") +
        ".mp4";

    return (
        <>
            <div
                className="td-intro-backdrop"
                aria-hidden="true"
            >
                {!failed && (
                    <video
                        key={url}
                        ref={video}
                        src={url}
                        className={ready ? "is-ready" : ""}
                        autoPlay
                        muted
                        loop
                        playsInline
                        preload="auto"
                        disablePictureInPicture
                        onPlaying={() => setReady(true)}
                        onError={() => {
                            setReady(false);
                            setFailed(true);
                        }}
                    />
                )}
            
<StartupCodeOverlay />
</div>

            {ready && !failed && scene.source && (
                <small className="td-intro-credit">
                    <a
                        href={
                            "https://commons.wikimedia.org/wiki/File:" +
                            scene.source
                        }
                        target="_blank"
                        rel="noreferrer"
                    >
                        {scene.title} · {scene.author}
                    </a>
                    {" · "}
                    <a
                        href={
                            "https://creativecommons.org/licenses/by/" +
                            scene.license + "/"
                        }
                        target="_blank"
                        rel="noreferrer"
                    >
                        CC BY {scene.license}
                    </a>
                    {" · Edited"}
                </small>
            )}
        </>
    );
}



/* TD_INTRO_CODE_OVERLAY_V1 */

const startupCodeLines = [
    ["// TECHDEV SOLUTIONS", "comment"],
    ['import { Engine } from "./core";', "keyword"],
    ["const platform = new Engine();", "normal"],
    ["", "normal"],
    ["async function initialize() {", "function"],
    ["    await platform.connect();", "normal"],
    ["    await platform.authenticate();", "normal"],
    ["    await platform.deploy();", "normal"],
    ["}", "keyword"],
    ["", "normal"],
    ["// Secure digital infrastructure", "comment"],
    ["class DigitalWorkspace {", "keyword"],
    ["    constructor(config) {", "function"],
    ["        this.config = config;", "normal"],
    ["    }", "normal"],
    ["", "normal"],
    ["    async synchronize() {", "function"],
    ["        return await this.update();", "normal"],
    ["    }", "normal"],
    ["}", "keyword"],
    ["", "normal"],
    ["const network = new Map();", "keyword"],
    ["await initialize();", "function"],
    ["", "normal"],
    ["// Building digital experiences", "comment"],
    ["const status = 'Operational';", "normal"],
    ["export default DigitalWorkspace;", "keyword"],
    ["", "normal"],
    ["// Empower your digital journey", "comment"]
];

function StartupCodeOverlay() {

    const lines = [
        ...startupCodeLines,
        ...startupCodeLines,
        ...startupCodeLines
    ];

    return (
        <div
            className="td-intro-code-overlay"
            aria-hidden="true"
        >
            <div className="td-intro-code-track">

                {[0, 1].map(group => (

                    <div
                        className="td-intro-code-group"
                        key={group}
                    >

                        {lines.map(([line, colour], index) => (

                            <div
                                className={
                                    "td-intro-code-line td-code-" +
                                    colour
                                }
                                key={index}
                            >

                                <span className="td-code-number">
                                    {String(index + 1).padStart(2, "0")}
                                </span>

                                <span>{line || " "}</span>

                            </div>
                        ))}

                    </div>
                ))}

            </div>
        </div>
    );
}

