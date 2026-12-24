import {DevenDigitalFace} from "./DevenIdentity.jsx";
/* TD_MOCHI_CALL_ENHANCEMENTS_V2 */
import {MochiPixelFace,initMochiCall,connectMochiMeter,closeMochiMeter,resumeMochiMeter,collectMochiTranscript,submitMochiSummary} from "./MochiCallEnhancements.jsx";
import {createPortal as createMochiPortal} from "react-dom";
import {useLayoutEffect as useMochiSlotsEffect} from "react";
import { useEffect, useRef, useState } from "react";
import {
  Mic, MicOff, Phone, PhoneOff, Video, VideoOff,
  Square, X
} from "lucide-react";
import { supabase } from "../lib/supabase.js";
import "./MochiMediaTools.css";

const stopTracks = stream =>
  stream?.getTracks().forEach(track => track.stop());

async function invokeMedia(body) {
  const { data, error } = await supabase.functions.invoke(
    "mochi-media", { body }
  );

  if (error) {
    let details;
    try { details = await error.context?.json(); } catch {}
    throw new Error(details?.error || "Deven media could not connect.");
  }

  return data;
}

function waitForIce(peer) {
  if (peer.iceGatheringState === "complete")
    return Promise.resolve();

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      peer.removeEventListener("icegatheringstatechange", check);
      reject(new Error("Call connection timed out."));
    }, 10000);

    function check() {
      if (peer.iceGatheringState !== "complete") return;
      clearTimeout(timer);
      peer.removeEventListener("icegatheringstatechange", check);
      resolve();
    }

    peer.addEventListener("icegatheringstatechange", check);
    check();
  });
}

function dispose(session) {
  closeMochiMeter(session);

  if (!session) return;

  clearTimeout(session.timer);
  clearTimeout(session.closeTimer);

  if (session.recorder) {
    session.recorder.onstop = null;
    session.recorder.ondataavailable = null;

    if (session.recorder.state !== "inactive") {
      try { session.recorder.stop(); } catch {}
    }
  }

  stopTracks(session.mic);
  session.camera?.stop();

  if (!session.closing && session.channel?.readyState === "open") {
    try {
      session.channel.send(JSON.stringify({
        type: "session.close"
      }));
    } catch {}
  }

  session.channel?.close();
  session.peer?.close();

  if (session.url) URL.revokeObjectURL(session.url);
}

export default function MochiMediaTools({userId, 
  disabled, portrait, hasDraft, onVoiceNote, threadId
}) {
  const current = useRef(null);
  const video = useRef(null);
  const remoteAudio = useRef(null);

  const [mode, setMode] = useState("");
  const [phase, setPhase] = useState("");
  const [message, setMessage] = useState("");
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraAvailable, setCameraAvailable] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [noteUrl, setNoteUrl] = useState("");
  // TD_MOCHI_MEDIA_SLOTS_V1
  const mediaRoot = useRef(null);
  const [mediaSlots,setMediaSlots] = useState({});

  useMochiSlotsEffect(() => {
    const panel = mediaRoot.current?.closest(
      "dialog, [role=dialog], .td-mochi-dialog"
    );

    if (!panel) return;

    setMediaSlots({
      panel,
      note: panel.querySelector("[data-td-mo-note-slot]"),
      calls: panel.querySelector("[data-td-mo-call-slot]")
    });
  }, []);


  function finish(session, status = "") {
    if (current.current !== session) return;

    current.current = null;
    dispose(session);

    if (remoteAudio.current)
      remoteAudio.current.srcObject = null;

    if (video.current)
      video.current.srcObject = null;

    setMode("");
    setPhase("");
    setNoteUrl("");
    setMuted(false);
    setCameraOn(false);
    setCameraAvailable(false);
    setCameraBusy(false);
    setMessage(status);
    submitMochiSummary(session)?.catch(()=>{});

  }

  useEffect(() => () => {
    const session = current.current;
    current.current = null;
    submitMochiSummary(session)?.catch(()=>{});
    dispose(session);
  }, []);

  function begin(kind) {
    if (current.current || disabled) return null;

    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage("Microphone access requires HTTPS or localhost.");
      return null;
    }

    const session = { kind };
    current.current = session;

    setMode(kind);
    setPhase("connecting");
    setMessage("");

    return session;
  }

  async function recordNote() {
    if (typeof MediaRecorder === "undefined") {
      setMessage("Voice recording is unavailable in this browser.");
      return;
    }

    const session = begin("note");
    if (!session) return;

    try {
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: true
      });

      if (current.current !== session) {
        stopTracks(mic);
        return;
      }

      session.mic = mic;

      const formats = [
        "audio/webm;codecs=opus",
        "audio/mp4",
        "audio/ogg;codecs=opus"
      ];

      const mimeType = formats.find(
        format => MediaRecorder.isTypeSupported(format)
      );

      const recorder = new MediaRecorder(
        mic, mimeType ? { mimeType } : undefined
      );

      session.recorder = recorder;

      const chunks = [];

      recorder.ondataavailable = event => {
        if (event.data.size) chunks.push(event.data);
      };

      recorder.onstop = () => {
        stopTracks(mic);
        clearTimeout(session.timer);

        if (current.current !== session) return;

        session.blob = new Blob(chunks, {
          type: recorder.mimeType || chunks[0]?.type || "audio/webm"
        });

        if (!session.blob.size) {
          finish(session, "No audio was recorded.");
          return;
        }

        session.url = URL.createObjectURL(session.blob);

        setNoteUrl(session.url);
        setPhase("review");
      };

      recorder.onerror = () =>
        finish(session, "Recording failed. Please try again.");

      recorder.start(250);
      setPhase("recording");

      // Prevent accidentally recording indefinitely.
      session.timer = setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, 90000);

    } catch {
      finish(session, "Microphone access was denied or unavailable.");
    }
  }

  async function transcribe(){

      // TD_DEVEN_REAL_VOICE_NOTE_V1

      const session=current.current;

      if(!session?.blob||phase!=="review")return;

      if(!window.confirm(
        "Send this voice note to Deven? "+
        "Your audio will be saved privately and "+
        "processed by OpenAI."
      ))return;

      setPhase("transcribing");
      setMessage("");

      try{

        await onVoiceNote(
          session.blob,
          ()=>{
            finish(session,"");
          }
        );

        if(current.current===session){
          finish(session,"");
        }

      }catch(error){

        if(current.current!==session)return;

        setMessage(error.message||"Could not send voice note.");
        setPhase("review");
      }
    }



  async function startCall(kind) {
    if (kind === "voice" || kind === "video") {
      setMessage("Deven voice and video calls are temporarily unavailable.");
      return;
    }
    if (!window.confirm(
      "Your microphone audio will be processed by OpenAI. " +
      "Camera sharing is optional. A private text call summary will be saved to your account. API charges apply. Continue?"
    )) return;

    const session = begin(kind);
    if (!session) return;
    initMochiCall(session,userId);

    // TD_DEVEN_CALL_THREAD_V1
    if(session.callSummary){
      session.callSummary.threadId=threadId||null;
    }


    try {
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true
        }
      });

      if (current.current !== session) {
        stopTracks(mic);
        return;
      }

      session.mic = mic;

      const peer = new RTCPeerConnection();
      session.peer = peer;

      mic.getAudioTracks().forEach(track =>
        peer.addTrack(track, mic)
      );

      // Negotiate a video sender up front without opening the camera.
      // A voice call can then add a track without reconnecting.
      session.video = peer.addTransceiver("video", { direction: "sendonly" });

      const channel = peer.createDataChannel("oai-events");
      session.channel = channel;

      peer.ontrack = event => {
        if (current.current !== session || !remoteAudio.current) return;

        if (event.track.kind === "audio") {
          const incomingStream = new MediaStream([event.track]);
remoteAudio.current.srcObject = incomingStream;
connectMochiMeter(session,incomingStream);
          remoteAudio.current.play().catch(() =>
            setMessage("Tap play to hear Deven.")
          );
        }
      };

      channel.onmessage = event => {
        if (current.current !== session) return;

        let data;
        try { data = JSON.parse(event.data); } catch { return; }
        collectMochiTranscript(session,data);

        /* TD_DEVEN_VOICE_HANGUP_V1 */

        if(
          data.type==="session.input_transcript.delta" &&
          typeof data.delta==="string" &&
          session.ready &&
          !session.closing
        ){

          session.devenCommandIds ||= new Set();

          const duplicate=
            data.event_id &&
            session.devenCommandIds.has(data.event_id);

          if(!duplicate){

            if(data.event_id){
              session.devenCommandIds.add(data.event_id);
            }

            if(session.devenCommandIds.size>200){
              session.devenCommandIds.clear();
            }

            const now=Date.now();

            if(now-(session.devenCommandTime||0)>2300){
              session.devenCommandText="";
            }

            session.devenCommandTime=now;

            session.devenCommandText=(
              (session.devenCommandText||"")+
              data.delta
            ).slice(-300);

            clearTimeout(session.devenCommandTimer);

            // Wait for the employee to finish speaking.

            session.devenCommandTimer=setTimeout(()=>{

              if(
                current.current!==session ||
                session.closing ||
                !session.ready
              )return;

              const command=(
                session.devenCommandText||""
              )
                .toLowerCase()
                .replace(/[.,!?;:]/g," ")
                .replace(/\s+/g," ")
                .trim();

              session.devenCommandText="";

              const endRequested=
                /^(?:(?:hey|okay|ok)\s+)?(?:deven\s+)?(?:(?:please|can you|could you|would you|you can)\s+)?(?:(?:end|stop|finish|close)\s+(?:(?:the|this|our|my)\s+)?(?:(?:voice|video)\s+)?call|hang up(?: the call)?|disconnect from (?:the|this) call)(?:\s+(?:now|please|deven|thanks|thank you))*$/.test(command);

              if(endRequested){

                setMessage("Ending call at your request.");

                // Reuse the existing call closing procedure.
                endCall();
              }

            },1700);
          }
        }




        if (data.type === "session.started") {
          clearTimeout(session.timer);

          session.ready = true;
          setPhase("live");

          const canShareCamera = session.video?.currentDirection === "sendonly";
          setCameraAvailable(canShareCamera);
          setMessage(canShareCamera ? "" : "Camera unavailable. You can continue by voice.");

        } else if (data.type === "session.closed") {
          finish(session, "Call ended.");

        } else if (data.type === "error") {
          setMessage("Deven encountered a call error.");
        }
      };

      channel.onclose = () => finish(
        session, session.closing ? "Call ended." : "Call disconnected."
      );

      peer.onconnectionstatechange = () => {
        if (["failed", "closed", "disconnected"].includes(peer.connectionState))
          finish(session, "Call disconnected.");
      };

      session.timer = setTimeout(() =>
        finish(session, "Call connection timed out."), 50000
      );

      await peer.setLocalDescription(await peer.createOffer());
      await waitForIce(peer);

      if (current.current !== session) return;

      const data = await invokeMedia({
        action: "call",
        mode: kind,
        consent: true,
        sdp: peer.localDescription.sdp
      });

      if (current.current !== session) return;

      await peer.setRemoteDescription({
        type: "answer",
        sdp: data.sdp
      });

    } catch (error) {
      finish(session, error.message || "Could not start the call.");
    }
  }

  function cameraContext(session, content) {
    if (session.channel?.readyState !== "open") return;

    session.channel.send(JSON.stringify({
      type: "session.thinking.append",
      event_id: crypto.randomUUID(),
      delegation_id: null,
      content
    }));
  }

  async function switchCamera() {
    const session = current.current;

    if (!session?.ready || !cameraAvailable || session.closing || session.cameraBusy) return;

    session.cameraBusy = true;
    setCameraBusy(true);

    try {
      if (session.camera) {
        session.camera.stop();
        session.camera = null;

        if (video.current) video.current.srcObject = null;
        setCameraOn(false);
        setMode("voice");

        await session.video.sender.replaceTrack(null);

        cameraContext(session,
          "The camera is off. Earlier images are history.");
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 15, max: 24 }
        },
        audio: false
      });

      const track = stream.getVideoTracks()[0];

      if (current.current !== session || session.closing) {
        stopTracks(stream);
        return;
      }

      session.camera = track;

      await session.video.sender.replaceTrack(track);

      if (current.current !== session || session.closing) {
        stopTracks(stream);
        return;
      }

      if (video.current) video.current.srcObject = stream;

      setCameraOn(true);
      setMode("video");
      if (session.callSummary) session.callSummary.mode = "video";
      setMessage("");

      cameraContext(session, "The employee is sharing their live camera.");

      track.onended = () => {
        if (current.current !== session || session.camera !== track) return;

        session.camera = null;
        session.video.sender.replaceTrack(null).catch(() => {});

        if (video.current) video.current.srcObject = null;
        setCameraOn(false);
        setMode("voice");

        cameraContext(session, "Camera sharing has stopped.");
      };

    } catch {
      session.camera?.stop();
      session.camera = null;
      if (current.current === session) {
        setCameraOn(false);
        setMessage("Could not share camera. Voice is still available.");
      }
    } finally {
      session.cameraBusy = false;
      if (current.current === session) setCameraBusy(false);
    }
  }

  function toggleMute() {
    const session = current.current;
    if (!session?.mic) return;

    const next = !muted;

    session.mic.getAudioTracks().forEach(track => {
      track.enabled = !next;
    });

    setMuted(next);
  }

  function endCall() {
    const session = current.current;
    if (!session) return;

    stopTracks(session.mic);
    session.camera?.stop();
    session.camera = null;
    setCameraOn(false);

    if (video.current) video.current.srcObject = null;

    if (session.ready && session.channel?.readyState === "open") {
      session.closing = true;
      setPhase("ending");

      session.closeTimer = setTimeout(
        () => finish(session, "Call ended."), 3000
      );

      try {
        session.channel.send(JSON.stringify({
          type: "session.close"
        }));
      } catch {
        finish(session, "Call ended.");
      }
    } else {
      finish(session, "Call cancelled.");
    }
  }

  return <div ref={mediaRoot} className="td-mo-media">
    
    {!mode && mediaSlots.note && createMochiPortal(
      <button
        type="button"
        disabled={disabled}
        onClick={recordNote}
        className="td-mo-note-icon"
        aria-label="Record voice note"
        title="Record voice note"
      >
        <Mic size={20}/>
      </button>,
      mediaSlots.note
    )}

    {false && !mode && mediaSlots.calls && createMochiPortal(
      <details
        className="td-mo-call-picker"
        onBlur={e=>{
          if (!e.currentTarget.contains(e.relatedTarget))
            e.currentTarget.open=false;
        }}
        onKeyDown={e=>{
          if(e.key==="Escape" && e.currentTarget.open){
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.open=false;
          }
        }}
      >
        <summary aria-label="Call Deven" title="Call Deven">
          <Phone size={19}/>
          <span aria-hidden="true">⌄</span>
        </summary>

        <div className="td-mo-call-dropdown">
          <button
            type="button"
            disabled={disabled}
            onClick={e=>{
              e.currentTarget.closest("details").open=false;
              startCall("voice");
            }}
          >
            <Phone size={17}/> Voice call
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={e=>{
              e.currentTarget.closest("details").open=false;
              startCall("video");
            }}
          >
            <Video size={17}/> Video call
          </button>
        </div>
      </details>,
      mediaSlots.calls
    )}


    {mode === "note" && <div className="td-mo-note">
      <strong>
        {phase === "recording" ? "Recording voice note…" :
          phase === "connecting" ? "Opening microphone…" :
          phase === "transcribing" ? "Sending voice note…" :
          "Review your voice note"}
      </strong>

      {noteUrl && <audio controls src={noteUrl}/>}

      <div className="td-mo-media-actions">
        {phase === "recording" && <button type="button"
          onClick={() => {
            if (current.current?.recorder?.state === "recording")
              current.current.recorder.stop();
          }}>
          <Square size={15}/> Stop
        </button>}

        {phase === "review" && <button type="button" onClick={transcribe}>
          Send voice note
        </button>}

        <button type="button"
          onClick={() => finish(current.current)}>
          <X size={16}/> Cancel
        </button>
      </div>
    </div>}

    {mediaSlots.panel && ["voice", "video"].includes(mode) && createMochiPortal(
      <section className="td-mo-call" aria-label="Deven call">
        <div className="td-mo-call-top">
          <span aria-live="polite">{cameraOn ? "Video call" : "Voice call"}</span>
          <span>{phase === "live" ? "● Connected" : "Connecting…"}</span>
        </div>

        <div className="td-mo-call-body">
          <div className="td-mo-call-avatar">{mode==="video"?<DevenDigitalFace sessionRef={current}/>:portrait}</div>
          <h2>Deven</h2>
          <p>{phase === "live" ? "I'm listening." :
            phase === "ending" ? "Ending call…" : "Connecting to Deven…"}</p>

          <video ref={video} autoPlay playsInline muted
            className={cameraOn ? "td-mo-camera" : "td-mo-camera hidden"}/>

          {cameraOn && <small>● Live camera sharing</small>}

          <audio onPlay={()=>resumeMochiMeter(current.current)} ref={remoteAudio} autoPlay controls/>

          {message && <p role="status">{message}</p>}
        </div>

        <div className="td-mo-media-actions td-mo-call-controls">
          <button type="button" disabled={phase !== "live"} onClick={toggleMute}
            aria-label={muted ? "Unmute" : "Mute"} title={muted ? "Unmute" : "Mute"}>
            {muted ? <MicOff aria-hidden="true"/> : <Mic aria-hidden="true"/>}
          </button>

          <button type="button"
            disabled={phase !== "live" || !cameraAvailable || cameraBusy}
            aria-label={cameraOn ? "Switch to voice" : "Switch to video"}
            title={cameraOn ? "Switch to voice (camera off)" :
              cameraAvailable ? "Switch to video (share camera)" : "Camera unavailable"}
            onClick={switchCamera}>
            {cameraOn ? <VideoOff aria-hidden="true"/> : <Video aria-hidden="true"/>}
          </button>

          <button type="button" className="td-mo-end"
            aria-label="End call" title="End call"
            disabled={phase === "ending"} onClick={endCall}>
            <PhoneOff aria-hidden="true"/>
          </button>
        </div>
      </section>,
      mediaSlots.panel
    )}

    {message && !["voice", "video"].includes(mode) &&
      <p className="td-mo-media-status" role="status">{message}</p>}
  </div>;
}
