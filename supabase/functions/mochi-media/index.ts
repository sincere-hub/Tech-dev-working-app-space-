import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...cors,
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store"
    }
  });
}

const instructions = [
  "Your only current assistant name is Deven. Never introduce yourself by a previous name. You are Deven, the friendly TechDev Workplace assistant.",
  "Speak naturally, warmly and concisely.",
  "Help employees navigate their workspace accurately.",
  "Dashboard contains tasks and attendance information.",
  "Time & Attendance contains time records.",
  "Knowledge Hub contains the wiki and document library.",
  "Internal Chat supports conversations with colleagues.",
  "Do not invent employee records, company policies or permissions.",
  "You cannot access private employee records during this call.",
  "When camera sharing is active, answer questions about the visible scene.",
  "Do not identify people by their faces or infer sensitive traits.",
  "Never claim to see the current scene when the camera is off.",
  "Do not request passwords or confidential credentials."
].join("\n");

Deno.serve(async req => {
  if (req.method === "OPTIONS")
    return new Response(null, { headers: cors });

  if (req.method !== "POST")
    return json({ error: "Method not allowed." }, 405);

  try {
    const authorization = req.headers.get("Authorization");

    if (!authorization?.startsWith("Bearer "))
      return json({ error: "Sign in first." }, 401);

    const db = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false, autoRefreshToken: false }
      }
    );

    const { data: account, error: authError } =
      await db.auth.getUser(authorization.slice(7));

    if (authError || !account.user)
      return json({ error: "Please sign in again." }, 401);

    const { data: employee, error: employeeError } = await db
      .from("employees")
      .select("id,is_banned")
      .eq("id", account.user.id)
      .single();

    if (employeeError || !employee || employee.is_banned)
      return json({ error: "Workspace access required." }, 403);

    const key =
      Deno.env.get("MOCHI_OPENAI_API_KEY") ||
      Deno.env.get("OPENAI_API_KEY");

    if (!key)
      return json({ error: "Deven API key is not configured." }, 503);

    const contentLength = Number(req.headers.get("content-length") || 0);

    if (contentLength > 9 * 1024 * 1024)
      return json({ error: "Recording is too large." }, 413);

    async function allowed(kind: string) {
      const { data, error } = await db.rpc(
        "td_mochi_allow_request_v2",
        { p_kind: kind }
      );

      if (error) throw new Error("Rate limiter unavailable.");

      return data === true;
    }

    const type = req.headers.get("content-type") || "";

    if (type.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");

      if (form.get("consent") !== "yes" || !(file instanceof File))
        return json({ error: "Recording consent is required." }, 400);

      if (!file.size || file.size > 8 * 1024 * 1024)
        return json({ error: "Voice note is too large or empty." }, 413);

      if (!/\.(webm|mp4|m4a|ogg|wav|mp3)$/i.test(file.name))
        return json({ error: "Unsupported recording format." }, 400);

      if (!(await allowed("transcribe")))
        return json({ error: "Please wait before sending another recording." }, 429);

      const upload = new FormData();

      upload.append("file", file);
      upload.append("model", "gpt-transcribe");

      const result = await fetch(
        "https://api.openai.com/v1/audio/transcriptions",
        {
          method: "POST",
          headers: { Authorization: "Bearer " + key },
          body: upload,
          signal: AbortSignal.timeout(45000)
        }
      );

      if (!result.ok)
        return json({
          error: result.status === 429
            ? "OpenAI usage limit reached."
            : "Voice transcription unavailable."
        }, 502);

      const data = await result.json();

      return json({ text: data.text || "" });
    }

    // DEVEN_CALLS_TEMPORARILY_DISABLED
    // Voice-note transcription above remains enabled.
    return json({ error: "Deven voice and video calls are temporarily unavailable." }, 503);

    const raw = await req.text();

    if (raw.length > 64000)
      return json({ error: "Invalid session request." }, 413);

    const body = JSON.parse(raw);

    if (
      body.action !== "call" ||
      body.consent !== true ||
      !["voice", "video"].includes(body.mode) ||
      typeof body.sdp !== "string" ||
      !body.sdp.startsWith("v=0")
    )
      return json({ error: "Invalid call request." }, 400);

    if (!(await allowed("call")))
      return json({ error: "Please wait before starting another call." }, 429);

    const hash = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(account.user.id)
    );

    const safetyId = Array.from(new Uint8Array(hash))
      .map(n => n.toString(16).padStart(2, "0")).join("");

    const response = await fetch(
      "https://api.openai.com/v1/live/sessions",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          session: {
            model: "gpt-live-1.2",
            instructions,
            audio: { output: { voice: "marin" } },
            store: false,
            safety_identifier: safetyId,
            client: {
              data_channel: {
                allowed_client_events: [
                  "session.close",
                  "session.thinking.append"
                ]
              }
            },
            delegation: {
              type: "responses",
              responses: {
                model: Deno.env.get("MOCHI_OPENAI_MODEL")
                  || "gpt-6-luna",
                instructions,
                tools: []
              }
            }
          },
          transport: {
            type: "webrtc",
            sdp: body.sdp
          }
        }),
        signal: AbortSignal.timeout(25000)
      }
    );

    if (!response.ok) {
      console.error("Deven Live provider status:", response.status);

      return json({
        error: response.status === 429
          ? "OpenAI usage limit reached."
          : "Live calls unavailable. Check API model access and billing."
      }, 502);
    }

    const data = await response.json();

    if (typeof data.transport?.sdp !== "string")
      return json({ error: "Invalid call response." }, 502);

    return json({ sdp: data.transport.sdp });

  } catch {
    return json({
      error: "Deven media service could not complete your request."
    }, 500);
  }
});
