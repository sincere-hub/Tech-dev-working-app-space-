import { useEffect, useState } from "react";

const BASE = import.meta.env.BASE_URL;
const LAST_PHOTO = "techdev-last-intro-wallpaper";

function getPeriod() {
  const hour = new Date().getHours();

  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 19) return "evening";

  return "night";
}

function shuffle(items) {
  const copy = [...items];

  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }

  return copy;
}

export default function MobileIntroWallpaper() {
  const [photos, setPhotos] = useState([]);
  const [index, setIndex] = useState(0);
  const [loadedId, setLoadedId] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function prepareWallpaper() {
      try {
        const period = getPeriod();

        const response = await fetch(
          BASE + "chat-wallpapers/" + period + ".json",
          {
            signal: controller.signal,
            cache: "default"
          }
        );

        if (!response.ok) {
          throw new Error("Wallpaper catalogue unavailable");
        }

        const data = await response.json();

        // Use the existing mobile-sized photographs.
        // Avoid downloading large 4K images.

        const valid = data.filter(photo => {
          try {
            const url = new URL(photo.url);

            return (
              photo.id &&
              url.protocol === "https:" &&
              [
                "upload.wikimedia.org",
                "thumb.wikimedia.org"
              ].includes(url.hostname) &&
              /\/\d+px-/.test(url.pathname)
            );
          } catch {
            return false;
          }
        });

        let previous = "";

        try {
          previous = localStorage.getItem(LAST_PHOTO);
        } catch {}

        const fresh = valid.filter(
          photo => photo.id !== previous
        );

        const selected = shuffle(
          fresh.length ? fresh : valid
        );

        if (!controller.signal.aborted) {
          
    // TD_INTRO_HD_PHOTOS
    const connection = navigator.connection;

    const slowConnection =
      connection?.saveData ||
      /^(slow-2g|2g|3g)$/.test(
        connection?.effectiveType || ""
      );

    const hdPhotos = selected.flatMap(photo => {
      const original = new URL(photo.url);

      const currentWidth = Number(
        original.pathname.match(/\/(\d+)px-/)?.[1]
      );

      const nativeWidth =
        Number(photo.originalWidth) ||
        currentWidth;

      const preferred = slowConnection
        ? [960, 500]
        : [1920, 1280, 960, 500];

      const urls = preferred
        .filter(width => width <= nativeWidth)
        .map(width => {
          const url = new URL(original.href);

          url.pathname = url.pathname.replace(
            /\/\d+px-/,
            "/" + width + "px-"
          );

          url.search = "";

          return url.href;
        });

      return [...new Set([...urls, photo.url])]
        .map(url => ({ ...photo, url }));
    });

    setPhotos(hdPhotos);
    
        }

      } catch (error) {
        if (error.name !== "AbortError") {
          console.warn("Intro wallpaper:", error.message);
        }
      }
    }

    prepareWallpaper();

    return () => controller.abort();

  }, []);

  const photo = photos[index];

  const ready = Boolean(
    photo && loadedId === photo.id
  );

  function markLoaded() {
    setLoadedId(photo.id);

    try {
      localStorage.setItem(LAST_PHOTO, photo.id);
    } catch {}
  }

  return (
    <>
      <div
        className="td-intro-backdrop td-mobile-wallpaper"
        aria-hidden="true"
      >
        {photo && (
          <img
            key={photo.url}
            src={photo.url}
            alt=""
            draggable={false}
            decoding="async"
            loading="eager"
            referrerPolicy="no-referrer"
            onLoad={markLoaded}
            onError={() => setIndex(i => i + 1)}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center",
              opacity: ready ? 1 : 0,
              transform: "none",
              filter: "none"
            }}
          />
        )}
      </div>

      
    </>
  );
}
