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

function Stage({ onLeave }) {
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
        <ControlBar controls={controls} />

        <button
          type="button"
          className="td-call-danger"
          onClick={onLeave}
         data-td-circle="true" aria-label="Leave call" title="Leave call"><TDEndCall size={23}/></button>
      </div>
    </>
  );
}

export default function CallMedia({
  connection,
  onLeave,
  onError,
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
      <Stage onLeave={onLeave} />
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
