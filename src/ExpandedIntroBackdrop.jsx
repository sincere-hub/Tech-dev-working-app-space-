import MobileIntroWallpaper from "./MobileIntroWallpaper.jsx";
import { useEffect, useRef, useState } from "react";
import scenes from "./intro-video-catalog.json";

const rotationKey =
  "techdev-expanded-intro-index-v1";

function pickVideo() {
  try {
    const index = Number(
      localStorage.getItem(rotationKey) || 0
    );

    if (Number.isSafeInteger(index) && index >= 0) {
      return index % scenes.length;
    }
  } catch {}

  return 0;
}

function DesktopIntroBackdrop() {
  const videoRef = useRef(null);

  const [index] = useState(pickVideo);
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

  const scene = scenes[index];

  const quality = mobile ? "mobile" : "desktop";

  const url = scene
    ? `${import.meta.env.BASE_URL}intro-media/${scene.id}-${mobile ? "mobile-smooth-v3" : "desktop-v2"}.mp4`
    : "";

  useEffect(() => {
    if (reduced || !scene) return;

    try {
      localStorage.setItem(
        rotationKey,
        String((index + 1) % scenes.length)
      );
    } catch {}
  }, [index, reduced, scene]);

  useEffect(() => {
    const video = videoRef.current;

    if (!video || reduced || failed) return;

    let started = false;
    let stalls = 0;
    let requesting = false;

    video.muted = true;
    video.defaultMuted = true;
    video.playbackRate = 1;

    function bufferedSeconds() {
      for (let i = 0; i < video.buffered.length; i++) {
        if (
          video.buffered.start(i) <= video.currentTime &&
          video.buffered.end(i) >= video.currentTime
        ) {
          return video.buffered.end(i) -
            video.currentTime;
        }
      }

      return 0;
    }

    async function startPlayback() {
      if (
        document.hidden ||
        requesting ||
        !video.paused
      ) return;

      const buffered = bufferedSeconds();

      const required = Number.isFinite(video.duration)
        ? Math.min(3, video.duration)
        : 3;

      const enoughData =
        video.readyState >= 4 ||
        (
          video.readyState >= 3 &&
          buffered >= required - 0.05
        );

      if (!started && !enoughData) return;

      requesting = true;

      try {
        await video.play();
        started = true;

        if (document.hidden) video.pause();
      } catch {
        // Browser may temporarily prevent playback.
      } finally {
        requesting = false;
      }
    }

    function visibilityChanged() {
      if (document.hidden) {
        video.pause();
      } else {
        void startPlayback();
      }
    }

    function onWaiting() {
      if (started && !document.hidden) {
        stalls++;

        console.debug(
          "[TechDev intro] Buffering:",
          bufferedSeconds().toFixed(2),
          "seconds available"
        );
      }
    }

    function onPlaying() {
      started = true;
      setReady(true);
    }

    const events = [
      "loadeddata",
      "canplay",
      "canplaythrough",
      "progress"
    ];

    events.forEach(event =>
      video.addEventListener(event, startPlayback)
    );

    video.addEventListener("playing", onPlaying);
    video.addEventListener("waiting", onWaiting);

    document.addEventListener(
      "visibilitychange",
      visibilityChanged
    );

    void startPlayback();

    return () => {
      const stats = video.getVideoPlaybackQuality?.();

      if (stats) {
        console.info("[TechDev intro performance]", {
          video: scene.id,
          resolution:
            `${video.videoWidth}x${video.videoHeight}`,
          totalFrames: stats.totalVideoFrames,
          droppedFrames: stats.droppedVideoFrames,
          bufferingEvents: stalls
        });
      }

      video.pause();

      events.forEach(event =>
        video.removeEventListener(event, startPlayback)
      );

      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("waiting", onWaiting);

      document.removeEventListener(
        "visibilitychange",
        visibilityChanged
      );
    };
  }, [url, reduced, failed, scene]);

  if (!scene || reduced || failed) return null;

  return (
    <>
      <div
        className="td-intro-backdrop"
        aria-hidden="true"
      >
        <video
          ref={videoRef}
          src={url}
          className={ready ? "is-ready" : ""}
          muted
          loop
          playsInline
          preload="auto"
          disablePictureInPicture
          onError={() => setFailed(true)}
        />
      </div>

      {ready && (
        <small className="td-intro-credit">
          <a
            href={scene.source}
            target="_blank"
            rel="noreferrer"
          >
            {scene.title} · {scene.author}
          </a>
          {" · "}
          <a
            href={scene.licenseUrl}
            target="_blank"
            rel="noreferrer"
          >
            {scene.license}
          </a>
          {" · Edited"}
        </small>
      )}
    </>
  );
}


// TD_MOBILE_PHOTO_INTRO

export default function ExpandedIntroBackdrop() {

  const [mobile] = useState(() =>
    window.matchMedia(
      "(max-width: 767px), (hover: none) and (pointer: coarse)"
    ).matches
  );

  return mobile
    ? <MobileIntroWallpaper />
    : <DesktopIntroBackdrop />;
}
