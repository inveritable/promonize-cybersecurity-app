import { supabase } from "./supabase";

export type HouseholdRole = "owner" | "member";

export type HouseholdMember = {
  userId: string;
  email: string | null;
  role: HouseholdRole;
  joinedAt: string;
};

export type Household = {
  id: string;
  /** Only present for the owner. */
  inviteCode: string | null;
  maxSeats: number;
  isOwner: boolean;
  members: HouseholdMember[];
};

function rpcError(error: { message?: string } | null, fallback: string): Error {
  return new Error(error?.message?.trim() || fallback);
}

/** Fetch the caller's household (owned or joined), or null when they aren't in one. */
export async function getHousehold(): Promise<Household | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("get_household");
  if (error) throw rpcError(error, "Couldn't load your family plan.");
  const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
  if (rows.length === 0) return null;

  const first = rows[0];
  const members: HouseholdMember[] = rows.map((row) => ({
    userId: String(row.member_user_id),
    email: typeof row.member_email === "string" ? row.member_email : null,
    role: row.member_role === "owner" ? "owner" : "member",
    joinedAt: typeof row.member_joined_at === "string" ? row.member_joined_at : "",
  }));

  return {
    id: String(first.household_id),
    inviteCode: typeof first.invite_code === "string" ? first.invite_code : null,
    maxSeats: typeof first.max_seats === "number" ? first.max_seats : members.length,
    isOwner: first.is_owner === true,
    members,
  };
}

/** Create (or fetch) the caller's household. Requires an active Family plan. */
export async function ensureHousehold(): Promise<{ id: string; inviteCode: string; maxSeats: number }> {
  if (!supabase) throw new Error("Sign in to manage your family plan.");
  const { data, error } = await supabase.rpc("ensure_household");
  if (error) throw rpcError(error, "Couldn't create your family plan.");
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
  if (!row) throw new Error("Couldn't create your family plan.");
  return {
    id: String(row.id),
    inviteCode: String(row.invite_code),
    maxSeats: typeof row.max_seats === "number" ? row.max_seats : 3,
  };
}

/** Join a household by invite code. */
export async function joinHousehold(code: string): Promise<void> {
  if (!supabase) throw new Error("Sign in to join a family plan.");
  const { error } = await supabase.rpc("join_household", { p_code: code });
  if (error) throw rpcError(error, "Couldn't join with that code.");
}

/** Leave the household the caller belongs to (members only). */
export async function leaveHousehold(): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.rpc("leave_household");
  if (error) throw rpcError(error, "Couldn't leave the family plan.");
}

/** Owner removes a member from their household. */
export async function removeHouseholdMember(userId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.rpc("remove_household_member", { p_user_id: userId });
  if (error) throw rpcError(error, "Couldn't remove that member.");
}
