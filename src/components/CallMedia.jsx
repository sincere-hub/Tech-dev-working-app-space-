import "./communication-repair.css";
import {useState as useTDMediaState} from "react";
import {
  useLocalParticipant as useTDMediaParticipant,
  MediaDeviceMenu as TDMediaDeviceMenu
} from "@livekit/components-react";
import {
  Mic as TDMic,
  MicOff as TDMicOff,
  Video as TDVideo,
  VideoOff as TDVideoOff
} from "lucide-react";

import { useEffect as useTDControlsEffect } from "react";
import {
  useLocalParticipant as useTDCallParticipant
} from "@livekit/components-react";

/* TD_COMPANY_CALL_MODE_V1 */

function TDCompanyCallMode(){

  const {isCameraEnabled}=useTDCallParticipant();

  return (
    <div className="td-company-call-mode" role="status">
      {isCameraEnabled
        ?"Video enabled · Tap camera to switch to voice"
        :"Voice only · Tap camera to enable video"}
    </div>
  );
}

/* TD_PREMIUM_CALL_MEDIA_V1 */
import {PhoneOff as TDCallLeaveIcon} from "lucide-react";
import {Phone as TDAnswerCall, PhoneOff as TDEndCall} from "lucide-react";

import EmployeeAvatar from "./EmployeeAvatar.jsx";

import {
  useTrackRefContext as tdTrackContext,
  useIsMuted as tdTrackMuted
} from "@livekit/components-react";

import {
  LiveKitRoom,
  GridLayout,
  ParticipantTile,
  RoomAudioRenderer,
  ControlBar,
  StartAudio,
  useTracks,
  useIsRecording,
} from "@livekit/components-react";

import { Track } from "livekit-client";
import "@livekit/components-styles";

const options = {
  adaptiveStream: true,
  dynacast: true,
};

const controls = {
  microphone: true,
  camera: true,
  screenShare: false,
  chat: false,
  leave: false,
};

function Stage({ onLeave, onControlsReady }) {
      useTDControlsEffect(() => {
        onControlsReady?.(true);

        return () => onControlsReady?.(false);
      }, [onControlsReady]);
    
  const tracks = useTracks([
    {
      source: Track.Source.Camera,
      withPlaceholder: true,
    },
  ]);

  const recording = useIsRecording();

  return (
    <>
      {recording && (
        <div
          className="td-call-recording"
          role="status"
        >
          ● Recording audio and video
        </div>
      )}

      <div className="td-call-grid">
        <GridLayout tracks={tracks}>
          <TDProfileParticipant />
        </GridLayout>
      </div>

      <RoomAudioRenderer />

      <StartAudio label="Tap to hear the call" />

      
<div className="td-call-media-controls">
        <TDProfessionalMediaControls/>

        <button
        type="button"
        className="td-call-danger td-call-hangup"
        onClick={onLeave}
        aria-label="Leave call"
        title="Leave call"
      >
        <TDCallLeaveIcon size={22} aria-hidden="true"/>
        <span>Leave call</span>
      </button>
      </div>
    </>
  );
}

export default function CallMedia({
  connection,
     onLeave,
     onError,
     onControlsReady,
}) {
  return (
    <LiveKitRoom
      data-lk-theme="default"
      className="td-call-media"
      serverUrl={connection.url}
      token={connection.token}
      options={options}
      connect
      audio
      video={connection.video}
      onDisconnected={onLeave}
      onError={onError}
    >
      <Stage
      onLeave={onLeave}
      onControlsReady={onControlsReady}
    />
    </LiveKitRoom>
  );
}

function TDProfileParticipant() {

  const track=tdTrackContext();
  const muted=tdTrackMuted(track);

  const participant=track.participant;

  const cameraOff=!track.publication || muted;

  return (
    <div className="td-call-person">

      <ParticipantTile trackRef={track}/>

      {cameraOff && (

        <div className="td-call-person-photo">

          <EmployeeAvatar
            employeeId={participant.identity}
            name={participant.name || "Employee"}
            interactive={false}
          />

        </div>
      )}

    </div>
  );
}


/* TD_CALL_TOOLBAR_V4 */

function TDProfessionalMediaControls() {
  const {
    localParticipant,
    isMicrophoneEnabled,
    isCameraEnabled
  } = useTDMediaParticipant();

  const [changing, setChanging] = useTDMediaState("");
  const [failure, setFailure] = useTDMediaState("");

  async function toggle(kind) {
    if (changing) return;

    setChanging(kind);
    setFailure("");

    try {
      if (kind === "camera") {
        await localParticipant.setCameraEnabled(
          !isCameraEnabled
        );
      } else {
        await localParticipant.setMicrophoneEnabled(
          !isMicrophoneEnabled
        );
      }
    } catch (error) {
      setFailure(
        kind === "camera"
          ? "Camera unavailable. Check permissions and camera access."
          : "Microphone unavailable. Check permissions."
      );
    } finally {
      setChanging("");
    }
  }

  return (
    <div className="td-cx-controls">

      <div className="td-cx-group">
        <button
          type="button"
          className={"td-cx-circle" + (!isMicrophoneEnabled ? " is-off" : "")}
          disabled={Boolean(changing)}
          aria-label={isMicrophoneEnabled ? "Mute microphone" : "Unmute microphone"}
          title={isMicrophoneEnabled ? "Mute microphone" : "Unmute microphone"}
          onClick={() => toggle("microphone")}
        >
          {isMicrophoneEnabled ? <TDMic/> : <TDMicOff/>}
        </button>

        <div className="td-cx-device">
          <TDMediaDeviceMenu kind="audioinput"/>
        </div>
      </div>

      <div className="td-cx-group">
        <button
          type="button"
          className={"td-cx-circle" + (!isCameraEnabled ? " is-off" : "")}
          disabled={Boolean(changing)}
          aria-label={isCameraEnabled ? "Switch to voice" : "Switch to video"}
          title={isCameraEnabled ? "Switch to voice" : "Switch to video"}
          onClick={() => toggle("camera")}
        >
          {isCameraEnabled ? <TDVideo/> : <TDVideoOff/>}
        </button>

        <div className="td-cx-device">
          <TDMediaDeviceMenu kind="videoinput"/>
        </div>
      </div>

      <div className="td-cx-status" role="status">
        {failure || (
          changing
            ? "Updating…"
            : isCameraEnabled
              ? "Camera on"
              : "Voice only"
        )}
      </div>
    </div>
  );
}
