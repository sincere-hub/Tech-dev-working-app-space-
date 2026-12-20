import { createClient } from "npm:@supabase/supabase-js@2";
import {
  AccessToken,
  WebhookReceiver,
  TrackSource,
} from "npm:livekit-server-sdk@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization,apikey,content-type,x-client-info,x-supabase-client-platform,x-supabase-client-platform-version,x-supabase-client-runtime,x-supabase-client-runtime-version",
};

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const roomName = (id: string) => `td-call-${id}`;

function checked(result: any) {
  if (result.error) {
    throw new Error(
      result.error.message || "Database request failed",
    );
  }

  return result.data;
}

function configuration() {
  const env = (key: string) => Deno.env.get(key) || "";

  const keys = JSON.parse(
    env("SUPABASE_SECRET_KEYS") || "{}",
  );

  const config = {
    url: env("SUPABASE_URL"),
    anon: env("SUPABASE_ANON_KEY"),
    admin:
      env("SUPABASE_SERVICE_ROLE_KEY") || keys.default,
    livekit: env("LIVEKIT_URL"),
    key: env("LIVEKIT_API_KEY"),
    secret: env("LIVEKIT_API_SECRET"),
  };

  if (Object.values(config).some(value => !value)) {
    throw new Error(
      "Check the Supabase and LiveKit function secrets",
    );
  }

  const parsed = new URL(config.livekit);

  if (!["wss:", "https:"].includes(parsed.protocol)) {
    throw new Error(
      "LIVEKIT_URL must use wss:// or https://",
    );
  }

  return config;
}

async function livekit(
  config: any,
  callId: string,
  service: string,
  method: string,
  body: any,
) {
  const token = new AccessToken(
    config.key,
    config.secret,
    { ttl: "2m" },
  );

  token.addGrant({
    room: roomName(callId),
    roomAdmin: true,
    roomRecord: true,
    roomCreate: true,
  });

  const host = config.livekit
    .replace(/^wss:/, "https:")
    .replace(/\/$/, "");

  const response = await fetch(
    `${host}/twirp/livekit.${service}/${method}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${await token.toJwt()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    },
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(
      `LiveKit ${method}: HTTP ${response.status}`,
    ) as Error & { status: number };

    error.status = response.status;
    throw error;
  }

  return data;
}

async function removeMedia(
  config: any,
  callId: string,
  employeeId: string,
) {
  try {
    await livekit(
      config,
      callId,
      "RoomService",
      "RemoveParticipant",
      {
        room: roomName(callId),
        identity: employeeId,
        revoke_token_ts: String(
          Math.floor(Date.now() / 1000) + 1,
        ),
      },
    );
  } catch (error) {
    if ((error as any).status !== 404) throw error;
  }
}

async function closeMedia(config: any, snapshot: any) {
  await Promise.all(
    snapshot.members.map((member: any) =>
      removeMedia(
        config,
        snapshot.call.id,
        member.employee_id,
      ),
    ),
  );

  try {
    await livekit(
      config,
      snapshot.call.id,
      "RoomService",
      "DeleteRoom",
      { room: roomName(snapshot.call.id) },
    );
  } catch (error) {
    if ((error as any).status !== 404) throw error;
  }
}

async function updateRecording(
  admin: any,
  callId: string,
  recordId: string,
  info: any,
) {
  const states: Record<string, string> = {
    EGRESS_STARTING: "starting",
    EGRESS_ACTIVE: "recording",
    EGRESS_ENDING: "stopping",
    EGRESS_COMPLETE: "completed",
    EGRESS_FAILED: "failed",
    EGRESS_ABORTED: "failed",
    EGRESS_LIMIT_REACHED: "failed",
    "0": "starting",
    "1": "recording",
    "2": "stopping",
    "3": "completed",
    "4": "failed",
    "5": "failed",
    "6": "failed",
  };

  let state = states[String(info.status)];

  if (!state) return;

  const files =
    info.file_results || info.fileResults || [];

  const uploaded = files.some(
    (file: any) =>
      file.filename === `${callId}/${recordId}.mp4` &&
      Number(file.size) > 0,
  );

  if (state === "completed" && !uploaded) {
    state = "failed";
  }

  checked(
    await admin.rpc("td_call_record_update_v1", {
      p_call: callId,
      p_epoch: recordId,
      p_egress: info.egress_id || info.egressId,
      p_state: state,
      p_error:
        state === "failed"
          ? "Recording failed, reached a provider limit, or did not upload. Check LiveKit Egress logs."
          : null,
    }),
  );
}

async function synchronize(
  admin: any,
  config: any,
  snapshot: any,
) {
  if (!snapshot.call.record_epoch) return;

  const callId = snapshot.call.id;
  const recordId = snapshot.call.record_epoch;

  const response = await livekit(
    config,
    callId,
    "Egress",
    "ListEgress",
    {
      room_name: roomName(callId),
      active: false,
      ...(snapshot.call.egress_id
        ? { egress_id: snapshot.call.egress_id }
        : {}),
    },
  );

  for (const info of response.items || []) {
    const files =
      info.file_results || info.fileResults || [];

    if (
      info.egress_id === snapshot.call.egress_id ||
      files.some(
        (file: any) =>
          file.filename === `${callId}/${recordId}.mp4`,
      )
    ) {
      await updateRecording(
        admin,
        callId,
        recordId,
        info,
      );
    }
  }
}

async function webhook(
  req: Request,
  admin: any,
  config: any,
) {
  const event: any = await new WebhookReceiver(
    config.key,
    config.secret,
  ).receive(
    await req.text(),
    req.headers.get("Authorization") || "",
  );

  const info = event.egressInfo;

  if (info) {
    let record = checked(
      await admin
        .from("td_call_recordings")
        .select("id,call_id")
        .eq("egress_id", info.egressId)
        .maybeSingle(),
    );

    if (!record) {
      for (const file of info.fileResults || []) {
        const parts = String(
          file.filename || "",
        ).split("/");

        const id = parts[1]?.replace(/\.mp4$/, "");

        if (
          parts.length === 2 &&
          uuid.test(parts[0]) &&
          uuid.test(id || "")
        ) {
          record = checked(
            await admin
              .from("td_call_recordings")
              .select("id,call_id")
              .eq("id", id)
              .eq("call_id", parts[0])
              .maybeSingle(),
          );

          if (record) break;
        }
      }
    }

    if (record) {
      await updateRecording(
        admin,
        record.call_id,
        record.id,
        info,
      );
    }
  }

  const callId = event.room?.name?.replace(
    /^td-call-/,
    "",
  );

  if (!uuid.test(callId || "")) return;

  if (event.event === "room_finished") {
    checked(
      await admin.rpc("td_call_end_server_v1", {
        p_call: callId,
      }),
    );
  }

  if (
    event.event === "participant_joined" &&
    (event.participant?.kind ?? 0) === 0 &&
    uuid.test(event.participant?.identity || "")
  ) {
    const employeeId = event.participant.identity;

    const member = checked(
      await admin
        .from("td_call_members")
        .select("state")
        .eq("call_id", callId)
        .eq("employee_id", employeeId)
        .maybeSingle(),
    );

    const call = checked(
      await admin
        .from("td_calls")
        .select("state")
        .eq("id", callId)
        .maybeSingle(),
    );

    const employee = checked(
      await admin
        .from("employees")
        .select("is_banned,access_pending")
        .eq("id", employeeId)
        .maybeSingle(),
    );

    if (
      member?.state !== "accepted" ||
      call?.state === "ended" ||
      !employee ||
      employee.is_banned ||
      employee.access_pending
    ) {
      await removeMedia(config, callId, employeeId);
    } else {
      checked(
        await admin
          .from("td_call_members")
          .update({
            media_sid: event.participant.sid,
            media_event_at: Number(event.createdAt),
          })
          .eq("call_id", callId)
          .eq("employee_id", employeeId)
          .lte(
            "media_event_at",
            Number(event.createdAt),
          ),
      );
    }
  }

  if (
    event.event === "participant_left" &&
    (event.participant?.kind ?? 0) === 0 &&
    uuid.test(event.participant?.identity || "")
  ) {
    checked(
      await admin
        .from("td_call_members")
        .update({ state: "left" })
        .eq("call_id", callId)
        .eq("employee_id", event.participant.identity)
        .eq("media_sid", event.participant.sid)
        .eq("state", "accepted"),
    );

    const remaining = checked(
      await admin
        .from("td_call_members")
        .select("employee_id")
        .eq("call_id", callId)
        .eq("state", "accepted"),
    );

    const call = checked(
      await admin
        .from("td_calls")
        .select("state")
        .eq("id", callId)
        .maybeSingle(),
    );

    if (
      call?.state === "active" &&
      remaining.length < 2
    ) {
      checked(
        await admin.rpc("td_call_end_server_v1", {
          p_call: callId,
        }),
      );

      try {
        await livekit(
          config,
          callId,
          "RoomService",
          "DeleteRoom",
          { room: roomName(callId) },
        );
      } catch {
        // The next status request retries cleanup.
      }
    }
  }
}

Deno.serve(async (req: Request) => {
  const reply = (status: number, body: any) =>
    Response.json(body, { status, headers: cors });

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: cors });
  }

  if (req.method !== "POST") {
    return reply(405, { error: "Use POST" });
  }

  try {
    const config = configuration();

    const options = {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      global: {
        fetch: (input: any, init: any) =>
          fetch(input, {
            ...init,
            signal: AbortSignal.timeout(12000),
          }),
      },
    };

    const admin = createClient(
      config.url,
      config.admin,
      options,
    );

    if (
      (req.headers.get("content-type") || "")
        .includes("application/webhook+json")
    ) {
      await webhook(req, admin, config);
      return reply(200, { ok: true });
    }

    const token = req.headers
      .get("Authorization")
      ?.replace(/^Bearer\s+/i, "");

    if (!token) {
      return reply(401, { error: "Please sign in" });
    }

    const {
      data: auth,
      error: authError,
    } = await admin.auth.getUser(token);

    if (authError || !auth.user) {
      return reply(401, {
        error: "Please sign in again",
      });
    }

    const userId = auth.user.id;

    const user = createClient(
      config.url,
      config.anon,
      {
        ...options,
        global: {
          ...options.global,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    );

    const body = await req.json();
    const action = String(body?.action || "");

    if (
      ![
        "inbox", "start", "accept", "decline",
        "invite", "leave", "status", "token",
        "download", "record_request", "record_agree",
        "record_decline", "record_start", "record_stop",
      ].includes(action)
    ) {
      return reply(400, {
        error: "Unknown call action",
      });
    }

    const callId = body?.callId;

    if (action === "inbox") {
      return reply(200, {
        calls: checked(
          await user.rpc("td_call_inbox_v2"),
        ),
      });
    }

    if (
      action !== "start" &&
      !uuid.test(callId || "")
    ) {
      return reply(400, {
        error: "Choose a call",
      });
    }

    if (action !== "start") {
      checked(
        await user.rpc("td_call_expire_v1", {
          p_call: callId,
        }),
      );
    }

    const command = (operation: string) =>
      user.rpc("td_call_command_v1", {
        p_action: operation,
        p_call: callId || null,
        p_room: body.roomId || null,
        p_employee: body.employeeId || null,
        p_video: body.video === true,
      });

    let snapshot: any;

    if (
      ["start", "accept", "decline", "invite", "leave"]
        .includes(action)
    ) {
      snapshot = checked(await command(action));
    } else {
      snapshot = checked(await command("status"));
    }

    const id = snapshot.call.id;

    if (
      action === "status" &&
      snapshot.call.state !== "ended" &&
      snapshot.members.some(
        (member: any) =>
          member.employee_id === userId &&
          member.state === "accepted",
      )
    ) {
      try {
        checked(
          await user.rpc("td_call_join_v1", {
            p_call: id,
          }),
        );
      } catch (failure) {
        if (
          !(failure instanceof Error) ||
          !failure.message.includes(
            "This call is unavailable",
          )
        ) {
          throw failure;
        }

        checked(
          await admin.rpc("td_call_end_server_v1", {
            p_call: id,
          }),
        );

        snapshot = checked(await command("status"));
      }
    }

    if (
      [
        "record_request", "record_agree",
        "record_decline", "record_start", "record_stop",
      ].includes(action)
    ) {
      if (
        action === "record_start" &&
        [
          "CALL_S3_ACCESS_KEY",
          "CALL_S3_SECRET_KEY",
          "CALL_S3_ENDPOINT",
          "CALL_S3_REGION",
        ].some(key => !Deno.env.get(key))
      ) {
        throw new Error(
          "Configure the four CALL_S3 recording secrets first",
        );
      }

      const operation = {
        record_request: "request",
        record_agree: "agree",
        record_decline: "decline",
        record_start: "prepare",
        record_stop: "stop",
      }[action]!;

      snapshot = checked(
        await user.rpc("td_call_record_v1", {
          p_call: id,
          p_action: operation,
        }),
      );

      if (
        action === "record_start" &&
        snapshot.claimed
      ) {
        const epoch = snapshot.call.record_epoch;

        try {
          const info = await livekit(
            config,
            id,
            "Egress",
            "StartEgress",
            {
              room_name: roomName(id),
              template: { layout: "grid" },
              outputs: [
                {
                  file: {
                    file_type: "MP4",
                    filepath: `${id}/${epoch}.mp4`,
                  },
                },
              ],
              storage: {
                s3: {
                  access_key: Deno.env.get(
                    "CALL_S3_ACCESS_KEY",
                  ),
                  secret: Deno.env.get(
                    "CALL_S3_SECRET_KEY",
                  ),
                  endpoint: Deno.env.get(
                    "CALL_S3_ENDPOINT",
                  ),
                  region: Deno.env.get(
                    "CALL_S3_REGION",
                  ),
                  bucket: "td-call-recordings",
                  force_path_style: true,
                },
              },
            },
          );

          await updateRecording(
            admin, id, epoch, info,
          );
        } catch {
          checked(
            await admin.rpc(
              "td_call_record_update_v1",
              {
                p_call: id,
                p_epoch: epoch,
                p_egress: null,
                p_state: "error",
                p_error:
                  "Recording could not be confirmed. Retry Stop recording or end the call.",
              },
            ),
          );

          throw new Error(
            "Recording could not be confirmed. Retry Stop recording or end the call.",
          );
        }
      }

      if (
        action === "record_stop" &&
        snapshot.call.record_state !== "off"
      ) {
        await synchronize(admin, config, snapshot);
        snapshot = checked(await command("status"));

        if (snapshot.call.egress_id) {
          await updateRecording(
            admin,
            id,
            snapshot.call.record_epoch,
            await livekit(
              config,
              id,
              "Egress",
              "StopEgress",
              {
                egress_id: snapshot.call.egress_id,
              },
            ),
          );
        } else if (snapshot.call.record_epoch) {
          checked(
            await admin.rpc(
              "td_call_end_server_v1",
              { p_call: id },
            ),
          );

          await closeMedia(config, snapshot);

          throw new Error(
            "Recording status was uncertain, so the call was ended. Check LiveKit Egress logs.",
          );
        }
      }

      snapshot = checked(await command("status"));
    }

    if (
      action === "status" &&
      snapshot.call.record_epoch &&
      snapshot.call.record_state !== "requested"
    ) {
      await synchronize(admin, config, snapshot);
      snapshot = checked(await command("status"));
    }

    if (action === "leave") {
      await removeMedia(config, id, userId);
    }

    if (action === "download") {
      const record = checked(
        await admin
          .from("td_call_recordings")
          .select("*")
          .eq("id", body.recordingId)
          .eq("call_id", id)
          .maybeSingle(),
      );

      if (
        !record ||
        record.state !== "completed" ||
        !record.participants.includes(userId)
      ) {
        return reply(403, {
          error: "Recording access denied",
        });
      }

      const signed = checked(
        await admin.storage
          .from("td-call-recordings")
          .createSignedUrl(
            record.object_path,
            60,
            {
              download: `techdev-call-${id}.mp4`,
            },
          ),
      );

      return reply(200, {
        url: signed.signedUrl,
      });
    }

    if (snapshot.call.state === "ended") {
      await closeMedia(config, snapshot);
      return reply(200, { snapshot });
    }

    if (
      ["start", "accept", "token"].includes(action)
    ) {
      snapshot = checked(
        await user.rpc("td_call_join_v1", {
          p_call: id,
        }),
      );

      if (action === "start") {
        await livekit(
          config,
          id,
          "RoomService",
          "CreateRoom",
          {
            name: roomName(id),
            empty_timeout: 60,
            departure_timeout: 20,
            max_participants: 9,
          },
        );
      }

      const employee = checked(
        await admin
          .from("employees")
          .select("display_name")
          .eq("id", userId)
          .single(),
      );

      const access = new AccessToken(
        config.key,
        config.secret,
        {
          identity: userId,
          name: employee.display_name,
          ttl: "2m",
        },
      );

      access.addGrant({
        room: roomName(id),
        roomJoin: true,
        canPublish: true,
        canSubscribe: true,
        canPublishData: false,
        canPublishSources: [
  TrackSource.CAMERA,
  TrackSource.MICROPHONE,
],
      });

      return reply(200, {
        snapshot,
        token: await access.toJwt(),
        url: config.livekit,
      });
    }

    return reply(200, { snapshot });
  } catch (failure) {
    const message =
      failure instanceof Error
        ? failure.message
        : "Call request failed";

    console.error("TechDev calls:", message);

    return reply(400, { error: message });
  }
});