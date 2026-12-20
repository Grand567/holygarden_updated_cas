// Holy Garden EMIS — Real-Time Android FCM Push Edge Function
// Triggered by Supabase Database Webhooks on INSERT to:
//   - public.messages
//   - public.notifications
//   - public.notices
//
// Required Supabase Secrets:
//   FIREBASE_SERVICE_ACCOUNT_JSON  (full JSON from Firebase Console -> Project Settings -> Service Accounts)
//   SUPABASE_URL                   (auto-provided by Supabase)
//   SUPABASE_SERVICE_ROLE_KEY      (auto-provided by Supabase)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function normalizeClass(c: string | null | undefined): string {
  if (!c) return "";
  return String(c)
    .trim()
    .toLowerCase()
    .replace(/\b(class|grade|sec|section)\b/gi, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function getFirebaseAccessToken(serviceAccount: {
  client_email: string;
  private_key: string;
  token_uri?: string;
}): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: serviceAccount.token_uri || "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })
  );

  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(serviceAccount.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(`${header}.${claim}`)
  );

  const jwt = `${header}.${claim}.${base64UrlEncode(new Uint8Array(signature))}`;

  const tokenRes = await fetch(
    serviceAccount.token_uri || "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: jwt,
      }),
    }
  );

  const tokenJson = await tokenRes.json();
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(`FCM OAuth error: ${JSON.stringify(tokenJson)}`);
  }
  return tokenJson.access_token;
}

function isTokenTargeted(
  row: {
    user_id: string;
    role: string;
    student_ids?: string[];
    student_classes?: string[];
    teacher_classes?: string[];
  },
  table: string,
  record: Record<string, unknown>
): boolean {
  const role = String(row.role || "").toLowerCase();
  const userId = String(row.user_id || "").toLowerCase();
  const senderId = String(record.sender_id || record.created_by || "").toLowerCase();
  if (senderId && senderId === userId) return false;

  if (table === "notices") {
    return record.is_active !== false;
  }

  const type = String(record.type || (table === "messages" ? "message" : "info")).toLowerCase().trim();
  if (type === "homework") return false; // Handled at 5:00 PM digest

  const targetType = String(record.target_type || "").toLowerCase().trim();
  const targetVal = String(record.target_value || record.recipient_id || "").trim();
  const recipientId = String(record.recipient_id || record.target_value || "").trim();
  const targetValLower = targetVal.toLowerCase();
  const recipientLower = recipientId.toLowerCase();
  const targetClassNorm = normalizeClass(targetVal);

  const studentIds = (Array.isArray(row.student_ids) ? row.student_ids : []).map((s) => String(s).toLowerCase());
  const studentClasses = (Array.isArray(row.student_classes) ? row.student_classes : []).map(normalizeClass);
  const teacherClasses = (Array.isArray(row.teacher_classes) ? row.teacher_classes : []).map(normalizeClass);

  if (role === "parent") {
    if (["school", "all", "everyone", "public"].includes(targetType) || ["school", "all"].includes(targetValLower)) {
      return true;
    }
    if (["individual", "student", "parent"].includes(targetType)) {
      return studentIds.includes(targetValLower) || studentIds.includes(recipientLower) || targetValLower === userId || recipientLower === userId;
    }
    if (targetType === "class" || type === "routine" || type === "exam") {
      return Boolean(targetClassNorm) && studentClasses.includes(targetClassNorm);
    }
    if (["attendance", "hw_track", "mark", "cas", "extra_attendance", "extra_hw_track", "extra_test"].includes(type)) {
      return studentIds.includes(targetValLower) || studentIds.includes(recipientLower);
    }
    if (!targetType && !targetVal && !recipientId) return true;
    return studentIds.includes(targetValLower) || studentIds.includes(recipientLower);
  }

  if (role === "teacher") {
    if (["school", "all", "everyone"].includes(targetType) || type === "notice") return true;
    if (["teacher", "staff"].includes(targetType)) return !targetVal || targetValLower === userId;
    if (targetType === "class" || type === "routine" || type === "exam") {
      return Boolean(targetClassNorm) && teacherClasses.includes(targetClassNorm);
    }
    return targetValLower === userId || recipientLower === userId;
  }

  if (role === "admin") {
    if (
      ["school", "all", "everyone", "staff", "admin"].includes(targetType) ||
      (targetType === "role" && ["admin", "staff", "all"].includes(targetValLower)) ||
      type === "notice" ||
      type === "leave" ||
      type === "complaint" ||
      type === "payment"
    ) {
      return true;
    }
    return targetValLower === userId || recipientLower === userId;
  }

  if (role === "accountant" || role === "cashier") {
    if (
      ["school", "all", "everyone", "staff", "accountant", "cashier"].includes(targetType) ||
      (targetType === "role" && ["accountant", "cashier", "staff", "all"].includes(targetValLower)) ||
      type === "notice" ||
      type === "payment"
    ) {
      return true;
    }
    return targetValLower === userId || recipientLower === userId;
  }

  return false;
}

function buildTitleAndBody(table: string, record: Record<string, unknown>) {
  const type = String(record.type || (table === "messages" ? "message" : table === "notices" ? "notice" : "info")).toLowerCase();
  const rawTitle = String(record.subject || record.title || "Holy Garden EMIS");
  const body = String(record.body || record.content || "");

  let title = rawTitle;
  if (type === "message") title = `✉️ School Message: ${rawTitle}`;
  else if (type === "notice") title = `📢 School Notice: ${rawTitle}`;
  else if (type === "attendance" || type === "extra_attendance") title = `⚠️ Attendance Alert: ${rawTitle}`;
  else if (type === "mark" || type === "cas" || type === "extra_test") title = `🎓 Marks Published: ${rawTitle}`;
  else if (type === "routine" || type === "exam") title = `📅 Exam Routine: ${rawTitle}`;
  else if (type === "leave") title = `📋 Student Leave: ${rawTitle}`;

  return { type, title, body };
}

function timingSafeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function authorizePushRequest(req: Request, supabaseUrl: string, serviceRoleKey: string): Promise<boolean> {
  // 1. Database Webhook secret header (recommended for Supabase DB Webhooks)
  const webhookSecret = Deno.env.get("FCM_WEBHOOK_SECRET") || "";
  const providedSecret = req.headers.get("x-webhook-secret") || "";
  if (webhookSecret && providedSecret && timingSafeEqual(providedSecret, webhookSecret)) {
    return true;
  }

  // 2. Bearer token: allow exact service role key OR verified admin/teacher/accountant JWT
  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) return false;

  if (serviceRoleKey && timingSafeEqual(token, serviceRoleKey)) {
    return true;
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: userData, error: userErr } = await adminClient.auth.getUser(token);
  if (userErr || !userData?.user) return false;

  const { data: prof } = await adminClient
    .from("profiles")
    .select("role")
    .eq("id", userData.user.id)
    .maybeSingle();

  const role = String(prof?.role || "").toLowerCase();
  return role === "admin";
}

Deno.serve(async (req) => {
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const authorized = await authorizePushRequest(req, supabaseUrl, serviceRoleKey);
    if (!authorized) {
      return new Response(JSON.stringify({ ok: false, error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const payload = await req.json();
    const table = String(payload.table || "");
    const record = (payload.record || payload) as Record<string, unknown>;

    if (!record || !table) {
      return new Response(JSON.stringify({ ok: false, reason: "missing table or record" }), { status: 400 });
    }

    const saRaw = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
    if (!saRaw) {
      return new Response(JSON.stringify({ ok: false, reason: "FIREBASE_SERVICE_ACCOUNT_JSON not configured" }), { status: 500 });
    }
    const serviceAccount = JSON.parse(saRaw);
    const projectId = serviceAccount.project_id;

    const supabase = createClient(supabaseUrl, serviceRoleKey);

    // Paginate device_tokens beyond PostgREST's 1000-row cap
    const tokens: Array<Record<string, unknown>> = [];
    for (let offset = 0; ; offset += 1000) {
      const { data: page, error } = await supabase
        .from("device_tokens")
        .select("id, user_id, role, token, student_ids, student_classes, teacher_classes")
        .range(offset, offset + 999);
      if (error) throw error;
      if (!page || page.length === 0) break;
      tokens.push(...page);
      if (page.length < 1000) break;
    }

    const matched = tokens.filter((t) => isTokenTargeted(t, table, record));
    if (matched.length === 0) {
      return new Response(JSON.stringify({ ok: true, sent: 0, failed: 0 }), { status: 200 });
    }

    const accessToken = await getFirebaseAccessToken(serviceAccount);
    const { type, title, body } = buildTitleAndBody(table, record);
    const fcmEndpoint = `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`;

    let sent = 0;
    let failed = 0;
    const staleIds: string[] = [];

    for (const row of matched) {
      const fcmRes = await fetch(fcmEndpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: {
            token: row.token,
            notification: { title, body: body.slice(0, 240) },
            android: {
              priority: "HIGH",
              notification: {
                channel_id: "hg_emis_alerts",
                icon: "ic_stat_holy_garden",
                color: "#1e1b4b",
                sound: "default",
              },
            },
            data: {
              actionType: type,
              id: String(record.id || ""),
              target_value: String(record.target_value || record.recipient_id || ""),
            },
          },
        }),
      });

      if (fcmRes.ok) {
        sent++;
      } else {
        failed++;
        const errText = await fcmRes.text();
        console.warn("[send-fcm-push] FCM send failed:", fcmRes.status, errText.slice(0, 200));
        if (errText.includes("UNREGISTERED") || errText.includes("NOT_FOUND")) {
          staleIds.push(row.id);
        }
      }
    }

    if (staleIds.length > 0) {
      await supabase.from("device_tokens").delete().in("id", staleIds);
    }

    return new Response(JSON.stringify({ ok: true, sent, failed, pruned: staleIds.length }), { status: 200 });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: String(err) }), { status: 500 });
  }
});
