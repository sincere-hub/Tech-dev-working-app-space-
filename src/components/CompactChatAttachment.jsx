import { useEffect, useState } from "react";
import {
  Play, Film, Download, X, RefreshCw
} from "lucide-react";

import { createPortal } from "react-dom";
import { useRef } from "react";

import { supabase } from "../lib/supabase.js";

import {
  fileExtension,
  formatFileSize,
  downloadStoredFile
} from "../lib/fileTransfers.js";

import { FileTypeIcon } from "./FileTransferUi.jsx";

import "./compact-chat-attachment.css";

export default function CompactChatAttachment({
  attachment,
  userId
}) {

  const name =
    attachment.file_name ||
    "File attachment";

  const extension = fileExtension(name);

  const mime = attachment.mime || "";

  const isVideo =
    mime.startsWith("video/") ||
    /^(mp4|webm|mov|mkv|avi|m4v)$/.test(extension);

  const [opened, setOpened] = useState(false);
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [mediaReady, setMediaReady] = useState(false);
  const [error, setError] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [retry, setRetry] = useState(0);

  const dialog = useRef(null);

  const type =
    extension === "bin"
      ? "FILE"
      : extension.toUpperCase();

  const size =
    attachment.bytes == null
      ? "Unknown size"
      : formatFileSize(attachment.bytes);

  // Download only after the user requests it.

  async function download() {

    if (downloading) return;

    setDownloading(true);
    setDownloadError("");

    try {

      await downloadStoredFile(
        "td-chat-media",
        attachment.path,
        name,
        userId
      );

    } catch (failure) {

      setDownloadError(
        failure.message || "Download failed. Try again."
      );

    } finally {

      setDownloading(false);

    }
  }

  // Open a dedicated video viewer.

  function openVideo() {

    setUrl("");
    setError("");
    setMediaReady(false);
    setLoading(true);
    setOpened(true);

  }

  useEffect(() => {

    if (!opened || !dialog.current) return;

    dialog.current.showModal();

  }, [opened]);

  // Do not request video data until explicitly opened.

  useEffect(() => {

    if (!opened || !isVideo) return;

    let active = true;
    let timer;

    setLoading(true);
    setMediaReady(false);
    setUrl("");
    setError("");

    const sign = async () => {

      const { data: auth } =
        await supabase.auth.getSession();

      if (
        !auth.session ||
        auth.session.user.id !== userId
      ) {
        throw Error(
          "Please sign in again to open this video."
        );
      }

      const { data, error } = await supabase.storage
        .from("td-chat-media")
        .createSignedUrl(attachment.path, 3600);

      if (error) throw error;

      if (!data?.signedUrl) {
        throw Error("Video link unavailable.");
      }

      return data.signedUrl;

    };

    const timeout = new Promise((_, reject) => {

      timer = setTimeout(
        () => reject(
          Error("Connection timed out. Please retry.")
        ),
        15000
      );

    });

    Promise.race([sign(), timeout])
      .then(signedUrl => {

        if (active) setUrl(signedUrl);

      })
      .catch(failure => {

        if (active) {
          setError(failure.message);
        }

      })
      .finally(() => {

        clearTimeout(timer);

        if (active) {
          setLoading(false);
        }

      });

    return () => {

      active = false;
      clearTimeout(timer);

    };

  }, [
    opened,
    isVideo,
    attachment.path,
    userId,
    retry
  ]);

  // Prevent an endless loading indicator.

  useEffect(() => {

    if (
      !opened ||
      !url ||
      mediaReady ||
      error
    ) return;

    const timer = setTimeout(() => {

      setError(
        "The video is taking too long to load. Retry or download the original file."
      );

    }, 25000);

    return () => clearTimeout(timer);

  }, [opened, url, mediaReady, error]);

  return (
    <>
      <div className="td-compact-attachment">

        <div className="td-compact-attachment-icon">

          {isVideo ? (
            <span className="td-compact-video-icon">
              <Film size={23} strokeWidth={1.7}/>
              <small>{type}</small>
            </span>
          ) : (
            <FileTypeIcon name={name}/>
          )}

        </div>

        <div className="td-compact-attachment-info">

          <strong title={name}>
            {name}
          </strong>

          <small>
            {type}
            {isVideo ? " video" : " file"}
            {" · "}
            {size}
          </small>

          {downloadError && (
            <span
              className="td-compact-error"
              role="alert"
            >
              {downloadError}
            </span>
          )}

        </div>

        <button
          type="button"
          className="td-compact-action"
          disabled={!isVideo && downloading}
          title={
            isVideo
              ? "Play video"
              : "Download file"
          }
          aria-label={
            isVideo
              ? "Play " + name
              : "Download " + name
          }
          onClick={isVideo ? openVideo : download}
        >

          {isVideo
            ? <Play size={18} fill="currentColor"/>
            : <Download size={19}/>}

        </button>

        {!isVideo && downloading && (
          <small role="status" className="td-compact-progress">
            Preparing download…
          </small>
        )}

      </div>

      {opened && createPortal(

        <dialog
          ref={dialog}
          className="td-compact-video-dialog"
          aria-label={name}
          onCancel={event => {

            event.preventDefault();
            setOpened(false);

          }}
        >

          <header>

            <div>
              <strong>{name}</strong>
              <small>{type} video · {size}</small>
            </div>

            <button
              type="button"
              aria-label="Close video"
              onClick={() => setOpened(false)}
            >
              <X size={22}/>
            </button>

          </header>

          {loading && (
            <p role="status">
              Preparing video…
            </p>
          )}

          {error ? (

            <div
              className="td-compact-player-error"
              role="alert"
            >

              <p>{error}</p>

              <button
                type="button"
                onClick={() =>
                  setRetry(value => value + 1)
                }
              >
                <RefreshCw size={16}/>
                Retry video
              </button>

            </div>

          ) : url ? (

            <div className="td-compact-player">

              {!mediaReady && (
                <p role="status">
                  Loading video…
                </p>
              )}

              <video
                key={url}
                src={url}
                controls
                playsInline
                preload="metadata"
                onLoadedMetadata={() =>
                  setMediaReady(true)
                }
                onError={() => setError(
                  "This video could not be played. Download the original file to open it on your device."
                )}
              />

            </div>

          ) : null}

          <div className="td-compact-player-actions">

            <button
              type="button"
              disabled={downloading}
              onClick={download}
            >

              <Download size={17}/>

              {downloading
                ? "Preparing…"
                : "Download original"}

            </button>

          </div>

          {downloadError && (
            <p role="alert">{downloadError}</p>
          )}

        </dialog>,

        document.body

      )}

    </>
  );
}
