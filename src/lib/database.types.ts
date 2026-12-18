/**
 * Database types, written to match supabase/migrations.
 * Once a project is linked you can regenerate them with:
 *   npx supabase gen types typescript --linked > src/lib/database.types.ts
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Rel<FK extends string, Col extends string, Ref extends string> = {
  foreignKeyName: FK;
  columns: [Col];
  isOneToOne: false;
  referencedRelation: Ref;
  referencedColumns: ["id"];
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string;
          avatar_url: string | null;
          timezone: string;
          goal_type: "minutes" | "tasks";
          goal_target: number;
          reminder_enabled: boolean;
          reminder_time: string;
          onboarded: boolean;
          created_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["profiles"]["Row"]> & { id: string };
        Update: Partial<Omit<Database["public"]["Tables"]["profiles"]["Row"], "id" | "created_at">>;
        Relationships: [];
      };
      squads: {
        Row: {
          id: string;
          name: string;
          emoji: string;
          invite_code: string;
          timezone: string;
          created_by: string;
          created_at: string;
          meet_url: string | null;
        };
        Insert: never;
        Update: Partial<Pick<Database["public"]["Tables"]["squads"]["Row"], "name" | "emoji" | "timezone">>;
        Relationships: [Rel<"squads_created_by_fkey", "created_by", "profiles">];
      };
      squad_members: {
        Row: { squad_id: string; user_id: string; role: "owner" | "member"; joined_at: string };
        Insert: never;
        Update: never;
        Relationships: [
          Rel<"squad_members_squad_id_fkey", "squad_id", "squads">,
          Rel<"squad_members_user_id_fkey", "user_id", "profiles">,
        ];
      };
      checkins: {
        Row: {
          id: string;
          user_id: string;
          subject: string;
          minutes: number;
          note: string | null;
          photo_path: string | null;
          local_date: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string;
          subject: string;
          minutes: number;
          note?: string | null;
          photo_path?: string | null;
          local_date?: string;
          created_at?: string;
        };
        Update: never;
        Relationships: [Rel<"checkins_user_id_fkey", "user_id", "profiles">];
      };
      checkin_reactions: {
        Row: { checkin_id: string; user_id: string; emoji: string; created_at: string };
        Insert: { checkin_id: string; user_id?: string; emoji: string };
        Update: never;
        Relationships: [
          { foreignKeyName: "checkin_reactions_checkin_id_fkey"; columns: ["checkin_id"]; isOneToOne: false; referencedRelation: "checkins"; referencedColumns: ["id"] },
          Rel<"checkin_reactions_user_id_fkey", "user_id", "profiles">,
        ];
      };
      checkin_comments: {
        Row: { id: string; checkin_id: string; user_id: string; body: string; created_at: string };
        Insert: { checkin_id: string; user_id?: string; body: string };
        Update: never;
        Relationships: [
          { foreignKeyName: "checkin_comments_checkin_id_fkey"; columns: ["checkin_id"]; isOneToOne: false; referencedRelation: "checkins"; referencedColumns: ["id"] },
          Rel<"checkin_comments_user_id_fkey", "user_id", "profiles">,
        ];
      };
      room_sessions: {
        Row: { id: string; squad_id: string; user_id: string; local_date: string; joined_at: string; last_seen_at: string };
        Insert: { squad_id: string; user_id: string; local_date: string; joined_at?: string; last_seen_at?: string };
        Update: never;
        Relationships: [
          Rel<"room_sessions_squad_id_fkey", "squad_id", "squads">,
          Rel<"room_sessions_user_id_fkey", "user_id", "profiles">,
        ];
      };
      room_timers: {
        Row: {
          squad_id: string;
          phase: "idle" | "focus" | "break";
          duration_sec: number;
          started_at: string | null;
          paused_remaining_sec: number | null;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: Partial<Database["public"]["Tables"]["room_timers"]["Row"]> & { squad_id: string };
        Update: Partial<Database["public"]["Tables"]["room_timers"]["Row"]>;
        Relationships: [];
      };
      messages: {
        Row: { id: string; squad_id: string; user_id: string; body: string; created_at: string };
        Insert: { id?: string; squad_id: string; body: string; user_id?: string; created_at?: string };
        Update: never;
        Relationships: [
          Rel<"messages_squad_id_fkey", "squad_id", "squads">,
          Rel<"messages_user_id_fkey", "user_id", "profiles">,
        ];
      };
      nudges: {
        Row: { id: string; squad_id: string; from_user: string; to_user: string; local_date: string; seen: boolean; created_at: string };
        Insert: { squad_id: string; to_user: string; from_user?: string; local_date?: string };
        Update: { seen?: boolean };
        Relationships: [
          Rel<"nudges_squad_id_fkey", "squad_id", "squads">,
          Rel<"nudges_from_user_fkey", "from_user", "profiles">,
          Rel<"nudges_to_user_fkey", "to_user", "profiles">,
        ];
      };
      push_subscriptions: {
        Row: { id: string; user_id: string; endpoint: string; p256dh: string; auth: string; created_at: string };
        Insert: { endpoint: string; p256dh: string; auth: string; user_id?: string };
        Update: { p256dh?: string; auth?: string; user_id?: string };
        Relationships: [];
      };
      notification_log: {
        Row: { user_id: string; kind: "reminder" | "weekly"; local_date: string; sent_at: string };
        Insert: { user_id: string; kind: "reminder" | "weekly"; local_date: string };
        Update: never;
        Relationships: [];
      };
    };
    Views: {
      daily_activity: {
        Row: { user_id: string; local_date: string; checkins: number; checkin_minutes: number; room_minutes: number };
        Relationships: [];
      };
    };
    Functions: {
      create_squad: { Args: { p_name: string; p_emoji?: string }; Returns: string };
      join_squad: { Args: { p_code: string }; Returns: string };
      leave_squad: { Args: { p_squad: string }; Returns: undefined };
      regenerate_invite_code: { Args: { p_squad: string }; Returns: string };
      set_meet_url: { Args: { p_squad: string; p_url: string }; Returns: string | null };
      get_squad_preview: {
        Args: { p_code: string };
        Returns: { id: string; name: string; emoji: string; member_count: number }[];
      };
      start_room_session: { Args: { p_squad: string }; Returns: string };
      room_heartbeat: { Args: { p_session: string }; Returns: boolean };
      set_room_timer: {
        Args: { p_squad: string; p_action: "start" | "pause" | "resume" | "reset"; p_phase?: "focus" | "break"; p_duration_sec?: number };
        Returns: Database["public"]["Tables"]["room_timers"]["Row"];
      };
      server_now: { Args: Record<string, never>; Returns: string };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type Tables<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
export type Profile = Tables<"profiles">;
export type Squad = Tables<"squads">;
