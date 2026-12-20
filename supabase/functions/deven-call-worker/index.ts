import { createClient } from "npm:@supabase/supabase-js@2";
import {
  AccessToken,
  TrackSource,
} from "npm:livekit-server-sdk@2";

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

async function equal(a: string, b: string) {
  const encoder = new TextEncoder();

  const left = new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoder.encode(a))
  );

  const right = new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoder.encode(b))
  );

  let difference = 0;

  for (let i = 0; i < left.length; i++) {
    difference |= left[i] ^ right[i];
  }

  return difference === 0;
}

Deno.serve(async req => {
  try {
    if (req.method !== "POST") {
      return reply(405, { error: "Method not allowed" });
    }

    const secret = Deno.env.get("DEVEN_CALL_WORKER_SECRET");

    const supplied = req.headers
      .get("Authorization")?.replace(/^Bearer\s+/i, "") || "";

    if (
      !secret ||
      secret.length < 32 ||
      !supplied ||
      !(await equal(secret, supplied))
    ) {
      return reply(401, { error: "Unauthorized worker" });
    }

    const raw = await req.text();

    if (raw.length > 4000) {
      return reply(413, { error: "Request too large" });
    }

    const body = JSON.parse(raw);

    const action = String(body.action || "");

    if (!["claim","heartbeat","active","finish"].includes(action)) {
      return reply(400, { error: "Invalid action" });
    }

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    const { data, error } = await admin.rpc(
      "td_deven_call_worker_v1",
      {
        p_action: action,
        p_call: body.callId || null,
        p_lease: body.lease || null,
      }
    );

    if (error) throw error;

    if (!data?.ok || action !== "claim") {
      return reply(200, data);
    }

    const url = Deno.env.get("LIVEKIT_URL");
    const key = Deno.env.get("LIVEKIT_API_KEY");
    const apiSecret = Deno.env.get("LIVEKIT_API_SECRET");

    if (!url || !key || !apiSecret) {
      throw new Error("LiveKit configuration is missing");
    }

    const token = new AccessToken(key, apiSecret, {
      identity: `deven-${data.epoch}`,
      name: "Deven",
      ttl: "2m",
    });

    token.addGrant({
      roomJoin: true,
      room: `td-call-${data.callId}`,
      canSubscribe: true,
      canPublish: true,
      canPublishData: false,
      canPublishSources: [
        TrackSource.MICROPHONE,
      ],
    });

    return reply(200, {
      ...data,
      url,
      token: await token.toJwt(),
    });

  } catch (error) {
    console.error("Deven worker:", error?.message || "Unknown error");

    return reply(500, {
      error: "Deven worker request failed",
    });
  }
});
