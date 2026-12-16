"use client";

/**
 * The actual video call. Loaded with next/dynamic only after "Join" is tapped, so the
 * LiveKit bundle (~250 KB) never costs data for people who don't join.
 */
import "@livekit/components-styles";
import { LiveKitRoom, VideoConference } from "@livekit/components-react";
import { VideoPresets, type RoomOptions } from "livekit-client";

const ROOM_OPTIONS: RoomOptions = {
  // Only download video at the size it's shown, and stop sending layers nobody watches.
  adaptiveStream: true,
  dynacast: true,
  videoCaptureDefaults: { resolution: VideoPresets.h360.resolution },
  publishDefaults: { simulcast: true, videoSimulcastLayers: [VideoPresets.h180] },
};

export default function Call({
  token,
  serverUrl,
  video,
  audio,
  onConnected,
  onLeave,
}: {
  token: string;
  serverUrl: string;
  video: boolean;
  audio: boolean;
  onConnected: () => void;
  onLeave: () => void;
}) {
  return (
    <LiveKitRoom
      token={token}
      serverUrl={serverUrl}
      connect
      video={video}
      audio={audio}
      options={ROOM_OPTIONS}
      onConnected={onConnected}
      onDisconnected={onLeave}
      data-lk-theme="default"
      className="h-full"
    >
      <VideoConference />
    </LiveKitRoom>
  );
}
