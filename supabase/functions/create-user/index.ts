// Holy Garden EMIS — Admin User Management Edge Function (create + update-credentials)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return new Response(JSON.stringify({ error: "Missing authorization token. Please log in again." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Verify caller is an authenticated admin
    const { data: callerData, error: callerErr } = await adminClient.auth.getUser(token);
    if (callerErr || !callerData?.user) {
      return new Response(JSON.stringify({ error: "Session expired. Please log in as Admin again." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: callerProfile } = await adminClient
      .from("profiles")
      .select("role")
      .eq("id", callerData.user.id)
      .maybeSingle();

    if (!callerProfile || String(callerProfile.role || "").toLowerCase() !== "admin") {
      return new Response(JSON.stringify({ error: "Admin privileges required." }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const action = body.action || "create";

    if (action === "update-credentials") {
      const userId = String(body.userId || "").trim();
      const newEmail = body.email ? String(body.email).trim().toLowerCase() : "";
      const newPassword = body.password ? String(body.password).trim() : "";

      if (!userId) {
        return new Response(JSON.stringify({ error: "Missing userId." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (!newEmail && !newPassword) {
        return new Response(JSON.stringify({ error: "Provide a new email or password." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (newPassword && newPassword.length < 6) {
        return new Response(JSON.stringify({ error: "Password must be at least 6 characters." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Check target user exists in auth.users
      const { data: targetUserRes, error: targetLookupErr } = await adminClient.auth.admin.getUserById(userId);
      if (targetLookupErr || !targetUserRes?.user) {
        return new Response(JSON.stringify({ error: "Auth account not found for this profile (userId not in auth.users)." }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const currentAuthEmail = String(targetUserRes.user.email || "").trim().toLowerCase();
      const emailChanged = Boolean(newEmail && newEmail !== currentAuthEmail);

      // If changing email, check if another auth user already uses it
      if (emailChanged) {
        const { data: existingProf } = await adminClient
          .from("profiles")
          .select("id")
          .ilike("email", newEmail)
          .neq("id", userId)
          .maybeSingle();
        if (existingProf) {
          return new Response(JSON.stringify({ error: `Email "${newEmail}" is already registered to another profile.` }), {
            status: 409,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        try {
          const { data: listRes } = await adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 });
          const dupAuth = (listRes?.users || []).find(
            (u) => String(u.email || "").toLowerCase() === newEmail && u.id !== userId
          );
          if (dupAuth) {
            return new Response(JSON.stringify({ error: `Email "${newEmail}" already exists in Supabase Auth on another account (${dupAuth.id}).` }), {
              status: 409,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
          }
        } catch (_listErr) {}
      }

      let updatedUser = targetUserRes.user;

      // 1. Update password first (if provided)
      if (newPassword) {
        const { data: pwdData, error: pwdErr } = await adminClient.auth.admin.updateUserById(userId, {
          password: newPassword,
        });
        if (pwdErr) {
          return new Response(
            JSON.stringify({
              error: `Password update failed (${pwdErr.status || ""} ${pwdErr.code || ""}): ${pwdErr.message}`,
            }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        if (pwdData?.user) updatedUser = pwdData.user;
      }

      // 2. Update email separately (only if actually changed)
      if (emailChanged) {
        const { data: emailData, error: emailErr } = await adminClient.auth.admin.updateUserById(userId, {
          email: newEmail,
          email_confirm: true,
        });
        if (emailErr) {
          return new Response(
            JSON.stringify({
              error: `Email update failed (${emailErr.status || ""} ${emailErr.code || ""}): ${emailErr.message}. (Password${newPassword ? " was updated" : " unchanged"}).`,
            }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        if (emailData?.user) updatedUser = emailData.user;
        const { error: profUpdateErr } = await adminClient
          .from("profiles")
          .update({ email: newEmail })
          .eq("id", userId);
        if (profUpdateErr) {
          return new Response(
            JSON.stringify({
              error: `Auth email updated, but profile sync failed: ${profUpdateErr.message}`,
            }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
      }

      return new Response(JSON.stringify({ ok: true, user: updatedUser }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Default: action === "create"
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "").trim();
    const fullName = String(body.full_name || "").trim();
    const role = String(body.role || "parent").trim().toLowerCase();

    if (!email || !password) {
      return new Response(JSON.stringify({ error: "Email and password are required." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, role },
    });

    if (createErr || !created?.user) {
      return new Response(JSON.stringify({ error: createErr?.message || "Failed to create user" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const mobile = body.mobile ? String(body.mobile).trim() : null;
    const description = body.description ? String(body.description).trim() : null;

    const profilePayload: Record<string, unknown> = {
      id: created.user.id,
      full_name: fullName || email.split("@")[0],
      email,
      role,
      can_view_portal: true,
    };
    if (mobile !== null) profilePayload.mobile = mobile;
    if (description !== null) profilePayload.description = description;

    const { error: upsertErr } = await adminClient.from("profiles").upsert(profilePayload);
    if (upsertErr) {
      return new Response(
        JSON.stringify({
          error: `Auth user created (${created.user.id}), but profile save failed: ${upsertErr.message}`,
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(JSON.stringify({ ok: true, user: created.user }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String((err as Error)?.message || err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
