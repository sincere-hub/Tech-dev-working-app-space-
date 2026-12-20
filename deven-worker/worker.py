import asyncio
import base64
import contextlib
import json
import os

import httpx
import websockets

from livekit import rtc
from livekit.rtc.audio_mixer import AudioMixer


URL = os.environ["SUPABASE_URL"].rstrip("/")
SECRET = os.environ["DEVEN_CALL_WORKER_SECRET"]
OPENAI_KEY = os.environ["OPENAI_API_KEY"]

MODEL = os.environ.get(
    "DEVEN_REALTIME_MODEL",
    "gpt-realtime-mini"
)

RATE = 24000

INSTRUCTIONS = """
You are Deven, the AI assistant for TechDev Workspace.

You are participating in a live workplace call with
two or more consenting employees.

Speak naturally and professionally.
Keep responses concise and useful.
Do not interrupt ordinary employee conversations.
Respond when someone addresses Deven or asks you
a question intended for you.

Do not pretend to know employee identities when
you cannot distinguish their voices.

Do not invent company policies, employee information,
meeting decisions or completed actions.

Do not ask for passwords, API keys or confidential
authentication information.

When uncertain, say so.
"""


async def command(client, action, job=None):

    payload = {"action": action}

    if job:
        payload["callId"] = job["callId"]
        payload["lease"] = job["lease"]

    response = await client.post(
        f"{URL}/functions/v1/deven-call-worker",
        json=payload,
        headers={
            "Authorization": f"Bearer {SECRET}"
        },
        timeout=5
    )

    response.raise_for_status()

    return response.json()


async def run_call(client, job):

    allowed = set(job["participants"])

    room = rtc.Room()
    stop = asyncio.Event()

    mixer = AudioMixer(
        sample_rate=RATE,
        num_channels=1,
        blocksize=480,
        capacity=20
    )

    source = rtc.AudioSource(
        RATE,
        1,
        queue_size_ms=200
    )

    streams = {}
    tasks = []
    output = asyncio.Queue(maxsize=128)


    async def frames(stream):
        async for event in stream:
            if stop.is_set():
                return
            yield event.frame


    def subscribe(publication, participant):

        if stop.is_set():
            return

        if participant.identity not in allowed:
            stop.set()
            return

        if publication.kind == rtc.TrackKind.KIND_AUDIO:
            publication.set_subscribed(True)


    @room.on("participant_connected")
    def participant_connected(participant):

        if participant.identity not in allowed:
            stop.set()
            return

        for publication in participant.track_publications.values():
            subscribe(publication, participant)


    @room.on("participant_disconnected")
    def participant_disconnected(participant):
        stop.set()


    @room.on("track_published")
    def track_published(publication, participant):
        subscribe(publication, participant)


    @room.on("track_subscribed")
    def track_subscribed(track, publication, participant):

        if participant.identity not in allowed:
            publication.set_subscribed(False)
            stop.set()
            return

        if track.kind != rtc.TrackKind.KIND_AUDIO:
            return

        if stop.is_set():
            return

        if publication.sid in streams:
            return

        stream = rtc.AudioStream(
            track,
            sample_rate=RATE,
            num_channels=1,
            capacity=20
        )

        generator = frames(stream)

        streams[publication.sid] = (stream, generator)

        mixer.add_stream(generator)


    @room.on("track_unsubscribed")
    def track_unsubscribed(track, publication, participant):

        saved = streams.pop(publication.sid, None)

        if saved:
            stream, generator = saved
            mixer.remove_stream(generator)
            asyncio.create_task(stream.aclose())


    @room.on("disconnected")
    def disconnected(*args):
        stop.set()


    @room.on("reconnecting")
    def reconnecting(*args):
        stop.set()


    async def heartbeat():

        while not stop.is_set():

            try:
                result = await command(
                    client, "heartbeat", job
                )

                if not result.get("ok"):
                    stop.set()
                    return

            except Exception:
                stop.set()
                return

            await asyncio.sleep(2)


    async def send_audio(ws):

        async for frame in mixer:

            if stop.is_set():
                return

            if not streams:
                continue

            audio = base64.b64encode(
                frame.data.tobytes()
            ).decode("ascii")

            await ws.send(json.dumps({
                "type": "input_audio_buffer.append",
                "audio": audio
            }))


    async def receive_audio(ws):

        async for message in ws:

            if stop.is_set():
                return

            event = json.loads(message)
            kind = event.get("type")

            if kind == "response.output_audio.delta":

                pcm = base64.b64decode(event["delta"])

                await output.put(pcm)

            elif kind == "input_audio_buffer.speech_started":

                source.clear_queue()

                while not output.empty():
                    output.get_nowait()

            elif kind == "error":

                print("OpenAI reported a realtime error.")
                stop.set()
                return


    async def play_audio():

        while not stop.is_set():

            pcm = await output.get()

            if stop.is_set():
                return

            for offset in range(0, len(pcm), 960):

                if stop.is_set():
                    return

                chunk = pcm[offset:offset + 960]

                if len(chunk) % 2:
                    chunk = chunk[:-1]

                if not chunk:
                    continue

                frame = rtc.AudioFrame(
                    data=chunk,
                    sample_rate=RATE,
                    num_channels=1,
                    samples_per_channel=len(chunk) // 2
                )

                await source.capture_frame(frame)


    async def media():

        await room.connect(
            job["url"],
            job["token"],
            rtc.RoomOptions(auto_subscribe=False)
        )

        if stop.is_set():
            return

        for participant in room.remote_participants.values():

            if participant.identity not in allowed:
                stop.set()
                return

            for publication in participant.track_publications.values():
                subscribe(publication, participant)

        track = rtc.LocalAudioTrack.create_audio_track(
            "deven-voice",
            source
        )

        await room.local_participant.publish_track(
            track,
            rtc.TrackPublishOptions(
                source=rtc.TrackSource.SOURCE_MICROPHONE
            )
        )

        endpoint = (
            "wss://api.openai.com/v1/realtime"
            f"?model={MODEL}"
        )

        async with websockets.connect(
            endpoint,
            additional_headers={
                "Authorization": f"Bearer {OPENAI_KEY}"
            },
            open_timeout=15
        ) as ws:

            await ws.send(json.dumps({
                "type": "session.update",
                "session": {
                    "type": "realtime",
                    "instructions": INSTRUCTIONS,
                    "output_modalities": ["audio"],
                    "audio": {
                        "input": {
                            "format": {
                                "type": "audio/pcm",
                                "rate": RATE
                            },
                            "turn_detection": {
                                "type": "server_vad",
                                "create_response": True,
                                "interrupt_response": True
                            }
                        },
                        "output": {
                            "format": {
                                "type": "audio/pcm",
                                "rate": RATE
                            },
                            "voice": "marin"
                        }
                    }
                }
            }))

            # Do not start forwarding employee audio until
            # the AI session is configured successfully.

            while True:

                msg = await asyncio.wait_for(
                    ws.recv(), timeout=15
                )

                event = json.loads(msg)

                if event.get("type") == "error":
                    raise RuntimeError(
                        "Realtime session configuration failed"
                    )

                if event.get("type") == "session.updated":
                    break

            if stop.is_set():
                return

            result = await command(
                client, "active", job
            )

            if not result.get("ok"):
                return

            print("Deven joined an approved call.")

            audio_tasks = [
                asyncio.create_task(send_audio(ws)),
                asyncio.create_task(receive_audio(ws)),
                asyncio.create_task(play_audio()),
                asyncio.create_task(stop.wait())
            ]

            try:
                await asyncio.wait(
                    audio_tasks,
                    return_when=asyncio.FIRST_COMPLETED
                )
            finally:
                stop.set()

                for task in audio_tasks:
                    task.cancel()

                await asyncio.gather(
                    *audio_tasks,
                    return_exceptions=True
                )


    try:

        tasks = [
            asyncio.create_task(heartbeat()),
            asyncio.create_task(media()),
            asyncio.create_task(stop.wait())
        ]

        done, pending = await asyncio.wait(
            tasks,
            return_when=asyncio.FIRST_COMPLETED
        )

        for task in done:
            if not task.cancelled() and task.exception():
                print("Deven media connection ended with an error.")

    finally:

        stop.set()

        for task in tasks:
            task.cancel()

        await asyncio.gather(
            *tasks,
            return_exceptions=True
        )

        source.clear_queue()

        with contextlib.suppress(Exception):
            await mixer.aclose()

        for stream, generator in streams.values():
            with contextlib.suppress(Exception):
                await stream.aclose()

        with contextlib.suppress(Exception):
            await room.disconnect()

        with contextlib.suppress(Exception):
            await command(client, "finish", job)

        print("Deven left the call.")


async def main():

    print("TechDev Deven worker is online.")
    print("Waiting for approved invitations...")

    async with httpx.AsyncClient() as client:

        while True:

            try:
                job = await command(client, "claim")

                if job.get("ok"):
                    await run_call(client, job)

            except Exception as error:
                print(
                    "Worker request failed:",
                    type(error).__name__
                )

            await asyncio.sleep(3)


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("Deven worker stopped.")
