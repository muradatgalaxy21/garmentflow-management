export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      accounting_period_events: {
        Row: {
          action: string
          done_at: string
          done_by: string | null
          id: string
          note: string | null
          period_month: string
        }
        ComputedFields: never
        Insert: {
          action: string
          done_at?: string
          done_by?: string | null
          id?: string
          note?: string | null
          period_month: string
        }
        Update: {
          action?: string
          done_at?: string
          done_by?: string | null
          id?: string
          note?: string | null
          period_month?: string
        }
        Relationships: []
      }
      accounting_periods: {
        Row: {
          closed_at: string | null
          closed_by: string | null
          period_month: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          closed_by?: string | null
          period_month: string
        }
        Update: {
          closed_at?: string | null
          closed_by?: string | null
          period_month?: string
        }
        Relationships: []
      }
      admin_access_codes: {
        Row: {
          attempts: number
          code: string
          created_at: string
          expires_at: string
          id: string
          requester_email: string
          requester_name: string | null
          used: boolean
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code: string
          created_at?: string
          expires_at: string
          id?: string
          requester_email: string
          requester_name?: string | null
          used?: boolean
        }
        Update: {
          attempts?: number
          code?: string
          created_at?: string
          expires_at?: string
          id?: string
          requester_email?: string
          requester_name?: string | null
          used?: boolean
        }
        Relationships: []
      }
      admin_notifications: {
        Row: {
          batch_id: string | null
          created_at: string
          id: string
          is_read: boolean
          message: string
          title: string
          type: string
        }
        ComputedFields: never
        Insert: {
          batch_id?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          message: string
          title: string
          type: string
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          message?: string
          title?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_notifications_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          client_code_expiry_days: number
          company_address: string | null
          company_email: string | null
          company_name: string
          company_ntn: string | null
          company_phone: string | null
          daily_summary_enabled: boolean
          daily_summary_recipients: string[]
          default_worker_language: string
          id: boolean
          logo_url: string | null
          low_stock_default: number
          notify_department_closed: boolean
          notify_new_order: boolean
          notify_new_rfq: boolean
          owner_email: string
          staff_helper_enabled: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          client_code_expiry_days?: number
          company_address?: string | null
          company_email?: string | null
          company_name?: string
          company_ntn?: string | null
          company_phone?: string | null
          daily_summary_enabled?: boolean
          daily_summary_recipients?: string[]
          default_worker_language?: string
          id?: boolean
          logo_url?: string | null
          low_stock_default?: number
          notify_department_closed?: boolean
          notify_new_order?: boolean
          notify_new_rfq?: boolean
          owner_email?: string
          staff_helper_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          client_code_expiry_days?: number
          company_address?: string | null
          company_email?: string | null
          company_name?: string
          company_ntn?: string | null
          company_phone?: string | null
          daily_summary_enabled?: boolean
          daily_summary_recipients?: string[]
          default_worker_language?: string
          id?: boolean
          logo_url?: string | null
          low_stock_default?: number
          notify_department_closed?: boolean
          notify_new_order?: boolean
          notify_new_rfq?: boolean
          owner_email?: string
          staff_helper_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      assistant_usage: {
        Row: {
          at: string
          id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          id?: number
          user_id: string
        }
        Update: {
          at?: string
          id?: number
          user_id?: string
        }
        Relationships: []
      }
      batch_department_status: {
        Row: {
          batch_id: string
          closed_at: string | null
          closed_by: string | null
          department: string
          end_enabled: boolean
          end_verification_status: string
          opened_at: string
          opened_by: string | null
          skip_note: string | null
          skip_reason: string | null
          start_verification_status: string
          status: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          closed_at?: string | null
          closed_by?: string | null
          department: string
          end_enabled?: boolean
          end_verification_status?: string
          opened_at?: string
          opened_by?: string | null
          skip_note?: string | null
          skip_reason?: string | null
          start_verification_status?: string
          status?: string
        }
        Update: {
          batch_id?: string
          closed_at?: string | null
          closed_by?: string | null
          department?: string
          end_enabled?: boolean
          end_verification_status?: string
          opened_at?: string
          opened_by?: string | null
          skip_note?: string | null
          skip_reason?: string | null
          start_verification_status?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "batch_department_status_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_dispatches: {
        Row: {
          batch_id: string
          carrier: string | null
          carton_count: number
          created_at: string
          created_by: string | null
          dispatch_date: string
          dispatch_note: string | null
          id: string
          pcs_count: number | null
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          carrier?: string | null
          carton_count: number
          created_at?: string
          created_by?: string | null
          dispatch_date: string
          dispatch_note?: string | null
          id?: string
          pcs_count?: number | null
        }
        Update: {
          batch_id?: string
          carrier?: string | null
          carton_count?: number
          created_at?: string
          created_by?: string | null
          dispatch_date?: string
          dispatch_note?: string | null
          id?: string
          pcs_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "batch_dispatches_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_pack_ratios: {
        Row: {
          batch_id: string
          ratio: NonNullable<Json>
          set_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          ratio: NonNullable<Json>
          set_by?: string | null
          updated_at?: string
        }
        Update: {
          batch_id?: string
          ratio?: NonNullable<Json>
          set_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "batch_pack_ratios_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: true
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_pause_log: {
        Row: {
          action: string
          batch_id: string
          by_user: string
          created_at: string
          id: string
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          batch_id: string
          by_user: string
          created_at?: string
          id?: string
          reason?: string | null
        }
        Update: {
          action?: string
          batch_id?: string
          by_user?: string
          created_at?: string
          id?: string
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "batch_pause_log_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_phase_panel_rates: {
        Row: {
          batch_id: string
          created_at: string
          id: string
          label: string
          phase_id: string
          rate_per_piece: number
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          created_at?: string
          id?: string
          label: string
          phase_id: string
          rate_per_piece?: number
        }
        Update: {
          batch_id?: string
          created_at?: string
          id?: string
          label?: string
          phase_id?: string
          rate_per_piece?: number
        }
        Relationships: [
          {
            foreignKeyName: "batch_phase_panel_rates_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_phase_panel_rates_phase_id_fkey"
            columns: ["phase_id"]
            isOneToOne: false
            referencedRelation: "production_phases"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_phase_rates: {
        Row: {
          batch_id: string
          created_at: string
          id: string
          phase_id: string
          quantity_locked: boolean
          rate_per_piece: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          created_at?: string
          id?: string
          phase_id: string
          quantity_locked?: boolean
          rate_per_piece?: number
          updated_at?: string
        }
        Update: {
          batch_id?: string
          created_at?: string
          id?: string
          phase_id?: string
          quantity_locked?: boolean
          rate_per_piece?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "batch_phase_rates_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_phase_rates_phase_id_fkey"
            columns: ["phase_id"]
            isOneToOne: false
            referencedRelation: "production_phases"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_phase_status: {
        Row: {
          batch_id: string
          closed_at: string | null
          closed_by: string | null
          created_at: string
          id: string
          phase_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          id?: string
          phase_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          batch_id?: string
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          id?: string
          phase_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "batch_phase_status_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_phase_status_phase_id_fkey"
            columns: ["phase_id"]
            isOneToOne: false
            referencedRelation: "production_phases"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_stage_skip_log: {
        Row: {
          action: string
          batch_id: string
          by_user: string
          created_at: string
          department: string
          id: string
          note: string | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          action: string
          batch_id: string
          by_user: string
          created_at?: string
          department: string
          id?: string
          note?: string | null
          reason: string
        }
        Update: {
          action?: string
          batch_id?: string
          by_user?: string
          created_at?: string
          department?: string
          id?: string
          note?: string | null
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "batch_stage_skip_log_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_tracking: {
        Row: {
          batch_id: string
          created_at: string
          id: string
          notes: string | null
          panel_rate_id: string | null
          phase_id: string
          quantity_completed: number
          quantity_wasted: number
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          created_at?: string
          id?: string
          notes?: string | null
          panel_rate_id?: string | null
          phase_id: string
          quantity_completed?: number
          quantity_wasted?: number
          worker_id: string
        }
        Update: {
          batch_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          panel_rate_id?: string | null
          phase_id?: string
          quantity_completed?: number
          quantity_wasted?: number
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "batch_tracking_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_tracking_panel_rate_id_fkey"
            columns: ["panel_rate_id"]
            isOneToOne: false
            referencedRelation: "batch_phase_panel_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_tracking_phase_id_fkey"
            columns: ["phase_id"]
            isOneToOne: false
            referencedRelation: "production_phases"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_worker_sessions: {
        Row: {
          batch_id: string
          created_at: string
          end_time: string | null
          id: string
          notes: string | null
          phase_id: string
          quantity_completed: number | null
          quantity_wasted: number | null
          start_time: string
          status: string
          updated_at: string
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          created_at?: string
          end_time?: string | null
          id?: string
          notes?: string | null
          phase_id: string
          quantity_completed?: number | null
          quantity_wasted?: number | null
          start_time?: string
          status?: string
          updated_at?: string
          worker_id: string
        }
        Update: {
          batch_id?: string
          created_at?: string
          end_time?: string | null
          id?: string
          notes?: string | null
          phase_id?: string
          quantity_completed?: number | null
          quantity_wasted?: number | null
          start_time?: string
          status?: string
          updated_at?: string
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "batch_worker_sessions_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_worker_sessions_phase_id_fkey"
            columns: ["phase_id"]
            isOneToOne: false
            referencedRelation: "production_phases"
            referencedColumns: ["id"]
          },
        ]
      }
      bundle_quality_checks: {
        Row: {
          alter_reason: string | null
          batch_id: string
          bundle_id: string
          checked_at: string
          checked_by: string
          id: string
          reject_reason: string | null
          routed_to_department: string | null
          verdict: string
        }
        ComputedFields: never
        Insert: {
          alter_reason?: string | null
          batch_id: string
          bundle_id: string
          checked_at?: string
          checked_by: string
          id?: string
          reject_reason?: string | null
          routed_to_department?: string | null
          verdict: string
        }
        Update: {
          alter_reason?: string | null
          batch_id?: string
          bundle_id?: string
          checked_at?: string
          checked_by?: string
          id?: string
          reject_reason?: string | null
          routed_to_department?: string | null
          verdict?: string
        }
        Relationships: [
          {
            foreignKeyName: "bundle_quality_checks_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bundle_quality_checks_bundle_id_fkey"
            columns: ["bundle_id"]
            isOneToOne: false
            referencedRelation: "production_bundles"
            referencedColumns: ["id"]
          },
        ]
      }
      bundle_transfers: {
        Row: {
          bundle_id: string
          created_at: string
          from_sub_dept: string | null
          id: string
          pcs: number
          to_sub_dept: string
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          bundle_id: string
          created_at?: string
          from_sub_dept?: string | null
          id?: string
          pcs: number
          to_sub_dept: string
          worker_id: string
        }
        Update: {
          bundle_id?: string
          created_at?: string
          from_sub_dept?: string | null
          id?: string
          pcs?: number
          to_sub_dept?: string
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bundle_transfers_bundle_id_fkey"
            columns: ["bundle_id"]
            isOneToOne: false
            referencedRelation: "production_bundles"
            referencedColumns: ["id"]
          },
        ]
      }
      change_log: {
        Row: {
          action_id: string | null
          changed_at: string
          changed_by: string
          id: number
          label: string | null
          new_values: NonNullable<Json>
          old_values: Json | null
          op: string
          row_id: string | null
          row_key: NonNullable<Json>
          table_name: string
          undone_at: string | null
        }
        ComputedFields: never
        Insert: {
          action_id?: string | null
          changed_at?: string
          changed_by: string
          id?: number
          label?: string | null
          new_values: NonNullable<Json>
          old_values?: Json | null
          op: string
          row_id?: string | null
          row_key: NonNullable<Json>
          table_name: string
          undone_at?: string | null
        }
        Update: {
          action_id?: string | null
          changed_at?: string
          changed_by?: string
          id?: number
          label?: string | null
          new_values?: NonNullable<Json>
          old_values?: Json | null
          op?: string
          row_id?: string | null
          row_key?: NonNullable<Json>
          table_name?: string
          undone_at?: string | null
        }
        Relationships: []
      }
      client_inbox_messages: {
        Row: {
          client_id: string
          created_at: string
          id: string
          message: string
          order_id: string | null
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
          type: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          message: string
          order_id?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          type?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          message?: string
          order_id?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_inbox_messages_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      client_invite_codes: {
        Row: {
          code: string
          created_at: string
          created_by: string
          email: string | null
          expires_at: string
          id: string
          order_id: string | null
          redeemed_at: string | null
          redeemed_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by: string
          email?: string | null
          expires_at: string
          id?: string
          order_id?: string | null
          redeemed_at?: string | null
          redeemed_by?: string | null
          status?: string
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string
          email?: string | null
          expires_at?: string
          id?: string
          order_id?: string | null
          redeemed_at?: string | null
          redeemed_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_invite_codes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      client_payments: {
        Row: {
          amount: number
          client_id: string
          created_at: string
          created_by: string | null
          discarded_at: string | null
          discarded_by: string | null
          id: string
          method: string
          modified_at: string
          modified_by: string | null
          notes: string | null
          order_id: string | null
          posted_at: string | null
          posted_by: string | null
          received_on: string
          reference: string | null
          reverses_id: string | null
          self_approved: boolean
          status: string
          void_reason: string | null
          voided_by_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          client_id: string
          created_at?: string
          created_by?: string | null
          discarded_at?: string | null
          discarded_by?: string | null
          id?: string
          method?: string
          modified_at?: string
          modified_by?: string | null
          notes?: string | null
          order_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          received_on?: string
          reference?: string | null
          reverses_id?: string | null
          self_approved?: boolean
          status?: string
          void_reason?: string | null
          voided_by_id?: string | null
        }
        Update: {
          amount?: number
          client_id?: string
          created_at?: string
          created_by?: string | null
          discarded_at?: string | null
          discarded_by?: string | null
          id?: string
          method?: string
          modified_at?: string
          modified_by?: string | null
          notes?: string | null
          order_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          received_on?: string
          reference?: string | null
          reverses_id?: string | null
          self_approved?: boolean
          status?: string
          void_reason?: string | null
          voided_by_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_payments_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: false
            referencedRelation: "client_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_payments_voided_by_id_fkey"
            columns: ["voided_by_id"]
            isOneToOne: false
            referencedRelation: "client_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      department_cost_rates: {
        Row: {
          department: string
          id: string
          label: string
          rate: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          department: string
          id?: string
          label: string
          rate: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          department?: string
          id?: string
          label?: string
          rate?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      department_entries: {
        Row: {
          batch_id: string
          created_at: string
          department: string
          entered_by: string | null
          id: string
          inventory_item_id: string | null
          payload: NonNullable<Json>
          stage: string
          total_cost: number | null
          work_date: string | null
          worker_id: string | null
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          created_at?: string
          department: string
          entered_by?: string | null
          id?: string
          inventory_item_id?: string | null
          payload: NonNullable<Json>
          stage?: string
          total_cost?: number | null
          work_date?: string | null
          worker_id?: string | null
        }
        Update: {
          batch_id?: string
          created_at?: string
          department?: string
          entered_by?: string | null
          id?: string
          inventory_item_id?: string | null
          payload?: NonNullable<Json>
          stage?: string
          total_cost?: number | null
          work_date?: string | null
          worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "department_entries_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_entries_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
        ]
      }
      department_sequence: {
        Row: {
          department: string
          order_index: number
          parallel_group: number
        }
        ComputedFields: never
        Insert: {
          department: string
          order_index: number
          parallel_group: number
        }
        Update: {
          department?: string
          order_index?: number
          parallel_group?: number
        }
        Relationships: []
      }
      employee_pay: {
        Row: {
          base_salary: number
          default_piece_rate: number
          updated_at: string
          updated_by: string | null
          user_id: string
          wage_type: string
        }
        ComputedFields: never
        Insert: {
          base_salary?: number
          default_piece_rate?: number
          updated_at?: string
          updated_by?: string | null
          user_id: string
          wage_type?: string
        }
        Update: {
          base_salary?: number
          default_piece_rate?: number
          updated_at?: string
          updated_by?: string | null
          user_id?: string
          wage_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_pay_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          category: string
          created_at: string
          created_by: string | null
          discarded_at: string | null
          discarded_by: string | null
          id: string
          method: string
          modified_at: string
          modified_by: string | null
          notes: string | null
          paid_to: string | null
          posted_at: string | null
          posted_by: string | null
          reverses_id: string | null
          self_approved: boolean
          spent_on: string
          status: string
          updated_at: string
          void_reason: string | null
          voided_by_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          category?: string
          created_at?: string
          created_by?: string | null
          discarded_at?: string | null
          discarded_by?: string | null
          id?: string
          method?: string
          modified_at?: string
          modified_by?: string | null
          notes?: string | null
          paid_to?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reverses_id?: string | null
          self_approved?: boolean
          spent_on?: string
          status?: string
          updated_at?: string
          void_reason?: string | null
          voided_by_id?: string | null
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          created_by?: string | null
          discarded_at?: string | null
          discarded_by?: string | null
          id?: string
          method?: string
          modified_at?: string
          modified_by?: string | null
          notes?: string | null
          paid_to?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reverses_id?: string | null
          self_approved?: boolean
          spent_on?: string
          status?: string
          updated_at?: string
          void_reason?: string | null
          voided_by_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expenses_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_voided_by_id_fkey"
            columns: ["voided_by_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_items: {
        Row: {
          attributes: NonNullable<Json>
          category: string | null
          created_at: string
          id: string
          name: string
          notes: string | null
          quantity_on_hand: number
          reorder_level: number
          sku: string
          unit: string
          unit_cost: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attributes?: NonNullable<Json>
          category?: string | null
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          quantity_on_hand?: number
          reorder_level?: number
          sku: string
          unit?: string
          unit_cost?: number | null
          updated_at?: string
        }
        Update: {
          attributes?: NonNullable<Json>
          category?: string | null
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          quantity_on_hand?: number
          reorder_level?: number
          sku?: string
          unit?: string
          unit_cost?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      inventory_movements: {
        Row: {
          created_at: string
          id: string
          item_id: string
          order_id: string | null
          performed_by: string | null
          quantity: number
          reason: string | null
          type: Database["public"]["Enums"]["movement_type"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          item_id: string
          order_id?: string | null
          performed_by?: string | null
          quantity: number
          reason?: string | null
          type: Database["public"]["Enums"]["movement_type"]
        }
        Update: {
          created_at?: string
          id?: string
          item_id?: string
          order_id?: string | null
          performed_by?: string | null
          quantity?: number
          reason?: string | null
          type?: Database["public"]["Enums"]["movement_type"]
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movements_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_updates: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          order_id: string
          status: Database["public"]["Enums"]["order_status"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          order_id: string
          status: Database["public"]["Enums"]["order_status"]
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          order_id?: string
          status?: Database["public"]["Enums"]["order_status"]
        }
        Relationships: [
          {
            foreignKeyName: "order_updates_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          client_id: string
          color_breakdown: NonNullable<Json>
          created_at: string
          currency: string | null
          expected_delivery: string | null
          id: string
          order_number: string
          party_name: string | null
          placed_by_client: boolean
          product_summary: string
          quantity: number
          status: Database["public"]["Enums"]["order_status"]
          total_amount: number | null
          tracking_number: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          color_breakdown?: NonNullable<Json>
          created_at?: string
          currency?: string | null
          expected_delivery?: string | null
          id?: string
          order_number?: string
          party_name?: string | null
          placed_by_client?: boolean
          product_summary: string
          quantity: number
          status?: Database["public"]["Enums"]["order_status"]
          total_amount?: number | null
          tracking_number?: string | null
          updated_at?: string
        }
        Update: {
          client_id?: string
          color_breakdown?: NonNullable<Json>
          created_at?: string
          currency?: string | null
          expected_delivery?: string | null
          id?: string
          order_number?: string
          party_name?: string | null
          placed_by_client?: boolean
          product_summary?: string
          quantity?: number
          status?: Database["public"]["Enums"]["order_status"]
          total_amount?: number | null
          tracking_number?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      owner_action_codes: {
        Row: {
          attempts: number
          code_hash: string
          created_at: string
          expires_at: string
          id: string
          purpose: string
          requested_by: string
          target: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          created_at?: string
          expires_at: string
          id?: string
          purpose: string
          requested_by: string
          target: string
          used_at?: string | null
        }
        Update: {
          attempts?: number
          code_hash?: string
          created_at?: string
          expires_at?: string
          id?: string
          purpose?: string
          requested_by?: string
          target?: string
          used_at?: string | null
        }
        Relationships: []
      }
      permission_change_log: {
        Row: {
          changed_at: string
          changed_by: string | null
          changed_by_name: string | null
          id: string
          new_value: boolean
          old_value: boolean
          permission: string
          user_id: string
          user_name: string | null
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          id?: string
          new_value: boolean
          old_value: boolean
          permission: string
          user_id: string
          user_name?: string | null
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          id?: string
          new_value?: boolean
          old_value?: boolean
          permission?: string
          user_id?: string
          user_name?: string | null
        }
        Relationships: []
      }
      production_batches: {
        Row: {
          created_at: string
          id: string
          material_item_id: string | null
          order_id: string
          qr_code_hash: string
          size_plan: Json | null
          status: string
          style_number: string
          total_quantity: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          material_item_id?: string | null
          order_id: string
          qr_code_hash?: string
          size_plan?: Json | null
          status?: string
          style_number: string
          total_quantity: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          material_item_id?: string | null
          order_id?: string
          qr_code_hash?: string
          size_plan?: Json | null
          status?: string
          style_number?: string
          total_quantity?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_batches_material_item_id_fkey"
            columns: ["material_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_batches_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      production_bundles: {
        Row: {
          batch_id: string
          bundle_no: number
          created_at: string
          created_by: string | null
          id: string
          lot_no: string
          pcs_count: number
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          bundle_no: number
          created_at?: string
          created_by?: string | null
          id?: string
          lot_no: string
          pcs_count: number
        }
        Update: {
          batch_id?: string
          bundle_no?: number
          created_at?: string
          created_by?: string | null
          id?: string
          lot_no?: string
          pcs_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "production_bundles_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      production_phases: {
        Row: {
          created_at: string
          id: string
          name: string
          sequence_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          sequence_order: number
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          sequence_order?: number
        }
        Relationships: []
      }
      profiles: {
        Row: {
          client_activated: boolean
          company: string | null
          created_at: string
          deactivated_at: string | null
          deactivated_by: string | null
          department: string | null
          email: string | null
          employee_id: string | null
          full_name: string | null
          id: string
          phone: string | null
          skills: string[] | null
          sub_department: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_activated?: boolean
          company?: string | null
          created_at?: string
          deactivated_at?: string | null
          deactivated_by?: string | null
          department?: string | null
          email?: string | null
          employee_id?: string | null
          full_name?: string | null
          id: string
          phone?: string | null
          skills?: string[] | null
          sub_department?: string | null
          updated_at?: string
        }
        Update: {
          client_activated?: boolean
          company?: string | null
          created_at?: string
          deactivated_at?: string | null
          deactivated_by?: string | null
          department?: string | null
          email?: string | null
          employee_id?: string | null
          full_name?: string | null
          id?: string
          phone?: string | null
          skills?: string[] | null
          sub_department?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      rfqs: {
        Row: {
          assigned_to: string | null
          company: string | null
          created_at: string
          email: string
          id: string
          message: string
          name: string
          notes: string | null
          phone: string | null
          product_type: string | null
          quantity: string | null
          status: Database["public"]["Enums"]["rfq_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          company?: string | null
          created_at?: string
          email: string
          id?: string
          message: string
          name: string
          notes?: string | null
          phone?: string | null
          product_type?: string | null
          quantity?: string | null
          status?: Database["public"]["Enums"]["rfq_status"]
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          company?: string | null
          created_at?: string
          email?: string
          id?: string
          message?: string
          name?: string
          notes?: string | null
          phone?: string | null
          product_type?: string | null
          quantity?: string | null
          status?: Database["public"]["Enums"]["rfq_status"]
          updated_at?: string
        }
        Relationships: []
      }
      user_notifications: {
        Row: {
          body: string
          created_at: string
          emailed_at: string | null
          id: string
          kind: string
          link: string | null
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          emailed_at?: string | null
          id?: string
          kind: string
          link?: string | null
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          emailed_at?: string | null
          id?: string
          kind?: string
          link?: string | null
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      user_permissions: {
        Row: {
          created_at: string
          granted_by: string | null
          permission: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted_by?: string | null
          permission: string
          user_id: string
        }
        Update: {
          created_at?: string
          granted_by?: string | null
          permission?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_settings: {
        Row: {
          email_notifications: boolean
          language: string | null
          muted_kinds: string[]
          text_size: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          email_notifications?: boolean
          language?: string | null
          muted_kinds?: string[]
          text_size?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          email_notifications?: boolean
          language?: string | null
          muted_kinds?: string[]
          text_size?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      vendor_bill_items: {
        Row: {
          amount: number | null
          bill_id: string
          created_at: string
          description: string
          id: string
          inventory_item_id: string | null
          quantity: number
          unit: string | null
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          amount?: never
          bill_id: string
          created_at?: string
          description: string
          id?: string
          inventory_item_id?: string | null
          quantity: number
          unit?: string | null
          unit_price: number
        }
        Update: {
          amount?: never
          bill_id?: string
          created_at?: string
          description?: string
          id?: string
          inventory_item_id?: string | null
          quantity?: number
          unit?: string | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "vendor_bill_items_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "vendor_bill_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bill_items_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "vendor_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bill_items_inventory_item_id_fkey"
            columns: ["inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_bills: {
        Row: {
          bill_date: string
          bill_no: string | null
          created_at: string
          created_by: string | null
          discarded_at: string | null
          discarded_by: string | null
          due_date: string | null
          id: string
          modified_at: string
          modified_by: string | null
          notes: string | null
          posted_at: string | null
          posted_by: string | null
          reverses_id: string | null
          self_approved: boolean
          status: string
          total_amount: number
          updated_at: string
          vendor_id: string
          void_reason: string | null
          voided_by_id: string | null
        }
        ComputedFields: never
        Insert: {
          bill_date?: string
          bill_no?: string | null
          created_at?: string
          created_by?: string | null
          discarded_at?: string | null
          discarded_by?: string | null
          due_date?: string | null
          id?: string
          modified_at?: string
          modified_by?: string | null
          notes?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reverses_id?: string | null
          self_approved?: boolean
          status?: string
          total_amount?: number
          updated_at?: string
          vendor_id: string
          void_reason?: string | null
          voided_by_id?: string | null
        }
        Update: {
          bill_date?: string
          bill_no?: string | null
          created_at?: string
          created_by?: string | null
          discarded_at?: string | null
          discarded_by?: string | null
          due_date?: string | null
          id?: string
          modified_at?: string
          modified_by?: string | null
          notes?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reverses_id?: string | null
          self_approved?: boolean
          status?: string
          total_amount?: number
          updated_at?: string
          vendor_id?: string
          void_reason?: string | null
          voided_by_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_bills_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: false
            referencedRelation: "vendor_bill_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bills_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: false
            referencedRelation: "vendor_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bills_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bills_voided_by_id_fkey"
            columns: ["voided_by_id"]
            isOneToOne: false
            referencedRelation: "vendor_bill_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bills_voided_by_id_fkey"
            columns: ["voided_by_id"]
            isOneToOne: false
            referencedRelation: "vendor_bills"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_payments: {
        Row: {
          amount: number
          bill_id: string | null
          created_at: string
          created_by: string | null
          discarded_at: string | null
          discarded_by: string | null
          id: string
          method: string
          modified_at: string
          modified_by: string | null
          notes: string | null
          paid_on: string
          posted_at: string | null
          posted_by: string | null
          reference: string | null
          reverses_id: string | null
          self_approved: boolean
          status: string
          vendor_id: string
          void_reason: string | null
          voided_by_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          bill_id?: string | null
          created_at?: string
          created_by?: string | null
          discarded_at?: string | null
          discarded_by?: string | null
          id?: string
          method?: string
          modified_at?: string
          modified_by?: string | null
          notes?: string | null
          paid_on?: string
          posted_at?: string | null
          posted_by?: string | null
          reference?: string | null
          reverses_id?: string | null
          self_approved?: boolean
          status?: string
          vendor_id: string
          void_reason?: string | null
          voided_by_id?: string | null
        }
        Update: {
          amount?: number
          bill_id?: string | null
          created_at?: string
          created_by?: string | null
          discarded_at?: string | null
          discarded_by?: string | null
          id?: string
          method?: string
          modified_at?: string
          modified_by?: string | null
          notes?: string | null
          paid_on?: string
          posted_at?: string | null
          posted_by?: string | null
          reference?: string | null
          reverses_id?: string | null
          self_approved?: boolean
          status?: string
          vendor_id?: string
          void_reason?: string | null
          voided_by_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_payments_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "vendor_bill_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_payments_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "vendor_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_payments_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: false
            referencedRelation: "vendor_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_payments_voided_by_id_fkey"
            columns: ["voided_by_id"]
            isOneToOne: false
            referencedRelation: "vendor_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      vendors: {
        Row: {
          address: string | null
          category: string
          contact_person: string | null
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          name: string
          notes: string | null
          opening_balance: number
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          category?: string
          contact_person?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          opening_balance?: number
          phone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          category?: string
          contact_person?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          opening_balance?: number
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      worker_inbox_messages: {
        Row: {
          batch_id: string | null
          created_at: string
          department: string | null
          id: string
          message: string
          payload: Json | null
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
          type: string
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          batch_id?: string | null
          created_at?: string
          department?: string | null
          id?: string
          message: string
          payload?: Json | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          type: string
          worker_id: string
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          department?: string | null
          id?: string
          message?: string
          payload?: Json | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          type?: string
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "worker_inbox_messages_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      bundle_quality_status: {
        Row: {
          alter_reason: string | null
          batch_id: string | null
          bundle_id: string | null
          checked_at: string | null
          checked_by: string | null
          is_quality_complete: boolean | null
          latest_verdict: string | null
          reject_reason: string | null
          routed_to_department: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "bundle_quality_checks_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "production_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bundle_quality_checks_bundle_id_fkey"
            columns: ["bundle_id"]
            isOneToOne: false
            referencedRelation: "production_bundles"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_bill_balances: {
        Row: {
          balance: number | null
          bill_date: string | null
          bill_no: string | null
          created_by: string | null
          doc_status: string | null
          due_date: string | null
          id: string | null
          paid_amount: number | null
          reverses_id: string | null
          status: string | null
          total_amount: number | null
          vendor_id: string | null
          voided_by_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "vendor_bills_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: false
            referencedRelation: "vendor_bill_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bills_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: false
            referencedRelation: "vendor_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bills_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bills_voided_by_id_fkey"
            columns: ["voided_by_id"]
            isOneToOne: false
            referencedRelation: "vendor_bill_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bills_voided_by_id_fkey"
            columns: ["voided_by_id"]
            isOneToOne: false
            referencedRelation: "vendor_bills"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      admin_accounts: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          full_name: string
          last_sign_in_at: string
          user_id: string
        }[]
      }
      batch_size_actuals: {
        Args: { _batch_id: string }
        Returns: {
          cut: number
          packed: number
          rejected: number
          size: string
        }[]
      }
      can_manage_pay_of: { Args: { _target: string }; Returns: boolean }
      can_worker_enter_phase: {
        Args: { _phase_id: string; _worker_id: string }
        Returns: boolean
      }
      change_log_key: { Args: { _row: Json; _table: string }; Returns: Json }
      change_log_perms: { Args: { _table: string }; Returns: string[] }
      change_log_where: {
        Args: { _key: Json; _table: string }
        Returns: string
      }
      close_period: {
        Args: { _month: string; _note?: string }
        Returns: undefined
      }
      consume_owner_code: {
        Args: { _by: string; _code: string; _purpose: string; _target: string }
        Returns: string
      }
      deactivate_user_account: {
        Args: { _by: string; _target: string }
        Returns: undefined
      }
      department_gate_blocker: {
        Args: { _batch_id: string; _department: string }
        Returns: string
      }
      dept_skills: { Args: { _dept: string; _sub: string }; Returns: string[] }
      discard_finance_draft: {
        Args: { _id: string; _table: string }
        Returns: undefined
      }
      dispatch_availability: {
        Args: { p_batch_id?: string }
        Returns: {
          batch_id: string
          dispatched_pcs: number
          packed_pcs: number
        }[]
      }
      finance_area: { Args: { _table: string }; Returns: string }
      finance_check_table: { Args: { _table: string }; Returns: undefined }
      finance_doc_date: {
        Args: { _row: Json; _table: string }
        Returns: string
      }
      finance_party_names: {
        Args: { _ids: string[] }
        Returns: {
          id: string
          name: string
        }[]
      }
      finance_wage_totals: {
        Args: { _from: string; _to: string }
        Returns: {
          monthly_salaries: number
          piece_rate: number
        }[]
      }
      has_any_permission: {
        Args: { _permissions: string[]; _user_id: string }
        Returns: boolean
      }
      has_batch_access: {
        Args: { _batch_id: string; _user_id: string }
        Returns: boolean
      }
      has_permission: {
        Args: { _permission: string; _user_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_period_closed: { Args: { _d: string }; Returns: boolean }
      is_previous_phase_closed: {
        Args: { _batch_id: string; _phase_id: string }
        Returns: boolean
      }
      is_removed: { Args: { _user_id: string }; Returns: boolean }
      issue_owner_code: {
        Args: { _by: string; _code: string; _purpose: string; _target: string }
        Returns: string
      }
      low_stock_default: { Args: Record<PropertyKey, never>; Returns: number }
      merge_dept_skills: {
        Args: { _dept: string; _skills: string[]; _sub: string }
        Returns: string[]
      }
      my_recent_actions: {
        Args: Record<PropertyKey, never>
        Returns: {
          action_id: string
          changed_at: string
          changes: number
          label: string
        }[]
      }
      notify_users: {
        Args: {
          _body: string
          _kind: string
          _link: string
          _title: string
          _user_ids: string[]
        }
        Returns: undefined
      }
      owner_code_hash: {
        Args: { _code: string; _id: string; _purpose: string; _target: string }
        Returns: string
      }
      pending_request_alerts: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          id: string
          kind: string
          label: string
        }[]
      }
      person_name: { Args: { _id: string }; Returns: string }
      post_finance_entry: {
        Args: { _expected_modified_at: string; _id: string; _table: string }
        Returns: undefined
      }
      public_app_settings: {
        Args: Record<PropertyKey, never>
        Returns: {
          company_address: string
          company_email: string
          company_name: string
          company_phone: string
          default_worker_language: string
          logo_url: string
          staff_helper_enabled: boolean
        }[]
      }
      reopen_period: {
        Args: { _month: string; _note: string }
        Returns: undefined
      }
      resolve_office_entry: {
        Args: { _decision: string; _msg_id: string; _note?: string }
        Returns: undefined
      }
      restore_user_account: { Args: { _target: string }; Returns: undefined }
      server_now: { Args: Record<PropertyKey, never>; Returns: string }
      set_accessories_stage: {
        Args: { _action: string; _batch_id: string }
        Returns: undefined
      }
      set_batch_paused: {
        Args: { _batch_id: string; _paused: boolean; _reason?: string }
        Returns: undefined
      }
      set_stage_skip: {
        Args: {
          _batch_id: string
          _department: string
          _note?: string
          _reason: string
        }
        Returns: undefined
      }
      submit_accessory_arrival: {
        Args: {
          _all_received: boolean
          _batch_id: string
          _item_id: string
          _new_item: Json
          _notes: string
          _quantity: number
          _work_date: string
          _worker_id: string
        }
        Returns: string
      }
      submit_office_entry: {
        Args: {
          _batch_id: string
          _department: string
          _finished: boolean
          _notes: string
          _rate_label: string
          _rows: Json
          _work_date: string
        }
        Returns: string
      }
      tag_my_changes: {
        Args: { _label: string; _since: string }
        Returns: string
      }
      undo_action: { Args: { _action_id: string }; Returns: undefined }
      undo_stage_skip: {
        Args: { _batch_id: string; _department: string; _note?: string }
        Returns: undefined
      }
      users_with_roles: {
        Args: { _roles: Database["public"]["Enums"]["app_role"][] }
        Returns: string[]
      }
      void_finance_entry: {
        Args: { _id: string; _reason: string; _table: string }
        Returns: string
      }
    }
    Enums: {
      app_role: "admin" | "staff" | "client" | "worker" | "manager"
      movement_type: "in" | "out" | "adjust"
      order_status:
        | "pending"
        | "in_production"
        | "qc"
        | "shipped"
        | "delivered"
        | "cancelled"
      rfq_status: "new" | "contacted" | "quoted" | "won" | "lost"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "staff", "client", "worker", "manager"],
      movement_type: ["in", "out", "adjust"],
      order_status: [
        "pending",
        "in_production",
        "qc",
        "shipped",
        "delivered",
        "cancelled",
      ],
      rfq_status: ["new", "contacted", "quoted", "won", "lost"],
    },
  },
} as const
