// supabase/functions/delete-user/index.ts
// Edge Function Supabase : suppression complète d'un compte utilisateur
// Supprime d'abord le compte auth.users. Les données du compte et le profil
// partent ensuite par les clés étrangères. Le profil n'est plus effacé avant :
// si la suppression auth échoue, le compte reste utilisable.
// CORS restreint à la whitelist via corsHeaders(req) (plus de "*").
// Déploiement : supabase functions deploy delete-user

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import {
  corsHeaders,
  handleCors,
  jsonError,
  jsonOk,
  requireAdmin,
  requireAuth,
} from "../_shared/auth.ts";
import { checkRateLimit, extractIpAddress, RATE_LIMITS } from "../_shared/rateLimit.ts";

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return handleCors(req);
  }

  if (req.method !== "POST") {
    return jsonError("Méthode non autorisée", 405, req);
  }

  try {
    const { user: caller, adminClient } = await requireAuth(req);
    await requireAdmin(caller.id, adminClient, req);

    const ip = extractIpAddress(req);
    await checkRateLimit(adminClient, {
      action: "delete_user",
      userId: caller.id,
      ipAddress: ip,
      req,
      ...RATE_LIMITS.DELETE_USER,
    });

    let body: { user_id?: string } = {};
    try {
      body = await req.json();
    } catch {
      return jsonError("Body JSON invalide ou vide", 400, req);
    }

    const { user_id } = body;
    if (!user_id) {
      return jsonError("user_id manquant", 400, req);
    }

    if (user_id === caller.id) {
      return jsonError("Vous ne pouvez pas supprimer votre propre compte", 400, req);
    }

    const { error: authError } = await adminClient.auth.admin.deleteUser(user_id);
    if (authError) {
      console.error("Erreur suppression auth.users:", authError.message);
      return jsonError("Erreur lors de la suppression du compte", 500, req);
    }

    const { error: deleteProfileError } = await adminClient
      .from("profiles")
      .delete()
      .eq("id", user_id);
    if (deleteProfileError) {
      console.error("Erreur suppression profiles:", deleteProfileError.message);
      return jsonError("Erreur lors de la suppression du compte", 500, req);
    }

    return jsonOk({ success: true }, 200, req);
  } catch (err: unknown) {
    if (err instanceof Response) return err;
    console.error("Erreur inattendue:", err instanceof Error ? err.message : "Erreur interne");
    return new Response(JSON.stringify({ error: "Erreur interne" }), {
      status: 500,
      headers: { ...corsHeaders(req), "Content-Type": "application/json" },
    });
  }
});
