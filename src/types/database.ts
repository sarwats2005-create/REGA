// Database types for Rêga Bus.
// Written by hand to match supabase/migrations. After you link the project you can
// regenerate this file with:  npm run db:types
// (then keep the helper types at the bottom).

/** How a trip ended (migration 0025). */
export type TripEndReason = 'driver' | 'school_arrival' | 'school_auto' | 'last_drop' | 'admin' | 'auto_2h';
/** Which trips of a route a child rides (migration 0028). */
export type StopRides = 'both' | 'morning' | 'afternoon';
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type UserRole = 'owner' | 'admin' | 'driver' | 'parent';
export type RouteType = 'morning' | 'afternoon';
export type TripStatus = 'scheduled' | 'running' | 'finished';
export type TripEventType = 'picked_up' | 'absent' | 'dropped_off';
/** A road problem the driver reported (migration 0024). */
export type RoadReportKind = 'blocked' | 'traffic' | 'works';
export type AppLocale = 'ckb' | 'ar' | 'en' | 'tr';
export type ImportBatchStatus = 'ready' | 'running' | 'done';
export type ImportRowStatus = 'pending' | 'done' | 'skipped' | 'failed';
export type HomeSetBy = 'admin' | 'parent';
export type Gender = 'boy' | 'girl';
export const GENDERS = ['boy', 'girl'] as const satisfies readonly Gender[];

type NoArgs = Record<PropertyKey, never>;

export type Database = {
  public: {
    Tables: {
      schools: {
        Row: {
          id: string;
          name: string;
          city: string;
          plan: string;
          bus_limit: number;
          active: boolean;
          default_locale: AppLocale;
          /** Normal school days, 0 = Sunday … 6 = Saturday. */
          school_days: number[];
          /** School hours (Iraq time, 'HH:MM:SS'); hints only. Migration 0016. */
          school_start: string;
          school_end: string;
          /** The area the buses serve: a circle (migration 0022). Read it with school_service_area(). */
          service_center: unknown;
          service_radius_m: number;
          /** The school building (migration 0025), inside the circle. Read it with school_place(). */
          school_point: unknown | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          city?: string;
          plan?: string;
          bus_limit?: number;
          active?: boolean;
          default_locale?: AppLocale;
          school_days?: number[];
          school_start?: string;
          school_end?: string;
          service_center?: unknown;
          service_radius_m?: number;
          school_point?: unknown | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          city?: string;
          plan?: string;
          bus_limit?: number;
          active?: boolean;
          default_locale?: AppLocale;
          school_days?: number[];
          school_start?: string;
          school_end?: string;
          service_center?: unknown;
          service_radius_m?: number;
          school_point?: unknown | null;
          created_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          school_id: string | null;
          full_name: string;
          phone: string | null;
          role: UserRole;
          locale: AppLocale;
          consent_at: string | null;
          active: boolean;
          created_at: string;
          avatar: string | null;
          /** Migration 0018: when an admin last opened an invite (WhatsApp/Viber). Written only by admin_mark_invited. */
          invited_at: string | null;
          /** Migration 0019: when the parent picked their PIN (joined). Written only by the server. */
          pin_set_at: string | null;
          /** Migration 0019: last PIN login. Written only by the server. */
          last_login_at: string | null;
        };
        Insert: {
          id: string;
          school_id?: string | null;
          full_name?: string;
          phone?: string | null;
          role: UserRole;
          locale?: AppLocale;
          consent_at?: string | null;
          active?: boolean;
          created_at?: string;
          avatar?: string | null;
          invited_at?: string | null;
          pin_set_at?: string | null;
          last_login_at?: string | null;
        };
        Update: {
          id?: string;
          school_id?: string | null;
          full_name?: string;
          phone?: string | null;
          role?: UserRole;
          locale?: AppLocale;
          consent_at?: string | null;
          active?: boolean;
          created_at?: string;
          avatar?: string | null;
          invited_at?: string | null;
          pin_set_at?: string | null;
          last_login_at?: string | null;
        };
        Relationships: [];
      };
      students: {
        Row: {
          id: string;
          school_id: string;
          full_name: string;
          grade: string;
          home: unknown;
          address_note: string;
          active: boolean;
          created_at: string;
          home_set_at: string | null;
          home_set_by: HomeSetBy | null;
          avatar: string | null;
          /** Migration 0020: required for new students; null only on old ones until an admin picks it. */
          gender: Gender | null;
        };
        Insert: {
          id?: string;
          school_id: string;
          full_name: string;
          grade?: string;
          home?: unknown;
          address_note?: string;
          active?: boolean;
          created_at?: string;
          home_set_at?: string | null;
          home_set_by?: HomeSetBy | null;
          avatar?: string | null;
          gender?: Gender | null;
        };
        Update: {
          id?: string;
          school_id?: string;
          full_name?: string;
          grade?: string;
          home?: unknown;
          address_note?: string;
          active?: boolean;
          created_at?: string;
          home_set_at?: string | null;
          home_set_by?: HomeSetBy | null;
          avatar?: string | null;
          gender?: Gender | null;
        };
        Relationships: [];
      };
      parent_links: {
        Row: { parent_id: string; student_id: string; school_id: string; created_at: string };
        Insert: { parent_id: string; student_id: string; school_id: string; created_at?: string };
        Update: { parent_id?: string; student_id?: string; school_id?: string; created_at?: string };
        Relationships: [];
      };
      buses: {
        Row: { id: string; school_id: string; plate: string; seats: number; created_at: string };
        Insert: { id?: string; school_id: string; plate: string; seats?: number; created_at?: string };
        Update: { id?: string; school_id?: string; plate?: string; seats?: number; created_at?: string };
        Relationships: [];
      };
      routes: {
        Row: {
          id: string;
          school_id: string;
          name: string;
          type: RouteType;
          bus_id: string | null;
          driver_id: string | null;
          start_time: string;
          /** Afternoon trip start (0028); start_time = morning start. */
          afternoon_start: string;
          /** Afternoon bus / driver; null = same as the morning (0028). */
          pm_bus_id: string | null;
          pm_driver_id: string | null;
          active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          school_id: string;
          name: string;
          type: RouteType;
          bus_id?: string | null;
          driver_id?: string | null;
          start_time: string;
          afternoon_start?: string;
          pm_bus_id?: string | null;
          pm_driver_id?: string | null;
          active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          school_id?: string;
          name?: string;
          type?: RouteType;
          bus_id?: string | null;
          driver_id?: string | null;
          start_time?: string;
          afternoon_start?: string;
          pm_bus_id?: string | null;
          pm_driver_id?: string | null;
          active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      route_stops: {
        Row: { route_id: string; student_id: string; school_id: string; stop_order: number; rides: StopRides; pm_order: number | null };
        Insert: { route_id: string; student_id: string; school_id: string; stop_order: number; rides?: StopRides; pm_order?: number | null };
        Update: { route_id?: string; student_id?: string; school_id?: string; stop_order?: number; rides?: StopRides; pm_order?: number | null };
        Relationships: [];
      };
      trips: {
        Row: {
          id: string;
          route_id: string;
          school_id: string;
          trip_date: string;
          /** morning = homes → school, afternoon = school → homes (0028). */
          leg: RouteType;
          status: TripStatus;
          started_at: string | null;
          ended_at: string | null;
          last_eta_at: string | null;
          stop_order: string[] | null;
          stop_order_at: string | null;
          stop_order_saved_s: number | null;
          /** How the trip ended (0025; 'auto_2h' = ended by itself 2 h after the start, 0028); null = older trips. */
          end_reason: TripEndReason | null;
          driver_reminded_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          route_id: string;
          school_id: string;
          trip_date: string;
          leg?: RouteType;
          status?: TripStatus;
          started_at?: string | null;
          ended_at?: string | null;
          last_eta_at?: string | null;
          stop_order?: string[] | null;
          stop_order_at?: string | null;
          stop_order_saved_s?: number | null;
          end_reason?: TripEndReason | null;
          driver_reminded_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          route_id?: string;
          school_id?: string;
          trip_date?: string;
          leg?: RouteType;
          status?: TripStatus;
          started_at?: string | null;
          ended_at?: string | null;
          last_eta_at?: string | null;
          stop_order?: string[] | null;
          stop_order_at?: string | null;
          stop_order_saved_s?: number | null;
          end_reason?: TripEndReason | null;
          driver_reminded_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      trip_events: {
        Row: {
          id: string;
          trip_id: string;
          student_id: string;
          school_id: string;
          type: TripEventType;
          at: string;
          location: unknown;
          created_by: string | null;
        };
        Insert: {
          id?: string;
          trip_id: string;
          student_id: string;
          school_id: string;
          type: TripEventType;
          at?: string;
          location?: unknown;
          created_by?: string | null;
        };
        Update: {
          id?: string;
          trip_id?: string;
          student_id?: string;
          school_id?: string;
          type?: TripEventType;
          at?: string;
          location?: unknown;
          created_by?: string | null;
        };
        Relationships: [];
      };
      road_reports: {
        Row: {
          id: string;
          school_id: string;
          trip_id: string;
          reported_by: string | null;
          kind: RoadReportKind;
          location: unknown;
          created_at: string;
        };
        Insert: {
          id?: string;
          school_id: string;
          trip_id: string;
          reported_by?: string | null;
          kind: RoadReportKind;
          location: unknown;
          created_at?: string;
        };
        Update: {
          id?: string;
          school_id?: string;
          trip_id?: string;
          reported_by?: string | null;
          kind?: RoadReportKind;
          location?: unknown;
          created_at?: string;
        };
        Relationships: [];
      };
      bus_positions: {
        Row: {
          id: number;
          trip_id: string;
          school_id: string;
          location: unknown;
          speed: number | null;
          heading: number | null;
          accuracy: number | null;
          at: string;
        };
        Insert: {
          trip_id: string;
          school_id: string;
          location: unknown;
          speed?: number | null;
          heading?: number | null;
          accuracy?: number | null;
          at?: string;
        };
        Update: {
          trip_id?: string;
          school_id?: string;
          location?: unknown;
          speed?: number | null;
          heading?: number | null;
          accuracy?: number | null;
          at?: string;
        };
        Relationships: [];
      };
      stop_etas: {
        Row: {
          trip_id: string;
          student_id: string;
          school_id: string;
          eta_at: string;
          approximate: boolean;
          updated_at: string;
        };
        Insert: {
          trip_id: string;
          student_id: string;
          school_id: string;
          eta_at: string;
          approximate?: boolean;
          updated_at?: string;
        };
        Update: {
          trip_id?: string;
          student_id?: string;
          school_id?: string;
          eta_at?: string;
          approximate?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          id: string;
          user_id: string;
          school_id: string | null;
          endpoint: string;
          subscription: Json;
          locale: AppLocale;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          school_id?: string | null;
          endpoint: string;
          subscription: Json;
          locale?: AppLocale;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          school_id?: string | null;
          endpoint?: string;
          subscription?: Json;
          locale?: AppLocale;
          created_at?: string;
        };
        Relationships: [];
      };
      push_log: {
        Row: { trip_id: string; student_id: string; school_id: string; kind: string; sent_at: string };
        Insert: { trip_id: string; student_id: string; school_id: string; kind: string; sent_at?: string };
        Update: { trip_id?: string; student_id?: string; school_id?: string; kind?: string; sent_at?: string };
        Relationships: [];
      };
      login_attempts: {
        Row: { phone: string; failed_count: number; locked_until: string | null; updated_at: string };
        Insert: { phone: string; failed_count?: number; locked_until?: string | null; updated_at?: string };
        Update: { phone?: string; failed_count?: number; locked_until?: string | null; updated_at?: string };
        Relationships: [];
      };
      import_batches: {
        Row: {
          id: string;
          school_id: string;
          file_hash: string;
          status: ImportBatchStatus;
          totals: Json;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          school_id?: string;
          file_hash: string;
          status?: ImportBatchStatus;
          totals?: Json;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          status?: ImportBatchStatus;
          totals?: Json;
        };
        Relationships: [];
      };
      import_rows: {
        Row: {
          batch_id: string;
          row_no: number;
          school_id: string;
          parent_phone: string | null;
          parent_name: string;
          full_name: string;
          grade: string;
          address_note: string;
          lat: number | null;
          lng: number | null;
          route_id: string | null;
          status: ImportRowStatus;
          error: string | null;
          parent_id: string | null;
          student_id: string | null;
          gender: Gender | null;
        };
        Insert: {
          batch_id: string;
          row_no: number;
          school_id?: string;
          parent_phone?: string | null;
          parent_name?: string;
          full_name?: string;
          gender?: Gender | null;
          grade?: string;
          address_note?: string;
          lat?: number | null;
          lng?: number | null;
          route_id?: string | null;
          status?: ImportRowStatus;
          error?: string | null;
          parent_id?: string | null;
          student_id?: string | null;
        };
        Update: {
          status?: ImportRowStatus;
          error?: string | null;
          parent_id?: string | null;
          student_id?: string | null;
        };
        Relationships: [];
      };
      location_tokens: {
        Row: {
          id: string;
          school_id: string;
          student_id: string;
          token_hash: string;
          expires_at: string;
          used_at: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          school_id: string;
          student_id: string;
          token_hash: string;
          expires_at: string;
          used_at?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          school_id?: string;
          student_id?: string;
          token_hash?: string;
          expires_at?: string;
          used_at?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      /** Migration 0019: one-time parent login links (only the SHA-256 of the token). */
      login_links: {
        Row: {
          id: string;
          school_id: string;
          parent_id: string;
          token_hash: string;
          expires_at: string;
          opened_at: string | null;
          used_at: string | null;
          tries: number;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          school_id: string;
          parent_id: string;
          token_hash: string;
          expires_at: string;
          opened_at?: string | null;
          used_at?: string | null;
          tries?: number;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          school_id?: string;
          parent_id?: string;
          token_hash?: string;
          expires_at?: string;
          opened_at?: string | null;
          used_at?: string | null;
          tries?: number;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      students_admin: {
        Row: {
          id: string;
          school_id: string;
          full_name: string;
          grade: string;
          address_note: string;
          active: boolean;
          created_at: string;
          home_lat: number | null;
          home_lng: number | null;
          home_set_at: string | null;
          home_set_by: HomeSetBy | null;
          gender: Gender | null;
        };
        Relationships: [];
      };
      school_overview: {
        Row: {
          id: string;
          name: string;
          city: string;
          plan: string;
          bus_limit: number;
          active: boolean;
          default_locale: AppLocale;
          created_at: string;
          bus_count: number;
          student_count: number;
          students_without_home: number;
          route_count: number;
          driver_count: number;
          parent_count: number;
          admin_count: number;
        };
        Relationships: [];
      };
    };
    Functions: {
      fleet_ingest: { Args: { p: Json }; Returns: string };
      owner_tracker_trial: { Args: { p_command: string; p_imei?: string }; Returns: Json };
      owner_fleet_devices: { Args: { p_school: string }; Returns: Json };
      owner_fleet_pair: { Args: { p_school: string; p_bus: string; p_imei: string; p_limit: number; p_command: string }; Returns: undefined };
      fleet_receive: { Args: { p: Json }; Returns: undefined };
      fleet_overview: { Args: NoArgs; Returns: Json };
      fleet_history: { Args: { p_bus: string; p_day: string }; Returns: Json };
      admin_push_subscribe: { Args: { p_endpoint: string; p_subscription: Json; p_locale: AppLocale }; Returns: undefined };
      trip_silent_alerts: {
        Args: NoArgs;
        Returns: {
          trip_id: string;
          route_id: string;
          route_name: string;
          silent_since: string;
          locale: AppLocale;
          subscription_id: string;
          subscription: Json;
        }[];
      };

      auth_role: { Args: NoArgs; Returns: UserRole | null };
      auth_school_id: { Args: NoArgs; Returns: string | null };
      is_owner: { Args: NoArgs; Returns: boolean };
      is_school_admin: { Args: { target_school: string }; Returns: boolean };
      today_baghdad: { Args: NoArgs; Returns: string };
      current_driver_school: { Args: NoArgs; Returns: string | null };
      current_parent_school: { Args: NoArgs; Returns: string | null };
      driver_owns_running_trip: { Args: { p_trip_id: string }; Returns: boolean };
      driver_set_stop_order: {
        Args: { p_trip_id: string; p_order: string[] | null; p_saved_s?: number | null };
        Returns: undefined;
      };
      driver_report_road: {
        Args: { p_trip_id: string; p_lat: number; p_lng: number; p_kind: RoadReportKind };
        Returns: string;
      };
      driver_road_reports: {
        Args: { p_trip_id: string };
        Returns: { lat: number; lng: number; kind: RoadReportKind; created_at: string }[];
      };
      driver_today_routes: {
        Args: NoArgs;
        Returns: {
          route_id: string;
          route_name: string;
          route_type: RouteType;
          start_time: string;
          bus_plate: string | null;
          stop_count: number;
          trip_id: string | null;
          trip_status: TripStatus | null;
        }[];
      };
      driver_start_trip: { Args: { p_route_id: string; p_leg?: RouteType }; Returns: string };
      route_day_status: {
        Args: { p_date?: string };
        Returns: {
          route_id: string;
          school_id: string;
          route_name: string;
          trip_date: string;
          day_off: boolean;
          morning_needed: boolean;
          morning_trip_id: string | null;
          morning_status: TripStatus | null;
          morning_end_reason: TripEndReason | null;
          afternoon_needed: boolean;
          afternoon_trip_id: string | null;
          afternoon_status: TripStatus | null;
          afternoon_end_reason: TripEndReason | null;
          completed: boolean;
        }[];
      };
      driver_end_trip: { Args: { p_trip_id: string; p_reason?: 'driver' | 'school_arrival' | 'school_auto' }; Returns: undefined };
      admin_end_trip: { Args: { p_trip_id: string }; Returns: undefined };
      driver_trip_stops: {
        Args: { p_trip_id: string };
        Returns: {
          student_id: string;
          full_name: string;
          address_note: string;
          stop_order: number;
          lat: number | null;
          lng: number | null;
          last_event: TripEventType | null;
          last_event_at: string | null;
        }[];
      };
      driver_post_position: {
        Args: {
          p_trip_id: string;
          p_lat: number;
          p_lng: number;
          p_speed?: number | null;
          p_heading?: number | null;
          p_accuracy?: number | null;
          p_at?: string | null;
        };
        Returns: undefined;
      };
      driver_mark_stop: {
        Args: {
          p_trip_id: string;
          p_student_id: string;
          p_type: TripEventType;
          p_lat?: number | null;
          p_lng?: number | null;
          p_at?: string | null;
          p_event_id?: string | null;
        };
        Returns: string;
      };
      parent_children: {
        Args: NoArgs;
        Returns: {
          student_id: string;
          full_name: string;
          grade: string;
          school_name: string;
          route_id: string | null;
          route_name: string | null;
          route_type: RouteType | null;
          start_time: string | null;
          trip_id: string | null;
          trip_status: TripStatus | null;
          last_event: TripEventType | null;
          last_event_at: string | null;
        }[];
      };
      parent_bus_driver_avatar: {
        Args: { p_student_id: string };
        Returns: string | null;
      };
      avatar_default: {
        Args: { p_set: string; p_id: string };
        Returns: string;
      };
      parent_child_live: {
        Args: { p_student_id: string };
        Returns: {
          student_id: string;
          home_lat: number | null;
          home_lng: number | null;
          trip_id: string | null;
          route_type: RouteType | null;
          bus_lat: number | null;
          bus_lng: number | null;
          bus_heading: number | null;
          bus_speed: number | null;
          bus_at: string | null;
          eta_at: string | null;
          eta_approximate: boolean | null;
          last_event: TripEventType | null;
          last_event_at: string | null;
        }[];
      };
      can_listen_trip: { Args: { p_topic: string }; Returns: boolean };
      parent_has_consent: { Args: NoArgs; Returns: boolean };
      parent_give_consent: { Args: NoArgs; Returns: string };
      push_subscribe: { Args: { p_endpoint: string; p_subscription: Json; p_locale: AppLocale }; Returns: undefined };
      push_unsubscribe: { Args: { p_endpoint: string }; Returns: undefined };
      driver_push_subscribe: { Args: { p_endpoint: string; p_subscription: Json; p_locale: AppLocale }; Returns: undefined };
      trip_driver_reminders: {
        Args: NoArgs;
        Returns: { trip_id: string; route_name: string; locale: AppLocale; subscription_id: string; subscription: Json }[];
      };
      trip_tick_state: { Args: { p_trip_id: string }; Returns: Json };
      trip_claim_eta: { Args: { p_trip_id: string; p_every_seconds: number }; Returns: boolean };
      cleanup_old_data: { Args: NoArgs; Returns: undefined };
      admin_set_school_days: { Args: { p_days: number[] }; Returns: number[] };
      admin_set_school_hours: { Args: { p_start: string; p_end: string }; Returns: undefined };
      driver_login_try: {
        Args: { p_phone: string };
        Returns: { allowed: boolean; tries: number; locked_minutes: number }[];
      };
      current_admin_school: { Args: NoArgs; Returns: string | null };
      admin_today: {
        Args: NoArgs;
        Returns: {
          route_id: string;
          route_name: string;
          route_type: RouteType;
          start_time: string;
          bus_plate: string | null;
          driver_name: string | null;
          driver_phone: string | null;
          trip_id: string | null;
          trip_status: TripStatus | null;
          started_at: string | null;
          ended_at: string | null;
          stops_total: number;
          picked_up: number;
          absent: number;
          dropped_off: number;
          bus_lat: number | null;
          bus_lng: number | null;
          bus_at: string | null;
        }[];
      };
      admin_route_today: {
        Args: { p_route_id: string };
        Returns: {
          student_id: string;
          full_name: string;
          grade: string;
          stop_order: number;
          has_home: boolean;
          last_event: TripEventType | null;
          last_event_at: string | null;
          eta_at: string | null;
          eta_approximate: boolean | null;
        }[];
      };
      trip_alert_recipients: {
        Args: { p_trip_id: string; p_student_ids: string[] };
        Returns: { student_id: string; parent_id: string; locale: AppLocale; subscription_id: string; subscription: Json }[];
      };
      admin_set_route_stops: { Args: { p_route_id: string; p_student_ids: string[] }; Returns: number };
      admin_set_afternoon_order: { Args: { p_route_id: string; p_student_ids: string[] | null }; Returns: number };
      server_find_auth_user: { Args: { p_email: string | null; p_phone: string | null }; Returns: string | null };
      admin_mark_invited: { Args: { p_profile_id: string }; Returns: string };
      server_login_link_info: {
        Args: { p_token: string; p_mark: boolean };
        Returns: { parent_name: string; school_name: string; expires_at: string }[];
      };
      server_login_link_check: { Args: { p_token: string; p_phone: string }; Returns: number };
      server_login_link_use: { Args: { p_token: string; p_phone: string }; Returns: string | null };
      admin_import_chunk: {
        Args: { p_batch_id: string; p_rows: Json };
        Returns: { row_no: number; status: ImportRowStatus; student_id: string | null; error: string | null }[];
      };
      admin_create_student: {
        Args: {
          p_full_name: string;
          p_grade: string;
          p_gender: Gender;
          p_address_note: string;
          p_parent_id: string;
        };
        Returns: string;
      };
      // Migration 0022: only the parent sets the home, inside the school's service area.
      admin_set_service_area: { Args: { p_lat: number; p_lng: number; p_radius_m: number }; Returns: undefined };
      school_service_area: { Args: NoArgs; Returns: { lat: number; lng: number; radius_m: number }[] };
      admin_set_school_point: { Args: { p_lat: number; p_lng: number }; Returns: undefined };
      school_place: { Args: NoArgs; Returns: { lat: number; lng: number }[] };
      parent_set_home: { Args: { p_lat: number; p_lng: number }; Returns: number };
      parent_home: {
        Args: NoArgs;
        Returns: { lat: number; lng: number; set_at: string | null; set_by: 'admin' | 'parent' | null }[];
      };
      admin_change_student_parent: {
        Args: { p_student_id: string; p_parent_id: string };
        Returns: undefined;
      };
      student_duplicate_of: {
        Args: {
          p_school_id: string;
          p_full_name: string;
          p_grade: string;
          p_gender: Gender | null;
          p_parent_name: string;
          p_except: string | null;
        };
        Returns: string | null;
      };
      clean_person_name: { Args: { p_name: string }; Returns: string };
      person_name_ok: { Args: { p_name: string }; Returns: boolean };
      server_upsert_student: {
        Args: {
          p_id: string;
          p_school_id: string;
          p_full_name: string;
          p_grade: string;
          p_gender: Gender;
          p_address_note: string;
          p_lat: number | null;
          p_lng: number | null;
          p_parent_id: string | null;
        };
        Returns: string;
      };
    };
    Enums: {
      user_role: UserRole;
      route_type: RouteType;
      trip_status: TripStatus;
      trip_event_type: TripEventType;
      app_locale: AppLocale;
    };
    CompositeTypes: { [_ in never]: never };
  };
};

// ── helpers ──────────────────────────────────────────────────────────
type PublicSchema = Database['public'];
export type Tables<T extends keyof PublicSchema['Tables']> = PublicSchema['Tables'][T]['Row'];
export type TablesInsert<T extends keyof PublicSchema['Tables']> = PublicSchema['Tables'][T]['Insert'];
export type FunctionReturns<T extends keyof PublicSchema['Functions']> = PublicSchema['Functions'][T]['Returns'];
export type Views<T extends keyof PublicSchema['Views']> = PublicSchema['Views'][T]['Row'];
