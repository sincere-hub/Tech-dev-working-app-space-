import { supabase } from "./supabase.js";

import { useEffect, useState } from "react";

const BASE = import.meta.env.BASE_URL;

function getPeriod(date) {

  const hour = date.getHours();

  if (hour >= 5 && hour < 12) {
    return "morning";
  }

  if (hour >= 12 && hour < 17) {
    return "afternoon";
  }

  if (hour >= 17 && hour < 19) {
    return "evening";
  }

  return "night";
}

function getSlot(date) {

  return [
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    date.getHours(),
    Math.floor(date.getMinutes() / 30)
  ].join("-");
}

function loadPhoto(url) {

  return new Promise(resolve => {

    const image = new Image();

    image.referrerPolicy = "no-referrer";

    const timer = setTimeout(() => {
      image.onload = null;
      image.onerror = null;
      image.src = "";
      resolve(false);
    }, 8000);

    image.onload = () => {
      clearTimeout(timer);
      resolve(true);
    };

    image.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };

    image.src = url;
  });
}




function wallpaperCandidates(photo) {
    const original = new URL(photo.url);

    if (
        original.protocol !== "https:" ||
        !["upload.wikimedia.org", "thumb.wikimedia.org"]
            .includes(original.hostname)
    ) return [];

    const mobile = window.matchMedia(
        "(max-width: 767px)"
    ).matches;

    const connection = navigator.connection;

    const reducedData =
        connection?.saveData ||
        /^(slow-2g|2g|3g)$/.test(
            connection?.effectiveType || ""
        );

    const maximum = reducedData
        ? 500
        : mobile
          ? Math.min(
              1920,
              Math.max(
                1280,
                Math.ceil(
                  Math.max(
                    window.innerWidth,
                    window.innerHeight
                  ) *
                  Math.min(window.devicePixelRatio||1,2)
                )
              )
            )
          : 3840;

    const current = original.pathname.match(
        /\/(\d+)px-[^/]+$/
    );

    const nativeWidth =
        Number(photo.originalWidth) || 0;

    const candidates = [];

    function add(value) {
        const url = new URL(value);
        url.search = "";
        candidates.push(url.href);

        url.hostname =
            url.hostname === "thumb.wikimedia.org"
            ? "upload.wikimedia.org"
            : "thumb.wikimedia.org";

        candidates.push(url.href);
    }

    if (current && original.pathname.includes("/thumb/")) {
        for (const width of [3840,2560,1920,1600,1280,960,500,330,250]) {
            if (width > maximum) continue;
            if (nativeWidth && width > nativeWidth) continue;

            const url = new URL(original);
            url.pathname = url.pathname.replace(
                /\/\d+px-([^/]+)$/,
                "/" + width + "px-$1"
            );

            add(url.href);
        }

        if (Number(current[1]) <= maximum) {
            add(original.href);
        }
    } else {
        const match = original.pathname.match(
            /^\/wikipedia\/commons\/([a-f0-9]\/[a-f0-9]{2})\/([^/]+)$/i
        );

        if (
            match &&
            nativeWidth > maximum &&
            /\.(jpe?g|png|webp)$/i.test(match[2])
        ) {
            const url = new URL(original);

            url.pathname =
                "/wikipedia/commons/thumb/" +
                match[1] + "/" + match[2] + "/" +
                maximum + "px-" + match[2];

            add(url.href);
        } else {
            add(original.href);
        }
    }

    return [...new Set(candidates)];
}

async function loadBestWallpaper(photo) {
    const urls = wallpaperCandidates(photo);

    for (let i = 0; i < urls.length; i += 2) {
        const result = await Promise.any(
            urls.slice(i, i + 2).map(async url => {
                if (await loadPhoto(url)) return url;
                throw new Error("Wallpaper unavailable");
            })
        ).catch(() => null);

        if (result) return result;
    }

    return null;
}

// TD_UNIQUE_WALLPAPERS_V7

function shufflePhotos(items) {

  const copy = items.slice();

  for (let i=copy.length-1;i>0;i--) {

    const j = Math.floor(
      Math.random()*(i+1)
    );

    [copy[i],copy[j]] =
      [copy[j],copy[i]];

  }

  return copy;

}

export default function useNatureWallpapers(

  chatRoot,
  userId

) {

  const [credit,setCredit] =
    useState(null);

  useEffect(()=>{

    if (!userId) return;

    const collections = new Map();

    let stopped = false;

    let generation = 0;

    let lastSlot = "";

    let retryAt = 0;

    async function getCollection(period) {

      if (collections.has(period)) {

        return collections.get(period);

      }

      const response = await fetch(

        BASE+"chat-wallpapers/"+period+".json",

        {cache:"no-cache"}

      );

      if (!response.ok) {

        throw new Error(
          "Wallpaper catalogue unavailable"
        );

      }

      const data = await response.json();

      const valid = new Map();

      for (const photo of (
        Array.isArray(data) ? data : []
      )) {

        try {

          const url = new URL(photo.url);

          if (

            /^[a-z0-9]{20,64}$/.test(photo.id) &&

            url.protocol==="https:" &&

            [
              "upload.wikimedia.org",
              "thumb.wikimedia.org"
            ].includes(url.hostname)

          ) {

            valid.set(photo.id,photo);

          }

        } catch {

          // Ignore invalid catalogue records.

        }

      }

      const photos = Array.from(
        valid.values()
      ).slice(0,10000);

      if (photos.length) {

        collections.set(period,photos);

      }

      return photos;

    }

    function clearWallpaper() {

      const root = chatRoot.current;

      if (root) {

        root.style.removeProperty(
          "--td-chat-wallpaper"
        );

        delete root.dataset.wallpaperPeriod;

      }

      setCredit(null);

    }

    async function updateWallpaper() {

      if (stopped || document.hidden) {
        return;
      }

      const now = new Date();

      const period = getPeriod(now);

      const slot = getSlot(now);

      if (
        slot===lastSlot ||
        Date.now()<retryAt
      ) {

        return;

      }

      if (!chatRoot.current) return;

      lastSlot = slot;

      const request = ++generation;

      clearWallpaper();

      function isCurrent() {

        return (

          !stopped &&

          generation===request &&

          getSlot(new Date())===slot

        );

      }

      try {

        const photos =
          await getCollection(period);

        if (!isCurrent()) return;

        if (!photos.length) {

          throw new Error(
            "No photographs available"
          );

        }

        const shuffled =
          shufflePhotos(photos);

        const {

          data:photoId,

          error

        } = await supabase.rpc(

          "td_claim_wallpaper_v1",

          {

            p_period:period,

            p_candidates:shuffled.map(
              photo=>photo.id
            )

          }

        );

        if (!isCurrent()) return;

        if (error) throw error;

        if (!photoId) {

          throw new Error(
            "All eligible wallpapers are reserved"
          );

        }

        const photo = photos.find(

          item=>item.id===photoId

        );

        if (!photo) {

          throw new Error(
            "Reserved photograph missing from catalogue"
          );

        }

        const loadedUrl = await loadBestWallpaper(photo);

        if (!isCurrent()) return;

        if (!loadedUrl) {

          throw new Error(
            "Reserved photograph could not load"
          );

        }

        const root = chatRoot.current;

        if (!root) return;

        root.style.setProperty(

          "--td-chat-wallpaper",

          'url("'+loadedUrl+'")'

        );

        root.dataset.wallpaperPeriod =
          period;

        setCredit(photo);

        retryAt = 0;

      } catch (error) {

        if (!isCurrent()) return;

        console.warn(

          "Wallpaper allocation:",

          error.message

        );

        // Retain a plain background rather than
        // assigning an uncontrolled duplicate.

        clearWallpaper();

        lastSlot = "";

        retryAt = Date.now()+60000;

      }

    }

    function refresh() {

      if (!document.hidden) {

        updateWallpaper();

      }

    }

    updateWallpaper();

    const timer = window.setInterval(

      updateWallpaper,

      15000

    );

    window.addEventListener(
      "focus",
      refresh
    );

    window.addEventListener(
      "online",
      refresh
    );

    document.addEventListener(
      "visibilitychange",
      refresh
    );

    return ()=>{

      stopped = true;

      generation++;

      window.clearInterval(timer);

      window.removeEventListener(
        "focus",
        refresh
      );

      window.removeEventListener(
        "online",
        refresh
      );

      document.removeEventListener(
        "visibilitychange",
        refresh
      );

    };

  },[chatRoot,userId]);

  return credit;

}

