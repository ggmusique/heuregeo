// supabase/functions/cancel-patron-invite/index.ts
// Edge Function Supabase : annulation d'une invitation patron en attente
// CORS restreint à la whitelist via corsHeaders(req) (plus de "*").
// Déploiement : supabase functions deploy cancel-patron-invite

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { corsHeaders, handleCors, requireAuth } from "../_shared/auth.ts";
import { checkRateLimit, extractIpAddress, RATE_LIMITS } from "../_shared/rateLimit.ts";

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return handleCors(req);
  }

  try {
    const { user: caller, adminClient } = await requireAuth(req);
    const ip = extractIpAddress(req);
    await checkRateLimit(adminClient, {
      action: "cancel_patron_invite",
      userId: caller.id,
      ipAddress: ip,
      req,
      ...RATE_LIMITS.CANCEL_PATRON_INVITE,
    });

    // ── Lire le corps ───────────────────────────────────────────────────────
    let body: { invitation_id?: string } = {};
    try {
      body = await req.json();
    } catch (parseErr) {
      console.error("Erreur parsing body:", parseErr);
      return new Response(JSON.stringify({ error: "Body JSON invalide ou vide" }), {
        status: 400,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }
    const { invitation_id } = body;

    if (!invitation_id) {
      return new Response(JSON.stringify({ error: "invitation_id manquant" }), {
        status: 400,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    // ── Récupérer l'invitation ──────────────────────────────────────────────
    const { data: invitation, error: fetchErr } = await adminClient
      .from("patron_invitations")
      .select("id, owner_id, patron_email, patron_id, status")
      .eq("id", invitation_id)
      .single();

    if (fetchErr || !invitation) {
      return new Response(JSON.stringify({ error: "Invitation introuvable" }), {
        status: 404,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    // Vérifier que l'appelant est bien l'owner de l'invitation
    if (invitation.owner_id !== caller.id) {
      return new Response(JSON.stringify({ error: "Accès refusé" }), {
        status: 403,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    if (invitation.status !== "pending" && invitation.status !== "accepted") {
      return new Response(JSON.stringify({ error: "Statut d'invitation non révocable" }), {
        status: 409,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    if (invitation.status === "accepted") {
      // Le patron a un compte confirmé : ne pas supprimer l'auth user.
      // Revoquer le profil d'accès dans profiles.
      const { error: revokeErr } = await adminClient
        .from("profiles")
        .update({ status: "revoked" })
        .eq("owner_id", invitation.owner_id)
        .eq("patron_id", invitation.patron_id)
        .eq("role", "patron")
        .eq("status", "active");
      if (revokeErr) {
        console.error("Erreur révocation profil patron:", revokeErr);
        // Non bloquant : on continue pour supprimer l'invitation
      }
    } else {
      // Invitation pending : supprimer l'utilisateur auth non confirmé si créé via Supabase invite
      if (invitation.patron_email) {
        const targetEmail = invitation.patron_email.trim().toLowerCase();
        let page = 1;
        let foundId: string | null = null;
        while (page <= 5 && !foundId) {
          const { data: listData } = await adminClient.auth.admin.listUsers({ page, perPage: 200 });
          const users = listData?.users ?? [];
          const unconfirmedUser = users.find(
            (u) => (u.email ?? "").trim().toLowerCase() === targetEmail && !u.email_confirmed_at,
          );
          if (unconfirmedUser) foundId = unconfirmedUser.id;
          if (users.length < 200) break;
          page += 1;
        }
        if (foundId) {
          await adminClient.auth.admin.deleteUser(foundId);
        }
      }
    }

    // ── Supprimer l'invitation ──────────────────────────────────────────────
    const { error: deleteErr } = await adminClient
      .from("patron_invitations")
      .delete()
      .eq("id", invitation_id);

    if (deleteErr) {
      console.error("Erreur suppression invitation:", deleteErr);
      return new Response(JSON.stringify({ error: "Erreur suppression invitation" }), {
        status: 500,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { ...corsHeaders(req), "Content-Type": "application/json" },
    });
  } catch (err) {
    if (err instanceof Response) return err;
    console.error("Edge function error:", err);
    return new Response(JSON.stringify({ error: "Erreur interne" }), {
      status: 500,
      headers: { ...corsHeaders(req), "Content-Type": "application/json" },
    });
  }
});
