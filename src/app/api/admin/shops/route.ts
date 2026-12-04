import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const [shopsRes, providersRes] = await Promise.all([
      sb.from("agro_shops").select("*").order("created_at", { ascending: false }),
      sb.from("providers").select("*").order("created_at", { ascending: false }),
    ]);

    if (shopsRes.error) throw shopsRes.error;
    if (providersRes.error) throw providersRes.error;

    return NextResponse.json({
      shops: shopsRes.data ?? [],
      providers: providersRes.data ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load shops & providers" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await authorizeAdminApi(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      entity: "shop" | "provider";
      id: string;
      verified?: boolean;
      allow_self_delivery?: boolean;
      available?: boolean;
    };

    if (!body.id || (body.entity !== "shop" && body.entity !== "provider")) {
      return NextResponse.json({ error: "Invalid entity or id." }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    if (body.entity === "shop") {
      const updates: Record<string, boolean> = {};
      if (typeof body.verified === "boolean") updates.verified = body.verified;
      if (typeof body.allow_self_delivery === "boolean") {
        updates.allow_self_delivery = body.allow_self_delivery;
      }
      if (Object.keys(updates).length === 0) {
        return NextResponse.json({ error: "No valid shop fields provided." }, { status: 400 });
      }
      const { data, error } = await sb
        .from("agro_shops")
        .update(updates)
        .eq("id", body.id)
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ shop: data });
    }

    const updates: Record<string, boolean> = {};
    if (typeof body.verified === "boolean") updates.verified = body.verified;
    if (typeof body.available === "boolean") updates.available = body.available;
    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "No valid provider fields provided." }, { status: 400 });
    }
    const { data, error } = await sb
      .from("providers")
      .update(updates)
      .eq("id", body.id)
      .select("*")
      .single();
    if (error) throw error;
    return NextResponse.json({ provider: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Update failed" },
      { status: 500 }
    );
  }
}
