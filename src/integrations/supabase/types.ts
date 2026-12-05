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
    PostgrestVersion: "12.2.3"
  }
  public: {
    Tables: {
      action_permissions: {
        Row: {
          action_key: string
          allowed_roles: Database["public"]["Enums"]["app_role"][]
          created_at: string
          id: string
          tenant_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          action_key: string
          allowed_roles?: Database["public"]["Enums"]["app_role"][]
          created_at?: string
          id?: string
          tenant_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          action_key?: string
          allowed_roles?: Database["public"]["Enums"]["app_role"][]
          created_at?: string
          id?: string
          tenant_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "action_permissions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_status_options: {
        Row: {
          color: string
          created_at: string
          emoji: string | null
          id: string
          is_active: boolean
          name: string
          sort_order: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color: string
          created_at?: string
          emoji?: string | null
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          color?: string
          created_at?: string
          emoji?: string | null
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_status_options_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      annual_task_completions: {
        Row: {
          annual_task_id: string | null
          completed_at: string | null
          completed_by: string | null
          created_at: string | null
          id: string
          linked_task_id: string | null
          notes: string | null
          year: number
        }
        ComputedFields: never
        Insert: {
          annual_task_id?: string | null
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string | null
          id?: string
          linked_task_id?: string | null
          notes?: string | null
          year: number
        }
        Update: {
          annual_task_id?: string | null
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string | null
          id?: string
          linked_task_id?: string | null
          notes?: string | null
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "annual_task_completions_annual_task_id_fkey"
            columns: ["annual_task_id"]
            isOneToOne: false
            referencedRelation: "annual_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "annual_task_completions_linked_task_id_fkey"
            columns: ["linked_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      annual_tasks: {
        Row: {
          auto_execute: boolean | null
          automation_rule_id: string | null
          category: string
          created_at: string | null
          description: string | null
          due_day: number | null
          due_month: number
          execute_function: string | null
          id: string
          is_system_task: boolean | null
          tenant_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          auto_execute?: boolean | null
          automation_rule_id?: string | null
          category?: string
          created_at?: string | null
          description?: string | null
          due_day?: number | null
          due_month: number
          execute_function?: string | null
          id?: string
          is_system_task?: boolean | null
          tenant_id?: string | null
          title: string
        }
        Update: {
          auto_execute?: boolean | null
          automation_rule_id?: string | null
          category?: string
          created_at?: string | null
          description?: string | null
          due_day?: number | null
          due_month?: number
          execute_function?: string | null
          id?: string
          is_system_task?: boolean | null
          tenant_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "annual_tasks_automation_rule_id_fkey"
            columns: ["automation_rule_id"]
            isOneToOne: false
            referencedRelation: "automation_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "annual_tasks_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          created_at: string
          id: string
          setting_key: string
          setting_value: string | null
          tenant_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          setting_key: string
          setting_value?: string | null
          tenant_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          setting_key?: string
          setting_value?: string | null
          tenant_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_settings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_categories: {
        Row: {
          color: string | null
          created_at: string
          icon: string | null
          id: string
          is_active: boolean
          label: string
          name: string
          order_index: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          label: string
          name: string
          order_index?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          label?: string
          name?: string
          order_index?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_categories_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_change_alerts: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          appointment_id: string | null
          created_at: string
          created_by: string
          created_by_name: string | null
          id: string
          kind: string
          message: string
          new_location: string | null
          new_start_time: string | null
          tenant_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          appointment_id?: string | null
          created_at?: string
          created_by?: string
          created_by_name?: string | null
          id?: string
          kind?: string
          message?: string
          new_location?: string | null
          new_start_time?: string | null
          tenant_id: string
          title: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          appointment_id?: string | null
          created_at?: string
          created_by?: string
          created_by_name?: string | null
          id?: string
          kind?: string
          message?: string
          new_location?: string | null
          new_start_time?: string | null
          tenant_id?: string
          title?: string
        }
        Relationships: []
      }
      appointment_contacts: {
        Row: {
          appointment_id: string
          contact_id: string
          created_at: string
          id: string
          role: string | null
          contacts_secured: {
            address: string | null
            archive_reason: string | null
            archived_at: string | null
            archived_by: string | null
            avatar_url: string | null
            birthday: string | null
            business_city: string | null
            business_country: string | null
            business_house_number: string | null
            business_phone: string | null
            business_postal_code: string | null
            business_street: string | null
            category: string | null
            consent_given_at: string | null
            contact_type: string | null
            coordinates: Json | null
            created_at: string
            email: string | null
            facebook: string | null
            first_name: string | null
            gender: string | null
            geocoded_at: string | null
            id: string
            industry: string | null
            instagram: string | null
            is_favorite: boolean | null
            last_contact: string | null
            last_name: string | null
            legal_basis: string | null
            linkedin: string | null
            main_contact_person: string | null
            mobile_phone: string | null
            name: string
            notes: string | null
            organization: string | null
            organization_id: string | null
            phone: string | null
            position: string | null
            priority: string | null
            processing_purpose: string | null
            retention_review_date: string | null
            retention_status: string
            source_origin: string | null
            tags: string[] | null
            tenant_id: string
            title: string | null
            updated_at: string
            user_id: string
            website: string | null
          } | null
        }
        ComputedFields: "contacts_secured"
        Insert: {
          appointment_id: string
          contact_id: string
          created_at?: string
          id?: string
          role?: string | null
        }
        Update: {
          appointment_id?: string
          contact_id?: string
          created_at?: string
          id?: string
          role?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "appointment_contacts_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_appointment_contacts_contact_id"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_documents: {
        Row: {
          appointment_id: string
          created_at: string
          file_name: string
          file_path: string
          file_size: number | null
          file_type: string | null
          id: string
          updated_at: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          created_at?: string
          file_name: string
          file_path: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          updated_at?: string
          uploaded_by: string
        }
        Update: {
          appointment_id?: string
          created_at?: string
          file_name?: string
          file_path?: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          updated_at?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_documents_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_feedback: {
        Row: {
          appointment_id: string | null
          completed_at: string | null
          created_at: string | null
          event_type: string
          external_event_id: string | null
          feedback_status: string
          has_documents: boolean | null
          has_tasks: boolean | null
          id: string
          notes: string | null
          priority_score: number | null
          reminder_dismissed: boolean | null
          reminder_dismissed_at: string | null
          tenant_id: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          appointment_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          event_type?: string
          external_event_id?: string | null
          feedback_status?: string
          has_documents?: boolean | null
          has_tasks?: boolean | null
          id?: string
          notes?: string | null
          priority_score?: number | null
          reminder_dismissed?: boolean | null
          reminder_dismissed_at?: string | null
          tenant_id: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          appointment_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          event_type?: string
          external_event_id?: string | null
          feedback_status?: string
          has_documents?: boolean | null
          has_tasks?: boolean | null
          id?: string
          notes?: string | null
          priority_score?: number | null
          reminder_dismissed?: boolean | null
          reminder_dismissed_at?: string | null
          tenant_id?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_feedback_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_feedback_external_event_id_fkey"
            columns: ["external_event_id"]
            isOneToOne: true
            referencedRelation: "external_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_feedback_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_feedback_drafts: {
        Row: {
          appointment_id: string | null
          content: string
          created_at: string
          event_key: string
          external_event_id: string | null
          id: string
          tenant_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          appointment_id?: string | null
          content: string
          created_at?: string
          event_key: string
          external_event_id?: string | null
          id?: string
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          appointment_id?: string | null
          content?: string
          created_at?: string
          event_key?: string
          external_event_id?: string | null
          id?: string
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_feedback_drafts_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_feedback_drafts_external_event_id_fkey"
            columns: ["external_event_id"]
            isOneToOne: false
            referencedRelation: "external_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_feedback_drafts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_feedback_settings: {
        Row: {
          auto_skip_internal: boolean | null
          created_at: string | null
          id: string
          priority_categories: string[] | null
          reminder_start_time: string | null
          show_all_appointments: boolean | null
          tenant_id: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auto_skip_internal?: boolean | null
          created_at?: string | null
          id?: string
          priority_categories?: string[] | null
          reminder_start_time?: string | null
          show_all_appointments?: boolean | null
          tenant_id: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          auto_skip_internal?: boolean | null
          created_at?: string | null
          id?: string
          priority_categories?: string[] | null
          reminder_start_time?: string | null
          show_all_appointments?: boolean | null
          tenant_id?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_feedback_settings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_focus_templates: {
        Row: {
          created_at: string
          created_by: string
          dashboard_contribution: string | null
          dashboard_contribution_minutes: number | null
          dashboard_dress_code: string | null
          dashboard_focus: string | null
          departure_buffer_minutes: number | null
          id: string
          is_active: boolean
          name: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          dashboard_contribution?: string | null
          dashboard_contribution_minutes?: number | null
          dashboard_dress_code?: string | null
          dashboard_focus?: string | null
          departure_buffer_minutes?: number | null
          id?: string
          is_active?: boolean
          name: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          dashboard_contribution?: string | null
          dashboard_contribution_minutes?: number | null
          dashboard_dress_code?: string | null
          dashboard_focus?: string | null
          departure_buffer_minutes?: number | null
          id?: string
          is_active?: boolean
          name?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_focus_templates_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_guests: {
        Row: {
          appointment_id: string
          created_at: string
          email: string
          id: string
          invitation_token: string | null
          invited_at: string | null
          name: string
          responded_at: string | null
          response_note: string | null
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          created_at?: string
          email: string
          id?: string
          invitation_token?: string | null
          invited_at?: string | null
          name: string
          responded_at?: string | null
          response_note?: string | null
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          appointment_id?: string
          created_at?: string
          email?: string
          id?: string
          invitation_token?: string | null
          invited_at?: string | null
          name?: string
          responded_at?: string | null
          response_note?: string | null
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_guests_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_locations: {
        Row: {
          address: string | null
          color: string | null
          created_at: string
          description: string | null
          icon: string | null
          id: string
          is_active: boolean
          label: string | null
          name: string
          order_index: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          color?: string | null
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          label?: string | null
          name: string
          order_index?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          color?: string | null
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          label?: string | null
          name?: string
          order_index?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_locations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_polls: {
        Row: {
          confirmed_appointment_id: string | null
          confirmed_slot_id: string | null
          created_at: string
          current_version: number | null
          deadline: string | null
          description: string | null
          followup_claimed_at: string | null
          followup_claimed_attempt: number | null
          followup_count: number
          id: string
          last_followup_at: string | null
          status: string
          tenant_id: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          confirmed_appointment_id?: string | null
          confirmed_slot_id?: string | null
          created_at?: string
          current_version?: number | null
          deadline?: string | null
          description?: string | null
          followup_claimed_at?: string | null
          followup_claimed_attempt?: number | null
          followup_count?: number
          id?: string
          last_followup_at?: string | null
          status?: string
          tenant_id?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          confirmed_appointment_id?: string | null
          confirmed_slot_id?: string | null
          created_at?: string
          current_version?: number | null
          deadline?: string | null
          description?: string | null
          followup_claimed_at?: string | null
          followup_claimed_attempt?: number | null
          followup_count?: number
          id?: string
          last_followup_at?: string | null
          status?: string
          tenant_id?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_polls_confirmed_appointment_id_fkey"
            columns: ["confirmed_appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_polls_confirmed_slot_id_fkey"
            columns: ["confirmed_slot_id"]
            isOneToOne: false
            referencedRelation: "poll_time_slots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_polls_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_preparation_documents: {
        Row: {
          created_at: string
          file_name: string
          file_path: string
          file_size: number | null
          file_type: string | null
          id: string
          preparation_id: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          file_path: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          preparation_id: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          file_name?: string
          file_path?: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          preparation_id?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_appointment_preparation_documents_preparation"
            columns: ["preparation_id"]
            isOneToOne: false
            referencedRelation: "appointment_preparations"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_preparation_history: {
        Row: {
          actor_id: string | null
          changed_at: string
          changed_fields: string[]
          id: string
          preparation_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          changed_at?: string
          changed_fields: string[]
          id?: string
          preparation_id: string
          tenant_id: string
        }
        Update: {
          actor_id?: string | null
          changed_at?: string
          changed_fields?: string[]
          id?: string
          preparation_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_preparation_history_preparation_id_fkey"
            columns: ["preparation_id"]
            isOneToOne: false
            referencedRelation: "appointment_preparations"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_preparation_templates: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          id: string
          is_active: boolean
          is_default: boolean
          name: string
          template_data: NonNullable<Json>
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_default?: boolean
          name: string
          template_data?: NonNullable<Json>
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_default?: boolean
          name?: string
          template_data?: NonNullable<Json>
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_appointment_preparation_templates_tenant"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_preparations: {
        Row: {
          appointment_id: string
          archived_at: string | null
          checklist_items: NonNullable<Json>
          created_at: string
          created_by: string
          id: string
          is_archived: boolean
          notes: string | null
          preparation_data: NonNullable<Json>
          shared_with: string[]
          status: string
          template_id: string | null
          tenant_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          archived_at?: string | null
          checklist_items?: NonNullable<Json>
          created_at?: string
          created_by: string
          id?: string
          is_archived?: boolean
          notes?: string | null
          preparation_data?: NonNullable<Json>
          shared_with?: string[]
          status?: string
          template_id?: string | null
          tenant_id: string
          title: string
          updated_at?: string
        }
        Update: {
          appointment_id?: string
          archived_at?: string | null
          checklist_items?: NonNullable<Json>
          created_at?: string
          created_by?: string
          id?: string
          is_archived?: boolean
          notes?: string | null
          preparation_data?: NonNullable<Json>
          shared_with?: string[]
          status?: string
          template_id?: string | null
          tenant_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_appointment_preparations_appointment"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_appointment_preparations_template"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "appointment_preparation_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_appointment_preparations_tenant"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_reminder_dispatches: {
        Row: {
          appointment_id: string
          created_at: string
          emailed_at: string | null
          id: string
          minutes_before: number
          notification_id: string | null
          notified_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          created_at?: string
          emailed_at?: string | null
          id?: string
          minutes_before: number
          notification_id?: string | null
          notified_at?: string | null
          user_id: string
        }
        Update: {
          appointment_id?: string
          created_at?: string
          emailed_at?: string | null
          id?: string
          minutes_before?: number
          notification_id?: string | null
          notified_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_reminder_dispatches_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_reminder_dispatches_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_requests: {
        Row: {
          appointment_id: string | null
          channel: string
          created_at: string
          created_by: string
          decided_at: string | null
          decided_by: string | null
          duration_minutes: number
          id: string
          location: string | null
          notes: string | null
          recommendation: string | null
          recommendation_note: string | null
          recommended_by: string | null
          requested_date: string
          requested_time: string | null
          requester: string | null
          response_deadline: string | null
          status: string
          tenant_id: string
          title: string
          updated_at: string
          urgent_override: boolean
        }
        ComputedFields: never
        Insert: {
          appointment_id?: string | null
          channel?: string
          created_at?: string
          created_by?: string
          decided_at?: string | null
          decided_by?: string | null
          duration_minutes?: number
          id?: string
          location?: string | null
          notes?: string | null
          recommendation?: string | null
          recommendation_note?: string | null
          recommended_by?: string | null
          requested_date: string
          requested_time?: string | null
          requester?: string | null
          response_deadline?: string | null
          status?: string
          tenant_id: string
          title: string
          updated_at?: string
          urgent_override?: boolean
        }
        Update: {
          appointment_id?: string | null
          channel?: string
          created_at?: string
          created_by?: string
          decided_at?: string | null
          decided_by?: string | null
          duration_minutes?: number
          id?: string
          location?: string | null
          notes?: string | null
          recommendation?: string | null
          recommendation_note?: string | null
          recommended_by?: string | null
          requested_date?: string
          requested_time?: string | null
          requester?: string | null
          response_deadline?: string | null
          status?: string
          tenant_id?: string
          title?: string
          updated_at?: string
          urgent_override?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "appointment_requests_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_requests_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_statuses: {
        Row: {
          color: string | null
          created_at: string
          icon: string | null
          id: string
          is_active: boolean
          label: string
          name: string
          order_index: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          label: string
          name: string
          order_index?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          label?: string
          name?: string
          order_index?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_statuses_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_topics: {
        Row: {
          appointment_id: string
          created_at: string
          created_by: string | null
          id: string
          tenant_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          tenant_id: string
          topic_id: string
        }
        Update: {
          appointment_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          tenant_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_topics_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_topics_tenant_topic_fkey"
            columns: ["tenant_id", "topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "appointment_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      appointments: {
        Row: {
          briefing_assignee_id: string | null
          briefing_depth: string
          briefing_due_at: string | null
          briefing_instructions: string | null
          briefing_status: string
          briefing_task_id: string | null
          calendar_sequence: number
          calendar_uid: string | null
          call_log_id: string | null
          category: string | null
          contact_id: string | null
          coordinates: Json | null
          created_at: string
          dashboard_contact_id: string | null
          dashboard_contribution: string | null
          dashboard_contribution_minutes: number | null
          dashboard_dress_code: string | null
          dashboard_focus: string | null
          dashboard_key_points: Json | null
          departure_buffer_minutes: number | null
          description: string | null
          district_id: string | null
          end_time: string
          has_external_guests: boolean | null
          id: string
          is_all_day: boolean
          last_invitation_sent_at: string | null
          last_invitation_sequence: number
          leave_request_id: string | null
          location: string | null
          meeting_details: string | null
          meeting_id: string | null
          meeting_link: string | null
          party_association_id: string | null
          poll_id: string | null
          priority: string | null
          recurrence_end_date: string | null
          recurrence_rule: string | null
          reminder_minutes: number | null
          start_time: string
          status: string | null
          task_decision_id: string | null
          tenant_id: string
          title: string
          travel_minutes: number | null
          updated_at: string
          user_id: string
          contacts_secured: {
            address: string | null
            archive_reason: string | null
            archived_at: string | null
            archived_by: string | null
            avatar_url: string | null
            birthday: string | null
            business_city: string | null
            business_country: string | null
            business_house_number: string | null
            business_phone: string | null
            business_postal_code: string | null
            business_street: string | null
            category: string | null
            consent_given_at: string | null
            contact_type: string | null
            coordinates: Json | null
            created_at: string
            email: string | null
            facebook: string | null
            first_name: string | null
            gender: string | null
            geocoded_at: string | null
            id: string
            industry: string | null
            instagram: string | null
            is_favorite: boolean | null
            last_contact: string | null
            last_name: string | null
            legal_basis: string | null
            linkedin: string | null
            main_contact_person: string | null
            mobile_phone: string | null
            name: string
            notes: string | null
            organization: string | null
            organization_id: string | null
            phone: string | null
            position: string | null
            priority: string | null
            processing_purpose: string | null
            retention_review_date: string | null
            retention_status: string
            source_origin: string | null
            tags: string[] | null
            tenant_id: string
            title: string | null
            updated_at: string
            user_id: string
            website: string | null
          } | null
        }
        ComputedFields: "contacts_secured"
        Insert: {
          briefing_assignee_id?: string | null
          briefing_depth?: string
          briefing_due_at?: string | null
          briefing_instructions?: string | null
          briefing_status?: string
          briefing_task_id?: string | null
          calendar_sequence?: number
          calendar_uid?: string | null
          call_log_id?: string | null
          category?: string | null
          contact_id?: string | null
          coordinates?: Json | null
          created_at?: string
          dashboard_contact_id?: string | null
          dashboard_contribution?: string | null
          dashboard_contribution_minutes?: number | null
          dashboard_dress_code?: string | null
          dashboard_focus?: string | null
          dashboard_key_points?: Json | null
          departure_buffer_minutes?: number | null
          description?: string | null
          district_id?: string | null
          end_time: string
          has_external_guests?: boolean | null
          id?: string
          is_all_day?: boolean
          last_invitation_sent_at?: string | null
          last_invitation_sequence?: number
          leave_request_id?: string | null
          location?: string | null
          meeting_details?: string | null
          meeting_id?: string | null
          meeting_link?: string | null
          party_association_id?: string | null
          poll_id?: string | null
          priority?: string | null
          recurrence_end_date?: string | null
          recurrence_rule?: string | null
          reminder_minutes?: number | null
          start_time: string
          status?: string | null
          task_decision_id?: string | null
          tenant_id: string
          title: string
          travel_minutes?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          briefing_assignee_id?: string | null
          briefing_depth?: string
          briefing_due_at?: string | null
          briefing_instructions?: string | null
          briefing_status?: string
          briefing_task_id?: string | null
          calendar_sequence?: number
          calendar_uid?: string | null
          call_log_id?: string | null
          category?: string | null
          contact_id?: string | null
          coordinates?: Json | null
          created_at?: string
          dashboard_contact_id?: string | null
          dashboard_contribution?: string | null
          dashboard_contribution_minutes?: number | null
          dashboard_dress_code?: string | null
          dashboard_focus?: string | null
          dashboard_key_points?: Json | null
          departure_buffer_minutes?: number | null
          description?: string | null
          district_id?: string | null
          end_time?: string
          has_external_guests?: boolean | null
          id?: string
          is_all_day?: boolean
          last_invitation_sent_at?: string | null
          last_invitation_sequence?: number
          leave_request_id?: string | null
          location?: string | null
          meeting_details?: string | null
          meeting_id?: string | null
          meeting_link?: string | null
          party_association_id?: string | null
          poll_id?: string | null
          priority?: string | null
          recurrence_end_date?: string | null
          recurrence_rule?: string | null
          reminder_minutes?: number | null
          start_time?: string
          status?: string | null
          task_decision_id?: string | null
          tenant_id?: string
          title?: string
          travel_minutes?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_call_log_id_fkey"
            columns: ["call_log_id"]
            isOneToOne: false
            referencedRelation: "call_logs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_dashboard_contact_id_fkey"
            columns: ["dashboard_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_district_id_fkey"
            columns: ["district_id"]
            isOneToOne: false
            referencedRelation: "election_districts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_leave_request_id_fkey"
            columns: ["leave_request_id"]
            isOneToOne: false
            referencedRelation: "leave_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_meeting_fk"
            columns: ["meeting_id"]
            isOneToOne: true
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_party_association_id_fkey"
            columns: ["party_association_id"]
            isOneToOne: false
            referencedRelation: "party_associations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "appointment_polls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_task_decision_id_fkey"
            columns: ["task_decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      archived_tasks: {
        Row: {
          archived_at: string
          assigned_to: string | null
          auto_delete_after_days: number | null
          category: string
          completed_at: string
          created_at: string
          description: string | null
          due_date: string | null
          id: string
          meeting_id: string | null
          parent_task_id: string | null
          priority: string
          progress: number | null
          source_id: string | null
          source_type: string | null
          task_id: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string
          assigned_to?: string | null
          auto_delete_after_days?: number | null
          category: string
          completed_at?: string
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          meeting_id?: string | null
          parent_task_id?: string | null
          priority: string
          progress?: number | null
          source_id?: string | null
          source_type?: string | null
          task_id: string
          title: string
          user_id: string
        }
        Update: {
          archived_at?: string
          assigned_to?: string | null
          auto_delete_after_days?: number | null
          category?: string
          completed_at?: string
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          meeting_id?: string | null
          parent_task_id?: string | null
          priority?: string
          progress?: number | null
          source_id?: string | null
          source_type?: string | null
          task_id?: string
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "archived_tasks_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log_entries: {
        Row: {
          action: string
          created_at: string
          id: string
          ip_address: string | null
          payload: Json | null
          tenant_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string
          created_at?: string
          id?: string
          ip_address?: string | null
          payload?: Json | null
          tenant_id?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          ip_address?: string | null
          payload?: Json | null
          tenant_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_entries_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_rate_limits: {
        Row: {
          action_count: number
          action_type: string
          created_at: string
          id: string
          max_per_hour: number
          tenant_id: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          action_count?: number
          action_type: string
          created_at?: string
          id?: string
          max_per_hour?: number
          tenant_id: string
          window_start?: string
        }
        Update: {
          action_count?: number
          action_type?: string
          created_at?: string
          id?: string
          max_per_hour?: number
          tenant_id?: string
          window_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_rate_limits_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_rule_run_steps: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          input_payload: NonNullable<Json>
          result_payload: Json | null
          run_id: string
          status: string
          step_order: number
          step_type: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          input_payload?: NonNullable<Json>
          result_payload?: Json | null
          run_id: string
          status: string
          step_order: number
          step_type: string
          tenant_id: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          input_payload?: NonNullable<Json>
          result_payload?: Json | null
          run_id?: string
          status?: string
          step_order?: number
          step_type?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_rule_run_steps_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "automation_rule_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_rule_run_steps_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_rule_runs: {
        Row: {
          created_by: string | null
          dry_run: boolean
          error_message: string | null
          finished_at: string | null
          id: string
          idempotency_key: string | null
          input_payload: NonNullable<Json>
          max_retries: number
          next_retry_at: string | null
          result_payload: Json | null
          retry_count: number
          rule_id: string
          started_at: string
          status: string
          tenant_id: string
          trigger_source: string
        }
        ComputedFields: never
        Insert: {
          created_by?: string | null
          dry_run?: boolean
          error_message?: string | null
          finished_at?: string | null
          id?: string
          idempotency_key?: string | null
          input_payload?: NonNullable<Json>
          max_retries?: number
          next_retry_at?: string | null
          result_payload?: Json | null
          retry_count?: number
          rule_id: string
          started_at?: string
          status: string
          tenant_id: string
          trigger_source?: string
        }
        Update: {
          created_by?: string | null
          dry_run?: boolean
          error_message?: string | null
          finished_at?: string | null
          id?: string
          idempotency_key?: string | null
          input_payload?: NonNullable<Json>
          max_retries?: number
          next_retry_at?: string | null
          result_payload?: Json | null
          retry_count?: number
          rule_id?: string
          started_at?: string
          status?: string
          tenant_id?: string
          trigger_source?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_rule_runs_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "automation_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_rule_runs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_rule_versions: {
        Row: {
          actions: NonNullable<Json>
          conditions: NonNullable<Json>
          created_at: string
          created_by: string | null
          description: string | null
          enabled: boolean
          id: string
          module: string
          name: string
          rule_id: string
          tenant_id: string
          trigger_config: NonNullable<Json>
          trigger_type: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          actions?: NonNullable<Json>
          conditions?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          description?: string | null
          enabled?: boolean
          id?: string
          module: string
          name: string
          rule_id: string
          tenant_id: string
          trigger_config?: NonNullable<Json>
          trigger_type: string
          version_number: number
        }
        Update: {
          actions?: NonNullable<Json>
          conditions?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          description?: string | null
          enabled?: boolean
          id?: string
          module?: string
          name?: string
          rule_id?: string
          tenant_id?: string
          trigger_config?: NonNullable<Json>
          trigger_type?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "automation_rule_versions_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "automation_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_rule_versions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_rules: {
        Row: {
          actions: NonNullable<Json>
          conditions: NonNullable<Json>
          created_at: string
          created_by: string
          description: string | null
          enabled: boolean
          id: string
          module: string
          name: string
          tenant_id: string
          trigger_config: NonNullable<Json>
          trigger_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actions?: NonNullable<Json>
          conditions?: NonNullable<Json>
          created_at?: string
          created_by: string
          description?: string | null
          enabled?: boolean
          id?: string
          module: string
          name: string
          tenant_id: string
          trigger_config?: NonNullable<Json>
          trigger_type: string
          updated_at?: string
        }
        Update: {
          actions?: NonNullable<Json>
          conditions?: NonNullable<Json>
          created_at?: string
          created_by?: string
          description?: string | null
          enabled?: boolean
          id?: string
          module?: string
          name?: string
          tenant_id?: string
          trigger_config?: NonNullable<Json>
          trigger_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_rules_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      bulk_action_audit: {
        Row: {
          action: string
          actor_id: string
          affected_count: number | null
          created_at: string
          id: string
          payload: NonNullable<Json>
          tenant_id: string
          undo_payload: Json | null
          undone_at: string | null
          undone_by: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          affected_count?: number | null
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
          tenant_id: string
          undo_payload?: Json | null
          undone_at?: string | null
          undone_by?: string | null
        }
        Update: {
          action?: string
          actor_id?: string
          affected_count?: number | null
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
          tenant_id?: string
          undo_payload?: Json | null
          undone_at?: string | null
          undone_by?: string | null
        }
        Relationships: []
      }
      calendar_sync_settings: {
        Row: {
          claimed_at: string | null
          claimed_slot: string | null
          created_at: string | null
          id: string
          is_enabled: boolean
          last_success_slot: string | null
          sync_interval_hours: number
          sync_time: string
          tenant_id: string
          timezone: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string | null
          claimed_slot?: string | null
          created_at?: string | null
          id?: string
          is_enabled?: boolean
          last_success_slot?: string | null
          sync_interval_hours?: number
          sync_time?: string
          tenant_id: string
          timezone?: string
          updated_at?: string | null
        }
        Update: {
          claimed_at?: string | null
          claimed_slot?: string | null
          created_at?: string | null
          id?: string
          is_enabled?: boolean
          last_success_slot?: string | null
          sync_interval_hours?: number
          sync_time?: string
          tenant_id?: string
          timezone?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "calendar_sync_settings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      call_logs: {
        Row: {
          call_date: string
          call_type: string | null
          caller_name: string | null
          caller_phone: string | null
          completion_notes: string | null
          contact_id: string | null
          created_at: string
          created_by_name: string | null
          duration_minutes: number | null
          follow_up_completed: boolean | null
          follow_up_date: string | null
          follow_up_required: boolean | null
          id: string
          notes: string | null
          priority: string | null
          tenant_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          call_date?: string
          call_type?: string | null
          caller_name?: string | null
          caller_phone?: string | null
          completion_notes?: string | null
          contact_id?: string | null
          created_at?: string
          created_by_name?: string | null
          duration_minutes?: number | null
          follow_up_completed?: boolean | null
          follow_up_date?: string | null
          follow_up_required?: boolean | null
          id?: string
          notes?: string | null
          priority?: string | null
          tenant_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          call_date?: string
          call_type?: string | null
          caller_name?: string | null
          caller_phone?: string | null
          completion_notes?: string | null
          contact_id?: string | null
          created_at?: string
          created_by_name?: string | null
          duration_minutes?: number | null
          follow_up_completed?: boolean | null
          follow_up_date?: string | null
          follow_up_required?: boolean | null
          id?: string
          notes?: string | null
          priority?: string | null
          tenant_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "call_logs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      carryover_items: {
        Row: {
          assigned_to: string[] | null
          carryover_count: number
          created_at: string
          description: string | null
          id: string
          notes: string | null
          order_index: number
          original_meeting_date: string | null
          original_meeting_id: string | null
          original_meeting_title: string | null
          result_html: string | null
          result_text: string | null
          sub_items: Json | null
          template_id: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string[] | null
          carryover_count?: number
          created_at?: string
          description?: string | null
          id?: string
          notes?: string | null
          order_index?: number
          original_meeting_date?: string | null
          original_meeting_id?: string | null
          original_meeting_title?: string | null
          result_html?: string | null
          result_text?: string | null
          sub_items?: Json | null
          template_id?: string | null
          title: string
          user_id: string
        }
        Update: {
          assigned_to?: string[] | null
          carryover_count?: number
          created_at?: string
          description?: string | null
          id?: string
          notes?: string | null
          order_index?: number
          original_meeting_date?: string | null
          original_meeting_id?: string | null
          original_meeting_title?: string | null
          result_html?: string | null
          result_text?: string | null
          sub_items?: Json | null
          template_id?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      case_file_appointments: {
        Row: {
          appointment_id: string
          case_file_id: string
          created_at: string
          id: string
          notes: string | null
        }
        ComputedFields: never
        Insert: {
          appointment_id: string
          case_file_id: string
          created_at?: string
          id?: string
          notes?: string | null
        }
        Update: {
          appointment_id?: string
          case_file_id?: string
          created_at?: string
          id?: string
          notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "case_file_appointments_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_file_appointments_case_file_id_fkey"
            columns: ["case_file_id"]
            isOneToOne: false
            referencedRelation: "case_files"
            referencedColumns: ["id"]
          },
        ]
      }
      case_file_contacts: {
        Row: {
          case_file_id: string
          contact_id: string
          created_at: string
          id: string
          notes: string | null
          role: string | null
          contacts_secured: {
            address: string | null
            archive_reason: string | null
            archived_at: string | null
            archived_by: string | null
            avatar_url: string | null
            birthday: string | null
            business_city: string | null
            business_country: string | null
            business_house_number: string | null
            business_phone: string | null
            business_postal_code: string | null
            business_street: string | null
            category: string | null
            consent_given_at: string | null
            contact_type: string | null
            coordinates: Json | null
            created_at: string
            email: string | null
            facebook: string | null
            first_name: string | null
            gender: string | null
            geocoded_at: string | null
            id: string
            industry: string | null
            instagram: string | null
            is_favorite: boolean | null
            last_contact: string | null
            last_name: string | null
            legal_basis: string | null
            linkedin: string | null
            main_contact_person: string | null
            mobile_phone: string | null
            name: string
            notes: string | null
            organization: string | null
            organization_id: string | null
            phone: string | null
            position: string | null
            priority: string | null
            processing_purpose: string | null
            retention_review_date: string | null
            retention_status: string
            source_origin: string | null
            tags: string[] | null
            tenant_id: string
            title: string | null
            updated_at: string
            user_id: string
            website: string | null
          } | null
        }
        ComputedFields: "contacts_secured"
        Insert: {
          case_file_id: string
          contact_id: string
          created_at?: string
          id?: string
          notes?: string | null
          role?: string | null
        }
        Update: {
          case_file_id?: string
          contact_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          role?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "case_file_contacts_case_file_id_fkey"
            columns: ["case_file_id"]
            isOneToOne: false
            referencedRelation: "case_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_file_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      case_file_documents: {
        Row: {
          case_file_id: string
          created_at: string
          document_id: string
          id: string
          notes: string | null
          relevance: string | null
        }
        ComputedFields: never
        Insert: {
          case_file_id: string
          created_at?: string
          document_id: string
          id?: string
          notes?: string | null
          relevance?: string | null
        }
        Update: {
          case_file_id?: string
          created_at?: string
          document_id?: string
          id?: string
          notes?: string | null
          relevance?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "case_file_documents_case_file_id_fkey"
            columns: ["case_file_id"]
            isOneToOne: false
            referencedRelation: "case_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_file_documents_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      case_file_letters: {
        Row: {
          case_file_id: string
          created_at: string
          id: string
          letter_id: string
          notes: string | null
          letters_secured: {
            approved_at: string | null
            approved_by: string | null
            archived_document_id: string | null
            attachments_list: string[] | null
            closing_formula: string | null
            closing_name: string | null
            contact_id: string | null
            content: string
            content_html: string
            content_nodes: Json | null
            created_at: string
            created_by: string
            expected_response_date: string | null
            id: string
            information_block_id: string | null
            information_block_ids: string[] | null
            letter_date: string | null
            recipient_address: string | null
            recipient_name: string | null
            reference_number: string | null
            revision_comment: string | null
            revision_requested_at: string | null
            revision_requested_by: string | null
            salutation_override: string | null
            sender_info_id: string | null
            sender_information_id: string | null
            sent_at: string | null
            sent_by: string | null
            sent_date: string | null
            sent_method: string | null
            show_pagination: boolean | null
            status: string
            subject: string | null
            subject_line: string | null
            submitted_for_review_at: string | null
            submitted_for_review_by: string | null
            submitted_to_user: string | null
            template_id: string | null
            tenant_id: string
            title: string
            updated_at: string
            workflow_locked: boolean | null
          } | null
        }
        ComputedFields: "letters_secured"
        Insert: {
          case_file_id: string
          created_at?: string
          id?: string
          letter_id: string
          notes?: string | null
        }
        Update: {
          case_file_id?: string
          created_at?: string
          id?: string
          letter_id?: string
          notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "case_file_letters_case_file_id_fkey"
            columns: ["case_file_id"]
            isOneToOne: false
            referencedRelation: "case_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_file_letters_letter_id_fkey"
            columns: ["letter_id"]
            isOneToOne: false
            referencedRelation: "letters"
            referencedColumns: ["id"]
          },
        ]
      }
      case_file_notes: {
        Row: {
          case_file_id: string
          content: string
          created_at: string
          id: string
          is_pinned: boolean | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          case_file_id: string
          content: string
          created_at?: string
          id?: string
          is_pinned?: boolean | null
          updated_at?: string
          user_id: string
        }
        Update: {
          case_file_id?: string
          content?: string
          created_at?: string
          id?: string
          is_pinned?: boolean | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_file_notes_case_file_id_fkey"
            columns: ["case_file_id"]
            isOneToOne: false
            referencedRelation: "case_files"
            referencedColumns: ["id"]
          },
        ]
      }
      case_file_participants: {
        Row: {
          case_file_id: string
          created_at: string | null
          id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          case_file_id: string
          created_at?: string | null
          id?: string
          role?: string
          user_id: string
        }
        Update: {
          case_file_id?: string
          created_at?: string | null
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_file_participants_case_file_id_fkey"
            columns: ["case_file_id"]
            isOneToOne: false
            referencedRelation: "case_files"
            referencedColumns: ["id"]
          },
        ]
      }
      case_file_processing_statuses: {
        Row: {
          color: string | null
          created_at: string
          icon: string | null
          id: string
          is_active: boolean | null
          label: string
          name: string
          order_index: number | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean | null
          label: string
          name: string
          order_index?: number | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean | null
          label?: string
          name?: string
          order_index?: number | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_file_processing_statuses_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_file_status_history: {
        Row: {
          case_file_id: string
          content: string | null
          created_at: string
          id: string
          user_display_name: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          case_file_id: string
          content?: string | null
          created_at?: string
          id?: string
          user_display_name?: string | null
          user_id: string
        }
        Update: {
          case_file_id?: string
          content?: string | null
          created_at?: string
          id?: string
          user_display_name?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_file_status_history_case_file_id_fkey"
            columns: ["case_file_id"]
            isOneToOne: false
            referencedRelation: "case_files"
            referencedColumns: ["id"]
          },
        ]
      }
      case_file_tasks: {
        Row: {
          case_file_id: string
          created_at: string
          id: string
          notes: string | null
          task_id: string
        }
        ComputedFields: never
        Insert: {
          case_file_id: string
          created_at?: string
          id?: string
          notes?: string | null
          task_id: string
        }
        Update: {
          case_file_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_file_tasks_case_file_id_fkey"
            columns: ["case_file_id"]
            isOneToOne: false
            referencedRelation: "case_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_file_tasks_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      case_file_timeline: {
        Row: {
          case_file_id: string
          created_at: string
          created_by: string | null
          description: string | null
          event_date: string
          event_type: string | null
          id: string
          source_id: string | null
          source_type: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          case_file_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          event_date: string
          event_type?: string | null
          id?: string
          source_id?: string | null
          source_type?: string | null
          title: string
        }
        Update: {
          case_file_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          event_date?: string
          event_type?: string | null
          id?: string
          source_id?: string | null
          source_type?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_file_timeline_case_file_id_fkey"
            columns: ["case_file_id"]
            isOneToOne: false
            referencedRelation: "case_files"
            referencedColumns: ["id"]
          },
        ]
      }
      case_file_topics: {
        Row: {
          case_file_id: string
          created_at: string
          created_by: string | null
          id: string
          tenant_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          case_file_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          tenant_id: string
          topic_id: string
        }
        Update: {
          case_file_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          tenant_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_file_topics_case_file_id_fkey"
            columns: ["case_file_id"]
            isOneToOne: false
            referencedRelation: "case_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_file_topics_tenant_topic_fkey"
            columns: ["tenant_id", "topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "case_file_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      case_file_types: {
        Row: {
          color: string | null
          created_at: string
          icon: string | null
          id: string
          is_active: boolean
          label: string
          name: string
          order_index: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          label: string
          name: string
          order_index?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          label?: string
          name?: string
          order_index?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_file_types_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_files: {
        Row: {
          assigned_to: string | null
          case_scale: string | null
          case_type: string
          created_at: string
          current_status_note: string | null
          current_status_updated_at: string | null
          description: string | null
          id: string
          is_private: boolean | null
          priority: string | null
          processing_status: string | null
          processing_statuses: string[] | null
          reference_number: string | null
          risks_and_opportunities: Json | null
          start_date: string | null
          status: string
          tags: string[] | null
          target_date: string | null
          tenant_id: string
          title: string
          updated_at: string
          user_id: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          case_scale?: string | null
          case_type?: string
          created_at?: string
          current_status_note?: string | null
          current_status_updated_at?: string | null
          description?: string | null
          id?: string
          is_private?: boolean | null
          priority?: string | null
          processing_status?: string | null
          processing_statuses?: string[] | null
          reference_number?: string | null
          risks_and_opportunities?: Json | null
          start_date?: string | null
          status?: string
          tags?: string[] | null
          target_date?: string | null
          tenant_id: string
          title: string
          updated_at?: string
          user_id: string
          visibility?: string
        }
        Update: {
          assigned_to?: string | null
          case_scale?: string | null
          case_type?: string
          created_at?: string
          current_status_note?: string | null
          current_status_updated_at?: string | null
          description?: string | null
          id?: string
          is_private?: boolean | null
          priority?: string | null
          processing_status?: string | null
          processing_statuses?: string[] | null
          reference_number?: string | null
          risks_and_opportunities?: Json | null
          start_date?: string | null
          status?: string
          tags?: string[] | null
          target_date?: string | null
          tenant_id?: string
          title?: string
          updated_at?: string
          user_id?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_files_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_item_attachments: {
        Row: {
          case_item_id: string
          created_at: string
          created_by: string | null
          document_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          case_item_id: string
          created_at?: string
          created_by?: string | null
          document_id: string
          id?: string
        }
        Update: {
          case_item_id?: string
          created_at?: string
          created_by?: string | null
          document_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_item_attachments_case_item_id_fkey"
            columns: ["case_item_id"]
            isOneToOne: false
            referencedRelation: "case_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_item_attachments_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      case_item_categories: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          label: string
          name: string
          order_index: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          label: string
          name: string
          order_index?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          label?: string
          name?: string
          order_index?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_item_categories_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_item_escalation_suggestions: {
        Row: {
          accepted_case_file_id: string | null
          case_item_id: string
          created_at: string
          id: string
          reason_codes: string[]
          rejection_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["case_item_escalation_status"]
          suggested_case_file_id: string | null
          suggestion_payload: NonNullable<Json>
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_case_file_id?: string | null
          case_item_id: string
          created_at?: string
          id?: string
          reason_codes?: string[]
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["case_item_escalation_status"]
          suggested_case_file_id?: string | null
          suggestion_payload?: NonNullable<Json>
          tenant_id: string
          updated_at?: string
        }
        Update: {
          accepted_case_file_id?: string | null
          case_item_id?: string
          created_at?: string
          id?: string
          reason_codes?: string[]
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["case_item_escalation_status"]
          suggested_case_file_id?: string | null
          suggestion_payload?: NonNullable<Json>
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_item_escalation_suggestions_accepted_case_file_id_fkey"
            columns: ["accepted_case_file_id"]
            isOneToOne: false
            referencedRelation: "case_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_item_escalation_suggestions_case_item_id_fkey"
            columns: ["case_item_id"]
            isOneToOne: false
            referencedRelation: "case_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_item_escalation_suggestions_suggested_case_file_id_fkey"
            columns: ["suggested_case_file_id"]
            isOneToOne: false
            referencedRelation: "case_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_item_escalation_suggestions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_item_handover_log: {
        Row: {
          case_item_id: string
          from_user_id: string | null
          handed_over_at: string
          handed_over_by: string
          id: string
          tenant_id: string
          to_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          case_item_id: string
          from_user_id?: string | null
          handed_over_at?: string
          handed_over_by: string
          id?: string
          tenant_id: string
          to_user_id?: string | null
        }
        Update: {
          case_item_id?: string
          from_user_id?: string | null
          handed_over_at?: string
          handed_over_by?: string
          id?: string
          tenant_id?: string
          to_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "case_item_handover_log_case_item_id_fkey"
            columns: ["case_item_id"]
            isOneToOne: false
            referencedRelation: "case_items"
            referencedColumns: ["id"]
          },
        ]
      }
      case_item_interactions: {
        Row: {
          case_file_id: string | null
          case_item_id: string | null
          created_at: string
          created_by: string | null
          details: string | null
          direction: string
          id: string
          interaction_at: string
          interaction_type: Database["public"]["Enums"]["case_item_source_channel"]
          is_resolution: boolean | null
          payload: Json | null
          source_id: string | null
          source_type: string | null
          subject: string | null
          summary: string | null
          tenant_id: string | null
          updated_at: string | null
          visibility: Database["public"]["Enums"]["case_item_interaction_visibility"]
        }
        ComputedFields: never
        Insert: {
          case_file_id?: string | null
          case_item_id?: string | null
          created_at?: string
          created_by?: string | null
          details?: string | null
          direction?: string
          id?: string
          interaction_at?: string
          interaction_type: Database["public"]["Enums"]["case_item_source_channel"]
          is_resolution?: boolean | null
          payload?: Json | null
          source_id?: string | null
          source_type?: string | null
          subject?: string | null
          summary?: string | null
          tenant_id?: string | null
          updated_at?: string | null
          visibility?: Database["public"]["Enums"]["case_item_interaction_visibility"]
        }
        Update: {
          case_file_id?: string | null
          case_item_id?: string | null
          created_at?: string
          created_by?: string | null
          details?: string | null
          direction?: string
          id?: string
          interaction_at?: string
          interaction_type?: Database["public"]["Enums"]["case_item_source_channel"]
          is_resolution?: boolean | null
          payload?: Json | null
          source_id?: string | null
          source_type?: string | null
          subject?: string | null
          summary?: string | null
          tenant_id?: string | null
          updated_at?: string | null
          visibility?: Database["public"]["Enums"]["case_item_interaction_visibility"]
        }
        Relationships: [
          {
            foreignKeyName: "case_item_interactions_case_file_id_fkey"
            columns: ["case_file_id"]
            isOneToOne: false
            referencedRelation: "case_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_item_interactions_case_item_id_fkey"
            columns: ["case_item_id"]
            isOneToOne: false
            referencedRelation: "case_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_item_interactions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_item_participants: {
        Row: {
          case_item_id: string
          created_at: string
          id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          case_item_id: string
          created_at?: string
          id?: string
          role?: string
          user_id: string
        }
        Update: {
          case_item_id?: string
          created_at?: string
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_item_participants_case_item_id_fkey"
            columns: ["case_item_id"]
            isOneToOne: false
            referencedRelation: "case_items"
            referencedColumns: ["id"]
          },
        ]
      }
      case_item_timeline: {
        Row: {
          case_item_id: string
          created_at: string
          created_by: string | null
          description: string | null
          event_type: string
          id: string
          metadata: NonNullable<Json>
          tenant_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          case_item_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          event_type?: string
          id?: string
          metadata?: NonNullable<Json>
          tenant_id: string
          title: string
        }
        Update: {
          case_item_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          event_type?: string
          id?: string
          metadata?: NonNullable<Json>
          tenant_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_item_timeline_case_item_id_fkey"
            columns: ["case_item_id"]
            isOneToOne: false
            referencedRelation: "case_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_item_timeline_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      case_item_topics: {
        Row: {
          case_item_id: string
          created_at: string
          created_by: string | null
          id: string
          tenant_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          case_item_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          tenant_id: string
          topic_id: string
        }
        Update: {
          case_item_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          tenant_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_item_topics_case_item_id_fkey"
            columns: ["case_item_id"]
            isOneToOne: false
            referencedRelation: "case_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_item_topics_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_item_topics_tenant_id_topic_id_fkey"
            columns: ["tenant_id", "topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      case_items: {
        Row: {
          ball_owner: string
          ball_since: string
          case_file_id: string | null
          case_scale: string | null
          completed_at: string | null
          completion_note: string | null
          confidentiality_level: string | null
          contact_id: string | null
          contains_personal_data: boolean
          created_at: string
          due_at: string | null
          follow_up_at: string | null
          id: string
          intake_payload: Json | null
          is_legal_relevant: boolean
          is_political_relevant: boolean
          jour_fixe_reserved_meeting_id: string | null
          last_modified_at: string
          last_modified_by: string | null
          meeting_id: string | null
          next_action_assignee_id: string | null
          next_action_due_at: string | null
          next_action_label: string | null
          owner_user_id: string | null
          parliamentary_tool: string
          pending_for_jour_fixe: boolean
          priority: Database["public"]["Enums"]["case_item_priority"]
          reporter_contact: string | null
          reporter_name: string | null
          resolution_summary: string | null
          source_channel: Database["public"]["Enums"]["case_item_source_channel"]
          source_received_at: string | null
          source_reference: string | null
          status: Database["public"]["Enums"]["case_item_status"]
          subject: string | null
          summary: string | null
          tenant_id: string
          updated_at: string
          user_id: string
          visible_to_all: boolean
          contacts_secured: {
            address: string | null
            archive_reason: string | null
            archived_at: string | null
            archived_by: string | null
            avatar_url: string | null
            birthday: string | null
            business_city: string | null
            business_country: string | null
            business_house_number: string | null
            business_phone: string | null
            business_postal_code: string | null
            business_street: string | null
            category: string | null
            consent_given_at: string | null
            contact_type: string | null
            coordinates: Json | null
            created_at: string
            email: string | null
            facebook: string | null
            first_name: string | null
            gender: string | null
            geocoded_at: string | null
            id: string
            industry: string | null
            instagram: string | null
            is_favorite: boolean | null
            last_contact: string | null
            last_name: string | null
            legal_basis: string | null
            linkedin: string | null
            main_contact_person: string | null
            mobile_phone: string | null
            name: string
            notes: string | null
            organization: string | null
            organization_id: string | null
            phone: string | null
            position: string | null
            priority: string | null
            processing_purpose: string | null
            retention_review_date: string | null
            retention_status: string
            source_origin: string | null
            tags: string[] | null
            tenant_id: string
            title: string | null
            updated_at: string
            user_id: string
            website: string | null
          } | null
        }
        ComputedFields: "contacts_secured"
        Insert: {
          ball_owner?: string
          ball_since?: string
          case_file_id?: string | null
          case_scale?: string | null
          completed_at?: string | null
          completion_note?: string | null
          confidentiality_level?: string | null
          contact_id?: string | null
          contains_personal_data?: boolean
          created_at?: string
          due_at?: string | null
          follow_up_at?: string | null
          id?: string
          intake_payload?: Json | null
          is_legal_relevant?: boolean
          is_political_relevant?: boolean
          jour_fixe_reserved_meeting_id?: string | null
          last_modified_at?: string
          last_modified_by?: string | null
          meeting_id?: string | null
          next_action_assignee_id?: string | null
          next_action_due_at?: string | null
          next_action_label?: string | null
          owner_user_id?: string | null
          parliamentary_tool?: string
          pending_for_jour_fixe?: boolean
          priority?: Database["public"]["Enums"]["case_item_priority"]
          reporter_contact?: string | null
          reporter_name?: string | null
          resolution_summary?: string | null
          source_channel?: Database["public"]["Enums"]["case_item_source_channel"]
          source_received_at?: string | null
          source_reference?: string | null
          status?: Database["public"]["Enums"]["case_item_status"]
          subject?: string | null
          summary?: string | null
          tenant_id: string
          updated_at?: string
          user_id: string
          visible_to_all?: boolean
        }
        Update: {
          ball_owner?: string
          ball_since?: string
          case_file_id?: string | null
          case_scale?: string | null
          completed_at?: string | null
          completion_note?: string | null
          confidentiality_level?: string | null
          contact_id?: string | null
          contains_personal_data?: boolean
          created_at?: string
          due_at?: string | null
          follow_up_at?: string | null
          id?: string
          intake_payload?: Json | null
          is_legal_relevant?: boolean
          is_political_relevant?: boolean
          jour_fixe_reserved_meeting_id?: string | null
          last_modified_at?: string
          last_modified_by?: string | null
          meeting_id?: string | null
          next_action_assignee_id?: string | null
          next_action_due_at?: string | null
          next_action_label?: string | null
          owner_user_id?: string | null
          parliamentary_tool?: string
          pending_for_jour_fixe?: boolean
          priority?: Database["public"]["Enums"]["case_item_priority"]
          reporter_contact?: string | null
          reporter_name?: string | null
          resolution_summary?: string | null
          source_channel?: Database["public"]["Enums"]["case_item_source_channel"]
          source_received_at?: string | null
          source_reference?: string | null
          status?: Database["public"]["Enums"]["case_item_status"]
          subject?: string | null
          summary?: string | null
          tenant_id?: string
          updated_at?: string
          user_id?: string
          visible_to_all?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "case_items_case_file_id_fkey"
            columns: ["case_file_id"]
            isOneToOne: false
            referencedRelation: "case_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_items_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_items_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_items_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      celebration_animations: {
        Row: {
          animation_key: string
          created_at: string | null
          custom_gif_url: string | null
          custom_svg: string | null
          id: string
          is_active: boolean | null
          name: string
          order_index: number | null
          type: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          animation_key: string
          created_at?: string | null
          custom_gif_url?: string | null
          custom_svg?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          order_index?: number | null
          type?: string
          updated_at?: string | null
        }
        Update: {
          animation_key?: string
          created_at?: string | null
          custom_gif_url?: string | null
          custom_svg?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          order_index?: number | null
          type?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      celebration_settings: {
        Row: {
          created_at: string | null
          enabled: boolean | null
          frequency: string | null
          id: string
          mode: string | null
          selected_animation: string | null
          size: string | null
          speed: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          enabled?: boolean | null
          frequency?: string | null
          id?: string
          mode?: string | null
          selected_animation?: string | null
          size?: string | null
          speed?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          enabled?: boolean | null
          frequency?: string | null
          id?: string
          mode?: string | null
          selected_animation?: string | null
          size?: string | null
          speed?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      committees: {
        Row: {
          id: string
          is_active: boolean
          name: string
          order_index: number
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_active?: boolean
          name: string
          order_index?: number
          tenant_id: string
        }
        Update: {
          id?: string
          is_active?: boolean
          name?: string
          order_index?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "committees_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_activities: {
        Row: {
          activity_type: string
          contact_id: string
          created_at: string
          created_by: string
          description: string | null
          id: string
          metadata: Json | null
          tenant_id: string
          title: string
          contacts_secured: {
            address: string | null
            archive_reason: string | null
            archived_at: string | null
            archived_by: string | null
            avatar_url: string | null
            birthday: string | null
            business_city: string | null
            business_country: string | null
            business_house_number: string | null
            business_phone: string | null
            business_postal_code: string | null
            business_street: string | null
            category: string | null
            consent_given_at: string | null
            contact_type: string | null
            coordinates: Json | null
            created_at: string
            email: string | null
            facebook: string | null
            first_name: string | null
            gender: string | null
            geocoded_at: string | null
            id: string
            industry: string | null
            instagram: string | null
            is_favorite: boolean | null
            last_contact: string | null
            last_name: string | null
            legal_basis: string | null
            linkedin: string | null
            main_contact_person: string | null
            mobile_phone: string | null
            name: string
            notes: string | null
            organization: string | null
            organization_id: string | null
            phone: string | null
            position: string | null
            priority: string | null
            processing_purpose: string | null
            retention_review_date: string | null
            retention_status: string
            source_origin: string | null
            tags: string[] | null
            tenant_id: string
            title: string | null
            updated_at: string
            user_id: string
            website: string | null
          } | null
        }
        ComputedFields: "contacts_secured"
        Insert: {
          activity_type: string
          contact_id: string
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          metadata?: Json | null
          tenant_id: string
          title: string
        }
        Update: {
          activity_type?: string
          contact_id?: string
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          metadata?: Json | null
          tenant_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_activities_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_briefing_memory: {
        Row: {
          answer: string | null
          contact_id: string
          content: string | null
          created_at: string
          id: string
          kind: string
          pinned_by: string | null
          question: string | null
          source_appointment_id: string | null
          source_preparation_id: string | null
          tenant_id: string
          updated_at: string
          contacts_secured: {
            address: string | null
            archive_reason: string | null
            archived_at: string | null
            archived_by: string | null
            avatar_url: string | null
            birthday: string | null
            business_city: string | null
            business_country: string | null
            business_house_number: string | null
            business_phone: string | null
            business_postal_code: string | null
            business_street: string | null
            category: string | null
            consent_given_at: string | null
            contact_type: string | null
            coordinates: Json | null
            created_at: string
            email: string | null
            facebook: string | null
            first_name: string | null
            gender: string | null
            geocoded_at: string | null
            id: string
            industry: string | null
            instagram: string | null
            is_favorite: boolean | null
            last_contact: string | null
            last_name: string | null
            legal_basis: string | null
            linkedin: string | null
            main_contact_person: string | null
            mobile_phone: string | null
            name: string
            notes: string | null
            organization: string | null
            organization_id: string | null
            phone: string | null
            position: string | null
            priority: string | null
            processing_purpose: string | null
            retention_review_date: string | null
            retention_status: string
            source_origin: string | null
            tags: string[] | null
            tenant_id: string
            title: string | null
            updated_at: string
            user_id: string
            website: string | null
          } | null
        }
        ComputedFields: "contacts_secured"
        Insert: {
          answer?: string | null
          contact_id: string
          content?: string | null
          created_at?: string
          id?: string
          kind: string
          pinned_by?: string | null
          question?: string | null
          source_appointment_id?: string | null
          source_preparation_id?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          answer?: string | null
          contact_id?: string
          content?: string | null
          created_at?: string
          id?: string
          kind?: string
          pinned_by?: string | null
          question?: string | null
          source_appointment_id?: string | null
          source_preparation_id?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_briefing_memory_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_briefing_memory_source_appointment_id_fkey"
            columns: ["source_appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_topics: {
        Row: {
          contact_id: string
          created_at: string
          created_by: string | null
          id: string
          tenant_id: string
          topic_id: string
          contacts_secured: {
            address: string | null
            archive_reason: string | null
            archived_at: string | null
            archived_by: string | null
            avatar_url: string | null
            birthday: string | null
            business_city: string | null
            business_country: string | null
            business_house_number: string | null
            business_phone: string | null
            business_postal_code: string | null
            business_street: string | null
            category: string | null
            consent_given_at: string | null
            contact_type: string | null
            coordinates: Json | null
            created_at: string
            email: string | null
            facebook: string | null
            first_name: string | null
            gender: string | null
            geocoded_at: string | null
            id: string
            industry: string | null
            instagram: string | null
            is_favorite: boolean | null
            last_contact: string | null
            last_name: string | null
            legal_basis: string | null
            linkedin: string | null
            main_contact_person: string | null
            mobile_phone: string | null
            name: string
            notes: string | null
            organization: string | null
            organization_id: string | null
            phone: string | null
            position: string | null
            priority: string | null
            processing_purpose: string | null
            retention_review_date: string | null
            retention_status: string
            source_origin: string | null
            tags: string[] | null
            tenant_id: string
            title: string | null
            updated_at: string
            user_id: string
            website: string | null
          } | null
        }
        ComputedFields: "contacts_secured"
        Insert: {
          contact_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          tenant_id: string
          topic_id: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          tenant_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_topics_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_topics_tenant_topic_fkey"
            columns: ["tenant_id", "topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "contact_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_usage_stats: {
        Row: {
          contact_id: string
          created_at: string
          id: string
          last_used_at: string
          tenant_id: string
          updated_at: string
          usage_count: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          created_at?: string
          id?: string
          last_used_at?: string
          tenant_id: string
          updated_at?: string
          usage_count?: number
          user_id: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          id?: string
          last_used_at?: string
          tenant_id?: string
          updated_at?: string
          usage_count?: number
          user_id?: string
        }
        Relationships: []
      }
      contacts: {
        Row: {
          address: string | null
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          avatar_url: string | null
          birthday: string | null
          business_city: string | null
          business_country: string | null
          business_house_number: string | null
          business_phone: string | null
          business_postal_code: string | null
          business_street: string | null
          category: string | null
          consent_given_at: string | null
          contact_type: string | null
          coordinates: Json | null
          created_at: string
          email: string | null
          facebook: string | null
          first_name: string | null
          gender: string | null
          geocoded_at: string | null
          id: string
          industry: string | null
          instagram: string | null
          is_favorite: boolean | null
          last_contact: string | null
          last_name: string | null
          legal_basis: string | null
          linkedin: string | null
          main_contact_person: string | null
          mobile_phone: string | null
          name: string
          notes: string | null
          organization: string | null
          organization_id: string | null
          phone: string | null
          position: string | null
          priority: string | null
          processing_purpose: string | null
          retention_review_date: string | null
          retention_status: string
          source_origin: string | null
          tags: string[] | null
          tenant_id: string
          title: string | null
          updated_at: string
          user_id: string
          website: string | null
          contacts_secured: {
            address: string | null
            archive_reason: string | null
            archived_at: string | null
            archived_by: string | null
            avatar_url: string | null
            birthday: string | null
            business_city: string | null
            business_country: string | null
            business_house_number: string | null
            business_phone: string | null
            business_postal_code: string | null
            business_street: string | null
            category: string | null
            consent_given_at: string | null
            contact_type: string | null
            coordinates: Json | null
            created_at: string
            email: string | null
            facebook: string | null
            first_name: string | null
            gender: string | null
            geocoded_at: string | null
            id: string
            industry: string | null
            instagram: string | null
            is_favorite: boolean | null
            last_contact: string | null
            last_name: string | null
            legal_basis: string | null
            linkedin: string | null
            main_contact_person: string | null
            mobile_phone: string | null
            name: string
            notes: string | null
            organization: string | null
            organization_id: string | null
            phone: string | null
            position: string | null
            priority: string | null
            processing_purpose: string | null
            retention_review_date: string | null
            retention_status: string
            source_origin: string | null
            tags: string[] | null
            tenant_id: string
            title: string | null
            updated_at: string
            user_id: string
            website: string | null
          } | null
        }
        ComputedFields: "contacts_secured"
        Insert: {
          address?: string | null
          archive_reason?: string | null
          archived_at?: string | null
          archived_by?: string | null
          avatar_url?: string | null
          birthday?: string | null
          business_city?: string | null
          business_country?: string | null
          business_house_number?: string | null
          business_phone?: string | null
          business_postal_code?: string | null
          business_street?: string | null
          category?: string | null
          consent_given_at?: string | null
          contact_type?: string | null
          coordinates?: Json | null
          created_at?: string
          email?: string | null
          facebook?: string | null
          first_name?: string | null
          gender?: string | null
          geocoded_at?: string | null
          id?: string
          industry?: string | null
          instagram?: string | null
          is_favorite?: boolean | null
          last_contact?: string | null
          last_name?: string | null
          legal_basis?: string | null
          linkedin?: string | null
          main_contact_person?: string | null
          mobile_phone?: string | null
          name: string
          notes?: string | null
          organization?: string | null
          organization_id?: string | null
          phone?: string | null
          position?: string | null
          priority?: string | null
          processing_purpose?: string | null
          retention_review_date?: string | null
          retention_status?: string
          source_origin?: string | null
          tags?: string[] | null
          tenant_id: string
          title?: string | null
          updated_at?: string
          user_id: string
          website?: string | null
        }
        Update: {
          address?: string | null
          archive_reason?: string | null
          archived_at?: string | null
          archived_by?: string | null
          avatar_url?: string | null
          birthday?: string | null
          business_city?: string | null
          business_country?: string | null
          business_house_number?: string | null
          business_phone?: string | null
          business_postal_code?: string | null
          business_street?: string | null
          category?: string | null
          consent_given_at?: string | null
          contact_type?: string | null
          coordinates?: Json | null
          created_at?: string
          email?: string | null
          facebook?: string | null
          first_name?: string | null
          gender?: string | null
          geocoded_at?: string | null
          id?: string
          industry?: string | null
          instagram?: string | null
          is_favorite?: boolean | null
          last_contact?: string | null
          last_name?: string | null
          legal_basis?: string | null
          linkedin?: string | null
          main_contact_person?: string | null
          mobile_phone?: string | null
          name?: string
          notes?: string | null
          organization?: string | null
          organization_id?: string | null
          phone?: string | null
          position?: string | null
          priority?: string | null
          processing_purpose?: string | null
          retention_review_date?: string | null
          retention_status?: string
          source_origin?: string | null
          tags?: string[] | null
          tenant_id?: string
          title?: string | null
          updated_at?: string
          user_id?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contacts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_briefing_reads: {
        Row: {
          briefing_id: string
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          briefing_id: string
          read_at?: string
          user_id: string
        }
        Update: {
          briefing_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_briefing_reads_briefing_id_fkey"
            columns: ["briefing_id"]
            isOneToOne: false
            referencedRelation: "daily_briefings"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_briefings: {
        Row: {
          author_id: string
          briefing_date: string
          content: string
          created_at: string
          id: string
          tenant_id: string
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          briefing_date: string
          content: string
          created_at?: string
          id?: string
          tenant_id: string
          title?: string | null
          updated_at?: string
        }
        Update: {
          author_id?: string
          briefing_date?: string
          content?: string
          created_at?: string
          id?: string
          tenant_id?: string
          title?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      dashboard_decision_nudges: {
        Row: {
          decision_id: string
          note: string | null
          nudge_count: number
          nudged_at: string
          nudged_by: string | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          decision_id: string
          note?: string | null
          nudge_count?: number
          nudged_at?: string
          nudged_by?: string | null
          tenant_id: string
        }
        Update: {
          decision_id?: string
          note?: string | null
          nudge_count?: number
          nudged_at?: string
          nudged_by?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dashboard_decision_nudges_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: true
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dashboard_decision_nudges_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      dashboard_layouts: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          layout_data: NonNullable<Json>
          name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          layout_data: NonNullable<Json>
          name?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          layout_data?: NonNullable<Json>
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      data_lint_findings: {
        Row: {
          details: Json | null
          detected_at: string
          entity_id: string | null
          entity_type: string
          id: string
          issue: string
          resolved_at: string | null
          scope: string
          severity: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          details?: Json | null
          detected_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          issue: string
          resolved_at?: string | null
          scope: string
          severity?: string
          tenant_id: string
        }
        Update: {
          details?: Json | null
          detected_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          issue?: string
          resolved_at?: string | null
          scope?: string
          severity?: string
          tenant_id?: string
        }
        Relationships: []
      }
      day_slips: {
        Row: {
          data: NonNullable<Json>
          day_key: string
          id: string
          revision: number
          tenant_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          data?: NonNullable<Json>
          day_key: string
          id?: string
          revision?: number
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          data?: NonNullable<Json>
          day_key?: string
          id?: string
          revision?: number
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "day_slips_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_archive_settings: {
        Row: {
          auto_archive_days: number | null
          auto_archive_on_completion: boolean | null
          auto_delete_after_days: number | null
          created_at: string | null
          id: string
          tenant_id: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auto_archive_days?: number | null
          auto_archive_on_completion?: boolean | null
          auto_delete_after_days?: number | null
          created_at?: string | null
          id?: string
          tenant_id: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          auto_archive_days?: number | null
          auto_archive_on_completion?: boolean | null
          auto_delete_after_days?: number | null
          created_at?: string | null
          id?: string
          tenant_id?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_archive_settings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_daily_digest_deliveries: {
        Row: {
          decision_count: number
          digest_date: string
          sent_at: string
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          decision_count: number
          digest_date: string
          sent_at?: string
          tenant_id: string
          user_id: string
        }
        Update: {
          decision_count?: number
          digest_date?: string
          sent_at?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_daily_digest_deliveries_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_deadline_reminders: {
        Row: {
          decision_id: string
          sent_at: string
          stage: string
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          decision_id: string
          sent_at?: string
          stage: string
          tenant_id: string
          user_id: string
        }
        Update: {
          decision_id?: string
          sent_at?: string
          stage?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_deadline_reminders_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decision_deadline_reminders_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_email_templates: {
        Row: {
          closing: string
          created_at: string
          details_block_template: string
          greeting: string
          id: string
          instruction: string
          introduction: string
          question_prompt: string
          signature: string
          subject: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          closing?: string
          created_at?: string
          details_block_template?: string
          greeting?: string
          id?: string
          instruction?: string
          introduction?: string
          question_prompt?: string
          signature?: string
          subject?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          closing?: string
          created_at?: string
          details_block_template?: string
          greeting?: string
          id?: string
          instruction?: string
          introduction?: string
          question_prompt?: string
          signature?: string
          subject?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      decision_follow_up_effects: {
        Row: {
          created_at: string
          decision_id: string
          entity_id: string | null
          kind: string
          response_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decision_id: string
          entity_id?: string | null
          kind: string
          response_id: string
        }
        Update: {
          created_at?: string
          decision_id?: string
          entity_id?: string | null
          kind?: string
          response_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_follow_up_effects_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decision_follow_up_effects_response_id_fkey"
            columns: ["response_id"]
            isOneToOne: false
            referencedRelation: "task_decision_responses"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_follow_up_jobs: {
        Row: {
          actor: string | null
          attempts: number
          comment: string | null
          created_at: string
          decision_id: string
          id: string
          kind: string
          last_attempt_at: string | null
          last_error: string | null
          last_error_at: string | null
          max_attempts: number
          next_attempt_at: string
          response_id: string | null
          response_type: string | null
          result: Json | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          attempts?: number
          comment?: string | null
          created_at?: string
          decision_id: string
          id?: string
          kind: string
          last_attempt_at?: string | null
          last_error?: string | null
          last_error_at?: string | null
          max_attempts?: number
          next_attempt_at?: string
          response_id?: string | null
          response_type?: string | null
          result?: Json | null
          status?: string
          updated_at?: string
        }
        Update: {
          actor?: string | null
          attempts?: number
          comment?: string | null
          created_at?: string
          decision_id?: string
          id?: string
          kind?: string
          last_attempt_at?: string | null
          last_error?: string | null
          last_error_at?: string | null
          max_attempts?: number
          next_attempt_at?: string
          response_id?: string | null
          response_type?: string | null
          result?: Json | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_follow_up_jobs_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decision_follow_up_jobs_response_id_fkey"
            columns: ["response_id"]
            isOneToOne: false
            referencedRelation: "task_decision_responses"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_invitation_dispatches: {
        Row: {
          attempts: number
          claimed_at: string | null
          created_at: string
          decision_id: string
          id: string
          last_error: string | null
          participant_id: string
          processed_at: string | null
          status: string
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claimed_at?: string | null
          created_at?: string
          decision_id: string
          id?: string
          last_error?: string | null
          participant_id: string
          processed_at?: string | null
          status?: string
          tenant_id: string
          user_id: string
        }
        Update: {
          attempts?: number
          claimed_at?: string | null
          created_at?: string
          decision_id?: string
          id?: string
          last_error?: string | null
          participant_id?: string
          processed_at?: string | null
          status?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_invitation_dispatches_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decision_invitation_dispatches_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: true
            referencedRelation: "task_decision_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decision_invitation_dispatches_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_matrix_messages: {
        Row: {
          created_at: string | null
          decision_id: string | null
          id: string
          matrix_event_id: string
          matrix_room_id: string
          participant_id: string | null
          responded_via_matrix: boolean | null
          sent_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          decision_id?: string | null
          id?: string
          matrix_event_id: string
          matrix_room_id: string
          participant_id?: string | null
          responded_via_matrix?: boolean | null
          sent_at?: string | null
        }
        Update: {
          created_at?: string | null
          decision_id?: string | null
          id?: string
          matrix_event_id?: string
          matrix_room_id?: string
          participant_id?: string | null
          responded_via_matrix?: boolean | null
          sent_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "decision_matrix_messages_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decision_matrix_messages_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "task_decision_participants"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_notification_email_dispatches: {
        Row: {
          attempts: number
          claim_token: string | null
          claimed_at: string | null
          created_at: string
          decision_id: string | null
          defer_until: string | null
          id: string
          last_error: string | null
          notification_id: string
          processed_at: string | null
          status: string
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claim_token?: string | null
          claimed_at?: string | null
          created_at?: string
          decision_id?: string | null
          defer_until?: string | null
          id?: string
          last_error?: string | null
          notification_id: string
          processed_at?: string | null
          status?: string
          tenant_id: string
          user_id: string
        }
        Update: {
          attempts?: number
          claim_token?: string | null
          claimed_at?: string | null
          created_at?: string
          decision_id?: string | null
          defer_until?: string | null
          id?: string
          last_error?: string | null
          notification_id?: string
          processed_at?: string | null
          status?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_notification_email_dispatches_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decision_notification_email_dispatches_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: true
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decision_notification_email_dispatches_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_notification_preferences: {
        Row: {
          daily_digest_enabled: boolean
          delivery_mode: string
          tenant_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          daily_digest_enabled?: boolean
          delivery_mode?: string
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          daily_digest_enabled?: boolean
          delivery_mode?: string
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_notification_preferences_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_notification_trigger_errors: {
        Row: {
          created_at: string
          decision_id: string | null
          id: string
          message: string
          source: string
          tenant_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decision_id?: string | null
          id?: string
          message: string
          source: string
          tenant_id?: string | null
        }
        Update: {
          created_at?: string
          decision_id?: string | null
          id?: string
          message?: string
          source?: string
          tenant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "decision_notification_trigger_errors_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decision_notification_trigger_errors_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      default_appointment_guests: {
        Row: {
          created_at: string
          created_by: string
          email: string
          id: string
          is_active: boolean
          name: string
          order_index: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          email: string
          id?: string
          is_active?: boolean
          name: string
          order_index?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          email?: string
          id?: string
          is_active?: boolean
          name?: string
          order_index?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      deputy_dashboard_item_nudges: {
        Row: {
          item_id: string
          item_kind: string
          note: string | null
          nudge_count: number
          nudged_at: string
          nudged_by: string | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          item_id: string
          item_kind: string
          note?: string | null
          nudge_count?: number
          nudged_at?: string
          nudged_by?: string | null
          tenant_id: string
        }
        Update: {
          item_id?: string
          item_kind?: string
          note?: string | null
          nudge_count?: number
          nudged_at?: string
          nudged_by?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "deputy_dashboard_item_nudges_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      distribution_list_members: {
        Row: {
          added_at: string
          contact_id: string
          distribution_list_id: string
          id: string
          contacts_secured: {
            address: string | null
            archive_reason: string | null
            archived_at: string | null
            archived_by: string | null
            avatar_url: string | null
            birthday: string | null
            business_city: string | null
            business_country: string | null
            business_house_number: string | null
            business_phone: string | null
            business_postal_code: string | null
            business_street: string | null
            category: string | null
            consent_given_at: string | null
            contact_type: string | null
            coordinates: Json | null
            created_at: string
            email: string | null
            facebook: string | null
            first_name: string | null
            gender: string | null
            geocoded_at: string | null
            id: string
            industry: string | null
            instagram: string | null
            is_favorite: boolean | null
            last_contact: string | null
            last_name: string | null
            legal_basis: string | null
            linkedin: string | null
            main_contact_person: string | null
            mobile_phone: string | null
            name: string
            notes: string | null
            organization: string | null
            organization_id: string | null
            phone: string | null
            position: string | null
            priority: string | null
            processing_purpose: string | null
            retention_review_date: string | null
            retention_status: string
            source_origin: string | null
            tags: string[] | null
            tenant_id: string
            title: string | null
            updated_at: string
            user_id: string
            website: string | null
          } | null
        }
        ComputedFields: "contacts_secured"
        Insert: {
          added_at?: string
          contact_id: string
          distribution_list_id: string
          id?: string
        }
        Update: {
          added_at?: string
          contact_id?: string
          distribution_list_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "distribution_list_members_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "distribution_list_members_distribution_list_id_fkey"
            columns: ["distribution_list_id"]
            isOneToOne: false
            referencedRelation: "distribution_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      distribution_lists: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          tenant_id: string | null
          topic: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          tenant_id?: string | null
          topic?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          tenant_id?: string | null
          topic?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "distribution_lists_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      district_notes: {
        Row: {
          content: string | null
          created_at: string | null
          district_id: string
          id: string
          tenant_id: string
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          content?: string | null
          created_at?: string | null
          district_id: string
          id?: string
          tenant_id: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          content?: string | null
          created_at?: string | null
          district_id?: string
          id?: string
          tenant_id?: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "district_notes_district_id_fkey"
            columns: ["district_id"]
            isOneToOne: false
            referencedRelation: "karlsruhe_districts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "district_notes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      district_support_assignments: {
        Row: {
          created_at: string | null
          created_by: string | null
          district_id: string
          id: string
          is_active: boolean | null
          notes: string | null
          priority: number | null
          supporting_representative_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          district_id: string
          id?: string
          is_active?: boolean | null
          notes?: string | null
          priority?: number | null
          supporting_representative_id: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          district_id?: string
          id?: string
          is_active?: boolean | null
          notes?: string | null
          priority?: number | null
          supporting_representative_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "district_support_assignments_district_id_fkey"
            columns: ["district_id"]
            isOneToOne: false
            referencedRelation: "election_districts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "district_support_assignments_supporting_representative_id_fkey"
            columns: ["supporting_representative_id"]
            isOneToOne: false
            referencedRelation: "election_representatives"
            referencedColumns: ["id"]
          },
        ]
      }
      document_annotation_events: {
        Row: {
          actor_id: string | null
          after_data: Json | null
          annotation_id: string
          before_data: Json | null
          created_at: string
          document_id: string
          event_type: string
          id: string
          tenant_id: string
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          after_data?: Json | null
          annotation_id: string
          before_data?: Json | null
          created_at?: string
          document_id: string
          event_type: string
          id?: string
          tenant_id: string
          thread_id: string
        }
        Update: {
          actor_id?: string | null
          after_data?: Json | null
          annotation_id?: string
          before_data?: Json | null
          created_at?: string
          document_id?: string
          event_type?: string
          id?: string
          tenant_id?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_annotation_events_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      document_annotation_tasks: {
        Row: {
          annotation_id: string | null
          created_at: string
          document_id: string
          id: string
          task_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          annotation_id?: string | null
          created_at?: string
          document_id: string
          id?: string
          task_id: string
          tenant_id: string
        }
        Update: {
          annotation_id?: string | null
          created_at?: string
          document_id?: string
          id?: string
          task_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_annotation_tasks_annotation_id_fkey"
            columns: ["annotation_id"]
            isOneToOne: true
            referencedRelation: "document_annotations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_annotation_tasks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_annotation_tasks_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: true
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      document_annotations: {
        Row: {
          annotation_type: string
          assigned_to: string | null
          color: string
          content: string
          created_at: string
          created_by: string
          document_id: string
          file_kind: string
          file_version: string | null
          id: string
          page_number: number | null
          parent_id: string | null
          quote_text: string | null
          resolved: boolean
          target_selector: NonNullable<Json>
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          annotation_type: string
          assigned_to?: string | null
          color?: string
          content?: string
          created_at?: string
          created_by?: string
          document_id: string
          file_kind: string
          file_version?: string | null
          id?: string
          page_number?: number | null
          parent_id?: string | null
          quote_text?: string | null
          resolved?: boolean
          target_selector?: NonNullable<Json>
          tenant_id: string
          updated_at?: string
        }
        Update: {
          annotation_type?: string
          assigned_to?: string | null
          color?: string
          content?: string
          created_at?: string
          created_by?: string
          document_id?: string
          file_kind?: string
          file_version?: string | null
          id?: string
          page_number?: number | null
          parent_id?: string | null
          quote_text?: string | null
          resolved?: boolean
          target_selector?: NonNullable<Json>
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_annotations_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_annotations_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "document_annotations"
            referencedColumns: ["id"]
          },
        ]
      }
      document_categories: {
        Row: {
          color: string | null
          created_at: string
          icon: string | null
          id: string
          is_active: boolean
          label: string
          name: string
          order_index: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          label: string
          name: string
          order_index?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          label?: string
          name?: string
          order_index?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_categories_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      document_contacts: {
        Row: {
          contact_id: string
          created_at: string
          created_by: string
          document_id: string
          id: string
          notes: string | null
          relationship_type: string
          contacts_secured: {
            address: string | null
            archive_reason: string | null
            archived_at: string | null
            archived_by: string | null
            avatar_url: string | null
            birthday: string | null
            business_city: string | null
            business_country: string | null
            business_house_number: string | null
            business_phone: string | null
            business_postal_code: string | null
            business_street: string | null
            category: string | null
            consent_given_at: string | null
            contact_type: string | null
            coordinates: Json | null
            created_at: string
            email: string | null
            facebook: string | null
            first_name: string | null
            gender: string | null
            geocoded_at: string | null
            id: string
            industry: string | null
            instagram: string | null
            is_favorite: boolean | null
            last_contact: string | null
            last_name: string | null
            legal_basis: string | null
            linkedin: string | null
            main_contact_person: string | null
            mobile_phone: string | null
            name: string
            notes: string | null
            organization: string | null
            organization_id: string | null
            phone: string | null
            position: string | null
            priority: string | null
            processing_purpose: string | null
            retention_review_date: string | null
            retention_status: string
            source_origin: string | null
            tags: string[] | null
            tenant_id: string
            title: string | null
            updated_at: string
            user_id: string
            website: string | null
          } | null
        }
        ComputedFields: "contacts_secured"
        Insert: {
          contact_id: string
          created_at?: string
          created_by: string
          document_id: string
          id?: string
          notes?: string | null
          relationship_type?: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          created_by?: string
          document_id?: string
          id?: string
          notes?: string | null
          relationship_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_contacts_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      document_folders: {
        Row: {
          color: string | null
          created_at: string
          description: string | null
          icon: string | null
          id: string
          name: string
          order_index: number | null
          parent_folder_id: string | null
          tenant_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          name: string
          order_index?: number | null
          parent_folder_id?: string | null
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          color?: string | null
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          name?: string
          order_index?: number | null
          parent_folder_id?: string | null
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_folders_parent_folder_id_fkey"
            columns: ["parent_folder_id"]
            isOneToOne: false
            referencedRelation: "document_folders"
            referencedColumns: ["id"]
          },
        ]
      }
      document_topics: {
        Row: {
          created_at: string
          created_by: string | null
          document_id: string
          id: string
          tenant_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          document_id: string
          id?: string
          tenant_id: string
          topic_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          document_id?: string
          id?: string
          tenant_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_topics_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_topics_tenant_topic_fkey"
            columns: ["tenant_id", "topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "document_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          archived_attachments: Json | null
          category: string | null
          created_at: string
          description: string | null
          document_type: string | null
          file_name: string
          file_path: string
          file_size: number | null
          file_type: string | null
          folder_id: string | null
          id: string
          source_letter_id: string | null
          status: string | null
          tags: string[] | null
          tenant_id: string
          title: string
          updated_at: string
          user_id: string
          workflow_history: Json | null
        }
        ComputedFields: never
        Insert: {
          archived_attachments?: Json | null
          category?: string | null
          created_at?: string
          description?: string | null
          document_type?: string | null
          file_name: string
          file_path: string
          file_size?: number | null
          file_type?: string | null
          folder_id?: string | null
          id?: string
          source_letter_id?: string | null
          status?: string | null
          tags?: string[] | null
          tenant_id: string
          title: string
          updated_at?: string
          user_id: string
          workflow_history?: Json | null
        }
        Update: {
          archived_attachments?: Json | null
          category?: string | null
          created_at?: string
          description?: string | null
          document_type?: string | null
          file_name?: string
          file_path?: string
          file_size?: number | null
          file_type?: string | null
          folder_id?: string | null
          id?: string
          source_letter_id?: string | null
          status?: string | null
          tags?: string[] | null
          tenant_id?: string
          title?: string
          updated_at?: string
          user_id?: string
          workflow_history?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "documents_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "document_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      dossier_entries: {
        Row: {
          content: string | null
          created_at: string
          created_by: string
          dossier_id: string | null
          entry_type: string
          external_published_at: string | null
          file_name: string | null
          file_path: string | null
          followup_at: string | null
          id: string
          is_curated: boolean
          is_pinned: boolean
          metadata: Json | null
          source_hash: string | null
          source_url: string | null
          tags: string[]
          tenant_id: string
          title: string | null
          title_fingerprint: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content?: string | null
          created_at?: string
          created_by: string
          dossier_id?: string | null
          entry_type?: string
          external_published_at?: string | null
          file_name?: string | null
          file_path?: string | null
          followup_at?: string | null
          id?: string
          is_curated?: boolean
          is_pinned?: boolean
          metadata?: Json | null
          source_hash?: string | null
          source_url?: string | null
          tags?: string[]
          tenant_id: string
          title?: string | null
          title_fingerprint?: string | null
          updated_at?: string
        }
        Update: {
          content?: string | null
          created_at?: string
          created_by?: string
          dossier_id?: string | null
          entry_type?: string
          external_published_at?: string | null
          file_name?: string | null
          file_path?: string | null
          followup_at?: string | null
          id?: string
          is_curated?: boolean
          is_pinned?: boolean
          metadata?: Json | null
          source_hash?: string | null
          source_url?: string | null
          tags?: string[]
          tenant_id?: string
          title?: string | null
          title_fingerprint?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dossier_entries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dossier_entries_dossier_id_fkey"
            columns: ["dossier_id"]
            isOneToOne: false
            referencedRelation: "dossiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dossier_entries_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      dossier_links: {
        Row: {
          created_at: string
          dossier_id: string
          id: string
          linked_id: string
          linked_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dossier_id: string
          id?: string
          linked_id: string
          linked_type: string
        }
        Update: {
          created_at?: string
          dossier_id?: string
          id?: string
          linked_id?: string
          linked_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "dossier_links_dossier_id_fkey"
            columns: ["dossier_id"]
            isOneToOne: false
            referencedRelation: "dossiers"
            referencedColumns: ["id"]
          },
        ]
      }
      dossier_position_versions: {
        Row: {
          change_reason: string | null
          content_html: string | null
          created_at: string
          created_by: string
          dossier_id: string
          id: string
          tenant_id: string
          valid_from: string
        }
        ComputedFields: never
        Insert: {
          change_reason?: string | null
          content_html?: string | null
          created_at?: string
          created_by: string
          dossier_id: string
          id?: string
          tenant_id: string
          valid_from?: string
        }
        Update: {
          change_reason?: string | null
          content_html?: string | null
          created_at?: string
          created_by?: string
          dossier_id?: string
          id?: string
          tenant_id?: string
          valid_from?: string
        }
        Relationships: [
          {
            foreignKeyName: "dossier_position_versions_dossier_id_fkey"
            columns: ["dossier_id"]
            isOneToOne: false
            referencedRelation: "dossiers"
            referencedColumns: ["id"]
          },
        ]
      }
      dossier_source_watchers: {
        Row: {
          created_at: string
          created_by: string
          dossier_id: string
          id: string
          is_active: boolean
          keywords: string[]
          last_checked_at: string | null
          source_name: string
          source_type: string
          source_url: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          dossier_id: string
          id?: string
          is_active?: boolean
          keywords?: string[]
          last_checked_at?: string | null
          source_name: string
          source_type?: string
          source_url: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          dossier_id?: string
          id?: string
          is_active?: boolean
          keywords?: string[]
          last_checked_at?: string | null
          source_name?: string
          source_type?: string
          source_url?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dossier_source_watchers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dossier_source_watchers_dossier_id_fkey"
            columns: ["dossier_id"]
            isOneToOne: false
            referencedRelation: "dossiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dossier_source_watchers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      dossier_stakeholders: {
        Row: {
          contact_id: string
          created_at: string
          created_by: string
          dossier_id: string
          id: string
          influence: number
          last_touch_at: string | null
          note: string | null
          stance: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          created_at?: string
          created_by: string
          dossier_id: string
          id?: string
          influence?: number
          last_touch_at?: string | null
          note?: string | null
          stance?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          created_by?: string
          dossier_id?: string
          id?: string
          influence?: number
          last_touch_at?: string | null
          note?: string | null
          stance?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dossier_stakeholders_dossier_id_fkey"
            columns: ["dossier_id"]
            isOneToOne: false
            referencedRelation: "dossiers"
            referencedColumns: ["id"]
          },
        ]
      }
      dossier_talking_points: {
        Row: {
          content: NonNullable<Json>
          created_at: string
          created_by: string
          dossier_id: string
          for_appointment_id: string | null
          id: string
          tenant_id: string
          title: string | null
          updated_at: string
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          content?: NonNullable<Json>
          created_at?: string
          created_by: string
          dossier_id: string
          for_appointment_id?: string | null
          id?: string
          tenant_id: string
          title?: string | null
          updated_at?: string
          valid_until?: string | null
        }
        Update: {
          content?: NonNullable<Json>
          created_at?: string
          created_by?: string
          dossier_id?: string
          for_appointment_id?: string | null
          id?: string
          tenant_id?: string
          title?: string | null
          updated_at?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dossier_talking_points_dossier_id_fkey"
            columns: ["dossier_id"]
            isOneToOne: false
            referencedRelation: "dossiers"
            referencedColumns: ["id"]
          },
        ]
      }
      dossiers: {
        Row: {
          affected_locations: string[]
          constituency_relevance: string | null
          created_at: string
          created_by: string
          id: string
          last_briefing_at: string | null
          next_review_at: string | null
          notes_html: string | null
          open_questions: string | null
          owner_id: string | null
          parent_id: string | null
          positions: string | null
          priority: string
          review_interval_days: number | null
          risks_opportunities: string | null
          status: string
          summary: string | null
          tenant_id: string
          title: string
          topic_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          affected_locations?: string[]
          constituency_relevance?: string | null
          created_at?: string
          created_by: string
          id?: string
          last_briefing_at?: string | null
          next_review_at?: string | null
          notes_html?: string | null
          open_questions?: string | null
          owner_id?: string | null
          parent_id?: string | null
          positions?: string | null
          priority?: string
          review_interval_days?: number | null
          risks_opportunities?: string | null
          status?: string
          summary?: string | null
          tenant_id: string
          title: string
          topic_id?: string | null
          updated_at?: string
        }
        Update: {
          affected_locations?: string[]
          constituency_relevance?: string | null
          created_at?: string
          created_by?: string
          id?: string
          last_briefing_at?: string | null
          next_review_at?: string | null
          notes_html?: string | null
          open_questions?: string | null
          owner_id?: string | null
          parent_id?: string | null
          positions?: string | null
          priority?: string
          review_interval_days?: number | null
          risks_opportunities?: string | null
          status?: string
          summary?: string | null
          tenant_id?: string
          title?: string
          topic_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dossiers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dossiers_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dossiers_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "dossiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dossiers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dossiers_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      edge_function_cache: {
        Row: {
          cache_key: string
          cache_value: NonNullable<Json>
          created_at: string
          expires_at: string
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          cache_value: NonNullable<Json>
          created_at?: string
          expires_at: string
        }
        Update: {
          cache_key?: string
          cache_value?: NonNullable<Json>
          created_at?: string
          expires_at?: string
        }
        Relationships: []
      }
      egress_anomalies: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          anomaly_type: string
          baseline_value: number | null
          created_at: string
          current_value: number | null
          delta_pct: number | null
          detected_at: string
          id: string
          message: string
          metric_date: string
          severity: string
          table_name: string | null
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          anomaly_type: string
          baseline_value?: number | null
          created_at?: string
          current_value?: number | null
          delta_pct?: number | null
          detected_at?: string
          id?: string
          message: string
          metric_date?: string
          severity?: string
          table_name?: string | null
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          anomaly_type?: string
          baseline_value?: number | null
          created_at?: string
          current_value?: number | null
          delta_pct?: number | null
          detected_at?: string
          id?: string
          message?: string
          metric_date?: string
          severity?: string
          table_name?: string | null
        }
        Relationships: []
      }
      egress_metrics: {
        Row: {
          collected_at: string
          created_at: string
          db_size_bytes: number | null
          edge_function_invocations: NonNullable<Json>
          id: string
          metric_date: string
          notes: string | null
          realtime_channels_count: number | null
          storage_size_bytes: number | null
          table_sizes: NonNullable<Json>
          top_tables_by_growth: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          collected_at?: string
          created_at?: string
          db_size_bytes?: number | null
          edge_function_invocations?: NonNullable<Json>
          id?: string
          metric_date?: string
          notes?: string | null
          realtime_channels_count?: number | null
          storage_size_bytes?: number | null
          table_sizes?: NonNullable<Json>
          top_tables_by_growth?: NonNullable<Json>
        }
        Update: {
          collected_at?: string
          created_at?: string
          db_size_bytes?: number | null
          edge_function_invocations?: NonNullable<Json>
          id?: string
          metric_date?: string
          notes?: string | null
          realtime_channels_count?: number | null
          storage_size_bytes?: number | null
          table_sizes?: NonNullable<Json>
          top_tables_by_growth?: NonNullable<Json>
        }
        Relationships: []
      }
      election_analysis_bw_polls: {
        Row: {
          commissioner: string
          field_end: string
          field_start: string
          id: string
          institute: string
          is_published: boolean
          method: string
          others: number
          published_on: string
          question_type: string
          respondents: number
          shares: NonNullable<Json>
          source_url: string
        }
        ComputedFields: never
        Insert: {
          commissioner?: string
          field_end: string
          field_start: string
          id?: string
          institute: string
          is_published?: boolean
          method: string
          others: number
          published_on: string
          question_type: string
          respondents: number
          shares: NonNullable<Json>
          source_url: string
        }
        Update: {
          commissioner?: string
          field_end?: string
          field_start?: string
          id?: string
          institute?: string
          is_published?: boolean
          method?: string
          others?: number
          published_on?: string
          question_type?: string
          respondents?: number
          shares?: NonNullable<Json>
          source_url?: string
        }
        Relationships: []
      }
      election_analysis_candidate_coverage: {
        Row: {
          expected_district_candidacies: number | null
          is_complete: boolean
          notes: string | null
          period_id: string
          reviewed_at: string | null
          source_url: string | null
        }
        ComputedFields: never
        Insert: {
          expected_district_candidacies?: number | null
          is_complete?: boolean
          notes?: string | null
          period_id: string
          reviewed_at?: string | null
          source_url?: string | null
        }
        Update: {
          expected_district_candidacies?: number | null
          is_complete?: boolean
          notes?: string | null
          period_id?: string
          reviewed_at?: string | null
          source_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "election_analysis_candidate_coverage_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: true
            referencedRelation: "election_history_periods"
            referencedColumns: ["id"]
          },
        ]
      }
      election_analysis_candidates: {
        Row: {
          candidate_name: string
          data_release: string | null
          district_number: number
          party: string
          person_id: string | null
          share: number | null
          source_url: string
          verified: boolean
          votes: number | null
          year: number
        }
        ComputedFields: never
        Insert: {
          candidate_name: string
          data_release?: string | null
          district_number: number
          party: string
          person_id?: string | null
          share?: number | null
          source_url: string
          verified?: boolean
          votes?: number | null
          year: number
        }
        Update: {
          candidate_name?: string
          data_release?: string | null
          district_number?: number
          party?: string
          person_id?: string | null
          share?: number | null
          source_url?: string
          verified?: boolean
          votes?: number | null
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "election_analysis_candidates_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "election_history_people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "election_analysis_candidates_year_district_number_fkey"
            columns: ["year", "district_number"]
            isOneToOne: false
            referencedRelation: "election_analysis_versions"
            referencedColumns: ["year", "district_number"]
          },
          {
            foreignKeyName: "election_analysis_candidates_year_fkey"
            columns: ["year"]
            isOneToOne: false
            referencedRelation: "election_analysis_years"
            referencedColumns: ["year"]
          },
        ]
      }
      election_analysis_correction_audit: {
        Row: {
          compared_at: string
          correction_id: string
          existing: Json | null
          incoming: NonNullable<Json>
          notes: string
          record_key: string
          section: string
          source_url: string
          status: string
          year: number
        }
        ComputedFields: never
        Insert: {
          compared_at?: string
          correction_id: string
          existing?: Json | null
          incoming: NonNullable<Json>
          notes?: string
          record_key: string
          section: string
          source_url: string
          status: string
          year: number
        }
        Update: {
          compared_at?: string
          correction_id?: string
          existing?: Json | null
          incoming?: NonNullable<Json>
          notes?: string
          record_key?: string
          section?: string
          source_url?: string
          status?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "election_analysis_correction_audit_year_fkey"
            columns: ["year"]
            isOneToOne: false
            referencedRelation: "election_analysis_years"
            referencedColumns: ["year"]
          },
        ]
      }
      election_analysis_demographics: {
        Row: {
          age_group: string
          ballot: string
          gender: string
          notes: string | null
          party: string
          share: number | null
          year: number
        }
        ComputedFields: never
        Insert: {
          age_group: string
          ballot: string
          gender: string
          notes?: string | null
          party: string
          share?: number | null
          year: number
        }
        Update: {
          age_group?: string
          ballot?: string
          gender?: string
          notes?: string | null
          party?: string
          share?: number | null
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "election_analysis_demographics_year_fkey"
            columns: ["year"]
            isOneToOne: false
            referencedRelation: "election_analysis_years"
            referencedColumns: ["year"]
          },
        ]
      }
      election_analysis_district_workbook_audit: {
        Row: {
          ballot: string
          district_number: number
          existing: Json | null
          incoming: NonNullable<Json>
          party: string
          section: string
          source_row: number
          source_sheet: string
          source_verified: boolean
          status: string
          workbook_sha256: string
          year: number
        }
        ComputedFields: never
        Insert: {
          ballot: string
          district_number: number
          existing?: Json | null
          incoming: NonNullable<Json>
          party: string
          section: string
          source_row: number
          source_sheet: string
          source_verified?: boolean
          status: string
          workbook_sha256: string
          year: number
        }
        Update: {
          ballot?: string
          district_number?: number
          existing?: Json | null
          incoming?: NonNullable<Json>
          party?: string
          section?: string
          source_row?: number
          source_sheet?: string
          source_verified?: boolean
          status?: string
          workbook_sha256?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "election_analysis_district_workbook_audit_year_fkey"
            columns: ["year"]
            isOneToOne: false
            referencedRelation: "election_analysis_years"
            referencedColumns: ["year"]
          },
        ]
      }
      election_analysis_districts: {
        Row: {
          ballot: string
          data_release: string | null
          district_name: string
          district_number: number
          notes: string | null
          party: string
          preliminary: boolean
          share: number | null
          votes: number | null
          year: number
        }
        ComputedFields: never
        Insert: {
          ballot: string
          data_release?: string | null
          district_name: string
          district_number: number
          notes?: string | null
          party: string
          preliminary?: boolean
          share?: number | null
          votes?: number | null
          year: number
        }
        Update: {
          ballot?: string
          data_release?: string | null
          district_name?: string
          district_number?: number
          notes?: string | null
          party?: string
          preliminary?: boolean
          share?: number | null
          votes?: number | null
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "election_analysis_districts_year_fkey"
            columns: ["year"]
            isOneToOne: false
            referencedRelation: "election_analysis_years"
            referencedColumns: ["year"]
          },
        ]
      }
      election_analysis_flow_matrix: {
        Row: {
          destination: string
          origin: string
          persons: number
          previous_year: number
          source_row: number
          source_sheet: string
          source_url: string
          source_verified: boolean
          workbook_sha256: string
          year: number
        }
        ComputedFields: never
        Insert: {
          destination: string
          origin: string
          persons: number
          previous_year: number
          source_row: number
          source_sheet: string
          source_url: string
          source_verified?: boolean
          workbook_sha256: string
          year: number
        }
        Update: {
          destination?: string
          origin?: string
          persons?: number
          previous_year?: number
          source_row?: number
          source_sheet?: string
          source_url?: string
          source_verified?: boolean
          workbook_sha256?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "election_analysis_flow_matrix_year_fkey"
            columns: ["year"]
            isOneToOne: false
            referencedRelation: "election_analysis_years"
            referencedColumns: ["year"]
          },
        ]
      }
      election_analysis_flows: {
        Row: {
          balance: number | null
          inflow: number | null
          notes: string | null
          outflow: number | null
          partner: string
          previous_year: number
          target_party: string
          year: number
        }
        ComputedFields: never
        Insert: {
          balance?: number | null
          inflow?: number | null
          notes?: string | null
          outflow?: number | null
          partner: string
          previous_year: number
          target_party: string
          year: number
        }
        Update: {
          balance?: number | null
          inflow?: number | null
          notes?: string | null
          outflow?: number | null
          partner?: string
          previous_year?: number
          target_party?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "election_analysis_flows_year_fkey"
            columns: ["year"]
            isOneToOne: false
            referencedRelation: "election_analysis_years"
            referencedColumns: ["year"]
          },
        ]
      }
      election_analysis_geographies: {
        Row: {
          asset_path: string | null
          id: string
          notes: string | null
          sha256: string
          source_url: string
          verified: boolean
          year: number
        }
        ComputedFields: never
        Insert: {
          asset_path?: string | null
          id: string
          notes?: string | null
          sha256: string
          source_url: string
          verified?: boolean
          year: number
        }
        Update: {
          asset_path?: string | null
          id?: string
          notes?: string | null
          sha256?: string
          source_url?: string
          verified?: boolean
          year?: number
        }
        Relationships: []
      }
      election_analysis_local_results: {
        Row: {
          ballot: string
          boundary_key: string
          data_release: string
          district_number: number
          eligible: number | null
          is_verified: boolean
          name: string
          party: string
          preliminary: boolean
          source_url: string
          unit_key: string
          unit_type: string
          valid_votes: number
          voters: number | null
          votes: number
          year: number
        }
        ComputedFields: never
        Insert: {
          ballot: string
          boundary_key: string
          data_release: string
          district_number: number
          eligible?: number | null
          is_verified?: boolean
          name: string
          party: string
          preliminary: boolean
          source_url: string
          unit_key: string
          unit_type: string
          valid_votes: number
          voters?: number | null
          votes: number
          year: number
        }
        Update: {
          ballot?: string
          boundary_key?: string
          data_release?: string
          district_number?: number
          eligible?: number | null
          is_verified?: boolean
          name?: string
          party?: string
          preliminary?: boolean
          source_url?: string
          unit_key?: string
          unit_type?: string
          valid_votes?: number
          voters?: number | null
          votes?: number
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "election_analysis_local_results_year_fkey"
            columns: ["year"]
            isOneToOne: false
            referencedRelation: "election_analysis_years"
            referencedColumns: ["year"]
          },
        ]
      }
      election_analysis_period_proposals: {
        Row: {
          election_date: string | null
          election_source_url: string
          election_year: number
          ends_on: string | null
          expected_ends_on: string | null
          notes: string | null
          period_number: number
          starts_on: string | null
          term_source_url: string
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          election_date?: string | null
          election_source_url: string
          election_year: number
          ends_on?: string | null
          expected_ends_on?: string | null
          notes?: string | null
          period_number: number
          starts_on?: string | null
          term_source_url: string
          verified?: boolean
        }
        Update: {
          election_date?: string | null
          election_source_url?: string
          election_year?: number
          ends_on?: string | null
          expected_ends_on?: string | null
          notes?: string | null
          period_number?: number
          starts_on?: string | null
          term_source_url?: string
          verified?: boolean
        }
        Relationships: []
      }
      election_analysis_scenarios: {
        Row: {
          ballot: string
          created_at: string
          data_release: string
          description: string
          id: string
          input_snapshot: NonNullable<Json>
          model_version: string
          name: string
          owner_id: string
          params: NonNullable<Json>
          result_snapshot: NonNullable<Json>
          revision: number
          tenant_id: string
          updated_at: string
          visibility: string
          year: number
        }
        ComputedFields: never
        Insert: {
          ballot: string
          created_at?: string
          data_release: string
          description?: string
          id?: string
          input_snapshot: NonNullable<Json>
          model_version: string
          name: string
          owner_id: string
          params?: NonNullable<Json>
          result_snapshot: NonNullable<Json>
          revision?: number
          tenant_id: string
          updated_at?: string
          visibility?: string
          year: number
        }
        Update: {
          ballot?: string
          created_at?: string
          data_release?: string
          description?: string
          id?: string
          input_snapshot?: NonNullable<Json>
          model_version?: string
          name?: string
          owner_id?: string
          params?: NonNullable<Json>
          result_snapshot?: NonNullable<Json>
          revision?: number
          tenant_id?: string
          updated_at?: string
          visibility?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "election_analysis_scenarios_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      election_analysis_source_reviews: {
        Row: {
          id: string
          kind: string
          retrieved_at: string
          sha256: string | null
          source_url: string
          status: string
          summary: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id: string
          kind: string
          retrieved_at: string
          sha256?: string | null
          source_url: string
          status: string
          summary: NonNullable<Json>
        }
        Update: {
          id?: string
          kind?: string
          retrieved_at?: string
          sha256?: string | null
          source_url?: string
          status?: string
          summary?: NonNullable<Json>
        }
        Relationships: []
      }
      election_analysis_state: {
        Row: {
          ballot: string
          data_release: string | null
          direct_seats: number | null
          list_seats: number | null
          notes: string | null
          party: string
          seats: number | null
          share: number | null
          valid_votes: number | null
          votes: number | null
          year: number
        }
        ComputedFields: never
        Insert: {
          ballot: string
          data_release?: string | null
          direct_seats?: number | null
          list_seats?: number | null
          notes?: string | null
          party: string
          seats?: number | null
          share?: number | null
          valid_votes?: number | null
          votes?: number | null
          year: number
        }
        Update: {
          ballot?: string
          data_release?: string | null
          direct_seats?: number | null
          list_seats?: number | null
          notes?: string | null
          party?: string
          seats?: number | null
          share?: number | null
          valid_votes?: number | null
          votes?: number | null
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "election_analysis_state_year_fkey"
            columns: ["year"]
            isOneToOne: false
            referencedRelation: "election_analysis_years"
            referencedColumns: ["year"]
          },
        ]
      }
      election_analysis_state_totals: {
        Row: {
          ballot: string
          election_date: string
          eligible: number
          invalid_votes: number
          source_row: number
          source_sheet: string
          source_url: string
          source_verified: boolean
          valid_votes: number
          voters: number
          workbook_sha256: string
          year: number
        }
        ComputedFields: never
        Insert: {
          ballot: string
          election_date: string
          eligible: number
          invalid_votes: number
          source_row: number
          source_sheet: string
          source_url: string
          source_verified?: boolean
          valid_votes: number
          voters: number
          workbook_sha256: string
          year: number
        }
        Update: {
          ballot?: string
          election_date?: string
          eligible?: number
          invalid_votes?: number
          source_row?: number
          source_sheet?: string
          source_url?: string
          source_verified?: boolean
          valid_votes?: number
          voters?: number
          workbook_sha256?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "election_analysis_state_totals_year_fkey"
            columns: ["year"]
            isOneToOne: false
            referencedRelation: "election_analysis_years"
            referencedColumns: ["year"]
          },
        ]
      }
      election_analysis_turnout: {
        Row: {
          ballot: string
          data_release: string | null
          district_name: string
          district_number: number
          eligible: number | null
          notes: string | null
          preliminary: boolean
          turnout: number | null
          valid_votes: number | null
          voters: number | null
          year: number
        }
        ComputedFields: never
        Insert: {
          ballot: string
          data_release?: string | null
          district_name: string
          district_number: number
          eligible?: number | null
          notes?: string | null
          preliminary?: boolean
          turnout?: number | null
          valid_votes?: number | null
          voters?: number | null
          year: number
        }
        Update: {
          ballot?: string
          data_release?: string | null
          district_name?: string
          district_number?: number
          eligible?: number | null
          notes?: string | null
          preliminary?: boolean
          turnout?: number | null
          valid_votes?: number | null
          voters?: number | null
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "election_analysis_turnout_year_fkey"
            columns: ["year"]
            isOneToOne: false
            referencedRelation: "election_analysis_years"
            referencedColumns: ["year"]
          },
        ]
      }
      election_analysis_versions: {
        Row: {
          district_name: string
          district_number: number
          geography_id: string | null
          historical_district_id: string | null
          history_link_verified: boolean
          identity_key: string | null
          notes: string | null
          year: number
        }
        ComputedFields: never
        Insert: {
          district_name: string
          district_number: number
          geography_id?: string | null
          historical_district_id?: string | null
          history_link_verified?: boolean
          identity_key?: string | null
          notes?: string | null
          year: number
        }
        Update: {
          district_name?: string
          district_number?: number
          geography_id?: string | null
          historical_district_id?: string | null
          history_link_verified?: boolean
          identity_key?: string | null
          notes?: string | null
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "election_analysis_versions_geography_id_fkey"
            columns: ["geography_id"]
            isOneToOne: false
            referencedRelation: "election_analysis_geographies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "election_analysis_versions_historical_district_id_fkey"
            columns: ["historical_district_id"]
            isOneToOne: false
            referencedRelation: "election_history_districts"
            referencedColumns: ["id"]
          },
        ]
      }
      election_analysis_workbook_audit: {
        Row: {
          compared_at: string
          existing: Json | null
          id: string
          incoming: NonNullable<Json>
          notes: string
          record_key: string
          section: string
          source_row: number
          source_sheet: string
          source_url: string
          status: string
          workbook_sha256: string
          year: number
        }
        ComputedFields: never
        Insert: {
          compared_at?: string
          existing?: Json | null
          id: string
          incoming: NonNullable<Json>
          notes?: string
          record_key: string
          section: string
          source_row: number
          source_sheet: string
          source_url: string
          status: string
          workbook_sha256: string
          year: number
        }
        Update: {
          compared_at?: string
          existing?: Json | null
          id?: string
          incoming?: NonNullable<Json>
          notes?: string
          record_key?: string
          section?: string
          source_row?: number
          source_sheet?: string
          source_url?: string
          status?: string
          workbook_sha256?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "election_analysis_workbook_audit_year_fkey"
            columns: ["year"]
            isOneToOne: false
            referencedRelation: "election_analysis_years"
            referencedColumns: ["year"]
          },
        ]
      }
      election_analysis_years: {
        Row: {
          is_published: boolean
          notes: string | null
          period_id: string | null
          period_number: number
          year: number
        }
        ComputedFields: never
        Insert: {
          is_published?: boolean
          notes?: string | null
          period_id?: string | null
          period_number: number
          year: number
        }
        Update: {
          is_published?: boolean
          notes?: string | null
          period_id?: string | null
          period_number?: number
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "election_analysis_years_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "election_history_periods"
            referencedColumns: ["id"]
          },
        ]
      }
      election_district_municipalities: {
        Row: {
          county: string | null
          created_at: string
          district_id: string
          id: string
          name: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          county?: string | null
          created_at?: string
          district_id: string
          id?: string
          name: string
          type: string
          updated_at?: string
        }
        Update: {
          county?: string | null
          created_at?: string
          district_id?: string
          id?: string
          name?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "election_district_municipalities_district_id_fkey"
            columns: ["district_id"]
            isOneToOne: false
            referencedRelation: "election_districts"
            referencedColumns: ["id"]
          },
        ]
      }
      election_district_notes: {
        Row: {
          category: string | null
          content: string | null
          created_at: string
          district_id: string
          due_date: string | null
          id: string
          is_completed: boolean
          priority: string
          tags: string[] | null
          tenant_id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          content?: string | null
          created_at?: string
          district_id: string
          due_date?: string | null
          id?: string
          is_completed?: boolean
          priority?: string
          tags?: string[] | null
          tenant_id: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string | null
          content?: string | null
          created_at?: string
          district_id?: string
          due_date?: string | null
          id?: string
          is_completed?: boolean
          priority?: string
          tags?: string[] | null
          tenant_id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "election_district_notes_district_id_fkey"
            columns: ["district_id"]
            isOneToOne: false
            referencedRelation: "election_districts"
            referencedColumns: ["id"]
          },
        ]
      }
      election_districts: {
        Row: {
          administrative_level: string | null
          area_km2: number | null
          boundaries: Json | null
          center_coordinates: Json | null
          contact_info: Json | null
          created_at: string
          district_name: string
          district_number: number
          district_type: string | null
          id: string
          major_cities: string[] | null
          population: number | null
          region: string
          rural_percentage: number | null
          updated_at: string
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          administrative_level?: string | null
          area_km2?: number | null
          boundaries?: Json | null
          center_coordinates?: Json | null
          contact_info?: Json | null
          created_at?: string
          district_name: string
          district_number: number
          district_type?: string | null
          id?: string
          major_cities?: string[] | null
          population?: number | null
          region?: string
          rural_percentage?: number | null
          updated_at?: string
          website_url?: string | null
        }
        Update: {
          administrative_level?: string | null
          area_km2?: number | null
          boundaries?: Json | null
          center_coordinates?: Json | null
          contact_info?: Json | null
          created_at?: string
          district_name?: string
          district_number?: number
          district_type?: string | null
          id?: string
          major_cities?: string[] | null
          population?: number | null
          region?: string
          rural_percentage?: number | null
          updated_at?: string
          website_url?: string | null
        }
        Relationships: []
      }
      election_history_1952_result_sources: {
        Row: {
          district_id: string
          party: string
          share: number
          source_mandate_id: string
          source_row: number
          source_url: string
        }
        ComputedFields: never
        Insert: {
          district_id: string
          party: string
          share: number
          source_mandate_id: string
          source_row: number
          source_url: string
        }
        Update: {
          district_id?: string
          party?: string
          share?: number
          source_mandate_id?: string
          source_row?: number
          source_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "election_history_1952_result_sources_district_id_fkey"
            columns: ["district_id"]
            isOneToOne: false
            referencedRelation: "election_history_districts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "election_history_1952_result_sources_source_mandate_id_fkey"
            columns: ["source_mandate_id"]
            isOneToOne: false
            referencedRelation: "election_history_mandates"
            referencedColumns: ["id"]
          },
        ]
      }
      election_history_assembly_issues: {
        Row: {
          details: string | null
          period_id: string
          reason: string
          record_key: string
        }
        ComputedFields: never
        Insert: {
          details?: string | null
          period_id: string
          reason: string
          record_key: string
        }
        Update: {
          details?: string | null
          period_id?: string
          reason?: string
          record_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "election_history_assembly_issues_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "election_history_periods"
            referencedColumns: ["id"]
          },
        ]
      }
      election_history_audit: {
        Row: {
          action: string
          actor_id: string | null
          id: string
          new_data: Json | null
          occurred_at: string
          old_data: Json | null
          record_id: string
          table_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          id?: string
          new_data?: Json | null
          occurred_at?: string
          old_data?: Json | null
          record_id: string
          table_name: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          id?: string
          new_data?: Json | null
          occurred_at?: string
          old_data?: Json | null
          record_id?: string
          table_name?: string
        }
        Relationships: []
      }
      election_history_candidacies: {
        Row: {
          ballot_type: string
          district_id: string | null
          district_rank: number | null
          id: string
          list_position: number | null
          notes: string | null
          outcome: string
          party: string
          period_id: string
          person_id: string
          result_data_release: string | null
          result_notes: string | null
          result_origin: string | null
          result_preliminary: boolean | null
          result_snapshot: Json | null
          source_url: string | null
          vote_share: number | null
          votes: number | null
        }
        ComputedFields: never
        Insert: {
          ballot_type?: string
          district_id?: string | null
          district_rank?: number | null
          id?: string
          list_position?: number | null
          notes?: string | null
          outcome?: string
          party: string
          period_id: string
          person_id: string
          result_data_release?: string | null
          result_notes?: string | null
          result_origin?: string | null
          result_preliminary?: boolean | null
          result_snapshot?: Json | null
          source_url?: string | null
          vote_share?: number | null
          votes?: number | null
        }
        Update: {
          ballot_type?: string
          district_id?: string | null
          district_rank?: number | null
          id?: string
          list_position?: number | null
          notes?: string | null
          outcome?: string
          party?: string
          period_id?: string
          person_id?: string
          result_data_release?: string | null
          result_notes?: string | null
          result_origin?: string | null
          result_preliminary?: boolean | null
          result_snapshot?: Json | null
          source_url?: string | null
          vote_share?: number | null
          votes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "candidacy_party_catalog"
            columns: ["party"]
            isOneToOne: false
            referencedRelation: "election_history_factions"
            referencedColumns: ["name"]
          },
          {
            foreignKeyName: "election_history_candidacies_district_id_period_id_fkey"
            columns: ["district_id", "period_id"]
            isOneToOne: false
            referencedRelation: "election_history_districts"
            referencedColumns: ["id", "period_id"]
          },
          {
            foreignKeyName: "election_history_candidacies_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "election_history_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "election_history_candidacies_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "election_history_people"
            referencedColumns: ["id"]
          },
        ]
      }
      election_history_candidate_workbook_audit: {
        Row: {
          candidacy_id: string | null
          source_data: NonNullable<Json>
          source_id: string
          status: string
          workbook_sha256: string
        }
        ComputedFields: never
        Insert: {
          candidacy_id?: string | null
          source_data: NonNullable<Json>
          source_id: string
          status: string
          workbook_sha256: string
        }
        Update: {
          candidacy_id?: string | null
          source_data?: NonNullable<Json>
          source_id?: string
          status?: string
          workbook_sha256?: string
        }
        Relationships: [
          {
            foreignKeyName: "election_history_candidate_workbook_audit_candidacy_id_fkey"
            columns: ["candidacy_id"]
            isOneToOne: false
            referencedRelation: "election_history_candidacies"
            referencedColumns: ["id"]
          },
        ]
      }
      election_history_connection_people: {
        Row: {
          connection_id: string
          person_id: string
        }
        ComputedFields: never
        Insert: {
          connection_id: string
          person_id: string
        }
        Update: {
          connection_id?: string
          person_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "election_history_connection_people_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "election_history_people"
            referencedColumns: ["id"]
          },
        ]
      }
      election_history_districts: {
        Row: {
          boundaries: Json | null
          boundary_note: string | null
          district_number: number | null
          geometry_source_key: string | null
          id: string
          name: string
          number_label: string | null
          period_id: string
          source_url: string | null
        }
        ComputedFields: never
        Insert: {
          boundaries?: Json | null
          boundary_note?: string | null
          district_number?: number | null
          geometry_source_key?: string | null
          id?: string
          name: string
          number_label?: string | null
          period_id: string
          source_url?: string | null
        }
        Update: {
          boundaries?: Json | null
          boundary_note?: string | null
          district_number?: number | null
          geometry_source_key?: string | null
          id?: string
          name?: string
          number_label?: string | null
          period_id?: string
          source_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "election_history_districts_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "election_history_periods"
            referencedColumns: ["id"]
          },
        ]
      }
      election_history_factions: {
        Row: {
          aliases: string[]
          full_name: string | null
          id: string
          is_active: boolean
          name: string
          result_code: string
        }
        ComputedFields: never
        Insert: {
          aliases?: string[]
          full_name?: string | null
          id?: string
          is_active?: boolean
          name: string
          result_code?: string
        }
        Update: {
          aliases?: string[]
          full_name?: string | null
          id?: string
          is_active?: boolean
          name?: string
          result_code?: string
        }
        Relationships: []
      }
      election_history_mandate_birthdays: {
        Row: {
          birth_year: number
          birthday: string | null
          mandate_id: string
          source_faction: string
          source_name: string
          source_note: string
        }
        ComputedFields: never
        Insert: {
          birth_year: number
          birthday?: string | null
          mandate_id: string
          source_faction: string
          source_name: string
          source_note?: string
        }
        Update: {
          birth_year?: number
          birthday?: string | null
          mandate_id?: string
          source_faction?: string
          source_name?: string
          source_note?: string
        }
        Relationships: [
          {
            foreignKeyName: "election_history_mandate_birthdays_mandate_id_fkey"
            columns: ["mandate_id"]
            isOneToOne: true
            referencedRelation: "election_history_mandates"
            referencedColumns: ["id"]
          },
        ]
      }
      election_history_mandates: {
        Row: {
          candidacy_id: string | null
          connection_id: string | null
          district_id: string | null
          end_from_period: boolean
          ends_on: string | null
          entry_type: string
          id: string
          left_early: boolean
          mandate_type: string
          notes: string | null
          original_mandate: string | null
          party: string
          party_label: string | null
          period_id: string
          person_id: string | null
          person_name: string | null
          source_url: string | null
          start_from_period: boolean
          starts_on: string | null
          subsequent_faction: string | null
        }
        ComputedFields: never
        Insert: {
          candidacy_id?: string | null
          connection_id?: string | null
          district_id?: string | null
          end_from_period?: boolean
          ends_on?: string | null
          entry_type?: string
          id?: string
          left_early?: boolean
          mandate_type: string
          notes?: string | null
          original_mandate?: string | null
          party: string
          party_label?: string | null
          period_id: string
          person_id?: string | null
          person_name?: string | null
          source_url?: string | null
          start_from_period?: boolean
          starts_on?: string | null
          subsequent_faction?: string | null
        }
        Update: {
          candidacy_id?: string | null
          connection_id?: string | null
          district_id?: string | null
          end_from_period?: boolean
          ends_on?: string | null
          entry_type?: string
          id?: string
          left_early?: boolean
          mandate_type?: string
          notes?: string | null
          original_mandate?: string | null
          party?: string
          party_label?: string | null
          period_id?: string
          person_id?: string | null
          person_name?: string | null
          source_url?: string | null
          start_from_period?: boolean
          starts_on?: string | null
          subsequent_faction?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "election_history_mandates_candidacy_id_person_id_period_id_fkey"
            columns: ["candidacy_id", "person_id", "period_id"]
            isOneToOne: false
            referencedRelation: "election_history_candidacies"
            referencedColumns: ["id", "person_id", "period_id"]
          },
          {
            foreignKeyName: "election_history_mandates_district_id_period_id_fkey"
            columns: ["district_id", "period_id"]
            isOneToOne: false
            referencedRelation: "election_history_districts"
            referencedColumns: ["id", "period_id"]
          },
          {
            foreignKeyName: "election_history_mandates_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "election_history_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "election_history_mandates_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "election_history_people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "election_history_mandates_subsequent_faction_fkey"
            columns: ["subsequent_faction"]
            isOneToOne: false
            referencedRelation: "election_history_factions"
            referencedColumns: ["name"]
          },
          {
            foreignKeyName: "mandate_faction_catalog"
            columns: ["party_label"]
            isOneToOne: false
            referencedRelation: "election_history_factions"
            referencedColumns: ["name"]
          },
          {
            foreignKeyName: "mandate_party_catalog"
            columns: ["party"]
            isOneToOne: false
            referencedRelation: "election_history_factions"
            referencedColumns: ["name"]
          },
        ]
      }
      election_history_people: {
        Row: {
          biography: string | null
          history_complete: boolean
          id: string
          name: string
          source_url: string | null
        }
        ComputedFields: never
        Insert: {
          biography?: string | null
          history_complete?: boolean
          id?: string
          name: string
          source_url?: string | null
        }
        Update: {
          biography?: string | null
          history_complete?: boolean
          id?: string
          name?: string
          source_url?: string | null
        }
        Relationships: []
      }
      election_history_periods: {
        Row: {
          boundary_geometry_confirmed: boolean
          boundary_geometry_year: number | null
          election_date: string | null
          election_year: number | null
          ends_on: string | null
          ends_on_is_expected: boolean
          expected_ends_on: string | null
          id: string
          is_current: boolean
          is_published: boolean
          name: string
          notes: string | null
          number: number
          seat_basis: string
          seat_distribution: NonNullable<Json>
          seat_notes: string | null
          seat_reference_date: string | null
          seat_source_url: string | null
          seat_total: number | null
          source_url: string | null
          starts_on: string | null
        }
        ComputedFields: never
        Insert: {
          boundary_geometry_confirmed?: boolean
          boundary_geometry_year?: number | null
          election_date?: string | null
          election_year?: number | null
          ends_on?: string | null
          ends_on_is_expected?: boolean
          expected_ends_on?: string | null
          id?: string
          is_current?: boolean
          is_published?: boolean
          name: string
          notes?: string | null
          number: number
          seat_basis?: string
          seat_distribution?: NonNullable<Json>
          seat_notes?: string | null
          seat_reference_date?: string | null
          seat_source_url?: string | null
          seat_total?: number | null
          source_url?: string | null
          starts_on?: string | null
        }
        Update: {
          boundary_geometry_confirmed?: boolean
          boundary_geometry_year?: number | null
          election_date?: string | null
          election_year?: number | null
          ends_on?: string | null
          ends_on_is_expected?: boolean
          expected_ends_on?: string | null
          id?: string
          is_current?: boolean
          is_published?: boolean
          name?: string
          notes?: string | null
          number?: number
          seat_basis?: string
          seat_distribution?: NonNullable<Json>
          seat_notes?: string | null
          seat_reference_date?: string | null
          seat_source_url?: string | null
          seat_total?: number | null
          source_url?: string | null
          starts_on?: string | null
        }
        Relationships: []
      }
      election_history_state_list_entries: {
        Row: {
          birth_year: number | null
          candidacy_role: string | null
          connection_id: string | null
          district_name: string | null
          district_number: number | null
          id: string
          link_mode: string
          list_id: string
          notes: string | null
          person_name: string
          position: number
          residence: string | null
          source_name: string | null
          source_snapshot: Json | null
        }
        ComputedFields: never
        Insert: {
          birth_year?: number | null
          candidacy_role?: string | null
          connection_id?: string | null
          district_name?: string | null
          district_number?: number | null
          id?: string
          link_mode?: string
          list_id: string
          notes?: string | null
          person_name: string
          position: number
          residence?: string | null
          source_name?: string | null
          source_snapshot?: Json | null
        }
        Update: {
          birth_year?: number | null
          candidacy_role?: string | null
          connection_id?: string | null
          district_name?: string | null
          district_number?: number | null
          id?: string
          link_mode?: string
          list_id?: string
          notes?: string | null
          person_name?: string
          position?: number
          residence?: string | null
          source_name?: string | null
          source_snapshot?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "election_history_state_list_entries_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "election_history_state_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      election_history_state_lists: {
        Row: {
          id: string
          notes: string | null
          party: string
          period_id: string
          source_url: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          notes?: string | null
          party: string
          period_id: string
          source_url?: string | null
        }
        Update: {
          id?: string
          notes?: string | null
          party?: string
          period_id?: string
          source_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "election_history_state_lists_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "election_history_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "state_list_party_catalog"
            columns: ["party"]
            isOneToOne: false
            referencedRelation: "election_history_factions"
            referencedColumns: ["name"]
          },
        ]
      }
      election_representatives: {
        Row: {
          bio: string | null
          created_at: string
          district_id: string | null
          email: string | null
          id: string
          legislature_period: string | null
          mandate_type: string
          name: string
          office_address: string | null
          order_index: number
          party: string
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bio?: string | null
          created_at?: string
          district_id?: string | null
          email?: string | null
          id?: string
          legislature_period?: string | null
          mandate_type: string
          name: string
          office_address?: string | null
          order_index?: number
          party: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          bio?: string | null
          created_at?: string
          district_id?: string | null
          email?: string | null
          id?: string
          legislature_period?: string | null
          mandate_type?: string
          name?: string
          office_address?: string | null
          order_index?: number
          party?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "election_representatives_district_id_fkey"
            columns: ["district_id"]
            isOneToOne: false
            referencedRelation: "election_districts"
            referencedColumns: ["id"]
          },
        ]
      }
      email_logs: {
        Row: {
          bcc: Json | null
          body_html: string
          cc: Json | null
          created_at: string | null
          document_ids: Json | null
          error_message: string | null
          failed_recipients: Json | null
          id: string
          personalization_data: Json | null
          recipients: NonNullable<Json>
          reply_to: string | null
          scheduled_at: string | null
          scheduled_for: string | null
          sent_at: string | null
          status: string
          subject: string
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bcc?: Json | null
          body_html: string
          cc?: Json | null
          created_at?: string | null
          document_ids?: Json | null
          error_message?: string | null
          failed_recipients?: Json | null
          id?: string
          personalization_data?: Json | null
          recipients: NonNullable<Json>
          reply_to?: string | null
          scheduled_at?: string | null
          scheduled_for?: string | null
          sent_at?: string | null
          status?: string
          subject: string
          tenant_id: string
          user_id: string
        }
        Update: {
          bcc?: Json | null
          body_html?: string
          cc?: Json | null
          created_at?: string | null
          document_ids?: Json | null
          error_message?: string | null
          failed_recipients?: Json | null
          id?: string
          personalization_data?: Json | null
          recipients?: NonNullable<Json>
          reply_to?: string | null
          scheduled_at?: string | null
          scheduled_for?: string | null
          sent_at?: string | null
          status?: string
          subject?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_logs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      email_templates: {
        Row: {
          body_html: string
          created_at: string | null
          created_by: string | null
          id: string
          is_active: boolean | null
          name: string
          subject: string
          tenant_id: string
          updated_at: string | null
          variables: Json | null
        }
        ComputedFields: never
        Insert: {
          body_html: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          subject: string
          tenant_id: string
          updated_at?: string | null
          variables?: Json | null
        }
        Update: {
          body_html?: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          subject?: string
          tenant_id?: string
          updated_at?: string | null
          variables?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "email_templates_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_hr_evidence: {
        Row: {
          confirmed_by: string
          confirmed_on: string
          created_at: string
          declaration_text: string | null
          declaration_version: string | null
          document_id: string | null
          id: string
          step_id: string
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          confirmed_by: string
          confirmed_on: string
          created_at?: string
          declaration_text?: string | null
          declaration_version?: string | null
          document_id?: string | null
          id?: string
          step_id: string
          tenant_id: string
          user_id: string
        }
        Update: {
          confirmed_by?: string
          confirmed_on?: string
          created_at?: string
          declaration_text?: string | null
          declaration_version?: string | null
          document_id?: string | null
          id?: string
          step_id?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_hr_evidence_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_hr_evidence_step_id_fkey"
            columns: ["step_id"]
            isOneToOne: true
            referencedRelation: "routine_package_steps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_hr_evidence_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_hr_gdpr_declarations: {
        Row: {
          tenant_id: string
          text: string
          updated_at: string
          updated_by: string
          version: string
        }
        ComputedFields: never
        Insert: {
          tenant_id: string
          text: string
          updated_at?: string
          updated_by: string
          version: string
        }
        Update: {
          tenant_id?: string
          text?: string
          updated_at?: string
          updated_by?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_hr_gdpr_declarations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_hr_reminder_log: {
        Row: {
          id: string
          lifecycle_id: string
          recipient_id: string
          reminder_day: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          lifecycle_id: string
          recipient_id: string
          reminder_day: string
          tenant_id: string
        }
        Update: {
          id?: string
          lifecycle_id?: string
          recipient_id?: string
          reminder_day?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_hr_reminder_log_lifecycle_id_fkey"
            columns: ["lifecycle_id"]
            isOneToOne: false
            referencedRelation: "employee_lifecycle"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_hr_reminder_log_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_hr_templates: {
        Row: {
          created_at: string
          direction: string
          employment_type: string
          id: string
          name: string
          revision: number
          steps: NonNullable<Json>
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          direction: string
          employment_type: string
          id?: string
          name: string
          revision?: number
          steps: NonNullable<Json>
          tenant_id: string
        }
        Update: {
          created_at?: string
          direction?: string
          employment_type?: string
          id?: string
          name?: string
          revision?: number
          steps?: NonNullable<Json>
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_hr_templates_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_lifecycle: {
        Row: {
          created_at: string
          employment_type: string
          end_date: string | null
          id: string
          mentor_user_id: string | null
          start_date: string
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employment_type: string
          end_date?: string | null
          id?: string
          mentor_user_id?: string | null
          start_date: string
          tenant_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          employment_type?: string
          end_date?: string | null
          id?: string
          mentor_user_id?: string | null
          start_date?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_lifecycle_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_meeting_action_items: {
        Row: {
          assigned_to: string | null
          completed_at: string | null
          created_at: string
          description: string
          due_date: string | null
          id: string
          meeting_id: string
          notes: string | null
          owner: string
          status: string
          task_id: string | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          completed_at?: string | null
          created_at?: string
          description: string
          due_date?: string | null
          id?: string
          meeting_id: string
          notes?: string | null
          owner: string
          status?: string
          task_id?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          completed_at?: string | null
          created_at?: string
          description?: string
          due_date?: string | null
          id?: string
          meeting_id?: string
          notes?: string | null
          owner?: string
          status?: string
          task_id?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_meeting_action_items_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "employee_meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_meeting_action_items_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_meeting_audit: {
        Row: {
          action: string
          actor: string
          created_at: string
          id: string
          meeting_id: string
          protocol_hash: string | null
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor: string
          created_at?: string
          id?: string
          meeting_id: string
          protocol_hash?: string | null
          reason?: string | null
        }
        Update: {
          action?: string
          actor?: string
          created_at?: string
          id?: string
          meeting_id?: string
          protocol_hash?: string | null
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_meeting_audit_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "employee_meetings"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_meeting_private_notes: {
        Row: {
          meeting_id: string
          notes: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          meeting_id: string
          notes?: string
          user_id: string
        }
        Update: {
          meeting_id?: string
          notes?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_meeting_private_notes_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "employee_meetings"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_meeting_requests: {
        Row: {
          created_at: string
          declined_at: string | null
          declined_by: string | null
          declined_reason: string | null
          employee_id: string
          id: string
          reason: string
          requested_at: string
          scheduled_meeting_id: string | null
          status: string
          tenant_id: string
          updated_at: string
          urgency: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          declined_at?: string | null
          declined_by?: string | null
          declined_reason?: string | null
          employee_id: string
          id?: string
          reason: string
          requested_at?: string
          scheduled_meeting_id?: string | null
          status?: string
          tenant_id: string
          updated_at?: string
          urgency?: string
        }
        Update: {
          created_at?: string
          declined_at?: string | null
          declined_by?: string | null
          declined_reason?: string | null
          employee_id?: string
          id?: string
          reason?: string
          requested_at?: string
          scheduled_meeting_id?: string | null
          status?: string
          tenant_id?: string
          updated_at?: string
          urgency?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_meeting_requests_scheduled_meeting_id_fkey"
            columns: ["scheduled_meeting_id"]
            isOneToOne: false
            referencedRelation: "employee_meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_meeting_requests_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_meetings: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          acknowledgement_comment: string | null
          acknowledgement_requested_at: string | null
          action_items: Json | null
          cancellation_reason: string | null
          completed_at: string | null
          conducted_by: string
          created_at: string
          employee_id: string
          employee_notes: string | null
          employee_preparation: Json | null
          id: string
          meeting_date: string
          meeting_type: string
          next_meeting_due: string | null
          preparation_notified_at: string | null
          protocol: Json | null
          protocol_data: Json | null
          protocol_hash: string | null
          reschedule_request_reason: string | null
          shared_during_meeting: boolean | null
          status: string
          supervisor_notes: string | null
          supervisor_preparation: Json | null
          tenant_id: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          acknowledgement_comment?: string | null
          acknowledgement_requested_at?: string | null
          action_items?: Json | null
          cancellation_reason?: string | null
          completed_at?: string | null
          conducted_by: string
          created_at?: string
          employee_id: string
          employee_notes?: string | null
          employee_preparation?: Json | null
          id?: string
          meeting_date: string
          meeting_type?: string
          next_meeting_due?: string | null
          preparation_notified_at?: string | null
          protocol?: Json | null
          protocol_data?: Json | null
          protocol_hash?: string | null
          reschedule_request_reason?: string | null
          shared_during_meeting?: boolean | null
          status?: string
          supervisor_notes?: string | null
          supervisor_preparation?: Json | null
          tenant_id: string
          updated_at?: string
          version?: number
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          acknowledgement_comment?: string | null
          acknowledgement_requested_at?: string | null
          action_items?: Json | null
          cancellation_reason?: string | null
          completed_at?: string | null
          conducted_by?: string
          created_at?: string
          employee_id?: string
          employee_notes?: string | null
          employee_preparation?: Json | null
          id?: string
          meeting_date?: string
          meeting_type?: string
          next_meeting_due?: string | null
          preparation_notified_at?: string | null
          protocol?: Json | null
          protocol_data?: Json | null
          protocol_hash?: string | null
          reschedule_request_reason?: string | null
          shared_during_meeting?: boolean | null
          status?: string
          supervisor_notes?: string | null
          supervisor_preparation?: Json | null
          tenant_id?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "employee_meetings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_responsibilities: {
        Row: {
          committee_id: string | null
          created_at: string
          id: string
          kind: string
          level: string
          region_id: string | null
          role_focus: string | null
          tenant_id: string
          topic_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          committee_id?: string | null
          created_at?: string
          id?: string
          kind: string
          level: string
          region_id?: string | null
          role_focus?: string | null
          tenant_id: string
          topic_id?: string | null
          user_id: string
        }
        Update: {
          committee_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          level?: string
          region_id?: string | null
          role_focus?: string | null
          tenant_id?: string
          topic_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_responsibilities_tenant_id_committee_id_fkey"
            columns: ["tenant_id", "committee_id"]
            isOneToOne: false
            referencedRelation: "committees"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "employee_responsibilities_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_responsibilities_tenant_id_region_id_fkey"
            columns: ["tenant_id", "region_id"]
            isOneToOne: false
            referencedRelation: "regions"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "employee_responsibilities_tenant_id_topic_id_fkey"
            columns: ["tenant_id", "topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      employee_settings: {
        Row: {
          admin_id: string | null
          annual_vacation_days: number
          carry_over_days: number
          carry_over_expires_at: string | null
          contract_file_path: string | null
          created_at: string
          days_per_month: number
          days_per_week: number
          employment_start_date: string | null
          hours_per_month: number
          hours_per_week: number
          id: string
          last_meeting_date: string | null
          meeting_interval_months: number | null
          next_meeting_reminder_days: number | null
          timezone: string
          updated_at: string
          user_id: string
          work_location: string | null
          workdays: boolean[]
        }
        ComputedFields: never
        Insert: {
          admin_id?: string | null
          annual_vacation_days?: number
          carry_over_days?: number
          carry_over_expires_at?: string | null
          contract_file_path?: string | null
          created_at?: string
          days_per_month?: number
          days_per_week?: number
          employment_start_date?: string | null
          hours_per_month?: number
          hours_per_week?: number
          id?: string
          last_meeting_date?: string | null
          meeting_interval_months?: number | null
          next_meeting_reminder_days?: number | null
          timezone?: string
          updated_at?: string
          user_id: string
          work_location?: string | null
          workdays?: boolean[]
        }
        Update: {
          admin_id?: string | null
          annual_vacation_days?: number
          carry_over_days?: number
          carry_over_expires_at?: string | null
          contract_file_path?: string | null
          created_at?: string
          days_per_month?: number
          days_per_week?: number
          employment_start_date?: string | null
          hours_per_month?: number
          hours_per_week?: number
          id?: string
          last_meeting_date?: string | null
          meeting_interval_months?: number | null
          next_meeting_reminder_days?: number | null
          timezone?: string
          updated_at?: string
          user_id?: string
          work_location?: string | null
          workdays?: boolean[]
        }
        Relationships: []
      }
      employee_settings_history: {
        Row: {
          annual_vacation_days: number
          change_reason: string | null
          changed_by: string | null
          created_at: string | null
          days_per_month: number
          days_per_week: number
          hours_per_month: number
          hours_per_week: number
          id: string
          user_id: string
          valid_from: string
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          annual_vacation_days: number
          change_reason?: string | null
          changed_by?: string | null
          created_at?: string | null
          days_per_month: number
          days_per_week: number
          hours_per_month: number
          hours_per_week: number
          id?: string
          user_id: string
          valid_from: string
          valid_until?: string | null
        }
        Update: {
          annual_vacation_days?: number
          change_reason?: string | null
          changed_by?: string | null
          created_at?: string | null
          days_per_month?: number
          days_per_week?: number
          hours_per_month?: number
          hours_per_week?: number
          id?: string
          user_id?: string
          valid_from?: string
          valid_until?: string | null
        }
        Relationships: []
      }
      employee_yearly_stats: {
        Row: {
          annual_vacation_days: number
          carry_over_days: number
          carry_over_expired_days: number
          carry_over_expires_at: string | null
          created_at: string | null
          id: string
          sick_days_count: number
          updated_at: string | null
          used_vacation_days: number
          user_id: string
          year: number
        }
        ComputedFields: never
        Insert: {
          annual_vacation_days?: number
          carry_over_days?: number
          carry_over_expired_days?: number
          carry_over_expires_at?: string | null
          created_at?: string | null
          id?: string
          sick_days_count?: number
          updated_at?: string | null
          used_vacation_days?: number
          user_id: string
          year: number
        }
        Update: {
          annual_vacation_days?: number
          carry_over_days?: number
          carry_over_expired_days?: number
          carry_over_expires_at?: string | null
          created_at?: string | null
          id?: string
          sick_days_count?: number
          updated_at?: string | null
          used_vacation_days?: number
          user_id?: string
          year?: number
        }
        Relationships: []
      }
      event_email_templates: {
        Row: {
          body: string
          created_at: string
          id: string
          is_active: boolean
          subject: string
          tenant_id: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          id?: string
          is_active?: boolean
          subject?: string
          tenant_id: string
          type: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          is_active?: boolean
          subject?: string
          tenant_id?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_email_templates_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      event_planning_action_logs: {
        Row: {
          action_id: string
          checklist_item_id: string
          executed_at: string
          executed_by: string | null
          execution_details: Json | null
          execution_status: string
          id: string
        }
        ComputedFields: never
        Insert: {
          action_id: string
          checklist_item_id: string
          executed_at?: string
          executed_by?: string | null
          execution_details?: Json | null
          execution_status: string
          id?: string
        }
        Update: {
          action_id?: string
          checklist_item_id?: string
          executed_at?: string
          executed_by?: string | null
          execution_details?: Json | null
          execution_status?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_planning_action_logs_action_id_fkey"
            columns: ["action_id"]
            isOneToOne: false
            referencedRelation: "event_planning_item_actions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_planning_action_logs_checklist_item_id_fkey"
            columns: ["checklist_item_id"]
            isOneToOne: false
            referencedRelation: "event_planning_checklist_items"
            referencedColumns: ["id"]
          },
        ]
      }
      event_planning_checklist_items: {
        Row: {
          color: string | null
          created_at: string
          event_planning_id: string
          id: string
          is_completed: boolean
          order_index: number
          relative_due_days: number | null
          sub_items: Json | null
          title: string
          type: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          event_planning_id: string
          id?: string
          is_completed?: boolean
          order_index?: number
          relative_due_days?: number | null
          sub_items?: Json | null
          title: string
          type?: string | null
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          event_planning_id?: string
          id?: string
          is_completed?: boolean
          order_index?: number
          relative_due_days?: number | null
          sub_items?: Json | null
          title?: string
          type?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_planning_checklist_items_event_planning_id_fkey"
            columns: ["event_planning_id"]
            isOneToOne: false
            referencedRelation: "event_plannings"
            referencedColumns: ["id"]
          },
        ]
      }
      event_planning_collaborators: {
        Row: {
          can_edit: boolean
          created_at: string
          event_planning_id: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          can_edit?: boolean
          created_at?: string
          event_planning_id: string
          id?: string
          user_id: string
        }
        Update: {
          can_edit?: boolean
          created_at?: string
          event_planning_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_planning_collaborators_event_planning_id_fkey"
            columns: ["event_planning_id"]
            isOneToOne: false
            referencedRelation: "event_plannings"
            referencedColumns: ["id"]
          },
        ]
      }
      event_planning_contacts: {
        Row: {
          created_at: string
          email: string | null
          event_planning_id: string
          id: string
          name: string
          phone: string | null
          role: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          event_planning_id: string
          id?: string
          name: string
          phone?: string | null
          role?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          event_planning_id?: string
          id?: string
          name?: string
          phone?: string | null
          role?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_planning_contacts_event_planning_id_fkey"
            columns: ["event_planning_id"]
            isOneToOne: false
            referencedRelation: "event_plannings"
            referencedColumns: ["id"]
          },
        ]
      }
      event_planning_dates: {
        Row: {
          appointment_id: string | null
          created_at: string
          date_time: string
          event_planning_id: string
          id: string
          is_confirmed: boolean
        }
        ComputedFields: never
        Insert: {
          appointment_id?: string | null
          created_at?: string
          date_time: string
          event_planning_id: string
          id?: string
          is_confirmed?: boolean
        }
        Update: {
          appointment_id?: string | null
          created_at?: string
          date_time?: string
          event_planning_id?: string
          id?: string
          is_confirmed?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "event_planning_dates_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_planning_dates_event_planning_id_fkey"
            columns: ["event_planning_id"]
            isOneToOne: false
            referencedRelation: "event_plannings"
            referencedColumns: ["id"]
          },
        ]
      }
      event_planning_documents: {
        Row: {
          created_at: string
          event_planning_id: string
          file_name: string
          file_path: string
          file_size: number | null
          file_type: string | null
          id: string
          tenant_id: string
          updated_at: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_planning_id: string
          file_name: string
          file_path: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          tenant_id: string
          updated_at?: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          event_planning_id?: string
          file_name?: string
          file_path?: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          tenant_id?: string
          updated_at?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_planning_documents_event_planning_id_fkey"
            columns: ["event_planning_id"]
            isOneToOne: false
            referencedRelation: "event_plannings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_planning_documents_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      event_planning_item_actions: {
        Row: {
          action_config: NonNullable<Json>
          action_type: string
          checklist_item_id: string
          created_at: string
          id: string
          is_enabled: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action_config?: NonNullable<Json>
          action_type: string
          checklist_item_id: string
          created_at?: string
          id?: string
          is_enabled?: boolean
          updated_at?: string
        }
        Update: {
          action_config?: NonNullable<Json>
          action_type?: string
          checklist_item_id?: string
          created_at?: string
          id?: string
          is_enabled?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_planning_item_actions_checklist_item_id_fkey"
            columns: ["checklist_item_id"]
            isOneToOne: false
            referencedRelation: "event_planning_checklist_items"
            referencedColumns: ["id"]
          },
        ]
      }
      event_planning_speakers: {
        Row: {
          bio: string | null
          created_at: string
          email: string | null
          event_planning_id: string
          id: string
          name: string
          order_index: number | null
          phone: string | null
          topic: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bio?: string | null
          created_at?: string
          email?: string | null
          event_planning_id: string
          id?: string
          name: string
          order_index?: number | null
          phone?: string | null
          topic?: string | null
          updated_at?: string
        }
        Update: {
          bio?: string | null
          created_at?: string
          email?: string | null
          event_planning_id?: string
          id?: string
          name?: string
          order_index?: number | null
          phone?: string | null
          topic?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_planning_speakers_event_planning_id_fkey"
            columns: ["event_planning_id"]
            isOneToOne: false
            referencedRelation: "event_plannings"
            referencedColumns: ["id"]
          },
        ]
      }
      event_planning_timeline_assignments: {
        Row: {
          checklist_item_id: string
          created_at: string
          due_date: string
          event_planning_id: string
          id: string
          notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          checklist_item_id: string
          created_at?: string
          due_date: string
          event_planning_id: string
          id?: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          checklist_item_id?: string
          created_at?: string
          due_date?: string
          event_planning_id?: string
          id?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_planning_timeline_assignments_checklist_item_id_fkey"
            columns: ["checklist_item_id"]
            isOneToOne: false
            referencedRelation: "event_planning_checklist_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_planning_timeline_assignments_event_planning_id_fkey"
            columns: ["event_planning_id"]
            isOneToOne: false
            referencedRelation: "event_plannings"
            referencedColumns: ["id"]
          },
        ]
      }
      event_plannings: {
        Row: {
          archived_at: string | null
          background_info: string | null
          completed_at: string | null
          confirmed_date: string | null
          contact_person: string | null
          created_at: string
          description: string | null
          digital_access_info: string | null
          digital_link: string | null
          digital_platform: string | null
          id: string
          is_archived: boolean | null
          is_completed: boolean | null
          is_digital: boolean | null
          is_private: boolean
          location: string | null
          template_id: string | null
          tenant_id: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          background_info?: string | null
          completed_at?: string | null
          confirmed_date?: string | null
          contact_person?: string | null
          created_at?: string
          description?: string | null
          digital_access_info?: string | null
          digital_link?: string | null
          digital_platform?: string | null
          id?: string
          is_archived?: boolean | null
          is_completed?: boolean | null
          is_digital?: boolean | null
          is_private?: boolean
          location?: string | null
          template_id?: string | null
          tenant_id?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          archived_at?: string | null
          background_info?: string | null
          completed_at?: string | null
          confirmed_date?: string | null
          contact_person?: string | null
          created_at?: string
          description?: string | null
          digital_access_info?: string | null
          digital_link?: string | null
          digital_platform?: string | null
          id?: string
          is_archived?: boolean | null
          is_completed?: boolean | null
          is_digital?: boolean | null
          is_private?: boolean
          location?: string | null
          template_id?: string | null
          tenant_id?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_plannings_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "planning_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_plannings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      event_rsvp_public_links: {
        Row: {
          created_at: string
          event_rsvp_id: string
          expires_at: string | null
          id: string
          last_response_ip_hash: string | null
          last_response_source: string | null
          last_response_user_agent: string | null
          last_used_at: string | null
          public_code: string
          response_count: number
          revoked_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_rsvp_id: string
          expires_at?: string | null
          id?: string
          last_response_ip_hash?: string | null
          last_response_source?: string | null
          last_response_user_agent?: string | null
          last_used_at?: string | null
          public_code?: string
          response_count?: number
          revoked_at?: string | null
        }
        Update: {
          created_at?: string
          event_rsvp_id?: string
          expires_at?: string | null
          id?: string
          last_response_ip_hash?: string | null
          last_response_source?: string | null
          last_response_user_agent?: string | null
          last_used_at?: string | null
          public_code?: string
          response_count?: number
          revoked_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_rsvp_public_links_event_rsvp_id_fkey"
            columns: ["event_rsvp_id"]
            isOneToOne: false
            referencedRelation: "event_rsvps"
            referencedColumns: ["id"]
          },
        ]
      }
      event_rsvps: {
        Row: {
          comment: string | null
          created_at: string | null
          custom_message: string | null
          email: string
          event_planning_id: string
          id: string
          invitation_sent: boolean
          invited_at: string | null
          name: string
          notes_sent: NonNullable<Json>
          reminder_count: number
          reminder_sent_at: string | null
          responded_at: string | null
          status: string
          tenant_id: string | null
          token: string | null
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string | null
          custom_message?: string | null
          email: string
          event_planning_id: string
          id?: string
          invitation_sent?: boolean
          invited_at?: string | null
          name: string
          notes_sent?: NonNullable<Json>
          reminder_count?: number
          reminder_sent_at?: string | null
          responded_at?: string | null
          status?: string
          tenant_id?: string | null
          token?: string | null
        }
        Update: {
          comment?: string | null
          created_at?: string | null
          custom_message?: string | null
          email?: string
          event_planning_id?: string
          id?: string
          invitation_sent?: boolean
          invited_at?: string | null
          name?: string
          notes_sent?: NonNullable<Json>
          reminder_count?: number
          reminder_sent_at?: string | null
          responded_at?: string | null
          status?: string
          tenant_id?: string | null
          token?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_rsvps_event_planning_id_fkey"
            columns: ["event_planning_id"]
            isOneToOne: false
            referencedRelation: "event_plannings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_rsvps_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_budgets: {
        Row: {
          budget_amount: number
          created_at: string
          id: string
          month: number
          tenant_id: string
          updated_at: string
          user_id: string
          year: number
        }
        ComputedFields: never
        Insert: {
          budget_amount?: number
          created_at?: string
          id?: string
          month: number
          tenant_id: string
          updated_at?: string
          user_id: string
          year: number
        }
        Update: {
          budget_amount?: number
          created_at?: string
          id?: string
          month?: number
          tenant_id?: string
          updated_at?: string
          user_id?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "expense_budgets_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_categories: {
        Row: {
          color: string | null
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          order_index: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          order_index?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          order_index?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_categories_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          category_id: string
          created_at: string
          created_from_recurring: string | null
          description: string | null
          expense_date: string
          id: string
          notes: string | null
          receipt_file_path: string | null
          recurring_type: string | null
          tenant_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category_id: string
          created_at?: string
          created_from_recurring?: string | null
          description?: string | null
          expense_date: string
          id?: string
          notes?: string | null
          receipt_file_path?: string | null
          recurring_type?: string | null
          tenant_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          category_id?: string
          created_at?: string
          created_from_recurring?: string | null
          description?: string | null
          expense_date?: string
          id?: string
          notes?: string | null
          receipt_file_path?: string | null
          recurring_type?: string | null
          tenant_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_created_from_recurring_fkey"
            columns: ["created_from_recurring"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      external_calendars: {
        Row: {
          calendar_type: string
          color: string | null
          created_at: string
          ics_url: string
          id: string
          is_active: boolean
          last_etag: string | null
          last_modified_http: string | null
          last_successful_sync: string | null
          last_sync: string | null
          last_sync_error: string | null
          max_events: number | null
          name: string
          sync_enabled: boolean
          sync_end_date: string | null
          sync_errors_count: number | null
          sync_interval: number
          sync_start_date: string | null
          tenant_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          calendar_type?: string
          color?: string | null
          created_at?: string
          ics_url: string
          id?: string
          is_active?: boolean
          last_etag?: string | null
          last_modified_http?: string | null
          last_successful_sync?: string | null
          last_sync?: string | null
          last_sync_error?: string | null
          max_events?: number | null
          name: string
          sync_enabled?: boolean
          sync_end_date?: string | null
          sync_errors_count?: number | null
          sync_interval?: number
          sync_start_date?: string | null
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          calendar_type?: string
          color?: string | null
          created_at?: string
          ics_url?: string
          id?: string
          is_active?: boolean
          last_etag?: string | null
          last_modified_http?: string | null
          last_successful_sync?: string | null
          last_sync?: string | null
          last_sync_error?: string | null
          max_events?: number | null
          name?: string
          sync_enabled?: boolean
          sync_end_date?: string | null
          sync_errors_count?: number | null
          sync_interval?: number
          sync_start_date?: string | null
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      external_events: {
        Row: {
          all_day: boolean
          created_at: string
          description: string | null
          end_time: string
          external_calendar_id: string
          external_uid: string
          id: string
          last_modified: string | null
          location: string | null
          raw_ics_data: Json | null
          recurrence_rule: string | null
          start_time: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          all_day?: boolean
          created_at?: string
          description?: string | null
          end_time: string
          external_calendar_id: string
          external_uid: string
          id?: string
          last_modified?: string | null
          location?: string | null
          raw_ics_data?: Json | null
          recurrence_rule?: string | null
          start_time: string
          title: string
          updated_at?: string
        }
        Update: {
          all_day?: boolean
          created_at?: string
          description?: string | null
          end_time?: string
          external_calendar_id?: string
          external_uid?: string
          id?: string
          last_modified?: string | null
          location?: string | null
          raw_ics_data?: Json | null
          recurrence_rule?: string | null
          start_time?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "external_events_external_calendar_id_fkey"
            columns: ["external_calendar_id"]
            isOneToOne: false
            referencedRelation: "external_calendars"
            referencedColumns: ["id"]
          },
        ]
      }
      facts: {
        Row: {
          contact_id: string | null
          created_at: string
          created_by: string
          dossier_id: string | null
          id: string
          is_archived: boolean
          last_used_at: string | null
          source: string | null
          tags: string[]
          tenant_id: string
          text: string
          updated_at: string
          usage_count: number
          valid_until: string | null
          contacts_secured: {
            address: string | null
            archive_reason: string | null
            archived_at: string | null
            archived_by: string | null
            avatar_url: string | null
            birthday: string | null
            business_city: string | null
            business_country: string | null
            business_house_number: string | null
            business_phone: string | null
            business_postal_code: string | null
            business_street: string | null
            category: string | null
            consent_given_at: string | null
            contact_type: string | null
            coordinates: Json | null
            created_at: string
            email: string | null
            facebook: string | null
            first_name: string | null
            gender: string | null
            geocoded_at: string | null
            id: string
            industry: string | null
            instagram: string | null
            is_favorite: boolean | null
            last_contact: string | null
            last_name: string | null
            legal_basis: string | null
            linkedin: string | null
            main_contact_person: string | null
            mobile_phone: string | null
            name: string
            notes: string | null
            organization: string | null
            organization_id: string | null
            phone: string | null
            position: string | null
            priority: string | null
            processing_purpose: string | null
            retention_review_date: string | null
            retention_status: string
            source_origin: string | null
            tags: string[] | null
            tenant_id: string
            title: string | null
            updated_at: string
            user_id: string
            website: string | null
          } | null
        }
        ComputedFields: "contacts_secured"
        Insert: {
          contact_id?: string | null
          created_at?: string
          created_by: string
          dossier_id?: string | null
          id?: string
          is_archived?: boolean
          last_used_at?: string | null
          source?: string | null
          tags?: string[]
          tenant_id: string
          text: string
          updated_at?: string
          usage_count?: number
          valid_until?: string | null
        }
        Update: {
          contact_id?: string | null
          created_at?: string
          created_by?: string
          dossier_id?: string | null
          id?: string
          is_archived?: boolean
          last_used_at?: string | null
          source?: string | null
          tags?: string[]
          tenant_id?: string
          text?: string
          updated_at?: string
          usage_count?: number
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "facts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "facts_dossier_id_fkey"
            columns: ["dossier_id"]
            isOneToOne: false
            referencedRelation: "dossiers"
            referencedColumns: ["id"]
          },
        ]
      }
      field_permissions: {
        Row: {
          can_read: boolean
          can_write: boolean
          column_name: string
          created_at: string
          id: string
          read_mode: string
          role: Database["public"]["Enums"]["app_role"]
          table_name: string
          tenant_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          can_read?: boolean
          can_write?: boolean
          column_name: string
          created_at?: string
          id?: string
          read_mode?: string
          role: Database["public"]["Enums"]["app_role"]
          table_name: string
          tenant_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          can_read?: boolean
          can_write?: boolean
          column_name?: string
          created_at?: string
          id?: string
          read_mode?: string
          role?: Database["public"]["Enums"]["app_role"]
          table_name?: string
          tenant_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "field_permissions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_arbeitskreis_audit: {
        Row: {
          action: string
          actor_id: string
          arbeitskreis_id: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          arbeitskreis_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          tenant_id: string
        }
        Update: {
          action?: string
          actor_id?: string
          arbeitskreis_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_arbeitskreis_audit_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_arbeitskreis_fristen: {
        Row: {
          arbeitskreis_id: string
          bezeichnung: string
          created_at: string
          created_by: string
          erledigt_am: string | null
          faellig_am: string
          frist_art: string
          id: string
          notiz: string | null
          tenant_id: string
          thema_id: string | null
          updated_at: string
          verantwortlich_user_id: string | null
          verknuepfung_id: string | null
        }
        ComputedFields: never
        Insert: {
          arbeitskreis_id: string
          bezeichnung: string
          created_at?: string
          created_by: string
          erledigt_am?: string | null
          faellig_am: string
          frist_art: string
          id?: string
          notiz?: string | null
          tenant_id: string
          thema_id?: string | null
          updated_at?: string
          verantwortlich_user_id?: string | null
          verknuepfung_id?: string | null
        }
        Update: {
          arbeitskreis_id?: string
          bezeichnung?: string
          created_at?: string
          created_by?: string
          erledigt_am?: string | null
          faellig_am?: string
          frist_art?: string
          id?: string
          notiz?: string | null
          tenant_id?: string
          thema_id?: string | null
          updated_at?: string
          verantwortlich_user_id?: string | null
          verknuepfung_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_arbeitskreis_frist_circle_fkey"
            columns: ["tenant_id", "arbeitskreis_id"]
            isOneToOne: false
            referencedRelation: "fraktion_arbeitskreise"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fraktion_arbeitskreis_frist_link_fkey"
            columns: ["tenant_id", "arbeitskreis_id", "verknuepfung_id"]
            isOneToOne: false
            referencedRelation: "fraktion_arbeitskreis_verknuepfungen"
            referencedColumns: ["tenant_id", "arbeitskreis_id", "id"]
          },
          {
            foreignKeyName: "fraktion_arbeitskreis_frist_thema_fkey"
            columns: ["tenant_id", "arbeitskreis_id", "thema_id"]
            isOneToOne: false
            referencedRelation: "fraktion_arbeitskreis_themen"
            referencedColumns: ["tenant_id", "arbeitskreis_id", "id"]
          },
          {
            foreignKeyName: "fraktion_arbeitskreis_fristen_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_arbeitskreis_mitglieder: {
        Row: {
          arbeitskreis_id: string
          created_at: string
          created_by: string
          id: string
          rolle: string
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          arbeitskreis_id: string
          created_at?: string
          created_by: string
          id?: string
          rolle: string
          tenant_id: string
          user_id: string
        }
        Update: {
          arbeitskreis_id?: string
          created_at?: string
          created_by?: string
          id?: string
          rolle?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_arbeitskreis_mitglied_circle_fkey"
            columns: ["tenant_id", "arbeitskreis_id"]
            isOneToOne: false
            referencedRelation: "fraktion_arbeitskreise"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fraktion_arbeitskreis_mitglieder_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_arbeitskreis_sprecher: {
        Row: {
          arbeitskreis_id: string
          created_at: string
          created_by: string
          id: string
          tenant_id: string
          thema_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          arbeitskreis_id: string
          created_at?: string
          created_by: string
          id?: string
          tenant_id: string
          thema_id: string
          user_id: string
        }
        Update: {
          arbeitskreis_id?: string
          created_at?: string
          created_by?: string
          id?: string
          tenant_id?: string
          thema_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_arbeitskreis_sprecher_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_arbeitskreis_sprecher_topic_fkey"
            columns: ["tenant_id", "arbeitskreis_id", "thema_id"]
            isOneToOne: false
            referencedRelation: "fraktion_arbeitskreis_themen"
            referencedColumns: ["tenant_id", "arbeitskreis_id", "id"]
          },
        ]
      }
      fraktion_arbeitskreis_themen: {
        Row: {
          arbeitskreis_id: string
          beschreibung: string | null
          bezeichnung: string
          created_at: string
          created_by: string
          id: string
          sort_order: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          arbeitskreis_id: string
          beschreibung?: string | null
          bezeichnung: string
          created_at?: string
          created_by: string
          id?: string
          sort_order?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          arbeitskreis_id?: string
          beschreibung?: string | null
          bezeichnung?: string
          created_at?: string
          created_by?: string
          id?: string
          sort_order?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_arbeitskreis_thema_circle_fkey"
            columns: ["tenant_id", "arbeitskreis_id"]
            isOneToOne: false
            referencedRelation: "fraktion_arbeitskreise"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fraktion_arbeitskreis_themen_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_arbeitskreis_verknuepfungen: {
        Row: {
          arbeitskreis_id: string
          bezeichnung: string
          created_at: string
          created_by: string
          id: string
          notiz: string | null
          tenant_id: string
          updated_at: string
          ziel_art: string
          ziel_id: string | null
          ziel_key: string | null
        }
        ComputedFields: never
        Insert: {
          arbeitskreis_id: string
          bezeichnung: string
          created_at?: string
          created_by: string
          id?: string
          notiz?: string | null
          tenant_id: string
          updated_at?: string
          ziel_art: string
          ziel_id?: string | null
          ziel_key?: string | null
        }
        Update: {
          arbeitskreis_id?: string
          bezeichnung?: string
          created_at?: string
          created_by?: string
          id?: string
          notiz?: string | null
          tenant_id?: string
          updated_at?: string
          ziel_art?: string
          ziel_id?: string | null
          ziel_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_arbeitskreis_verknuepfung_circle_fkey"
            columns: ["tenant_id", "arbeitskreis_id"]
            isOneToOne: false
            referencedRelation: "fraktion_arbeitskreise"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fraktion_arbeitskreis_verknuepfungen_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_arbeitskreis_wiedervorlagen: {
        Row: {
          arbeitskreis_id: string
          created_at: string
          erledigt_am: string | null
          faellig_am: string
          id: string
          notiz: string | null
          tenant_id: string
          thema_id: string | null
          updated_at: string
          user_id: string
          verknuepfung_id: string | null
        }
        ComputedFields: never
        Insert: {
          arbeitskreis_id: string
          created_at?: string
          erledigt_am?: string | null
          faellig_am: string
          id?: string
          notiz?: string | null
          tenant_id: string
          thema_id?: string | null
          updated_at?: string
          user_id: string
          verknuepfung_id?: string | null
        }
        Update: {
          arbeitskreis_id?: string
          created_at?: string
          erledigt_am?: string | null
          faellig_am?: string
          id?: string
          notiz?: string | null
          tenant_id?: string
          thema_id?: string | null
          updated_at?: string
          user_id?: string
          verknuepfung_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_arbeitskreis_wiedervorlage_circle_fkey"
            columns: ["tenant_id", "arbeitskreis_id"]
            isOneToOne: false
            referencedRelation: "fraktion_arbeitskreise"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fraktion_arbeitskreis_wiedervorlage_link_fkey"
            columns: ["tenant_id", "arbeitskreis_id", "verknuepfung_id"]
            isOneToOne: false
            referencedRelation: "fraktion_arbeitskreis_verknuepfungen"
            referencedColumns: ["tenant_id", "arbeitskreis_id", "id"]
          },
          {
            foreignKeyName: "fraktion_arbeitskreis_wiedervorlage_thema_fkey"
            columns: ["tenant_id", "arbeitskreis_id", "thema_id"]
            isOneToOne: false
            referencedRelation: "fraktion_arbeitskreis_themen"
            referencedColumns: ["tenant_id", "arbeitskreis_id", "id"]
          },
          {
            foreignKeyName: "fraktion_arbeitskreis_wiedervorlagen_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_arbeitskreis_zustaendigkeiten: {
        Row: {
          arbeitskreis_id: string
          created_at: string
          created_by: string
          id: string
          rolle: string
          tenant_id: string
          thema_id: string | null
          user_id: string
          verknuepfung_id: string | null
        }
        ComputedFields: never
        Insert: {
          arbeitskreis_id: string
          created_at?: string
          created_by: string
          id?: string
          rolle: string
          tenant_id: string
          thema_id?: string | null
          user_id: string
          verknuepfung_id?: string | null
        }
        Update: {
          arbeitskreis_id?: string
          created_at?: string
          created_by?: string
          id?: string
          rolle?: string
          tenant_id?: string
          thema_id?: string | null
          user_id?: string
          verknuepfung_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_arbeitskreis_zustaendigkeit_circle_fkey"
            columns: ["tenant_id", "arbeitskreis_id"]
            isOneToOne: false
            referencedRelation: "fraktion_arbeitskreise"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fraktion_arbeitskreis_zustaendigkeit_link_fkey"
            columns: ["tenant_id", "arbeitskreis_id", "verknuepfung_id"]
            isOneToOne: false
            referencedRelation: "fraktion_arbeitskreis_verknuepfungen"
            referencedColumns: ["tenant_id", "arbeitskreis_id", "id"]
          },
          {
            foreignKeyName: "fraktion_arbeitskreis_zustaendigkeit_thema_fkey"
            columns: ["tenant_id", "arbeitskreis_id", "thema_id"]
            isOneToOne: false
            referencedRelation: "fraktion_arbeitskreis_themen"
            referencedColumns: ["tenant_id", "arbeitskreis_id", "id"]
          },
          {
            foreignKeyName: "fraktion_arbeitskreis_zustaendigkeiten_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_arbeitskreise: {
        Row: {
          beschreibung: string | null
          created_at: string
          created_by: string
          id: string
          is_active: boolean
          name: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          beschreibung?: string | null
          created_at?: string
          created_by: string
          id?: string
          is_active?: boolean
          name: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          beschreibung?: string | null
          created_at?: string
          created_by?: string
          id?: string
          is_active?: boolean
          name?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_arbeitskreise_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_berater_audit: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          details: NonNullable<Json>
          id: string
          tenant_id: string
          vorgang_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          tenant_id: string
          vorgang_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          tenant_id?: string
          vorgang_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_berater_audit_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_berater_entwuerfe: {
        Row: {
          content_hash: string
          created_at: string
          created_by: string
          id: string
          status: string
          tenant_id: string
          text: string
          version: number
          vorgang_id: string
        }
        ComputedFields: never
        Insert: {
          content_hash: string
          created_at?: string
          created_by: string
          id?: string
          status?: string
          tenant_id: string
          text: string
          version: number
          vorgang_id: string
        }
        Update: {
          content_hash?: string
          created_at?: string
          created_by?: string
          id?: string
          status?: string
          tenant_id?: string
          text?: string
          version?: number
          vorgang_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_berater_entwuerfe_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_berater_entwurf_vorgang_fkey"
            columns: ["tenant_id", "vorgang_id"]
            isOneToOne: false
            referencedRelation: "fraktion_berater_vorgaenge"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      fraktion_berater_runden: {
        Row: {
          created_at: string
          created_by: string
          decided_at: string | null
          decision_id: string
          decision_result: Json | null
          ebene: string | null
          entscheidung: string
          entwurf_hash: string
          entwurf_id: string
          entwurf_version: number
          id: string
          runde: number
          tenant_id: string
          updated_at: string
          verfahrensart: string
          vorgang_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          decided_at?: string | null
          decision_id: string
          decision_result?: Json | null
          ebene?: never
          entscheidung?: string
          entwurf_hash: string
          entwurf_id: string
          entwurf_version: number
          id?: string
          runde: number
          tenant_id: string
          updated_at?: string
          verfahrensart: string
          vorgang_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          decided_at?: string | null
          decision_id?: string
          decision_result?: Json | null
          ebene?: never
          entscheidung?: string
          entwurf_hash?: string
          entwurf_id?: string
          entwurf_version?: number
          id?: string
          runde?: number
          tenant_id?: string
          updated_at?: string
          verfahrensart?: string
          vorgang_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_berater_runde_entwurf_fkey"
            columns: ["tenant_id", "entwurf_id"]
            isOneToOne: false
            referencedRelation: "fraktion_berater_entwuerfe"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fraktion_berater_runde_vorgang_fkey"
            columns: ["tenant_id", "vorgang_id"]
            isOneToOne: false
            referencedRelation: "fraktion_berater_vorgaenge"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fraktion_berater_runden_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_berater_runden_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_berater_veroeffentlichungen: {
        Row: {
          content_hash: string
          created_at: string
          created_by: string
          decision_id: string
          id: string
          package_id: string
          recipient_tenant_id: string
          runde_id: string
          tenant_id: string
          vorgang_id: string
        }
        ComputedFields: never
        Insert: {
          content_hash: string
          created_at?: string
          created_by: string
          decision_id: string
          id?: string
          package_id: string
          recipient_tenant_id: string
          runde_id: string
          tenant_id: string
          vorgang_id: string
        }
        Update: {
          content_hash?: string
          created_at?: string
          created_by?: string
          decision_id?: string
          id?: string
          package_id?: string
          recipient_tenant_id?: string
          runde_id?: string
          tenant_id?: string
          vorgang_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_berater_veroeffentlichung_vorgang_fkey"
            columns: ["tenant_id", "vorgang_id"]
            isOneToOne: false
            referencedRelation: "fraktion_berater_vorgaenge"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fraktion_berater_veroeffentlichungen_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_berater_veroeffentlichungen_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: true
            referencedRelation: "fraktion_exchange_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_berater_veroeffentlichungen_recipient_tenant_id_fkey"
            columns: ["recipient_tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_berater_veroeffentlichungen_runde_id_fkey"
            columns: ["runde_id"]
            isOneToOne: false
            referencedRelation: "fraktion_berater_runden"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_berater_veroeffentlichungen_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_berater_vorgaenge: {
        Row: {
          created_at: string
          created_by: string
          decision_id: string | null
          dossier_id: string
          id: string
          package_id: string | null
          parlis_referenz: string | null
          rechtsakt_id: string | null
          tenant_id: string
          titel: string
          updated_at: string
          verfahrensart: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          decision_id?: string | null
          dossier_id: string
          id?: string
          package_id?: string | null
          parlis_referenz?: string | null
          rechtsakt_id?: string | null
          tenant_id: string
          titel: string
          updated_at?: string
          verfahrensart?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          decision_id?: string | null
          dossier_id?: string
          id?: string
          package_id?: string | null
          parlis_referenz?: string | null
          rechtsakt_id?: string | null
          tenant_id?: string
          titel?: string
          updated_at?: string
          verfahrensart?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_berater_vorgaenge_dossier_id_fkey"
            columns: ["dossier_id"]
            isOneToOne: false
            referencedRelation: "dossiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_berater_vorgaenge_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "fraktion_exchange_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_berater_vorgaenge_rechtsakt_id_fkey"
            columns: ["rechtsakt_id"]
            isOneToOne: false
            referencedRelation: "legal_acts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_berater_vorgaenge_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_buero_links: {
        Row: {
          buero_tenant_id: string
          created_at: string
          fraktion_tenant_id: string
          id: string
          valid_from: string
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          buero_tenant_id: string
          created_at?: string
          fraktion_tenant_id: string
          id?: string
          valid_from?: string
          valid_until?: string | null
        }
        Update: {
          buero_tenant_id?: string
          created_at?: string
          fraktion_tenant_id?: string
          id?: string
          valid_from?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_buero_links_buero_tenant_id_fkey"
            columns: ["buero_tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_buero_links_fraktion_tenant_id_fkey"
            columns: ["fraktion_tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_decision_task_adoptions: {
        Row: {
          adopted_at: string
          adopted_by: string
          decision_id: string
          decision_tenant_id: string
          id: string
          idempotency_key: string
          package_id: string
          task_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          adopted_at?: string
          adopted_by: string
          decision_id: string
          decision_tenant_id: string
          id?: string
          idempotency_key: string
          package_id: string
          task_id: string
          tenant_id: string
        }
        Update: {
          adopted_at?: string
          adopted_by?: string
          decision_id?: string
          decision_tenant_id?: string
          id?: string
          idempotency_key?: string
          package_id?: string
          task_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_decision_task_adoptions_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_decision_task_adoptions_decision_tenant_id_fkey"
            columns: ["decision_tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_decision_task_adoptions_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "fraktion_exchange_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_decision_task_adoptions_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: true
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_decision_task_adoptions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_decision_umsetzung: {
        Row: {
          bezeichnung: string
          created_at: string
          created_by: string
          decision_id: string
          erledigt_am: string | null
          faellig_am: string | null
          id: string
          notiz: string | null
          status: string
          tenant_id: string
          updated_at: string
          verantwortlich_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          bezeichnung: string
          created_at?: string
          created_by: string
          decision_id: string
          erledigt_am?: string | null
          faellig_am?: string | null
          id?: string
          notiz?: string | null
          status?: string
          tenant_id: string
          updated_at?: string
          verantwortlich_user_id?: string | null
        }
        Update: {
          bezeichnung?: string
          created_at?: string
          created_by?: string
          decision_id?: string
          erledigt_am?: string | null
          faellig_am?: string | null
          id?: string
          notiz?: string | null
          status?: string
          tenant_id?: string
          updated_at?: string
          verantwortlich_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_decision_umsetzung_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_decision_umsetzung_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_exchange_audit: {
        Row: {
          action: string
          actor_id: string
          id: string
          occurred_at: string
          outcome: string
          package_id: string | null
          reason: string
          recipient_tenant_id: string
          source_tenant_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          id?: string
          occurred_at?: string
          outcome: string
          package_id?: string | null
          reason: string
          recipient_tenant_id: string
          source_tenant_id: string
        }
        Update: {
          action?: string
          actor_id?: string
          id?: string
          occurred_at?: string
          outcome?: string
          package_id?: string | null
          reason?: string
          recipient_tenant_id?: string
          source_tenant_id?: string
        }
        Relationships: []
      }
      fraktion_exchange_deliveries: {
        Row: {
          created_at: string
          notification_id: string | null
          package_id: string
          recipient_user_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          notification_id?: string | null
          package_id: string
          recipient_user_id: string
          status: string
        }
        Update: {
          created_at?: string
          notification_id?: string | null
          package_id?: string
          recipient_user_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_exchange_deliveries_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_exchange_deliveries_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "fraktion_exchange_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_exchange_packages: {
        Row: {
          body: string
          content_hash: string
          created_at: string
          decision_date: string | null
          decision_outcome: string | null
          id: string
          idempotency_key: string
          metadata: NonNullable<Json>
          package_type: string
          published_at: string
          published_by: string
          recipient_tenant_id: string
          reply_to_package_id: string | null
          response_deadline: string | null
          revocation_reason: string | null
          revoked_at: string | null
          revoked_by: string | null
          root_package_id: string
          source_tenant_id: string
          status: string
          supersedes_id: string | null
          title: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          body: string
          content_hash: string
          created_at?: string
          decision_date?: string | null
          decision_outcome?: string | null
          id: string
          idempotency_key: string
          metadata?: NonNullable<Json>
          package_type: string
          published_at?: string
          published_by: string
          recipient_tenant_id: string
          reply_to_package_id?: string | null
          response_deadline?: string | null
          revocation_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          root_package_id: string
          source_tenant_id: string
          status?: string
          supersedes_id?: string | null
          title: string
          updated_at?: string
          version: number
        }
        Update: {
          body?: string
          content_hash?: string
          created_at?: string
          decision_date?: string | null
          decision_outcome?: string | null
          id?: string
          idempotency_key?: string
          metadata?: NonNullable<Json>
          package_type?: string
          published_at?: string
          published_by?: string
          recipient_tenant_id?: string
          reply_to_package_id?: string | null
          response_deadline?: string | null
          revocation_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          root_package_id?: string
          source_tenant_id?: string
          status?: string
          supersedes_id?: string | null
          title?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_exchange_packages_recipient_tenant_id_fkey"
            columns: ["recipient_tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_exchange_packages_reply_to_package_id_fkey"
            columns: ["reply_to_package_id"]
            isOneToOne: false
            referencedRelation: "fraktion_exchange_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_exchange_packages_root_package_id_fkey"
            columns: ["root_package_id"]
            isOneToOne: false
            referencedRelation: "fraktion_exchange_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_exchange_packages_source_tenant_id_fkey"
            columns: ["source_tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_exchange_packages_supersedes_id_fkey"
            columns: ["supersedes_id"]
            isOneToOne: true
            referencedRelation: "fraktion_exchange_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_fachvermerk_freigaben: {
        Row: {
          empfaenger_tenant_id: string
          freigegeben_am: string
          freigegeben_von: string
          id: string
          notiz: string | null
          tenant_id: string
          vermerk_id: string
          version_id: string
          widerrufen_am: string | null
          widerrufen_von: string | null
          widerrufsgrund: string | null
        }
        ComputedFields: never
        Insert: {
          empfaenger_tenant_id: string
          freigegeben_am?: string
          freigegeben_von: string
          id?: string
          notiz?: string | null
          tenant_id: string
          vermerk_id: string
          version_id: string
          widerrufen_am?: string | null
          widerrufen_von?: string | null
          widerrufsgrund?: string | null
        }
        Update: {
          empfaenger_tenant_id?: string
          freigegeben_am?: string
          freigegeben_von?: string
          id?: string
          notiz?: string | null
          tenant_id?: string
          vermerk_id?: string
          version_id?: string
          widerrufen_am?: string | null
          widerrufen_von?: string | null
          widerrufsgrund?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_fachvermerk_freigabe_version_fkey"
            columns: ["tenant_id", "version_id"]
            isOneToOne: false
            referencedRelation: "fraktion_fachvermerk_versionen"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fraktion_fachvermerk_freigaben_empfaenger_tenant_id_fkey"
            columns: ["empfaenger_tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_fachvermerk_freigaben_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_fachvermerk_pruefungen: {
        Row: {
          created_at: string
          ergebnis: string
          geprueft_von: string
          hinweis: string | null
          id: string
          tenant_id: string
          vermerk_id: string
          version_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ergebnis: string
          geprueft_von: string
          hinweis?: string | null
          id?: string
          tenant_id: string
          vermerk_id: string
          version_id: string
        }
        Update: {
          created_at?: string
          ergebnis?: string
          geprueft_von?: string
          hinweis?: string | null
          id?: string
          tenant_id?: string
          vermerk_id?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_fachvermerk_pruefung_version_fkey"
            columns: ["tenant_id", "version_id"]
            isOneToOne: false
            referencedRelation: "fraktion_fachvermerk_versionen"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fraktion_fachvermerk_pruefungen_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_fachvermerk_quellen: {
        Row: {
          art: string
          created_at: string
          created_by: string
          extern_url: string | null
          id: string
          label: string
          locator: string | null
          ref_id: string | null
          tenant_id: string
          vermerk_id: string
          version_id: string
        }
        ComputedFields: never
        Insert: {
          art: string
          created_at?: string
          created_by: string
          extern_url?: string | null
          id?: string
          label: string
          locator?: string | null
          ref_id?: string | null
          tenant_id: string
          vermerk_id: string
          version_id: string
        }
        Update: {
          art?: string
          created_at?: string
          created_by?: string
          extern_url?: string | null
          id?: string
          label?: string
          locator?: string | null
          ref_id?: string | null
          tenant_id?: string
          vermerk_id?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_fachvermerk_quelle_version_fkey"
            columns: ["tenant_id", "version_id"]
            isOneToOne: false
            referencedRelation: "fraktion_fachvermerk_versionen"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fraktion_fachvermerk_quellen_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_fachvermerk_uebernahmen: {
        Row: {
          buero_tenant_id: string
          fraktion_tenant_id: string
          freigabe_id: string
          herkunft: NonNullable<Json>
          id: string
          uebernommen_am: string
          uebernommen_von: string
          vermerk_id: string
          version_id: string
          ziel_art: string
          ziel_id: string
        }
        ComputedFields: never
        Insert: {
          buero_tenant_id: string
          fraktion_tenant_id: string
          freigabe_id: string
          herkunft: NonNullable<Json>
          id?: string
          uebernommen_am?: string
          uebernommen_von: string
          vermerk_id: string
          version_id: string
          ziel_art: string
          ziel_id: string
        }
        Update: {
          buero_tenant_id?: string
          fraktion_tenant_id?: string
          freigabe_id?: string
          herkunft?: NonNullable<Json>
          id?: string
          uebernommen_am?: string
          uebernommen_von?: string
          vermerk_id?: string
          version_id?: string
          ziel_art?: string
          ziel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_fachvermerk_uebernahmen_buero_tenant_id_fkey"
            columns: ["buero_tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_fachvermerk_uebernahmen_fraktion_tenant_id_fkey"
            columns: ["fraktion_tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_fachvermerk_uebernahmen_freigabe_id_fkey"
            columns: ["freigabe_id"]
            isOneToOne: false
            referencedRelation: "fraktion_fachvermerk_freigaben"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_fachvermerk_versionen: {
        Row: {
          aenderung: string | null
          body: string
          created_at: string
          created_by: string
          id: string
          tenant_id: string
          titel: string
          vermerk_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          aenderung?: string | null
          body: string
          created_at?: string
          created_by: string
          id?: string
          tenant_id: string
          titel: string
          vermerk_id: string
          version: number
        }
        Update: {
          aenderung?: string | null
          body?: string
          created_at?: string
          created_by?: string
          id?: string
          tenant_id?: string
          titel?: string
          vermerk_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_fachvermerk_version_vermerk_fkey"
            columns: ["tenant_id", "vermerk_id"]
            isOneToOne: false
            referencedRelation: "fraktion_fachvermerke"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "fraktion_fachvermerk_versionen_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_fachvermerke: {
        Row: {
          act_id: string | null
          aktuelle_version: number
          art: string
          created_at: string
          created_by: string
          dossier_id: string | null
          id: string
          provision_id: string | null
          status: string
          tenant_id: string
          titel: string
          updated_at: string
          zusammenfassung: string | null
        }
        ComputedFields: never
        Insert: {
          act_id?: string | null
          aktuelle_version?: number
          art: string
          created_at?: string
          created_by: string
          dossier_id?: string | null
          id?: string
          provision_id?: string | null
          status?: string
          tenant_id: string
          titel: string
          updated_at?: string
          zusammenfassung?: string | null
        }
        Update: {
          act_id?: string | null
          aktuelle_version?: number
          art?: string
          created_at?: string
          created_by?: string
          dossier_id?: string | null
          id?: string
          provision_id?: string | null
          status?: string
          tenant_id?: string
          titel?: string
          updated_at?: string
          zusammenfassung?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fraktion_fachvermerk_provision_fkey"
            columns: ["act_id", "provision_id"]
            isOneToOne: false
            referencedRelation: "legal_provisions"
            referencedColumns: ["act_id", "id"]
          },
          {
            foreignKeyName: "fraktion_fachvermerke_act_id_fkey"
            columns: ["act_id"]
            isOneToOne: false
            referencedRelation: "legal_acts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_fachvermerke_dossier_id_fkey"
            columns: ["dossier_id"]
            isOneToOne: false
            referencedRelation: "dossiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_fachvermerke_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      funding_participants: {
        Row: {
          allocated_amount: number | null
          contact_id: string
          created_at: string
          funding_id: string
          id: string
          notes: string | null
          role: string | null
          contacts_secured: {
            address: string | null
            archive_reason: string | null
            archived_at: string | null
            archived_by: string | null
            avatar_url: string | null
            birthday: string | null
            business_city: string | null
            business_country: string | null
            business_house_number: string | null
            business_phone: string | null
            business_postal_code: string | null
            business_street: string | null
            category: string | null
            consent_given_at: string | null
            contact_type: string | null
            coordinates: Json | null
            created_at: string
            email: string | null
            facebook: string | null
            first_name: string | null
            gender: string | null
            geocoded_at: string | null
            id: string
            industry: string | null
            instagram: string | null
            is_favorite: boolean | null
            last_contact: string | null
            last_name: string | null
            legal_basis: string | null
            linkedin: string | null
            main_contact_person: string | null
            mobile_phone: string | null
            name: string
            notes: string | null
            organization: string | null
            organization_id: string | null
            phone: string | null
            position: string | null
            priority: string | null
            processing_purpose: string | null
            retention_review_date: string | null
            retention_status: string
            source_origin: string | null
            tags: string[] | null
            tenant_id: string
            title: string | null
            updated_at: string
            user_id: string
            website: string | null
          } | null
        }
        ComputedFields: "contacts_secured"
        Insert: {
          allocated_amount?: number | null
          contact_id: string
          created_at?: string
          funding_id: string
          id?: string
          notes?: string | null
          role?: string | null
        }
        Update: {
          allocated_amount?: number | null
          contact_id?: string
          created_at?: string
          funding_id?: string
          id?: string
          notes?: string | null
          role?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "funding_participants_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "funding_participants_funding_id_fkey"
            columns: ["funding_id"]
            isOneToOne: false
            referencedRelation: "fundings"
            referencedColumns: ["id"]
          },
        ]
      }
      fundings: {
        Row: {
          category: string | null
          created_at: string
          created_by: string
          description: string | null
          end_date: string | null
          funding_source: string | null
          id: string
          start_date: string | null
          status: string | null
          tenant_id: string
          title: string
          total_amount: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          created_by: string
          description?: string | null
          end_date?: string | null
          funding_source?: string | null
          id?: string
          start_date?: string | null
          status?: string | null
          tenant_id: string
          title: string
          total_amount?: number | null
          updated_at?: string
        }
        Update: {
          category?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          end_date?: string | null
          funding_source?: string | null
          id?: string
          start_date?: string | null
          status?: string | null
          tenant_id?: string
          title?: string
          total_amount?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fundings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      gdpr_requests: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          error_message: string | null
          id: string
          processed_at: string | null
          reason: string | null
          request_type: string
          requested_by: string
          result_storage_path: string | null
          result_summary: Json | null
          status: string
          subject_contact_id: string | null
          subject_email: string | null
          subject_name: string | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          processed_at?: string | null
          reason?: string | null
          request_type: string
          requested_by: string
          result_storage_path?: string | null
          result_summary?: Json | null
          status?: string
          subject_contact_id?: string | null
          subject_email?: string | null
          subject_name?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          processed_at?: string | null
          reason?: string | null
          request_type?: string
          requested_by?: string
          result_storage_path?: string | null
          result_summary?: Json | null
          status?: string
          subject_contact_id?: string | null
          subject_email?: string | null
          subject_name?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      habit_completions: {
        Row: {
          completion_date: string
          count: number | null
          created_at: string
          habit_id: string
          id: string
          notes: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completion_date: string
          count?: number | null
          created_at?: string
          habit_id: string
          id?: string
          notes?: string | null
          user_id: string
        }
        Update: {
          completion_date?: string
          count?: number | null
          created_at?: string
          habit_id?: string
          id?: string
          notes?: string | null
          user_id?: string
        }
        Relationships: []
      }
      habits: {
        Row: {
          category: string | null
          color: string | null
          created_at: string
          description: string | null
          frequency: string | null
          id: string
          is_active: boolean | null
          name: string
          target_count: number | null
          tenant_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          color?: string | null
          created_at?: string
          description?: string | null
          frequency?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          target_count?: number | null
          tenant_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string | null
          color?: string | null
          created_at?: string
          description?: string | null
          frequency?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          target_count?: number | null
          tenant_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "habits_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      information_blocks: {
        Row: {
          block_data: NonNullable<Json>
          block_type: string
          created_at: string
          created_by: string
          id: string
          is_active: boolean | null
          is_default: boolean | null
          label: string
          name: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          block_data?: NonNullable<Json>
          block_type?: string
          created_at?: string
          created_by: string
          id?: string
          is_active?: boolean | null
          is_default?: boolean | null
          label: string
          name: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          block_data?: NonNullable<Json>
          block_type?: string
          created_at?: string
          created_by?: string
          id?: string
          is_active?: boolean | null
          is_default?: boolean | null
          label?: string
          name?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      karlsruhe_districts: {
        Row: {
          area_km2: number | null
          boundaries: NonNullable<Json>
          center_coordinates: Json | null
          color: string
          created_at: string | null
          id: string
          is_city_boundary: boolean | null
          name: string
          population: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          area_km2?: number | null
          boundaries: NonNullable<Json>
          center_coordinates?: Json | null
          color: string
          created_at?: string | null
          id?: string
          is_city_boundary?: boolean | null
          name: string
          population?: number | null
          updated_at?: string | null
        }
        Update: {
          area_km2?: number | null
          boundaries?: NonNullable<Json>
          center_coordinates?: Json | null
          color?: string
          created_at?: string | null
          id?: string
          is_city_boundary?: boolean | null
          name?: string
          population?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      knowledge_document_collaborators: {
        Row: {
          cursor_position: Json | null
          document_id: string
          id: string
          is_active: boolean
          joined_at: string
          last_seen_at: string
          selection_state: Json | null
          user_color: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cursor_position?: Json | null
          document_id: string
          id?: string
          is_active?: boolean
          joined_at?: string
          last_seen_at?: string
          selection_state?: Json | null
          user_color?: string | null
          user_id: string
        }
        Update: {
          cursor_position?: Json | null
          document_id?: string
          id?: string
          is_active?: boolean
          joined_at?: string
          last_seen_at?: string
          selection_state?: Json | null
          user_color?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_document_collaborators_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "knowledge_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_document_permissions: {
        Row: {
          created_at: string
          document_id: string
          granted_by: string
          id: string
          permission_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_id: string
          granted_by: string
          id?: string
          permission_type: string
          user_id: string
        }
        Update: {
          created_at?: string
          document_id?: string
          granted_by?: string
          id?: string
          permission_type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_document_permissions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "knowledge_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_document_snapshots: {
        Row: {
          created_at: string
          created_by: string
          document_id: string
          document_version: number
          id: string
          metadata: Json | null
          snapshot_type: string
          yjs_state: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          document_id: string
          document_version: number
          id?: string
          metadata?: Json | null
          snapshot_type?: string
          yjs_state: string
        }
        Update: {
          created_at?: string
          created_by?: string
          document_id?: string
          document_version?: number
          id?: string
          metadata?: Json | null
          snapshot_type?: string
          yjs_state?: string
        }
        Relationships: []
      }
      knowledge_document_topics: {
        Row: {
          created_at: string
          created_by: string | null
          document_id: string
          id: string
          tenant_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          document_id: string
          id?: string
          tenant_id: string
          topic_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          document_id?: string
          id?: string
          tenant_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_document_topics_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "knowledge_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_document_topics_tenant_topic_fkey"
            columns: ["tenant_id", "topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_document_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_document_versions: {
        Row: {
          change_summary: string | null
          content: string | null
          content_html: string | null
          created_at: string
          created_by: string
          document_id: string
          id: string
          tenant_id: string
          title: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          change_summary?: string | null
          content?: string | null
          content_html?: string | null
          created_at?: string
          created_by: string
          document_id: string
          id?: string
          tenant_id: string
          title: string
          version_number: number
        }
        Update: {
          change_summary?: string | null
          content?: string | null
          content_html?: string | null
          created_at?: string
          created_by?: string
          document_id?: string
          id?: string
          tenant_id?: string
          title?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_document_versions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "knowledge_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_document_versions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_documents: {
        Row: {
          category: string | null
          content: string | null
          content_html: string | null
          created_at: string
          created_by: string
          document_version: number | null
          editing_started_at: string | null
          id: string
          is_being_edited: boolean | null
          is_locked: boolean
          is_published: boolean | null
          last_editor_id: string | null
          tenant_id: string
          title: string
          updated_at: string
          yjs_state: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          content?: string | null
          content_html?: string | null
          created_at?: string
          created_by: string
          document_version?: number | null
          editing_started_at?: string | null
          id?: string
          is_being_edited?: boolean | null
          is_locked?: boolean
          is_published?: boolean | null
          last_editor_id?: string | null
          tenant_id: string
          title: string
          updated_at?: string
          yjs_state?: string | null
        }
        Update: {
          category?: string | null
          content?: string | null
          content_html?: string | null
          created_at?: string
          created_by?: string
          document_version?: number | null
          editing_started_at?: string | null
          id?: string
          is_being_edited?: boolean | null
          is_locked?: boolean
          is_published?: boolean | null
          last_editor_id?: string | null
          tenant_id?: string
          title?: string
          updated_at?: string
          yjs_state?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_documents_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_law_links: {
        Row: {
          created_at: string
          created_by: string
          id: string
          legal_act_id: string
          legal_as_of: string | null
          legal_provision_id: string | null
          legal_provision_version_id: string | null
          provision_reference: string | null
          question_id: string
          superseded_at: string | null
          superseded_by_link_id: string | null
          tenant_id: string
          transferred_from_link_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          legal_act_id: string
          legal_as_of?: string | null
          legal_provision_id?: string | null
          legal_provision_version_id?: string | null
          provision_reference?: string | null
          question_id: string
          superseded_at?: string | null
          superseded_by_link_id?: string | null
          tenant_id: string
          transferred_from_link_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          legal_act_id?: string
          legal_as_of?: string | null
          legal_provision_id?: string | null
          legal_provision_version_id?: string | null
          provision_reference?: string | null
          question_id?: string
          superseded_at?: string | null
          superseded_by_link_id?: string | null
          tenant_id?: string
          transferred_from_link_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_law_links_legal_act_fkey"
            columns: ["legal_act_id"]
            isOneToOne: false
            referencedRelation: "legal_acts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_law_links_legal_provision_fkey"
            columns: ["legal_provision_id"]
            isOneToOne: false
            referencedRelation: "legal_provisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_law_links_legal_provision_version_fkey"
            columns: ["legal_provision_version_id"]
            isOneToOne: false
            referencedRelation: "legal_provision_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_law_links_question_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_cards"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_law_links_question_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_summaries"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_law_links_question_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_questions"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_law_links_superseded_by_link_id_fkey"
            columns: ["superseded_by_link_id"]
            isOneToOne: false
            referencedRelation: "knowledge_law_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_law_links_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_law_links_transferred_from_link_id_fkey"
            columns: ["transferred_from_link_id"]
            isOneToOne: false
            referencedRelation: "knowledge_law_links"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_qa_notification_deliveries: {
        Row: {
          created_at: string
          event_key: string
          recipient: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_key: string
          recipient: string
        }
        Update: {
          created_at?: string
          event_key?: string
          recipient?: string
        }
        Relationships: []
      }
      knowledge_question_attachments: {
        Row: {
          created_at: string
          file_name: string
          file_size: number
          file_type: string
          id: string
          question_id: string
          state: string
          storage_path: string
          tenant_id: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          file_size: number
          file_type: string
          id?: string
          question_id: string
          state?: string
          storage_path: string
          tenant_id: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          file_name?: string
          file_size?: number
          file_type?: string
          id?: string
          question_id?: string
          state?: string
          storage_path?: string
          tenant_id?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_question_attachments_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_cards"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_attachments_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_summaries"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_attachments_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_questions"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      knowledge_question_comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
          question_id: string
          revision: number
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          created_at?: string
          id?: string
          question_id: string
          revision: number
          tenant_id: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          question_id?: string
          revision?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_question_comments_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_cards"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_comments_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_summaries"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_comments_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_questions"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      knowledge_question_events: {
        Row: {
          actor_id: string
          created_at: string
          event_type: string
          id: string
          question_id: string
          revision: number
          snapshot: NonNullable<Json>
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          event_type: string
          id?: string
          question_id: string
          revision: number
          snapshot: NonNullable<Json>
          tenant_id: string
        }
        Update: {
          actor_id?: string
          created_at?: string
          event_type?: string
          id?: string
          question_id?: string
          revision?: number
          snapshot?: NonNullable<Json>
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_question_events_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_cards"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_events_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_summaries"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_events_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_questions"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      knowledge_question_followers: {
        Row: {
          question_id: string
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          question_id: string
          tenant_id: string
          user_id: string
        }
        Update: {
          question_id?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_question_followers_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_cards"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_followers_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_summaries"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_followers_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_questions"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      knowledge_question_outdated_reports: {
        Row: {
          body: string | null
          created_at: string
          question_id: string
          reporter_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          question_id: string
          reporter_id: string
          tenant_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          question_id?: string
          reporter_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_question_outdated_reports_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_cards"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_outdated_reports_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_summaries"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_outdated_reports_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_questions"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      knowledge_question_sources: {
        Row: {
          as_of: string | null
          case_id: string | null
          client_revision: number
          created_at: string
          created_by: string
          document_id: string | null
          id: string
          kind: Database["public"]["Enums"]["knowledge_source_kind"]
          question_id: string
          tenant_id: string
          title: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          as_of?: string | null
          case_id?: string | null
          client_revision: number
          created_at?: string
          created_by: string
          document_id?: string | null
          id?: string
          kind: Database["public"]["Enums"]["knowledge_source_kind"]
          question_id: string
          tenant_id: string
          title: string
          url?: string | null
        }
        Update: {
          as_of?: string | null
          case_id?: string | null
          client_revision?: number
          created_at?: string
          created_by?: string
          document_id?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["knowledge_source_kind"]
          question_id?: string
          tenant_id?: string
          title?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_question_sources_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "case_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_question_sources_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_question_sources_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_cards"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_sources_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_summaries"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_sources_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_questions"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      knowledge_question_tags: {
        Row: {
          question_id: string
          tag_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          question_id: string
          tag_id: string
          tenant_id: string
        }
        Update: {
          question_id?: string
          tag_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_question_tags_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_cards"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_tags_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_summaries"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_tags_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_questions"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_tags_tenant_id_tag_id_fkey"
            columns: ["tenant_id", "tag_id"]
            isOneToOne: false
            referencedRelation: "knowledge_tags"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      knowledge_question_topics: {
        Row: {
          created_at: string
          question_id: string
          tenant_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          question_id: string
          tenant_id: string
          topic_id: string
        }
        Update: {
          created_at?: string
          question_id?: string
          tenant_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_question_topics_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_question_topics_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_cards"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_topics_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_summaries"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_topics_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_questions"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_topics_tenant_id_topic_id_fkey"
            columns: ["tenant_id", "topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      knowledge_questions: {
        Row: {
          answer_content: Json | null
          answer_revision: number
          answer_short: string | null
          answer_text: string
          answer_updated_at: string | null
          answered_at: string | null
          answered_by: string | null
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          created_at: string
          created_by: string
          description: string
          id: string
          merged_into: string | null
          metadata_event: string | null
          metadata_note: string | null
          metadata_revision: number
          review_due_at: string | null
          review_status: string
          revision: number
          search_vector: unknown
          tag_search_text: string
          tenant_id: string
          title: string
          title_search_vector: unknown
          updated_at: string
          updated_by: string
          verified_answer_revision: number | null
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          answer_content?: Json | null
          answer_revision?: number
          answer_short?: string | null
          answer_text?: string
          answer_updated_at?: string | null
          answered_at?: string | null
          answered_by?: string | null
          archive_reason?: string | null
          archived_at?: string | null
          archived_by?: string | null
          assigned_to?: string | null
          created_at?: string
          created_by: string
          description?: string
          id?: string
          merged_into?: string | null
          metadata_event?: string | null
          metadata_note?: string | null
          metadata_revision?: number
          review_due_at?: string | null
          review_status?: string
          revision?: number
          search_vector?: unknown
          tag_search_text?: string
          tenant_id: string
          title: string
          title_search_vector?: never
          updated_at?: string
          updated_by: string
          verified_answer_revision?: number | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          answer_content?: Json | null
          answer_revision?: number
          answer_short?: string | null
          answer_text?: string
          answer_updated_at?: string | null
          answered_at?: string | null
          answered_by?: string | null
          archive_reason?: string | null
          archived_at?: string | null
          archived_by?: string | null
          assigned_to?: string | null
          created_at?: string
          created_by?: string
          description?: string
          id?: string
          merged_into?: string | null
          metadata_event?: string | null
          metadata_note?: string | null
          metadata_revision?: number
          review_due_at?: string | null
          review_status?: string
          revision?: number
          search_vector?: unknown
          tag_search_text?: string
          tenant_id?: string
          title?: string
          title_search_vector?: never
          updated_at?: string
          updated_by?: string
          verified_answer_revision?: number | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_questions_merge_target"
            columns: ["tenant_id", "merged_into"]
            isOneToOne: false
            referencedRelation: "knowledge_question_cards"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_questions_merge_target"
            columns: ["tenant_id", "merged_into"]
            isOneToOne: false
            referencedRelation: "knowledge_question_summaries"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_questions_merge_target"
            columns: ["tenant_id", "merged_into"]
            isOneToOne: false
            referencedRelation: "knowledge_questions"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_questions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_tags: {
        Row: {
          id: string
          name: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          tenant_id: string
        }
        Update: {
          id?: string
          name?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_tags_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      law_catalog_pins: {
        Row: {
          created_at: string
          id: string
          legal_act_id: string
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          legal_act_id: string
          tenant_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          legal_act_id?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "law_catalog_pins_legal_act_id_fkey"
            columns: ["legal_act_id"]
            isOneToOne: false
            referencedRelation: "legal_acts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "law_catalog_pins_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      law_fraktion_notes: {
        Row: {
          act_id: string
          body: string
          created_at: string
          created_by: string
          fraktion_tenant_id: string
          id: string
          provision_id: string
          revision: number
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          act_id: string
          body: string
          created_at?: string
          created_by: string
          fraktion_tenant_id: string
          id?: string
          provision_id: string
          revision?: number
          updated_at?: string
          updated_by: string
        }
        Update: {
          act_id?: string
          body?: string
          created_at?: string
          created_by?: string
          fraktion_tenant_id?: string
          id?: string
          provision_id?: string
          revision?: number
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "law_fraktion_notes_act_fkey"
            columns: ["act_id"]
            isOneToOne: false
            referencedRelation: "legal_acts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "law_fraktion_notes_fraktion_tenant_id_fkey"
            columns: ["fraktion_tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "law_fraktion_notes_provision_fkey"
            columns: ["act_id", "provision_id"]
            isOneToOne: false
            referencedRelation: "legal_provisions"
            referencedColumns: ["act_id", "id"]
          },
        ]
      }
      law_private_notes: {
        Row: {
          act_id: string
          body: string
          created_at: string
          highlight_id: string | null
          id: string
          paragraph_label: string | null
          provision_id: string
          revision: number
          tenant_id: string
          updated_at: string
          user_id: string
          version_id: string | null
        }
        ComputedFields: never
        Insert: {
          act_id: string
          body: string
          created_at?: string
          highlight_id?: string | null
          id?: string
          paragraph_label?: string | null
          provision_id: string
          revision?: number
          tenant_id: string
          updated_at?: string
          user_id: string
          version_id?: string | null
        }
        Update: {
          act_id?: string
          body?: string
          created_at?: string
          highlight_id?: string | null
          id?: string
          paragraph_label?: string | null
          provision_id?: string
          revision?: number
          tenant_id?: string
          updated_at?: string
          user_id?: string
          version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "law_private_notes_act_fkey"
            columns: ["act_id"]
            isOneToOne: false
            referencedRelation: "legal_acts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "law_private_notes_highlight_id_fkey"
            columns: ["highlight_id"]
            isOneToOne: false
            referencedRelation: "law_text_highlights"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "law_private_notes_provision_fkey"
            columns: ["act_id", "provision_id"]
            isOneToOne: false
            referencedRelation: "legal_provisions"
            referencedColumns: ["act_id", "id"]
          },
          {
            foreignKeyName: "law_private_notes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "law_private_notes_version_fkey"
            columns: ["act_id", "version_id"]
            isOneToOne: false
            referencedRelation: "legal_act_versions"
            referencedColumns: ["act_id", "id"]
          },
        ]
      }
      law_proceeding_events: {
        Row: {
          actor_id: string | null
          created_at: string
          event_type: string
          id: string
          legal_act_id: string
          legislature: number
          link_id: string
          relation_type: string
          revision: number
          snapshot: NonNullable<Json>
          tenant_id: string
          vorgangs_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          event_type: string
          id?: string
          legal_act_id: string
          legislature: number
          link_id: string
          relation_type: string
          revision: number
          snapshot?: NonNullable<Json>
          tenant_id: string
          vorgangs_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          event_type?: string
          id?: string
          legal_act_id?: string
          legislature?: number
          link_id?: string
          relation_type?: string
          revision?: number
          snapshot?: NonNullable<Json>
          tenant_id?: string
          vorgangs_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "law_proceeding_events_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      law_proceedings: {
        Row: {
          created_at: string
          created_by: string
          id: string
          legal_act_id: string
          legislature: number
          note: string | null
          provision_reference: string | null
          relation_type: string
          revision: number
          tenant_id: string
          updated_at: string
          updated_by: string
          vorgangs_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          legal_act_id: string
          legislature: number
          note?: string | null
          provision_reference?: string | null
          relation_type: string
          revision?: number
          tenant_id: string
          updated_at?: string
          updated_by: string
          vorgangs_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          legal_act_id?: string
          legislature?: number
          note?: string | null
          provision_reference?: string | null
          relation_type?: string
          revision?: number
          tenant_id?: string
          updated_at?: string
          updated_by?: string
          vorgangs_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "law_proceedings_legal_act_fkey"
            columns: ["legal_act_id"]
            isOneToOne: false
            referencedRelation: "legal_acts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "law_proceedings_proceeding_fkey"
            columns: ["legislature", "vorgangs_id"]
            isOneToOne: false
            referencedRelation: "parlis_proceedings"
            referencedColumns: ["legislature", "vorgangs_id"]
          },
          {
            foreignKeyName: "law_proceedings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      law_provision_note_events: {
        Row: {
          act_id: string
          actor_id: string | null
          body: string
          created_at: string
          event: string
          id: string
          note_id: string
          paragraph_label: string | null
          provision_id: string
          revision: number
          tenant_id: string
          version_id: string | null
        }
        ComputedFields: never
        Insert: {
          act_id: string
          actor_id?: string | null
          body: string
          created_at?: string
          event: string
          id?: string
          note_id: string
          paragraph_label?: string | null
          provision_id: string
          revision?: number
          tenant_id: string
          version_id?: string | null
        }
        Update: {
          act_id?: string
          actor_id?: string | null
          body?: string
          created_at?: string
          event?: string
          id?: string
          note_id?: string
          paragraph_label?: string | null
          provision_id?: string
          revision?: number
          tenant_id?: string
          version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "law_provision_note_events_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      law_provision_note_mentions: {
        Row: {
          act_id: string
          created_at: string
          id: string
          mentioned_user_id: string
          note_id: string
          provision_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          act_id: string
          created_at?: string
          id?: string
          mentioned_user_id: string
          note_id: string
          provision_id: string
          tenant_id: string
        }
        Update: {
          act_id?: string
          created_at?: string
          id?: string
          mentioned_user_id?: string
          note_id?: string
          provision_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "law_provision_note_mentions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      law_provision_notes: {
        Row: {
          act_id: string
          body: string
          created_at: string
          created_by: string
          id: string
          paragraph_label: string | null
          provision_id: string
          question_id: string | null
          revision: number
          tenant_id: string
          updated_at: string
          updated_by: string
          version_id: string | null
        }
        ComputedFields: never
        Insert: {
          act_id: string
          body: string
          created_at?: string
          created_by: string
          id?: string
          paragraph_label?: string | null
          provision_id: string
          question_id?: string | null
          revision?: number
          tenant_id: string
          updated_at?: string
          updated_by: string
          version_id?: string | null
        }
        Update: {
          act_id?: string
          body?: string
          created_at?: string
          created_by?: string
          id?: string
          paragraph_label?: string | null
          provision_id?: string
          question_id?: string | null
          revision?: number
          tenant_id?: string
          updated_at?: string
          updated_by?: string
          version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "law_provision_notes_act_fkey"
            columns: ["act_id"]
            isOneToOne: false
            referencedRelation: "legal_acts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "law_provision_notes_provision_fkey"
            columns: ["act_id", "provision_id"]
            isOneToOne: false
            referencedRelation: "legal_provisions"
            referencedColumns: ["act_id", "id"]
          },
          {
            foreignKeyName: "law_provision_notes_question_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_cards"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "law_provision_notes_question_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_summaries"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "law_provision_notes_question_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_questions"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "law_provision_notes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "law_provision_notes_version_fkey"
            columns: ["act_id", "version_id"]
            isOneToOne: false
            referencedRelation: "legal_act_versions"
            referencedColumns: ["act_id", "id"]
          },
        ]
      }
      law_task_links: {
        Row: {
          act_id: string
          created_at: string
          created_by: string
          id: string
          paragraph_label: string | null
          provision_id: string
          task_id: string
          tenant_id: string
          version_id: string | null
        }
        ComputedFields: never
        Insert: {
          act_id: string
          created_at?: string
          created_by: string
          id?: string
          paragraph_label?: string | null
          provision_id: string
          task_id: string
          tenant_id: string
          version_id?: string | null
        }
        Update: {
          act_id?: string
          created_at?: string
          created_by?: string
          id?: string
          paragraph_label?: string | null
          provision_id?: string
          task_id?: string
          tenant_id?: string
          version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "law_task_links_act_fkey"
            columns: ["act_id"]
            isOneToOne: false
            referencedRelation: "legal_acts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "law_task_links_provision_fkey"
            columns: ["act_id", "provision_id"]
            isOneToOne: false
            referencedRelation: "legal_provisions"
            referencedColumns: ["act_id", "id"]
          },
          {
            foreignKeyName: "law_task_links_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: true
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "law_task_links_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "law_task_links_version_fkey"
            columns: ["act_id", "version_id"]
            isOneToOne: false
            referencedRelation: "legal_act_versions"
            referencedColumns: ["act_id", "id"]
          },
        ]
      }
      law_text_highlights: {
        Row: {
          act_id: string
          context_after: string
          context_before: string
          created_at: string
          id: string
          paragraph_label: string | null
          provision_id: string
          quote: string
          quote_end: number | null
          quote_start: number | null
          tenant_id: string
          updated_at: string
          user_id: string
          version_id: string
        }
        ComputedFields: never
        Insert: {
          act_id: string
          context_after?: string
          context_before?: string
          created_at?: string
          id?: string
          paragraph_label?: string | null
          provision_id: string
          quote: string
          quote_end?: number | null
          quote_start?: number | null
          tenant_id: string
          updated_at?: string
          user_id: string
          version_id: string
        }
        Update: {
          act_id?: string
          context_after?: string
          context_before?: string
          created_at?: string
          id?: string
          paragraph_label?: string | null
          provision_id?: string
          quote?: string
          quote_end?: number | null
          quote_start?: number | null
          tenant_id?: string
          updated_at?: string
          user_id?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "law_text_highlights_act_fkey"
            columns: ["act_id"]
            isOneToOne: false
            referencedRelation: "legal_acts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "law_text_highlights_provision_fkey"
            columns: ["act_id", "provision_id"]
            isOneToOne: false
            referencedRelation: "legal_provisions"
            referencedColumns: ["act_id", "id"]
          },
          {
            foreignKeyName: "law_text_highlights_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "law_text_highlights_version_fkey"
            columns: ["act_id", "version_id"]
            isOneToOne: false
            referencedRelation: "legal_act_versions"
            referencedColumns: ["act_id", "id"]
          },
        ]
      }
      leave_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          deputy_user_id: string | null
          end_date: string
          end_time: string | null
          id: string
          medical_reason: string | null
          minutes_counted: number | null
          reason: string | null
          start_date: string
          start_time: string | null
          status: Database["public"]["Enums"]["leave_status"]
          type: Database["public"]["Enums"]["leave_type"]
          updated_at: string
          user_id: string
          leave_request_decider_allowed: boolean | null
        }
        ComputedFields: "leave_request_decider_allowed"
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          deputy_user_id?: string | null
          end_date: string
          end_time?: string | null
          id?: string
          medical_reason?: string | null
          minutes_counted?: number | null
          reason?: string | null
          start_date: string
          start_time?: string | null
          status?: Database["public"]["Enums"]["leave_status"]
          type: Database["public"]["Enums"]["leave_type"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          deputy_user_id?: string | null
          end_date?: string
          end_time?: string | null
          id?: string
          medical_reason?: string | null
          minutes_counted?: number | null
          reason?: string | null
          start_date?: string
          start_time?: string | null
          status?: Database["public"]["Enums"]["leave_status"]
          type?: Database["public"]["Enums"]["leave_type"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      leave_return_tasks: {
        Row: {
          created_at: string
          leave_request_id: string
          task_id: string | null
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          leave_request_id: string
          task_id?: string | null
          tenant_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          leave_request_id?: string
          task_id?: string | null
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_return_tasks_leave_request_id_fkey"
            columns: ["leave_request_id"]
            isOneToOne: true
            referencedRelation: "leave_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_return_tasks_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_act_topics: {
        Row: {
          legal_act_id: string
          tenant_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          legal_act_id: string
          tenant_id: string
          topic_id: string
        }
        Update: {
          legal_act_id?: string
          tenant_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "legal_act_topics_legal_act_id_fkey"
            columns: ["legal_act_id"]
            isOneToOne: false
            referencedRelation: "legal_acts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legal_act_topics_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legal_act_topics_tenant_id_topic_id_fkey"
            columns: ["tenant_id", "topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      legal_act_versions: {
        Row: {
          act_id: string
          archived_at: string | null
          change_kind: string
          completeness: string
          content_hash: string
          correction_reason: string | null
          created_at: string
          id: string
          import_run_id: string | null
          imported_at: string
          imported_by: string | null
          is_published: boolean
          notes: string | null
          official_reference: string | null
          promulgated_on: string | null
          provenance: NonNullable<Json>
          published_at: string | null
          published_by: string | null
          revision: number
          source_document_id: string | null
          source_key: string
          source_retrieved_at: string | null
          source_url: string | null
          status: string
          updated_at: string
          valid_from: string
          valid_to: string | null
          validity: unknown
          verification_status: string
          verified_at: string | null
          verified_by: string | null
          version_kind: string
          version_label: string
        }
        ComputedFields: never
        Insert: {
          act_id: string
          archived_at?: string | null
          change_kind?: string
          completeness?: string
          content_hash: string
          correction_reason?: string | null
          created_at?: string
          id?: string
          import_run_id?: string | null
          imported_at?: string
          imported_by?: string | null
          is_published?: boolean
          notes?: string | null
          official_reference?: string | null
          promulgated_on?: string | null
          provenance?: NonNullable<Json>
          published_at?: string | null
          published_by?: string | null
          revision?: number
          source_document_id?: string | null
          source_key: string
          source_retrieved_at?: string | null
          source_url?: string | null
          status?: string
          updated_at?: string
          valid_from: string
          valid_to?: string | null
          validity?: never
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
          version_kind: string
          version_label: string
        }
        Update: {
          act_id?: string
          archived_at?: string | null
          change_kind?: string
          completeness?: string
          content_hash?: string
          correction_reason?: string | null
          created_at?: string
          id?: string
          import_run_id?: string | null
          imported_at?: string
          imported_by?: string | null
          is_published?: boolean
          notes?: string | null
          official_reference?: string | null
          promulgated_on?: string | null
          provenance?: NonNullable<Json>
          published_at?: string | null
          published_by?: string | null
          revision?: number
          source_document_id?: string | null
          source_key?: string
          source_retrieved_at?: string | null
          source_url?: string | null
          status?: string
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
          validity?: never
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
          version_kind?: string
          version_label?: string
        }
        Relationships: [
          {
            foreignKeyName: "legal_act_versions_act_fkey"
            columns: ["act_id"]
            isOneToOne: false
            referencedRelation: "legal_acts"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_acts: {
        Row: {
          act_type: string | null
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          canonical_key: string
          created_at: string
          created_by: string | null
          delete_reason: string | null
          deleted_at: string | null
          deleted_by: string | null
          description: string
          ever_published: boolean
          external_identifiers: NonNullable<Json>
          gliederungsnummer: string | null
          id: string
          jurisdiction: string
          language: string | null
          official_abbreviation: string | null
          official_reference: string | null
          revision: number
          short_title: string
          source_url: string | null
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          act_type?: string | null
          archive_reason?: string | null
          archived_at?: string | null
          archived_by?: string | null
          canonical_key: string
          created_at?: string
          created_by?: string | null
          delete_reason?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string
          ever_published?: boolean
          external_identifiers?: NonNullable<Json>
          gliederungsnummer?: string | null
          id?: string
          jurisdiction: string
          language?: string | null
          official_abbreviation?: string | null
          official_reference?: string | null
          revision?: number
          short_title: string
          source_url?: string | null
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          act_type?: string | null
          archive_reason?: string | null
          archived_at?: string | null
          archived_by?: string | null
          canonical_key?: string
          created_at?: string
          created_by?: string | null
          delete_reason?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string
          ever_published?: boolean
          external_identifiers?: NonNullable<Json>
          gliederungsnummer?: string | null
          id?: string
          jurisdiction?: string
          language?: string | null
          official_abbreviation?: string | null
          official_reference?: string | null
          revision?: number
          short_title?: string
          source_url?: string | null
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      legal_hyphenation_reports: {
        Row: {
          act_id: string
          actor: string | null
          correction_version_id: string | null
          created_at: string
          id: string
          new_hash: string
          note: string
          old_hash: string
          provision_id: string
          provision_version_id: string
          version_id: string
        }
        ComputedFields: never
        Insert: {
          act_id: string
          actor?: string | null
          correction_version_id?: string | null
          created_at?: string
          id?: string
          new_hash: string
          note: string
          old_hash: string
          provision_id: string
          provision_version_id: string
          version_id: string
        }
        Update: {
          act_id?: string
          actor?: string | null
          correction_version_id?: string | null
          created_at?: string
          id?: string
          new_hash?: string
          note?: string
          old_hash?: string
          provision_id?: string
          provision_version_id?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "legal_hyphenation_reports_act_fkey"
            columns: ["act_id"]
            isOneToOne: false
            referencedRelation: "legal_acts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legal_hyphenation_reports_provision_fkey"
            columns: ["provision_id"]
            isOneToOne: false
            referencedRelation: "legal_provisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legal_hyphenation_reports_provision_version_fkey"
            columns: ["provision_version_id"]
            isOneToOne: false
            referencedRelation: "legal_provision_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legal_hyphenation_reports_version_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "legal_act_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_import_conflict_events: {
        Row: {
          actor: string | null
          conflict_id: string
          created_at: string
          event: string
          from_status: string | null
          id: string
          note: string | null
          to_status: string | null
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          conflict_id: string
          created_at?: string
          event: string
          from_status?: string | null
          id?: string
          note?: string | null
          to_status?: string | null
        }
        Update: {
          actor?: string | null
          conflict_id?: string
          created_at?: string
          event?: string
          from_status?: string | null
          id?: string
          note?: string | null
          to_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "legal_import_conflict_events_conflict_id_fkey"
            columns: ["conflict_id"]
            isOneToOne: false
            referencedRelation: "legal_import_conflicts"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_import_conflicts: {
        Row: {
          act_id: string
          assigned_to: string | null
          candidate_version_id: string | null
          created_at: string
          dedupe_key: string
          details: NonNullable<Json>
          id: string
          kind: string
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          revision: number
          run_id: string | null
          severity: string
          status: string
          summary: string
          title: string
          updated_at: string
          version_id: string
        }
        ComputedFields: never
        Insert: {
          act_id: string
          assigned_to?: string | null
          candidate_version_id?: string | null
          created_at?: string
          dedupe_key: string
          details?: NonNullable<Json>
          id?: string
          kind: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          revision?: number
          run_id?: string | null
          severity?: string
          status?: string
          summary: string
          title: string
          updated_at?: string
          version_id: string
        }
        Update: {
          act_id?: string
          assigned_to?: string | null
          candidate_version_id?: string | null
          created_at?: string
          dedupe_key?: string
          details?: NonNullable<Json>
          id?: string
          kind?: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          revision?: number
          run_id?: string | null
          severity?: string
          status?: string
          summary?: string
          title?: string
          updated_at?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "legal_import_conflicts_act_id_fkey"
            columns: ["act_id"]
            isOneToOne: false
            referencedRelation: "legal_acts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legal_import_conflicts_candidate_version_id_fkey"
            columns: ["candidate_version_id"]
            isOneToOne: false
            referencedRelation: "legal_act_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legal_import_conflicts_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "legal_import_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legal_import_conflicts_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "legal_act_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_import_findings: {
        Row: {
          code: string
          created_at: string
          details: NonNullable<Json>
          id: string
          message: string
          path: string | null
          run_id: string
          severity: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          message: string
          path?: string | null
          run_id: string
          severity: string
        }
        Update: {
          code?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          message?: string
          path?: string | null
          run_id?: string
          severity?: string
        }
        Relationships: [
          {
            foreignKeyName: "legal_import_findings_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "legal_import_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_import_runs: {
        Row: {
          act_canonical_key: string
          act_id: string | null
          act_version_id: string | null
          applied_at: string | null
          change_kind: string
          created_at: string
          created_by: string | null
          error_message: string | null
          id: string
          idempotency_key: string
          mode: string
          payload_hash: string
          preview: NonNullable<Json>
          schema_version: string
          source_key: string
          source_url: string | null
          status: string
          summary: NonNullable<Json>
          version_label: string | null
        }
        ComputedFields: never
        Insert: {
          act_canonical_key: string
          act_id?: string | null
          act_version_id?: string | null
          applied_at?: string | null
          change_kind?: string
          created_at?: string
          created_by?: string | null
          error_message?: string | null
          id?: string
          idempotency_key: string
          mode?: string
          payload_hash: string
          preview?: NonNullable<Json>
          schema_version: string
          source_key: string
          source_url?: string | null
          status: string
          summary?: NonNullable<Json>
          version_label?: string | null
        }
        Update: {
          act_canonical_key?: string
          act_id?: string | null
          act_version_id?: string | null
          applied_at?: string | null
          change_kind?: string
          created_at?: string
          created_by?: string | null
          error_message?: string | null
          id?: string
          idempotency_key?: string
          mode?: string
          payload_hash?: string
          preview?: NonNullable<Json>
          schema_version?: string
          source_key?: string
          source_url?: string | null
          status?: string
          summary?: NonNullable<Json>
          version_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "legal_import_runs_act_id_fkey"
            columns: ["act_id"]
            isOneToOne: false
            referencedRelation: "legal_acts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legal_import_runs_act_version_id_fkey"
            columns: ["act_version_id"]
            isOneToOne: false
            referencedRelation: "legal_act_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_norm_daily_views: {
        Row: {
          last_counted_at: string
          provision_id: string
          view_count: number
          view_date: string
        }
        ComputedFields: never
        Insert: {
          last_counted_at?: string
          provision_id: string
          view_count?: number
          view_date?: string
        }
        Update: {
          last_counted_at?: string
          provision_id?: string
          view_count?: number
          view_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "legal_norm_daily_views_provision_id_fkey"
            columns: ["provision_id"]
            isOneToOne: false
            referencedRelation: "legal_provisions"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_provision_versions: {
        Row: {
          act_id: string
          act_version_id: string
          change_type: string
          completeness: string
          content_hash: string
          created_at: string
          heading: string | null
          id: string
          import_run_id: string | null
          imported_at: string
          imported_by: string | null
          label: string
          paragraphs: NonNullable<Json>
          parent_provision_id: string | null
          provenance: NonNullable<Json>
          provision_id: string
          revision: number
          search_text: string | null
          search_vector: unknown
          sort_order: number
          source_document_id: string | null
          source_key: string
          source_retrieved_at: string | null
          source_url: string | null
          status: string
          text_content: string
          text_format: string
          updated_at: string
          valid_from: string
          valid_to: string | null
          validity: unknown
          verification_status: string
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          act_id: string
          act_version_id: string
          change_type?: string
          completeness?: string
          content_hash: string
          created_at?: string
          heading?: string | null
          id?: string
          import_run_id?: string | null
          imported_at?: string
          imported_by?: string | null
          label: string
          paragraphs?: NonNullable<Json>
          parent_provision_id?: string | null
          provenance?: NonNullable<Json>
          provision_id: string
          revision?: number
          search_text?: never
          search_vector?: never
          sort_order?: number
          source_document_id?: string | null
          source_key: string
          source_retrieved_at?: string | null
          source_url?: string | null
          status?: string
          text_content?: string
          text_format?: string
          updated_at?: string
          valid_from: string
          valid_to?: string | null
          validity?: never
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          act_id?: string
          act_version_id?: string
          change_type?: string
          completeness?: string
          content_hash?: string
          created_at?: string
          heading?: string | null
          id?: string
          import_run_id?: string | null
          imported_at?: string
          imported_by?: string | null
          label?: string
          paragraphs?: NonNullable<Json>
          parent_provision_id?: string | null
          provenance?: NonNullable<Json>
          provision_id?: string
          revision?: number
          search_text?: never
          search_vector?: never
          sort_order?: number
          source_document_id?: string | null
          source_key?: string
          source_retrieved_at?: string | null
          source_url?: string | null
          status?: string
          text_content?: string
          text_format?: string
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
          validity?: never
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "legal_provision_versions_act_version_fkey"
            columns: ["act_id", "act_version_id"]
            isOneToOne: false
            referencedRelation: "legal_act_versions"
            referencedColumns: ["act_id", "id"]
          },
          {
            foreignKeyName: "legal_provision_versions_parent_fkey"
            columns: ["act_id", "parent_provision_id"]
            isOneToOne: false
            referencedRelation: "legal_provisions"
            referencedColumns: ["act_id", "id"]
          },
          {
            foreignKeyName: "legal_provision_versions_provision_fkey"
            columns: ["act_id", "provision_id"]
            isOneToOne: false
            referencedRelation: "legal_provisions"
            referencedColumns: ["act_id", "id"]
          },
        ]
      }
      legal_provisions: {
        Row: {
          act_id: string
          canonical_key: string
          created_at: string
          created_by: string | null
          external_identifiers: NonNullable<Json>
          id: string
          provision_type: string
        }
        ComputedFields: never
        Insert: {
          act_id: string
          canonical_key: string
          created_at?: string
          created_by?: string | null
          external_identifiers?: NonNullable<Json>
          id?: string
          provision_type: string
        }
        Update: {
          act_id?: string
          canonical_key?: string
          created_at?: string
          created_by?: string | null
          external_identifiers?: NonNullable<Json>
          id?: string
          provision_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "legal_provisions_act_fkey"
            columns: ["act_id"]
            isOneToOne: false
            referencedRelation: "legal_acts"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_search_daily_stats: {
        Row: {
          last_used_at: string
          query: string
          query_key: string
          result_state: string
          search_count: number
          search_date: string
        }
        ComputedFields: never
        Insert: {
          last_used_at?: string
          query: string
          query_key: string
          result_state: string
          search_count?: number
          search_date?: string
        }
        Update: {
          last_used_at?: string
          query?: string
          query_key?: string
          result_state?: string
          search_count?: number
          search_date?: string
        }
        Relationships: []
      }
      legal_search_history: {
        Row: {
          created_at: string
          id: string
          kind: string
          last_used_at: string
          query: string
          query_key: string
          result_count: number
          tenant_id: string
          use_count: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind?: string
          last_used_at?: string
          query: string
          query_key: string
          result_count?: number
          tenant_id: string
          use_count?: number
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          last_used_at?: string
          query?: string
          query_key?: string
          result_count?: number
          tenant_id?: string
          use_count?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "legal_search_history_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_search_synonyms: {
        Row: {
          canonical: string
          created_at: string
          id: string
          kind: string
          note: string | null
          term: string
        }
        ComputedFields: never
        Insert: {
          canonical: string
          created_at?: string
          id?: string
          kind?: string
          note?: string | null
          term: string
        }
        Update: {
          canonical?: string
          created_at?: string
          id?: string
          kind?: string
          note?: string | null
          term?: string
        }
        Relationships: []
      }
      legal_source_documents: {
        Row: {
          act_canonical_key: string | null
          adapter_key: string | null
          adapter_version: string | null
          content_hash: string | null
          created_at: string
          details: NonNullable<Json>
          etag: string | null
          fetch_status: string
          final_url: string | null
          id: string
          last_changed_at: string | null
          last_fetched_at: string | null
          last_modified: string | null
          last_success_at: string | null
          media_type: string | null
          source_document_id: string
          source_key: string
          source_url: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          act_canonical_key?: string | null
          adapter_key?: string | null
          adapter_version?: string | null
          content_hash?: string | null
          created_at?: string
          details?: NonNullable<Json>
          etag?: string | null
          fetch_status?: string
          final_url?: string | null
          id?: string
          last_changed_at?: string | null
          last_fetched_at?: string | null
          last_modified?: string | null
          last_success_at?: string | null
          media_type?: string | null
          source_document_id: string
          source_key: string
          source_url?: string | null
          updated_at?: string
        }
        Update: {
          act_canonical_key?: string | null
          adapter_key?: string | null
          adapter_version?: string | null
          content_hash?: string | null
          created_at?: string
          details?: NonNullable<Json>
          etag?: string | null
          fetch_status?: string
          final_url?: string | null
          id?: string
          last_changed_at?: string | null
          last_fetched_at?: string | null
          last_modified?: string | null
          last_success_at?: string | null
          media_type?: string | null
          source_document_id?: string
          source_key?: string
          source_url?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "legal_source_documents_source_key_fkey"
            columns: ["source_key"]
            isOneToOne: false
            referencedRelation: "legal_sources"
            referencedColumns: ["source_key"]
          },
        ]
      }
      legal_sources: {
        Row: {
          adapter_key: string | null
          adapter_version: string | null
          attribution: string
          created_at: string
          formats: string[]
          history_scope: string
          identifier_schemes: string[]
          label: string
          last_reviewed_at: string | null
          publisher: string
          reason: string | null
          source_key: string
          status: string
          terms_url: string | null
          updated_at: string
          usage_basis: string
          usage_class: string
        }
        ComputedFields: never
        Insert: {
          adapter_key?: string | null
          adapter_version?: string | null
          attribution: string
          created_at?: string
          formats?: string[]
          history_scope?: string
          identifier_schemes?: string[]
          label: string
          last_reviewed_at?: string | null
          publisher: string
          reason?: string | null
          source_key: string
          status: string
          terms_url?: string | null
          updated_at?: string
          usage_basis: string
          usage_class: string
        }
        Update: {
          adapter_key?: string | null
          adapter_version?: string | null
          attribution?: string
          created_at?: string
          formats?: string[]
          history_scope?: string
          identifier_schemes?: string[]
          label?: string
          last_reviewed_at?: string | null
          publisher?: string
          reason?: string | null
          source_key?: string
          status?: string
          terms_url?: string | null
          updated_at?: string
          usage_basis?: string
          usage_class?: string
        }
        Relationships: []
      }
      legal_watchlist: {
        Row: {
          created_at: string
          id: string
          legal_act_id: string | null
          tenant_id: string
          topic_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          legal_act_id?: string | null
          tenant_id: string
          topic_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          legal_act_id?: string | null
          tenant_id?: string
          topic_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "legal_watchlist_legal_act_id_fkey"
            columns: ["legal_act_id"]
            isOneToOne: false
            referencedRelation: "legal_acts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legal_watchlist_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legal_watchlist_topic_fkey"
            columns: ["tenant_id", "topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      letter_archive_settings: {
        Row: {
          auto_archive_days: number | null
          created_at: string
          id: string
          show_sent_letters: boolean | null
          tenant_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auto_archive_days?: number | null
          created_at?: string
          id?: string
          show_sent_letters?: boolean | null
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auto_archive_days?: number | null
          created_at?: string
          id?: string
          show_sent_letters?: boolean | null
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      letter_attachments: {
        Row: {
          created_at: string
          display_name: string | null
          document_id: string | null
          file_name: string
          file_path: string | null
          file_size: number | null
          file_type: string | null
          id: string
          letter_id: string
          updated_at: string | null
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          document_id?: string | null
          file_name: string
          file_path?: string | null
          file_size?: number | null
          file_type?: string | null
          id?: string
          letter_id: string
          updated_at?: string | null
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          display_name?: string | null
          document_id?: string | null
          file_name?: string
          file_path?: string | null
          file_size?: number | null
          file_type?: string | null
          id?: string
          letter_id?: string
          updated_at?: string | null
          uploaded_by?: string | null
        }
        Relationships: []
      }
      letter_collaborators: {
        Row: {
          assigned_by: string | null
          created_at: string
          id: string
          letter_id: string
          permission_type: string
          role: string | null
          user_id: string
          letters_secured: {
            approved_at: string | null
            approved_by: string | null
            archived_document_id: string | null
            attachments_list: string[] | null
            closing_formula: string | null
            closing_name: string | null
            contact_id: string | null
            content: string
            content_html: string
            content_nodes: Json | null
            created_at: string
            created_by: string
            expected_response_date: string | null
            id: string
            information_block_id: string | null
            information_block_ids: string[] | null
            letter_date: string | null
            recipient_address: string | null
            recipient_name: string | null
            reference_number: string | null
            revision_comment: string | null
            revision_requested_at: string | null
            revision_requested_by: string | null
            salutation_override: string | null
            sender_info_id: string | null
            sender_information_id: string | null
            sent_at: string | null
            sent_by: string | null
            sent_date: string | null
            sent_method: string | null
            show_pagination: boolean | null
            status: string
            subject: string | null
            subject_line: string | null
            submitted_for_review_at: string | null
            submitted_for_review_by: string | null
            submitted_to_user: string | null
            template_id: string | null
            tenant_id: string
            title: string
            updated_at: string
            workflow_locked: boolean | null
          } | null
        }
        ComputedFields: "letters_secured"
        Insert: {
          assigned_by?: string | null
          created_at?: string
          id?: string
          letter_id: string
          permission_type?: string
          role?: string | null
          user_id: string
        }
        Update: {
          assigned_by?: string | null
          created_at?: string
          id?: string
          letter_id?: string
          permission_type?: string
          role?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "letter_collaborators_letter_id_fkey"
            columns: ["letter_id"]
            isOneToOne: false
            referencedRelation: "letters"
            referencedColumns: ["id"]
          },
        ]
      }
      letter_comments: {
        Row: {
          comment_type: string | null
          content: string
          created_at: string
          id: string
          letter_id: string
          parent_comment_id: string | null
          resolved: boolean | null
          text_length: number | null
          text_position: number | null
          updated_at: string
          user_id: string
          letters_secured: {
            approved_at: string | null
            approved_by: string | null
            archived_document_id: string | null
            attachments_list: string[] | null
            closing_formula: string | null
            closing_name: string | null
            contact_id: string | null
            content: string
            content_html: string
            content_nodes: Json | null
            created_at: string
            created_by: string
            expected_response_date: string | null
            id: string
            information_block_id: string | null
            information_block_ids: string[] | null
            letter_date: string | null
            recipient_address: string | null
            recipient_name: string | null
            reference_number: string | null
            revision_comment: string | null
            revision_requested_at: string | null
            revision_requested_by: string | null
            salutation_override: string | null
            sender_info_id: string | null
            sender_information_id: string | null
            sent_at: string | null
            sent_by: string | null
            sent_date: string | null
            sent_method: string | null
            show_pagination: boolean | null
            status: string
            subject: string | null
            subject_line: string | null
            submitted_for_review_at: string | null
            submitted_for_review_by: string | null
            submitted_to_user: string | null
            template_id: string | null
            tenant_id: string
            title: string
            updated_at: string
            workflow_locked: boolean | null
          } | null
        }
        ComputedFields: "letters_secured"
        Insert: {
          comment_type?: string | null
          content: string
          created_at?: string
          id?: string
          letter_id: string
          parent_comment_id?: string | null
          resolved?: boolean | null
          text_length?: number | null
          text_position?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          comment_type?: string | null
          content?: string
          created_at?: string
          id?: string
          letter_id?: string
          parent_comment_id?: string | null
          resolved?: boolean | null
          text_length?: number | null
          text_position?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "letter_comments_letter_id_fkey"
            columns: ["letter_id"]
            isOneToOne: false
            referencedRelation: "letters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "letter_comments_parent_comment_id_fkey"
            columns: ["parent_comment_id"]
            isOneToOne: false
            referencedRelation: "letter_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      letter_occasions: {
        Row: {
          color: string | null
          created_at: string
          default_template_id: string | null
          description: string | null
          icon: string | null
          id: string
          is_active: boolean
          key: string
          label: string
          sort_order: number
          template_match_patterns: string[] | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          default_template_id?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          key: string
          label: string
          sort_order?: number
          template_match_patterns?: string[] | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          default_template_id?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          key?: string
          label?: string
          sort_order?: number
          template_match_patterns?: string[] | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "letter_occasions_default_template_id_fkey"
            columns: ["default_template_id"]
            isOneToOne: false
            referencedRelation: "letter_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "letter_occasions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      letter_status_transitions: {
        Row: {
          created_at: string
          from_status: string
          to_status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_status: string
          to_status: string
        }
        Update: {
          created_at?: string
          from_status?: string
          to_status?: string
        }
        Relationships: []
      }
      letter_template_assets: {
        Row: {
          asset_type: string
          created_at: string | null
          file_name: string
          file_path: string
          file_size: number | null
          file_type: string | null
          id: string
          is_active: boolean | null
          position_data: Json | null
          template_id: string | null
          tenant_id: string
          updated_at: string | null
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          asset_type: string
          created_at?: string | null
          file_name: string
          file_path: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          is_active?: boolean | null
          position_data?: Json | null
          template_id?: string | null
          tenant_id: string
          updated_at?: string | null
          uploaded_by: string
        }
        Update: {
          asset_type?: string
          created_at?: string | null
          file_name?: string
          file_path?: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          is_active?: boolean | null
          position_data?: Json | null
          template_id?: string | null
          tenant_id?: string
          updated_at?: string | null
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "letter_template_assets_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "letter_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      letter_template_settings: {
        Row: {
          created_at: string
          din5008_defaults: Json | null
          id: string
          salutation_templates: Json | null
          tenant_id: string
          updated_at: string
          variable_defaults: Json | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          din5008_defaults?: Json | null
          id?: string
          salutation_templates?: Json | null
          tenant_id: string
          updated_at?: string
          variable_defaults?: Json | null
        }
        Update: {
          created_at?: string
          din5008_defaults?: Json | null
          id?: string
          salutation_templates?: Json | null
          tenant_id?: string
          updated_at?: string
          variable_defaults?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "letter_template_settings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      letter_templates: {
        Row: {
          address_field_elements: Json | null
          attachment_elements: Json | null
          created_at: string
          created_by: string
          default_info_blocks: string[] | null
          default_sender_id: string | null
          footer_blocks: Json | null
          footer_text_elements: Json | null
          header_image_position: Json | null
          header_image_url: string | null
          header_layout_type: string | null
          header_text_elements: Json | null
          id: string
          info_block_elements: Json | null
          is_active: boolean | null
          is_default: boolean | null
          layout_settings: Json | null
          letterhead_css: string
          letterhead_html: string
          name: string
          response_time_days: number
          return_address_elements: Json | null
          subject_elements: Json | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address_field_elements?: Json | null
          attachment_elements?: Json | null
          created_at?: string
          created_by: string
          default_info_blocks?: string[] | null
          default_sender_id?: string | null
          footer_blocks?: Json | null
          footer_text_elements?: Json | null
          header_image_position?: Json | null
          header_image_url?: string | null
          header_layout_type?: string | null
          header_text_elements?: Json | null
          id?: string
          info_block_elements?: Json | null
          is_active?: boolean | null
          is_default?: boolean | null
          layout_settings?: Json | null
          letterhead_css?: string
          letterhead_html?: string
          name: string
          response_time_days?: number
          return_address_elements?: Json | null
          subject_elements?: Json | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          address_field_elements?: Json | null
          attachment_elements?: Json | null
          created_at?: string
          created_by?: string
          default_info_blocks?: string[] | null
          default_sender_id?: string | null
          footer_blocks?: Json | null
          footer_text_elements?: Json | null
          header_image_position?: Json | null
          header_image_url?: string | null
          header_layout_type?: string | null
          header_text_elements?: Json | null
          id?: string
          info_block_elements?: Json | null
          is_active?: boolean | null
          is_default?: boolean | null
          layout_settings?: Json | null
          letterhead_css?: string
          letterhead_html?: string
          name?: string
          response_time_days?: number
          return_address_elements?: Json | null
          subject_elements?: Json | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_letter_templates_sender"
            columns: ["default_sender_id"]
            isOneToOne: false
            referencedRelation: "sender_information"
            referencedColumns: ["id"]
          },
        ]
      }
      letter_workflow_history: {
        Row: {
          additional_data: Json | null
          changed_at: string
          changed_by: string
          created_at: string
          id: string
          letter_id: string
          notes: string | null
          status_from: string
          status_to: string
        }
        ComputedFields: never
        Insert: {
          additional_data?: Json | null
          changed_at?: string
          changed_by: string
          created_at?: string
          id?: string
          letter_id: string
          notes?: string | null
          status_from: string
          status_to: string
        }
        Update: {
          additional_data?: Json | null
          changed_at?: string
          changed_by?: string
          created_at?: string
          id?: string
          letter_id?: string
          notes?: string | null
          status_from?: string
          status_to?: string
        }
        Relationships: []
      }
      letters: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          archived_document_id: string | null
          attachments_list: string[] | null
          closing_formula: string | null
          closing_name: string | null
          contact_id: string | null
          content: string
          content_html: string
          content_nodes: Json | null
          created_at: string
          created_by: string
          expected_response_date: string | null
          id: string
          information_block_id: string | null
          information_block_ids: string[] | null
          letter_date: string | null
          recipient_address: string | null
          recipient_name: string | null
          reference_number: string | null
          revision_comment: string | null
          revision_requested_at: string | null
          revision_requested_by: string | null
          salutation_override: string | null
          sender_info_id: string | null
          sender_information_id: string | null
          sent_at: string | null
          sent_by: string | null
          sent_date: string | null
          sent_method: string | null
          show_pagination: boolean | null
          status: string
          subject: string | null
          subject_line: string | null
          submitted_for_review_at: string | null
          submitted_for_review_by: string | null
          submitted_to_user: string | null
          template_id: string | null
          tenant_id: string
          title: string
          updated_at: string
          workflow_locked: boolean | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          archived_document_id?: string | null
          attachments_list?: string[] | null
          closing_formula?: string | null
          closing_name?: string | null
          contact_id?: string | null
          content?: string
          content_html?: string
          content_nodes?: Json | null
          created_at?: string
          created_by: string
          expected_response_date?: string | null
          id?: string
          information_block_id?: string | null
          information_block_ids?: string[] | null
          letter_date?: string | null
          recipient_address?: string | null
          recipient_name?: string | null
          reference_number?: string | null
          revision_comment?: string | null
          revision_requested_at?: string | null
          revision_requested_by?: string | null
          salutation_override?: string | null
          sender_info_id?: string | null
          sender_information_id?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_date?: string | null
          sent_method?: string | null
          show_pagination?: boolean | null
          status?: string
          subject?: string | null
          subject_line?: string | null
          submitted_for_review_at?: string | null
          submitted_for_review_by?: string | null
          submitted_to_user?: string | null
          template_id?: string | null
          tenant_id: string
          title: string
          updated_at?: string
          workflow_locked?: boolean | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          archived_document_id?: string | null
          attachments_list?: string[] | null
          closing_formula?: string | null
          closing_name?: string | null
          contact_id?: string | null
          content?: string
          content_html?: string
          content_nodes?: Json | null
          created_at?: string
          created_by?: string
          expected_response_date?: string | null
          id?: string
          information_block_id?: string | null
          information_block_ids?: string[] | null
          letter_date?: string | null
          recipient_address?: string | null
          recipient_name?: string | null
          reference_number?: string | null
          revision_comment?: string | null
          revision_requested_at?: string | null
          revision_requested_by?: string | null
          salutation_override?: string | null
          sender_info_id?: string | null
          sender_information_id?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_date?: string | null
          sent_method?: string | null
          show_pagination?: boolean | null
          status?: string
          subject?: string | null
          subject_line?: string | null
          submitted_for_review_at?: string | null
          submitted_for_review_by?: string | null
          submitted_to_user?: string | null
          template_id?: string | null
          tenant_id?: string
          title?: string
          updated_at?: string
          workflow_locked?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "letters_information_block_id_fkey"
            columns: ["information_block_id"]
            isOneToOne: false
            referencedRelation: "information_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "letters_sender_information_id_fkey"
            columns: ["sender_information_id"]
            isOneToOne: false
            referencedRelation: "sender_information"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "letters_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "letter_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      login_customization: {
        Row: {
          accent_color: string | null
          background_attribution: Json | null
          background_image_url: string | null
          background_position: string | null
          created_at: string | null
          footer_text: string | null
          id: string
          logo_url: string | null
          password_reset_enabled: boolean | null
          primary_color: string | null
          registration_enabled: boolean | null
          social_login_enabled: boolean | null
          tagline: string | null
          tenant_id: string
          updated_at: string | null
          welcome_text: string | null
        }
        ComputedFields: never
        Insert: {
          accent_color?: string | null
          background_attribution?: Json | null
          background_image_url?: string | null
          background_position?: string | null
          created_at?: string | null
          footer_text?: string | null
          id?: string
          logo_url?: string | null
          password_reset_enabled?: boolean | null
          primary_color?: string | null
          registration_enabled?: boolean | null
          social_login_enabled?: boolean | null
          tagline?: string | null
          tenant_id: string
          updated_at?: string | null
          welcome_text?: string | null
        }
        Update: {
          accent_color?: string | null
          background_attribution?: Json | null
          background_image_url?: string | null
          background_position?: string | null
          created_at?: string | null
          footer_text?: string | null
          id?: string
          logo_url?: string | null
          password_reset_enabled?: boolean | null
          primary_color?: string | null
          registration_enabled?: boolean | null
          social_login_enabled?: boolean | null
          tagline?: string | null
          tenant_id?: string
          updated_at?: string | null
          welcome_text?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "login_customization_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      map_flag_topics: {
        Row: {
          created_at: string | null
          created_by: string | null
          flag_id: string
          id: string
          tenant_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          flag_id: string
          id?: string
          tenant_id: string
          topic_id: string
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          flag_id?: string
          id?: string
          tenant_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "map_flag_topics_flag_id_fkey"
            columns: ["flag_id"]
            isOneToOne: false
            referencedRelation: "map_flags"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "map_flag_topics_tenant_topic_fkey"
            columns: ["tenant_id", "topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "map_flag_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      map_flag_types: {
        Row: {
          color: string
          created_at: string
          created_by: string
          description: string | null
          icon: string
          id: string
          is_active: boolean
          name: string
          order_index: number
          tag_filter: string | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          created_by: string
          description?: string | null
          icon?: string
          id?: string
          is_active?: boolean
          name: string
          order_index?: number
          tag_filter?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          color?: string
          created_at?: string
          created_by?: string
          description?: string | null
          icon?: string
          id?: string
          is_active?: boolean
          name?: string
          order_index?: number
          tag_filter?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_tenant"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      map_flags: {
        Row: {
          coordinates: NonNullable<Json>
          created_at: string
          created_by: string
          description: string | null
          flag_type_id: string
          id: string
          metadata: Json | null
          tags: string[] | null
          tenant_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          coordinates: NonNullable<Json>
          created_at?: string
          created_by: string
          description?: string | null
          flag_type_id: string
          id?: string
          metadata?: Json | null
          tags?: string[] | null
          tenant_id: string
          title: string
          updated_at?: string
        }
        Update: {
          coordinates?: NonNullable<Json>
          created_at?: string
          created_by?: string
          description?: string | null
          flag_type_id?: string
          id?: string
          metadata?: Json | null
          tags?: string[] | null
          tenant_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_flag_type"
            columns: ["flag_type_id"]
            isOneToOne: false
            referencedRelation: "map_flag_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_tenant"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      map_layers: {
        Row: {
          created_at: string
          description: string | null
          fill_color: string
          fill_opacity: number
          group_name: string
          icon: string | null
          id: string
          is_active: boolean
          label_property: string | null
          name: string
          sort_order: number
          source_path: string | null
          source_table: string | null
          source_type: string
          stroke_color: string
          stroke_dash_array: string | null
          stroke_width: number
          tenant_id: string
          updated_at: string
          visible_by_default: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          fill_color?: string
          fill_opacity?: number
          group_name?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          label_property?: string | null
          name: string
          sort_order?: number
          source_path?: string | null
          source_table?: string | null
          source_type?: string
          stroke_color?: string
          stroke_dash_array?: string | null
          stroke_width?: number
          tenant_id: string
          updated_at?: string
          visible_by_default?: boolean
        }
        Update: {
          created_at?: string
          description?: string | null
          fill_color?: string
          fill_opacity?: number
          group_name?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          label_property?: string | null
          name?: string
          sort_order?: number
          source_path?: string | null
          source_table?: string | null
          source_type?: string
          stroke_color?: string
          stroke_dash_array?: string | null
          stroke_width?: number
          tenant_id?: string
          updated_at?: string
          visible_by_default?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "map_layers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      map_routes: {
        Row: {
          created_at: string | null
          created_by: string | null
          distance_meters: number | null
          duration_seconds: number | null
          id: string
          name: string
          tenant_id: string
          updated_at: string | null
          waypoints: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          distance_meters?: number | null
          duration_seconds?: number | null
          id?: string
          name: string
          tenant_id: string
          updated_at?: string | null
          waypoints?: NonNullable<Json>
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          distance_meters?: number | null
          duration_seconds?: number | null
          id?: string
          name?: string
          tenant_id?: string
          updated_at?: string | null
          waypoints?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "map_routes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      matrix_bot_logs: {
        Row: {
          created_at: string
          error_message: string | null
          event_type: string
          id: string
          message_content: string | null
          message_type: string | null
          metadata: Json | null
          response_content: string | null
          room_id: string | null
          sent_date: string | null
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          event_type: string
          id?: string
          message_content?: string | null
          message_type?: string | null
          metadata?: Json | null
          response_content?: string | null
          room_id?: string | null
          sent_date?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          error_message?: string | null
          event_type?: string
          id?: string
          message_content?: string | null
          message_type?: string | null
          metadata?: Json | null
          response_content?: string | null
          room_id?: string | null
          sent_date?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: []
      }
      matrix_credentials: {
        Row: {
          access_token: string
          created_at: string
          homeserver_url: string
          legacy_exposed: boolean
          matrix_user_id: string | null
          tenant_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          created_at?: string
          homeserver_url?: string
          legacy_exposed?: boolean
          matrix_user_id?: string | null
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token?: string
          created_at?: string
          homeserver_url?: string
          legacy_exposed?: boolean
          matrix_user_id?: string | null
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "matrix_credentials_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      matrix_morning_settings: {
        Row: {
          created_at: string
          enabled: boolean
          id: string
          include_appointments: boolean
          include_greeting: boolean
          include_weather: boolean
          send_time: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          id?: string
          include_appointments?: boolean
          include_greeting?: boolean
          include_weather?: boolean
          send_time?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          id?: string
          include_appointments?: boolean
          include_greeting?: boolean
          include_weather?: boolean
          send_time?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      matrix_revocation_outbox: {
        Row: {
          attempts: number
          claimed_at: string | null
          created_at: string
          id: string
          last_error: string | null
          reason: string
          resolved_at: string | null
          tenant_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claimed_at?: string | null
          created_at?: string
          id?: string
          last_error?: string | null
          reason?: string
          resolved_at?: string | null
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempts?: number
          claimed_at?: string | null
          created_at?: string
          id?: string
          last_error?: string | null
          reason?: string
          resolved_at?: string | null
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "matrix_revocation_outbox_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      matrix_subscriptions: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          matrix_username: string
          notification_types: string[] | null
          room_id: string
          room_name: string | null
          tenant_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          matrix_username: string
          notification_types?: string[] | null
          room_id: string
          room_name?: string | null
          tenant_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          matrix_username?: string
          notification_types?: string[] | null
          room_id?: string
          room_name?: string | null
          tenant_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "matrix_subscriptions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      matrix_widget_callback_requests: {
        Row: {
          concern: string
          created_at: string
          id: string
          matrix_event_id: string | null
          matrix_room_id: string
          preferred_time: string
          requester_name: string
          requester_phone: string
          source: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          concern: string
          created_at?: string
          id?: string
          matrix_event_id?: string | null
          matrix_room_id: string
          preferred_time: string
          requester_name: string
          requester_phone: string
          source?: string
          task_id: string
        }
        Update: {
          concern?: string
          created_at?: string
          id?: string
          matrix_event_id?: string | null
          matrix_room_id?: string
          preferred_time?: string
          requester_name?: string
          requester_phone?: string
          source?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "matrix_widget_callback_requests_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      matrix_widget_improvement_triggers: {
        Row: {
          conversation_id: string
          created_at: string
          feedback_id: string
          id: string
          matrix_event_id: string | null
          status: string
          suggested_channel: string
          tenant_id: string
          trigger_reason: string
          widget_message_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string
          feedback_id: string
          id?: string
          matrix_event_id?: string | null
          status?: string
          suggested_channel: string
          tenant_id: string
          trigger_reason?: string
          widget_message_id: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          feedback_id?: string
          id?: string
          matrix_event_id?: string | null
          status?: string
          suggested_channel?: string
          tenant_id?: string
          trigger_reason?: string
          widget_message_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "matrix_widget_improvement_triggers_feedback_id_fkey"
            columns: ["feedback_id"]
            isOneToOne: true
            referencedRelation: "matrix_widget_message_feedback"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matrix_widget_improvement_triggers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      matrix_widget_message_feedback: {
        Row: {
          conversation_id: string
          created_at: string
          feedback_context: NonNullable<Json>
          id: string
          is_helpful: boolean
          matrix_event_id: string | null
          response_role: string
          tenant_id: string
          user_id: string
          widget_message_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string
          feedback_context?: NonNullable<Json>
          id?: string
          is_helpful: boolean
          matrix_event_id?: string | null
          response_role: string
          tenant_id: string
          user_id?: string
          widget_message_id: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          feedback_context?: NonNullable<Json>
          id?: string
          is_helpful?: boolean
          matrix_event_id?: string | null
          response_role?: string
          tenant_id?: string
          user_id?: string
          widget_message_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "matrix_widget_message_feedback_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_agenda_documents: {
        Row: {
          created_at: string
          file_name: string
          file_path: string
          file_size: number | null
          file_type: string | null
          id: string
          meeting_agenda_item_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          file_path: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          meeting_agenda_item_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          file_name?: string
          file_path?: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          meeting_agenda_item_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      meeting_agenda_items: {
        Row: {
          actual_minutes: number
          assigned_to: string[] | null
          carried_over_from: string | null
          carry_over_to_next: boolean | null
          carryover_count: number
          carryover_notes: string | null
          created_at: string
          description: string | null
          duration_minutes: number | null
          file_path: string | null
          icon_config: Json | null
          id: string
          is_completed: boolean
          is_optional: boolean | null
          is_recurring: boolean
          is_visible: boolean | null
          meeting_id: string
          notes: string | null
          order_index: number
          original_meeting_date: string | null
          original_meeting_title: string | null
          parent_id: string | null
          result_html: string | null
          result_text: string | null
          source_meeting_id: string | null
          system_type: string | null
          task_id: string | null
          timer_started_at: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_minutes?: number
          assigned_to?: string[] | null
          carried_over_from?: string | null
          carry_over_to_next?: boolean | null
          carryover_count?: number
          carryover_notes?: string | null
          created_at?: string
          description?: string | null
          duration_minutes?: number | null
          file_path?: string | null
          icon_config?: Json | null
          id?: string
          is_completed?: boolean
          is_optional?: boolean | null
          is_recurring?: boolean
          is_visible?: boolean | null
          meeting_id: string
          notes?: string | null
          order_index?: number
          original_meeting_date?: string | null
          original_meeting_title?: string | null
          parent_id?: string | null
          result_html?: string | null
          result_text?: string | null
          source_meeting_id?: string | null
          system_type?: string | null
          task_id?: string | null
          timer_started_at?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          actual_minutes?: number
          assigned_to?: string[] | null
          carried_over_from?: string | null
          carry_over_to_next?: boolean | null
          carryover_count?: number
          carryover_notes?: string | null
          created_at?: string
          description?: string | null
          duration_minutes?: number | null
          file_path?: string | null
          icon_config?: Json | null
          id?: string
          is_completed?: boolean
          is_optional?: boolean | null
          is_recurring?: boolean
          is_visible?: boolean | null
          meeting_id?: string
          notes?: string | null
          order_index?: number
          original_meeting_date?: string | null
          original_meeting_title?: string | null
          parent_id?: string | null
          result_html?: string | null
          result_text?: string | null
          source_meeting_id?: string | null
          system_type?: string | null
          task_id?: string | null
          timer_started_at?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_agenda_items_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_agenda_items_parent_fk"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "meeting_agenda_items"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_participants: {
        Row: {
          created_at: string | null
          id: string
          meeting_id: string
          role: string | null
          status: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          meeting_id: string
          role?: string | null
          status?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          meeting_id?: string
          role?: string | null
          status?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_participants_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      meeting_protocol_addenda: {
        Row: {
          author_id: string
          author_name: string
          body: string
          created_at: string
          id: string
          meeting_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          author_name: string
          body: string
          created_at?: string
          id?: string
          meeting_id: string
        }
        Update: {
          author_id?: string
          author_name?: string
          body?: string
          created_at?: string
          id?: string
          meeting_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_protocol_addenda_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_protocol_details: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          approver_name: string | null
          approver_role: string | null
          attendance: NonNullable<Json>
          guests: string
          meeting_id: string
          recorder_name: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          approver_name?: string | null
          approver_role?: string | null
          attendance: NonNullable<Json>
          guests?: string
          meeting_id: string
          recorder_name: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          approver_name?: string | null
          approver_role?: string | null
          attendance?: NonNullable<Json>
          guests?: string
          meeting_id?: string
          recorder_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_protocol_details_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: true
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_templates: {
        Row: {
          auto_create_count: number | null
          created_at: string
          default_participants: string[] | null
          default_recurrence: Json | null
          default_visibility: string | null
          description: string | null
          id: string
          is_default: boolean | null
          name: string
          template_items: NonNullable<Json>
          tenant_id: string | null
          updated_at: string
          user_id: string
          version: number | null
        }
        ComputedFields: never
        Insert: {
          auto_create_count?: number | null
          created_at?: string
          default_participants?: string[] | null
          default_recurrence?: Json | null
          default_visibility?: string | null
          description?: string | null
          id?: string
          is_default?: boolean | null
          name: string
          template_items?: NonNullable<Json>
          tenant_id?: string | null
          updated_at?: string
          user_id: string
          version?: number | null
        }
        Update: {
          auto_create_count?: number | null
          created_at?: string
          default_participants?: string[] | null
          default_recurrence?: Json | null
          default_visibility?: string | null
          description?: string | null
          id?: string
          is_default?: boolean | null
          name?: string
          template_items?: NonNullable<Json>
          tenant_id?: string | null
          updated_at?: string
          user_id?: string
          version?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "meeting_templates_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      meetings: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_public: boolean | null
          is_recurring_instance: boolean | null
          location: string | null
          meeting_date: string
          meeting_time: string | null
          parent_meeting_id: string | null
          recurrence_rule: Json | null
          started_at: string | null
          status: string
          template_id: string | null
          tenant_id: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_public?: boolean | null
          is_recurring_instance?: boolean | null
          location?: string | null
          meeting_date: string
          meeting_time?: string | null
          parent_meeting_id?: string | null
          recurrence_rule?: Json | null
          started_at?: string | null
          status?: string
          template_id?: string | null
          tenant_id?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_public?: boolean | null
          is_recurring_instance?: boolean | null
          location?: string | null
          meeting_date?: string
          meeting_time?: string | null
          parent_meeting_id?: string | null
          recurrence_rule?: Json | null
          started_at?: string | null
          status?: string
          template_id?: string | null
          tenant_id?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meetings_parent_meeting_id_fkey"
            columns: ["parent_meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meetings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      message_confirmations: {
        Row: {
          confirmed_at: string
          created_at: string
          id: string
          message_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string
          created_at?: string
          id?: string
          message_id: string
          user_id: string
        }
        Update: {
          confirmed_at?: string
          created_at?: string
          id?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_confirmations_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      message_recipients: {
        Row: {
          created_at: string
          has_read: boolean
          id: string
          message_id: string
          read_at: string | null
          recipient_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          has_read?: boolean
          id?: string
          message_id: string
          read_at?: string | null
          recipient_id: string
        }
        Update: {
          created_at?: string
          has_read?: boolean
          id?: string
          message_id?: string
          read_at?: string | null
          recipient_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_recipients_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          author_id: string
          content: string
          created_at: string
          id: string
          is_for_all_users: boolean
          status: string
          tenant_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          content: string
          created_at?: string
          id?: string
          is_for_all_users?: boolean
          status?: string
          tenant_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          content?: string
          created_at?: string
          id?: string
          is_for_all_users?: boolean
          status?: string
          tenant_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      ministry_history_changes: {
        Row: {
          after_data: NonNullable<Json>
          before_data: Json | null
          changed_at: string
          changed_by: string | null
          entry_id: string
          id: string
          revision: number
        }
        ComputedFields: never
        Insert: {
          after_data: NonNullable<Json>
          before_data?: Json | null
          changed_at?: string
          changed_by?: string | null
          entry_id: string
          id?: string
          revision: number
        }
        Update: {
          after_data?: NonNullable<Json>
          before_data?: Json | null
          changed_at?: string
          changed_by?: string | null
          entry_id?: string
          id?: string
          revision?: number
        }
        Relationships: [
          {
            foreignKeyName: "ministry_history_changes_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "ministry_history_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      ministry_history_entries: {
        Row: {
          assignment_confirmed: boolean
          citation: string
          ends_on: string | null
          id: string
          kind: string
          line_id: string | null
          name: string
          note: string | null
          office: string | null
          party: string | null
          revision: number
          source_detail: string | null
          source_url: string | null
          source_verified: boolean
          starts_on: string
        }
        ComputedFields: never
        Insert: {
          assignment_confirmed?: boolean
          citation: string
          ends_on?: string | null
          id?: string
          kind: string
          line_id?: string | null
          name: string
          note?: string | null
          office?: string | null
          party?: string | null
          revision?: number
          source_detail?: string | null
          source_url?: string | null
          source_verified?: boolean
          starts_on: string
        }
        Update: {
          assignment_confirmed?: boolean
          citation?: string
          ends_on?: string | null
          id?: string
          kind?: string
          line_id?: string | null
          name?: string
          note?: string | null
          office?: string | null
          party?: string | null
          revision?: number
          source_detail?: string | null
          source_url?: string | null
          source_verified?: boolean
          starts_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "ministry_history_entries_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "ministry_history_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      ministry_history_lines: {
        Row: {
          id: string
          label: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          label: string
        }
        Update: {
          id?: string
          label?: string
        }
        Relationships: []
      }
      ministry_history_links: {
        Row: {
          effective_on: string
          note: string
          predecessor_id: string
          successor_id: string
        }
        ComputedFields: never
        Insert: {
          effective_on: string
          note: string
          predecessor_id: string
          successor_id: string
        }
        Update: {
          effective_on?: string
          note?: string
          predecessor_id?: string
          successor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ministry_history_links_predecessor_id_fkey"
            columns: ["predecessor_id"]
            isOneToOne: false
            referencedRelation: "ministry_history_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ministry_history_links_successor_id_fkey"
            columns: ["successor_id"]
            isOneToOne: false
            referencedRelation: "ministry_history_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      mobile_push_tokens: {
        Row: {
          app_version: string | null
          created_at: string
          device_id: string | null
          id: string
          is_active: boolean
          last_seen_at: string
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          created_at?: string
          device_id?: string | null
          id?: string
          is_active?: boolean
          last_seen_at?: string
          platform: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          app_version?: string | null
          created_at?: string
          device_id?: string | null
          id?: string
          is_active?: boolean
          last_seen_at?: string
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      news_article_states: {
        Row: {
          article_id: string
          created_at: string
          is_read: boolean
          is_saved: boolean
          read_at: string | null
          saved_at: string | null
          tenant_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          article_id: string
          created_at?: string
          is_read?: boolean
          is_saved?: boolean
          read_at?: string | null
          saved_at?: string | null
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          article_id?: string
          created_at?: string
          is_read?: boolean
          is_saved?: boolean
          read_at?: string | null
          saved_at?: string | null
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "news_article_states_article_fkey"
            columns: ["tenant_id", "article_id"]
            isOneToOne: false
            referencedRelation: "news_articles"
            referencedColumns: ["tenant_id", "article_id"]
          },
          {
            foreignKeyName: "news_article_states_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      news_articles: {
        Row: {
          article_id: string
          category: string
          description: string | null
          first_seen_at: string
          guid: string | null
          image_url: string | null
          last_seen_at: string
          link: string
          pub_date: string | null
          source: string
          tenant_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          article_id: string
          category?: string
          description?: string | null
          first_seen_at?: string
          guid?: string | null
          image_url?: string | null
          last_seen_at?: string
          link: string
          pub_date?: string | null
          source: string
          tenant_id: string
          title: string
        }
        Update: {
          article_id?: string
          category?: string
          description?: string | null
          first_seen_at?: string
          guid?: string | null
          image_url?: string | null
          last_seen_at?: string
          link?: string
          pub_date?: string | null
          source?: string
          tenant_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "news_articles_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      news_email_templates: {
        Row: {
          closing: string
          created_at: string
          greeting: string
          id: string
          introduction: string
          signature: string
          subject: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          closing?: string
          created_at?: string
          greeting?: string
          id?: string
          introduction?: string
          signature?: string
          subject?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          closing?: string
          created_at?: string
          greeting?: string
          id?: string
          introduction?: string
          signature?: string
          subject?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "news_email_templates_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_deliveries: {
        Row: {
          attempts: number
          channel: string
          claim_token: string | null
          claimed_at: string | null
          created_at: string
          dispatch_requested_at: string | null
          failed_at: string | null
          id: string
          last_error: string | null
          next_attempt_at: string
          notification_id: string
          provider_message_id: string | null
          provider_status: string | null
          receipt_checked_at: string | null
          receipt_claim_token: string | null
          receipt_status: string | null
          sent_at: string | null
          status: string
          target_id: string
          tenant_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          channel: string
          claim_token?: string | null
          claimed_at?: string | null
          created_at?: string
          dispatch_requested_at?: string | null
          failed_at?: string | null
          id?: string
          last_error?: string | null
          next_attempt_at?: string
          notification_id: string
          provider_message_id?: string | null
          provider_status?: string | null
          receipt_checked_at?: string | null
          receipt_claim_token?: string | null
          receipt_status?: string | null
          sent_at?: string | null
          status?: string
          target_id: string
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempts?: number
          channel?: string
          claim_token?: string | null
          claimed_at?: string | null
          created_at?: string
          dispatch_requested_at?: string | null
          failed_at?: string | null
          id?: string
          last_error?: string | null
          next_attempt_at?: string
          notification_id?: string
          provider_message_id?: string | null
          provider_status?: string | null
          receipt_checked_at?: string | null
          receipt_claim_token?: string | null
          receipt_status?: string | null
          sent_at?: string | null
          status?: string
          target_id?: string
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_deliveries_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_deliveries_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_navigation_mapping: {
        Row: {
          created_at: string
          id: string
          navigation_context: string
          notification_type_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          navigation_context: string
          notification_type_name: string
        }
        Update: {
          created_at?: string
          id?: string
          navigation_context?: string
          notification_type_name?: string
        }
        Relationships: []
      }
      notification_types: {
        Row: {
          category: string | null
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          label: string
          name: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          label: string
          name: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          category?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          label?: string
          name?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_types_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          data: Json | null
          expires_at: string | null
          id: string
          is_pushed: boolean
          is_read: boolean
          message: string
          navigation_context: string | null
          notification_type_id: string
          priority: string
          push_catchup_sent_at: string | null
          push_deferred_until: string | null
          push_sent_at: string | null
          read_at: string | null
          tenant_id: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: Json | null
          expires_at?: string | null
          id?: string
          is_pushed?: boolean
          is_read?: boolean
          message: string
          navigation_context?: string | null
          notification_type_id: string
          priority?: string
          push_catchup_sent_at?: string | null
          push_deferred_until?: string | null
          push_sent_at?: string | null
          read_at?: string | null
          tenant_id?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          data?: Json | null
          expires_at?: string | null
          id?: string
          is_pushed?: boolean
          is_read?: boolean
          message?: string
          navigation_context?: string | null
          notification_type_id?: string
          priority?: string
          push_catchup_sent_at?: string | null
          push_deferred_until?: string | null
          push_sent_at?: string | null
          read_at?: string | null
          tenant_id?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_notification_type_id_fkey"
            columns: ["notification_type_id"]
            isOneToOne: false
            referencedRelation: "notification_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      office_debrief_state: {
        Row: {
          confirmed_at: string | null
          due_on: string | null
          entered_by: string | null
          feedback_id: string
          handled_at: string | null
          promise: string | null
          question: string | null
          source: string | null
          spoken_seconds: number | null
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string | null
          due_on?: string | null
          entered_by?: string | null
          feedback_id: string
          handled_at?: string | null
          promise?: string | null
          question?: string | null
          source?: string | null
          spoken_seconds?: number | null
        }
        Update: {
          confirmed_at?: string | null
          due_on?: string | null
          entered_by?: string | null
          feedback_id?: string
          handled_at?: string | null
          promise?: string | null
          question?: string | null
          source?: string | null
          spoken_seconds?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "office_debrief_state_feedback_id_fkey"
            columns: ["feedback_id"]
            isOneToOne: true
            referencedRelation: "appointment_feedback"
            referencedColumns: ["id"]
          },
        ]
      }
      parliament_protocols: {
        Row: {
          created_at: string
          file_path: string
          file_size: number | null
          id: string
          legislature_period: string
          original_filename: string
          processing_error_message: string | null
          processing_status: string
          protocol_date: string
          raw_text: string | null
          session_number: string
          structured_data: Json | null
          tenant_id: string
          updated_at: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_path: string
          file_size?: number | null
          id?: string
          legislature_period: string
          original_filename: string
          processing_error_message?: string | null
          processing_status?: string
          protocol_date: string
          raw_text?: string | null
          session_number: string
          structured_data?: Json | null
          tenant_id: string
          updated_at?: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          file_path?: string
          file_size?: number | null
          id?: string
          legislature_period?: string
          original_filename?: string
          processing_error_message?: string | null
          processing_status?: string
          protocol_date?: string
          raw_text?: string | null
          session_number?: string
          structured_data?: Json | null
          tenant_id?: string
          updated_at?: string
          uploaded_by?: string
        }
        Relationships: []
      }
      parlis_deputy_mandates: {
        Row: {
          legislature: number
          mandate_id: string
          vorgangs_id: string
        }
        ComputedFields: never
        Insert: {
          legislature: number
          mandate_id: string
          vorgangs_id: string
        }
        Update: {
          legislature?: number
          mandate_id?: string
          vorgangs_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "parlis_deputy_mandates_legislature_vorgangs_id_fkey"
            columns: ["legislature", "vorgangs_id"]
            isOneToOne: false
            referencedRelation: "parlis_proceedings"
            referencedColumns: ["legislature", "vorgangs_id"]
          },
          {
            foreignKeyName: "parlis_deputy_mandates_mandate_id_fkey"
            columns: ["mandate_id"]
            isOneToOne: false
            referencedRelation: "election_history_mandates"
            referencedColumns: ["id"]
          },
        ]
      }
      parlis_ministry_assignments: {
        Row: {
          legislature: number
          line_id: string | null
          ressort: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          legislature: number
          line_id?: string | null
          ressort: string
          tenant_id: string
        }
        Update: {
          legislature?: number
          line_id?: string | null
          ressort?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "parlis_ministry_assignments_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "parlis_ministry_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parlis_ministry_assignments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      parlis_ministry_lines: {
        Row: {
          id: string
          label: string
        }
        ComputedFields: never
        Insert: {
          id: string
          label: string
        }
        Update: {
          id?: string
          label?: string
        }
        Relationships: []
      }
      parlis_ministry_suggestions: {
        Row: {
          legislature: number
          line_id: string
          ressort: string
        }
        ComputedFields: never
        Insert: {
          legislature: number
          line_id: string
          ressort: string
        }
        Update: {
          legislature?: number
          line_id?: string
          ressort?: string
        }
        Relationships: [
          {
            foreignKeyName: "parlis_ministry_suggestions_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "parlis_ministry_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      parlis_ministry_topics: {
        Row: {
          line_id: string
          tenant_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          line_id: string
          tenant_id: string
          topic_id: string
        }
        Update: {
          line_id?: string
          tenant_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "parlis_ministry_topics_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "parlis_ministry_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parlis_ministry_topics_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parlis_ministry_topics_tenant_id_topic_id_fkey"
            columns: ["tenant_id", "topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      parlis_proceedings: {
        Row: {
          datum: string | null
          deskriptoren: string
          dokument_url: string
          dokumentnummer_intern: string
          drucksache: string
          id: string
          legislature: number
          pdf_url: string
          ressort: string
          titel: string
          urheber: string
          vorgang_text: string
          vorgangs_id: string
          vorgangstyp: string
        }
        ComputedFields: never
        Insert: {
          datum?: string | null
          deskriptoren: string
          dokument_url: string
          dokumentnummer_intern: string
          drucksache: string
          id: string
          legislature: number
          pdf_url: string
          ressort: string
          titel: string
          urheber: string
          vorgang_text: string
          vorgangs_id: string
          vorgangstyp: string
        }
        Update: {
          datum?: string | null
          deskriptoren?: string
          dokument_url?: string
          dokumentnummer_intern?: string
          drucksache?: string
          id?: string
          legislature?: number
          pdf_url?: string
          ressort?: string
          titel?: string
          urheber?: string
          vorgang_text?: string
          vorgangs_id?: string
          vorgangstyp?: string
        }
        Relationships: []
      }
      party_associations: {
        Row: {
          address_city: string | null
          address_number: string | null
          address_postal_code: string | null
          address_street: string | null
          administrative_boundaries: Json | null
          contact_info: Json | null
          coverage_areas: Json | null
          created_at: string
          email: string | null
          full_address: string | null
          id: string
          name: string
          party_name: string
          party_type: string
          phone: string | null
          social_media: Json | null
          tenant_id: string
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          address_city?: string | null
          address_number?: string | null
          address_postal_code?: string | null
          address_street?: string | null
          administrative_boundaries?: Json | null
          contact_info?: Json | null
          coverage_areas?: Json | null
          created_at?: string
          email?: string | null
          full_address?: string | null
          id?: string
          name: string
          party_name?: string
          party_type?: string
          phone?: string | null
          social_media?: Json | null
          tenant_id: string
          updated_at?: string
          website?: string | null
        }
        Update: {
          address_city?: string | null
          address_number?: string | null
          address_postal_code?: string | null
          address_street?: string | null
          administrative_boundaries?: Json | null
          contact_info?: Json | null
          coverage_areas?: Json | null
          created_at?: string
          email?: string | null
          full_address?: string | null
          id?: string
          name?: string
          party_name?: string
          party_type?: string
          phone?: string | null
          social_media?: Json | null
          tenant_id?: string
          updated_at?: string
          website?: string | null
        }
        Relationships: []
      }
      planning_item_comments: {
        Row: {
          content: string
          created_at: string
          id: string
          planning_item_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          planning_item_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          planning_item_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      planning_item_documents: {
        Row: {
          created_at: string
          file_name: string
          file_path: string
          file_size: number | null
          file_type: string | null
          id: string
          planning_item_id: string
          tenant_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          file_path: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          planning_item_id: string
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          file_name?: string
          file_path?: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          planning_item_id?: string
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "planning_item_documents_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      planning_item_subtasks: {
        Row: {
          assigned_to: string | null
          completed_at: string | null
          created_at: string
          description: string
          due_date: string | null
          id: string
          is_completed: boolean
          order_index: number
          planning_item_id: string
          result_text: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          completed_at?: string | null
          created_at?: string
          description: string
          due_date?: string | null
          id?: string
          is_completed?: boolean
          order_index?: number
          planning_item_id: string
          result_text?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          assigned_to?: string | null
          completed_at?: string | null
          created_at?: string
          description?: string
          due_date?: string | null
          id?: string
          is_completed?: boolean
          order_index?: number
          planning_item_id?: string
          result_text?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      planning_templates: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          template_items: NonNullable<Json>
          tenant_id: string | null
          updated_at: string
          user_id: string
          version: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          template_items?: NonNullable<Json>
          tenant_id?: string | null
          updated_at?: string
          user_id: string
          version?: number | null
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          template_items?: NonNullable<Json>
          tenant_id?: string | null
          updated_at?: string
          user_id?: string
          version?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "planning_templates_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      poll_notifications: {
        Row: {
          attempt: number
          created_at: string
          dedupe_key: string | null
          id: string
          is_sent: boolean
          last_error: string | null
          next_attempt_at: string
          notification_type: string
          participant_id: string
          poll_id: string
          send_attempts: number
          sent_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempt?: number
          created_at?: string
          dedupe_key?: string | null
          id?: string
          is_sent?: boolean
          last_error?: string | null
          next_attempt_at?: string
          notification_type: string
          participant_id: string
          poll_id: string
          send_attempts?: number
          sent_at?: string | null
        }
        Update: {
          attempt?: number
          created_at?: string
          dedupe_key?: string | null
          id?: string
          is_sent?: boolean
          last_error?: string | null
          next_attempt_at?: string
          notification_type?: string
          participant_id?: string
          poll_id?: string
          send_attempts?: number
          sent_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "poll_notifications_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "poll_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "poll_notifications_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "appointment_polls"
            referencedColumns: ["id"]
          },
        ]
      }
      poll_participants: {
        Row: {
          created_at: string
          email: string
          id: string
          is_external: boolean
          name: string | null
          poll_id: string
          token: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          is_external?: boolean
          name?: string | null
          poll_id: string
          token?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          is_external?: boolean
          name?: string | null
          poll_id?: string
          token?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "poll_participants_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "appointment_polls"
            referencedColumns: ["id"]
          },
        ]
      }
      poll_responses: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          participant_id: string
          poll_id: string
          status: string
          time_slot_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          participant_id: string
          poll_id: string
          status: string
          time_slot_id: string
          updated_at?: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          participant_id?: string
          poll_id?: string
          status?: string
          time_slot_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "poll_responses_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "poll_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "poll_responses_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "appointment_polls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "poll_responses_time_slot_id_fkey"
            columns: ["time_slot_id"]
            isOneToOne: false
            referencedRelation: "poll_time_slots"
            referencedColumns: ["id"]
          },
        ]
      }
      poll_time_slots: {
        Row: {
          created_at: string
          end_time: string
          id: string
          order_index: number
          poll_id: string
          start_time: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_time: string
          id?: string
          order_index?: number
          poll_id: string
          start_time: string
        }
        Update: {
          created_at?: string
          end_time?: string
          id?: string
          order_index?: number
          poll_id?: string
          start_time?: string
        }
        Relationships: [
          {
            foreignKeyName: "poll_time_slots_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "appointment_polls"
            referencedColumns: ["id"]
          },
        ]
      }
      poll_versions: {
        Row: {
          changes_summary: string | null
          created_at: string
          created_by: string
          deadline: string | null
          description: string | null
          id: string
          poll_id: string
          title: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          changes_summary?: string | null
          created_at?: string
          created_by: string
          deadline?: string | null
          description?: string | null
          id?: string
          poll_id: string
          title: string
          version_number?: number
        }
        Update: {
          changes_summary?: string | null
          created_at?: string
          created_by?: string
          deadline?: string | null
          description?: string | null
          id?: string
          poll_id?: string
          title?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "poll_versions_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "appointment_polls"
            referencedColumns: ["id"]
          },
        ]
      }
      pomodoro_sessions: {
        Row: {
          completed_at: string | null
          created_at: string
          duration_minutes: number
          id: string
          is_completed: boolean | null
          notes: string | null
          session_type: string | null
          started_at: string
          task_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          duration_minutes?: number
          id?: string
          is_completed?: boolean | null
          notes?: string | null
          session_type?: string | null
          started_at?: string
          task_id?: string | null
          user_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          duration_minutes?: number
          id?: string
          is_completed?: boolean | null
          notes?: string | null
          session_type?: string | null
          started_at?: string
          task_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      preparation_templates: {
        Row: {
          anlasstyp: string | null
          checklist_items: NonNullable<Json>
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_global: boolean
          name: string
          preparation_data: NonNullable<Json>
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          anlasstyp?: string | null
          checklist_items?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_global?: boolean
          name: string
          preparation_data?: NonNullable<Json>
          tenant_id: string
          updated_at?: string
        }
        Update: {
          anlasstyp?: string | null
          checklist_items?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_global?: boolean
          name?: string
          preparation_data?: NonNullable<Json>
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      press_releases: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          content: string
          content_html: string | null
          content_nodes: Json | null
          created_at: string
          created_by: string
          email_sent_at: string | null
          email_sent_by: string | null
          excerpt: string | null
          feature_image_url: string | null
          ghost_post_id: string | null
          ghost_post_url: string | null
          id: string
          meta_description: string | null
          meta_title: string | null
          published_at: string | null
          published_by: string | null
          revision_comment: string | null
          revision_requested_at: string | null
          revision_requested_by: string | null
          slug: string | null
          status: string
          submitted_at: string | null
          submitted_by: string | null
          tags: string[] | null
          tenant_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          content?: string
          content_html?: string | null
          content_nodes?: Json | null
          created_at?: string
          created_by: string
          email_sent_at?: string | null
          email_sent_by?: string | null
          excerpt?: string | null
          feature_image_url?: string | null
          ghost_post_id?: string | null
          ghost_post_url?: string | null
          id?: string
          meta_description?: string | null
          meta_title?: string | null
          published_at?: string | null
          published_by?: string | null
          revision_comment?: string | null
          revision_requested_at?: string | null
          revision_requested_by?: string | null
          slug?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          tags?: string[] | null
          tenant_id: string
          title: string
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          content?: string
          content_html?: string | null
          content_nodes?: Json | null
          created_at?: string
          created_by?: string
          email_sent_at?: string | null
          email_sent_by?: string | null
          excerpt?: string | null
          feature_image_url?: string | null
          ghost_post_id?: string | null
          ghost_post_url?: string | null
          id?: string
          meta_description?: string | null
          meta_title?: string | null
          published_at?: string | null
          published_by?: string | null
          revision_comment?: string | null
          revision_requested_at?: string | null
          revision_requested_by?: string | null
          slug?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          tags?: string[] | null
          tenant_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "press_releases_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          badge_color: string | null
          bio: string | null
          created_at: string
          dashboard_cover_image_attribution: Json | null
          dashboard_cover_image_position: string | null
          dashboard_cover_image_url: string | null
          display_name: string | null
          id: string
          matrix_homeserver_url: string | null
          matrix_user_id: string | null
          mobile_phone: string | null
          office_phone: string | null
          tenant_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          badge_color?: string | null
          bio?: string | null
          created_at?: string
          dashboard_cover_image_attribution?: Json | null
          dashboard_cover_image_position?: string | null
          dashboard_cover_image_url?: string | null
          display_name?: string | null
          id?: string
          matrix_homeserver_url?: string | null
          matrix_user_id?: string | null
          mobile_phone?: string | null
          office_phone?: string | null
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          badge_color?: string | null
          bio?: string | null
          created_at?: string
          dashboard_cover_image_attribution?: Json | null
          dashboard_cover_image_position?: string | null
          dashboard_cover_image_url?: string | null
          display_name?: string | null
          id?: string
          matrix_homeserver_url?: string | null
          matrix_user_id?: string | null
          mobile_phone?: string | null
          office_phone?: string | null
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      protocol_agenda_items: {
        Row: {
          agenda_number: string
          created_at: string
          description: string | null
          drucksachen: Json | null
          end_time: string | null
          id: string
          item_type: string | null
          page_number: number | null
          protocol_id: string
          speakers: Json | null
          start_time: string | null
          subentries: Json | null
          title: string
        }
        ComputedFields: never
        Insert: {
          agenda_number: string
          created_at?: string
          description?: string | null
          drucksachen?: Json | null
          end_time?: string | null
          id?: string
          item_type?: string | null
          page_number?: number | null
          protocol_id: string
          speakers?: Json | null
          start_time?: string | null
          subentries?: Json | null
          title: string
        }
        Update: {
          agenda_number?: string
          created_at?: string
          description?: string | null
          drucksachen?: Json | null
          end_time?: string | null
          id?: string
          item_type?: string | null
          page_number?: number | null
          protocol_id?: string
          speakers?: Json | null
          start_time?: string | null
          subentries?: Json | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "protocol_agenda_items_protocol_id_fkey"
            columns: ["protocol_id"]
            isOneToOne: false
            referencedRelation: "parliament_protocols"
            referencedColumns: ["id"]
          },
        ]
      }
      protocol_sessions: {
        Row: {
          created_at: string
          id: string
          notes: string | null
          page_number: number | null
          protocol_id: string
          session_type: string
          timestamp: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          notes?: string | null
          page_number?: number | null
          protocol_id: string
          session_type: string
          timestamp: string
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string | null
          page_number?: number | null
          protocol_id?: string
          session_type?: string
          timestamp?: string
        }
        Relationships: [
          {
            foreignKeyName: "protocol_sessions_protocol_id_fkey"
            columns: ["protocol_id"]
            isOneToOne: false
            referencedRelation: "parliament_protocols"
            referencedColumns: ["id"]
          },
        ]
      }
      protocol_speeches: {
        Row: {
          agenda_item_id: string | null
          created_at: string
          end_time: string | null
          events: Json | null
          events_flat: Json | null
          id: string
          index: number | null
          page_number: number | null
          protocol_id: string
          speaker_name: string
          speaker_party: string | null
          speaker_role: string | null
          speech_content: string
          speech_type: string | null
          start_time: string | null
        }
        ComputedFields: never
        Insert: {
          agenda_item_id?: string | null
          created_at?: string
          end_time?: string | null
          events?: Json | null
          events_flat?: Json | null
          id?: string
          index?: number | null
          page_number?: number | null
          protocol_id: string
          speaker_name: string
          speaker_party?: string | null
          speaker_role?: string | null
          speech_content: string
          speech_type?: string | null
          start_time?: string | null
        }
        Update: {
          agenda_item_id?: string | null
          created_at?: string
          end_time?: string | null
          events?: Json | null
          events_flat?: Json | null
          id?: string
          index?: number | null
          page_number?: number | null
          protocol_id?: string
          speaker_name?: string
          speaker_party?: string | null
          speaker_role?: string | null
          speech_content?: string
          speech_type?: string | null
          start_time?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "protocol_speeches_agenda_item_id_fkey"
            columns: ["agenda_item_id"]
            isOneToOne: false
            referencedRelation: "protocol_agenda_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "protocol_speeches_protocol_id_fkey"
            columns: ["protocol_id"]
            isOneToOne: false
            referencedRelation: "parliament_protocols"
            referencedColumns: ["id"]
          },
        ]
      }
      public_holidays: {
        Row: {
          created_at: string
          holiday_date: string
          id: string
          is_nationwide: boolean | null
          name: string
          state: string | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          holiday_date: string
          id?: string
          is_nationwide?: boolean | null
          name: string
          state?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          holiday_date?: string
          id?: string
          is_nationwide?: boolean | null
          name?: string
          state?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "public_holidays_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth_key: string
          created_at: string
          device_id: string | null
          endpoint: string
          id: string
          is_active: boolean
          p256dh_key: string
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth_key: string
          created_at?: string
          device_id?: string | null
          endpoint: string
          id?: string
          is_active?: boolean
          p256dh_key: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth_key?: string
          created_at?: string
          device_id?: string | null
          endpoint?: string
          id?: string
          is_active?: boolean
          p256dh_key?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      quick_note_global_shares: {
        Row: {
          created_at: string
          id: string
          permission_type: string
          shared_with_user_id: string
          tenant_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          permission_type?: string
          shared_with_user_id: string
          tenant_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          permission_type?: string
          shared_with_user_id?: string
          tenant_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quick_note_global_shares_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      quick_note_shares: {
        Row: {
          created_at: string
          id: string
          note_id: string
          permission_type: string
          shared_by_user_id: string
          shared_with_user_id: string
          tenant_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          note_id: string
          permission_type?: string
          shared_by_user_id: string
          shared_with_user_id: string
          tenant_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          note_id?: string
          permission_type?: string
          shared_by_user_id?: string
          shared_with_user_id?: string
          tenant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quick_note_shares_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "quick_notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quick_note_shares_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      quick_note_topic_mention_deliveries: {
        Row: {
          note_id: string
          notified_at: string
          tenant_id: string
          topic_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          note_id: string
          notified_at?: string
          tenant_id: string
          topic_id: string
          user_id: string
        }
        Update: {
          note_id?: string
          notified_at?: string
          tenant_id?: string
          topic_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quick_note_topic_mention_deliveries_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "quick_notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quick_note_topic_mention_deliveries_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quick_note_topic_mention_deliveries_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      quick_note_versions: {
        Row: {
          content: string
          created_at: string | null
          id: string
          note_id: string
          tenant_id: string | null
          title: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string | null
          id?: string
          note_id: string
          tenant_id?: string | null
          title?: string | null
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string | null
          id?: string
          note_id?: string
          tenant_id?: string | null
          title?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quick_note_versions_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "quick_notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quick_note_versions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      quick_note_write_receipts: {
        Row: {
          created_at: string
          note_id: string
          operation_id: string
          result: NonNullable<Json>
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          note_id: string
          operation_id: string
          result: NonNullable<Json>
          tenant_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          note_id?: string
          operation_id?: string
          result?: NonNullable<Json>
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quick_note_write_receipts_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "quick_notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quick_note_write_receipts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      quick_notes: {
        Row: {
          added_to_meeting_at: string | null
          archived_at: string | null
          case_item_id: string | null
          category: string | null
          color: string | null
          color_full_card: boolean | null
          content: string
          created_at: string
          decision_archived_info: Json | null
          decision_id: string | null
          deleted_at: string | null
          follow_up_date: string | null
          id: string
          is_archived: boolean | null
          is_pinned: boolean | null
          jour_fixe_reserved_meeting_id: string | null
          meeting_archived_info: Json | null
          meeting_id: string | null
          meeting_result: string | null
          pending_for_jour_fixe: boolean | null
          permanent_delete_at: string | null
          priority_level: number | null
          revision: number
          search: unknown
          tags: string[] | null
          task_archived_info: Json | null
          task_id: string | null
          tenant_id: string | null
          title: string | null
          topic_backlog_id: string | null
          updated_at: string
          user_id: string
          quick_note_list_row: Json | null
        }
        ComputedFields: "quick_note_list_row"
        Insert: {
          added_to_meeting_at?: string | null
          archived_at?: string | null
          case_item_id?: string | null
          category?: string | null
          color?: string | null
          color_full_card?: boolean | null
          content: string
          created_at?: string
          decision_archived_info?: Json | null
          decision_id?: string | null
          deleted_at?: string | null
          follow_up_date?: string | null
          id?: string
          is_archived?: boolean | null
          is_pinned?: boolean | null
          jour_fixe_reserved_meeting_id?: string | null
          meeting_archived_info?: Json | null
          meeting_id?: string | null
          meeting_result?: string | null
          pending_for_jour_fixe?: boolean | null
          permanent_delete_at?: string | null
          priority_level?: number | null
          revision?: number
          search?: never
          tags?: string[] | null
          task_archived_info?: Json | null
          task_id?: string | null
          tenant_id?: string | null
          title?: string | null
          topic_backlog_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          added_to_meeting_at?: string | null
          archived_at?: string | null
          case_item_id?: string | null
          category?: string | null
          color?: string | null
          color_full_card?: boolean | null
          content?: string
          created_at?: string
          decision_archived_info?: Json | null
          decision_id?: string | null
          deleted_at?: string | null
          follow_up_date?: string | null
          id?: string
          is_archived?: boolean | null
          is_pinned?: boolean | null
          jour_fixe_reserved_meeting_id?: string | null
          meeting_archived_info?: Json | null
          meeting_id?: string | null
          meeting_result?: string | null
          pending_for_jour_fixe?: boolean | null
          permanent_delete_at?: string | null
          priority_level?: number | null
          revision?: number
          search?: never
          tags?: string[] | null
          task_archived_info?: Json | null
          task_id?: string | null
          tenant_id?: string | null
          title?: string | null
          topic_backlog_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quick_notes_case_item_id_fkey"
            columns: ["case_item_id"]
            isOneToOne: false
            referencedRelation: "case_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quick_notes_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quick_notes_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quick_notes_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quick_notes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quick_notes_topic_backlog_id_fkey"
            columns: ["topic_backlog_id"]
            isOneToOne: false
            referencedRelation: "topic_backlog"
            referencedColumns: ["id"]
          },
        ]
      }
      regions: {
        Row: {
          election_district_id: string | null
          id: string
          is_active: boolean
          kind: string
          name: string
          order_index: number
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          election_district_id?: string | null
          id?: string
          is_active?: boolean
          kind: string
          name: string
          order_index?: number
          tenant_id: string
        }
        Update: {
          election_district_id?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          name?: string
          order_index?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "regions_election_district_id_fkey"
            columns: ["election_district_id"]
            isOneToOne: false
            referencedRelation: "election_districts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "regions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      rls_policy_snapshot_20261124: {
        Row: {
          captured_at: string
          cmd: string
          id: number
          permissive: string
          policy_name: unknown
          qual: string | null
          roles: unknown[]
          schema_name: unknown
          table_name: unknown
          with_check: string | null
        }
        ComputedFields: never
        Insert: {
          captured_at?: string
          cmd: string
          id?: never
          permissive: string
          policy_name: unknown
          qual?: string | null
          roles: unknown[]
          schema_name: unknown
          table_name: unknown
          with_check?: string | null
        }
        Update: {
          captured_at?: string
          cmd?: string
          id?: never
          permissive?: string
          policy_name?: unknown
          qual?: string | null
          roles?: unknown[]
          schema_name?: unknown
          table_name?: unknown
          with_check?: string | null
        }
        Relationships: []
      }
      routine_package_runs: {
        Row: {
          annual_task_id: string | null
          created_at: string
          employee_lifecycle_id: string | null
          finish_day: string
          hr_direction: string | null
          hr_template_id: string | null
          hr_template_revision: number | null
          id: string
          rule_id: string | null
          start_day: string
          task_id: string
          tenant_id: string
          year: number
        }
        ComputedFields: never
        Insert: {
          annual_task_id?: string | null
          created_at?: string
          employee_lifecycle_id?: string | null
          finish_day: string
          hr_direction?: string | null
          hr_template_id?: string | null
          hr_template_revision?: number | null
          id?: string
          rule_id?: string | null
          start_day: string
          task_id: string
          tenant_id: string
          year: number
        }
        Update: {
          annual_task_id?: string | null
          created_at?: string
          employee_lifecycle_id?: string | null
          finish_day?: string
          hr_direction?: string | null
          hr_template_id?: string | null
          hr_template_revision?: number | null
          id?: string
          rule_id?: string | null
          start_day?: string
          task_id?: string
          tenant_id?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "hr_run_lifecycle_tenant_fk"
            columns: ["tenant_id", "employee_lifecycle_id"]
            isOneToOne: false
            referencedRelation: "employee_lifecycle"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "routine_package_runs_annual_task_id_fkey"
            columns: ["annual_task_id"]
            isOneToOne: false
            referencedRelation: "annual_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routine_package_runs_hr_template_id_fkey"
            columns: ["hr_template_id"]
            isOneToOne: false
            referencedRelation: "employee_hr_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routine_package_runs_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "automation_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routine_package_runs_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: true
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routine_package_runs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      routine_package_steps: {
        Row: {
          approval_id: string | null
          approver_id: string | null
          assignee_id: string
          attempts: number
          completed_at: string | null
          deadline_basis: string
          deadline_offset: number
          due_day: string | null
          entity_id: string | null
          error_message: string | null
          hr_anchor_day: string | null
          hr_evidence_kind: string
          hr_phase: string | null
          id: string
          is_mandatory: boolean
          kind: string
          nominal_approver_id: string | null
          nominal_assignee_id: string
          position: number
          release: string
          run_id: string
          status: string
          title: string
          use_deputy: boolean
        }
        ComputedFields: never
        Insert: {
          approval_id?: string | null
          approver_id?: string | null
          assignee_id: string
          attempts?: number
          completed_at?: string | null
          deadline_basis?: string
          deadline_offset: number
          due_day?: string | null
          entity_id?: string | null
          error_message?: string | null
          hr_anchor_day?: string | null
          hr_evidence_kind?: string
          hr_phase?: string | null
          id?: string
          is_mandatory?: boolean
          kind: string
          nominal_approver_id?: string | null
          nominal_assignee_id: string
          position: number
          release: string
          run_id: string
          status?: string
          title: string
          use_deputy?: boolean
        }
        Update: {
          approval_id?: string | null
          approver_id?: string | null
          assignee_id?: string
          attempts?: number
          completed_at?: string | null
          deadline_basis?: string
          deadline_offset?: number
          due_day?: string | null
          entity_id?: string | null
          error_message?: string | null
          hr_anchor_day?: string | null
          hr_evidence_kind?: string
          hr_phase?: string | null
          id?: string
          is_mandatory?: boolean
          kind?: string
          nominal_approver_id?: string | null
          nominal_assignee_id?: string
          position?: number
          release?: string
          run_id?: string
          status?: string
          title?: string
          use_deputy?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "routine_package_steps_approval_id_fkey"
            columns: ["approval_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routine_package_steps_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "routine_package_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      rss_cache: {
        Row: {
          cache_key: string
          content: NonNullable<Json>
          created_at: string | null
          expires_at: string
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          content: NonNullable<Json>
          created_at?: string | null
          expires_at: string
        }
        Update: {
          cache_key?: string
          content?: NonNullable<Json>
          created_at?: string | null
          expires_at?: string
        }
        Relationships: []
      }
      rss_settings: {
        Row: {
          articles_per_feed: number
          created_at: string
          id: string
          refresh_interval_minutes: number
          tenant_id: string
          timeout_seconds: number
          total_articles_limit: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          articles_per_feed?: number
          created_at?: string
          id?: string
          refresh_interval_minutes?: number
          tenant_id: string
          timeout_seconds?: number
          total_articles_limit?: number
          updated_at?: string
        }
        Update: {
          articles_per_feed?: number
          created_at?: string
          id?: string
          refresh_interval_minutes?: number
          tenant_id?: string
          timeout_seconds?: number
          total_articles_limit?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rss_settings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      rss_sources: {
        Row: {
          category: string
          created_at: string
          created_by: string
          id: string
          is_active: boolean
          name: string
          order_index: number
          tenant_id: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          created_by: string
          id?: string
          is_active?: boolean
          name: string
          order_index?: number
          tenant_id: string
          updated_at?: string
          url: string
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string
          id?: string
          is_active?: boolean
          name?: string
          order_index?: number
          tenant_id?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "rss_sources_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      scheduled_emails: {
        Row: {
          bcc: Json | null
          body_html: string
          cc: Json | null
          contact_ids: Json | null
          created_at: string | null
          distribution_list_ids: Json | null
          document_ids: Json | null
          error_message: string | null
          id: string
          recipients: NonNullable<Json>
          reply_to: string | null
          scheduled_for: string
          sender_id: string | null
          sent_at: string | null
          status: string | null
          subject: string
          tenant_id: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bcc?: Json | null
          body_html: string
          cc?: Json | null
          contact_ids?: Json | null
          created_at?: string | null
          distribution_list_ids?: Json | null
          document_ids?: Json | null
          error_message?: string | null
          id?: string
          recipients?: NonNullable<Json>
          reply_to?: string | null
          scheduled_for: string
          sender_id?: string | null
          sent_at?: string | null
          status?: string | null
          subject: string
          tenant_id: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          bcc?: Json | null
          body_html?: string
          cc?: Json | null
          contact_ids?: Json | null
          created_at?: string | null
          distribution_list_ids?: Json | null
          document_ids?: Json | null
          error_message?: string | null
          id?: string
          recipients?: NonNullable<Json>
          reply_to?: string | null
          scheduled_for?: string
          sender_id?: string | null
          sent_at?: string | null
          status?: string | null
          subject?: string
          tenant_id?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scheduled_emails_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "sender_information"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scheduled_emails_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      search_analytics: {
        Row: {
          created_at: string
          id: string
          result_count: number
          result_types: Json | null
          search_query: string
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          result_count?: number
          result_types?: Json | null
          search_query: string
          tenant_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          result_count?: number
          result_types?: Json | null
          search_query?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "search_analytics_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      security_audit_snapshots: {
        Row: {
          captured_at: string
          critical_count: number
          findings: NonNullable<Json>
          id: string
          rls_enabled_count: number
          total_tables: number
          warning_count: number
        }
        ComputedFields: never
        Insert: {
          captured_at?: string
          critical_count?: number
          findings?: NonNullable<Json>
          id?: string
          rls_enabled_count?: number
          total_tables?: number
          warning_count?: number
        }
        Update: {
          captured_at?: string
          critical_count?: number
          findings?: NonNullable<Json>
          id?: string
          rls_enabled_count?: number
          total_tables?: number
          warning_count?: number
        }
        Relationships: []
      }
      selftest_runs: {
        Row: {
          app_version: string | null
          cleanup: Json | null
          created_at: string
          definition_components: NonNullable<Json>
          definition_fingerprint: string | null
          duration_ms: number | null
          failed_steps: number
          id: string
          keep_data: boolean
          scenario_id: string
          scenario_title: string
          status: string
          steps: NonNullable<Json>
          tenant_id: string
          total_steps: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          cleanup?: Json | null
          created_at?: string
          definition_components?: NonNullable<Json>
          definition_fingerprint?: string | null
          duration_ms?: number | null
          failed_steps?: number
          id?: string
          keep_data?: boolean
          scenario_id: string
          scenario_title: string
          status: string
          steps?: NonNullable<Json>
          tenant_id: string
          total_steps?: number
          user_id: string
        }
        Update: {
          app_version?: string | null
          cleanup?: Json | null
          created_at?: string
          definition_components?: NonNullable<Json>
          definition_fingerprint?: string | null
          duration_ms?: number | null
          failed_steps?: number
          id?: string
          keep_data?: boolean
          scenario_id?: string
          scenario_title?: string
          status?: string
          steps?: NonNullable<Json>
          tenant_id?: string
          total_steps?: number
          user_id?: string
        }
        Relationships: []
      }
      sender_information: {
        Row: {
          created_at: string
          created_by: string
          facebook_profile: string | null
          fax: string | null
          id: string
          instagram_profile: string | null
          is_active: boolean | null
          is_default: boolean | null
          landtag_city: string | null
          landtag_email: string | null
          landtag_house_number: string | null
          landtag_postal_code: string | null
          landtag_street: string | null
          name: string
          organization: string
          phone: string | null
          return_address_line: string | null
          tenant_id: string
          updated_at: string
          wahlkreis_city: string | null
          wahlkreis_email: string | null
          wahlkreis_house_number: string | null
          wahlkreis_postal_code: string | null
          wahlkreis_street: string | null
          website: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          facebook_profile?: string | null
          fax?: string | null
          id?: string
          instagram_profile?: string | null
          is_active?: boolean | null
          is_default?: boolean | null
          landtag_city?: string | null
          landtag_email?: string | null
          landtag_house_number?: string | null
          landtag_postal_code?: string | null
          landtag_street?: string | null
          name: string
          organization: string
          phone?: string | null
          return_address_line?: string | null
          tenant_id: string
          updated_at?: string
          wahlkreis_city?: string | null
          wahlkreis_email?: string | null
          wahlkreis_house_number?: string | null
          wahlkreis_postal_code?: string | null
          wahlkreis_street?: string | null
          website?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          facebook_profile?: string | null
          fax?: string | null
          id?: string
          instagram_profile?: string | null
          is_active?: boolean | null
          is_default?: boolean | null
          landtag_city?: string | null
          landtag_email?: string | null
          landtag_house_number?: string | null
          landtag_postal_code?: string | null
          landtag_street?: string | null
          name?: string
          organization?: string
          phone?: string | null
          return_address_line?: string | null
          tenant_id?: string
          updated_at?: string
          wahlkreis_city?: string | null
          wahlkreis_email?: string | null
          wahlkreis_house_number?: string | null
          wahlkreis_postal_code?: string | null
          wahlkreis_street?: string | null
          website?: string | null
        }
        Relationships: []
      }
      sick_days: {
        Row: {
          created_at: string
          end_date: string
          id: string
          notes: string | null
          sick_date: string
          status: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_date: string
          id?: string
          notes?: string | null
          sick_date: string
          status?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          end_date?: string
          id?: string
          notes?: string | null
          sick_date?: string
          status?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      social_approval_comments: {
        Row: {
          author_id: string
          comment: string
          content_item_id: string
          created_at: string
          id: string
          is_change_request: boolean
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          comment: string
          content_item_id: string
          created_at?: string
          id?: string
          is_change_request?: boolean
          tenant_id: string
        }
        Update: {
          author_id?: string
          comment?: string
          content_item_id?: string
          created_at?: string
          id?: string
          is_change_request?: boolean
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_approval_comments_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "social_content_items"
            referencedColumns: ["id"]
          },
        ]
      }
      social_assets: {
        Row: {
          created_at: string
          file_name: string
          file_size: number | null
          height: number | null
          id: string
          mime_type: string | null
          storage_path: string
          tags: string[]
          tenant_id: string
          updated_at: string
          uploaded_by: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          file_size?: number | null
          height?: number | null
          id?: string
          mime_type?: string | null
          storage_path: string
          tags?: string[]
          tenant_id: string
          updated_at?: string
          uploaded_by: string
          width?: number | null
        }
        Update: {
          created_at?: string
          file_name?: string
          file_size?: number | null
          height?: number | null
          id?: string
          mime_type?: string | null
          storage_path?: string
          tags?: string[]
          tenant_id?: string
          updated_at?: string
          uploaded_by?: string
          width?: number | null
        }
        Relationships: []
      }
      social_campaigns: {
        Row: {
          created_at: string
          created_by: string
          end_date: string | null
          id: string
          message_house: string | null
          name: string
          objective: string | null
          owner_id: string | null
          start_date: string | null
          status: string
          target_audience: string | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          end_date?: string | null
          id?: string
          message_house?: string | null
          name: string
          objective?: string | null
          owner_id?: string | null
          start_date?: string | null
          status?: string
          target_audience?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          end_date?: string | null
          id?: string
          message_house?: string | null
          name?: string
          objective?: string | null
          owner_id?: string | null
          start_date?: string | null
          status?: string
          target_audience?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_campaigns_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_campaigns_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_campaigns_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      social_content_approval_events: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string | null
          actor_user_id: string | null
          content_item_id: string
          created_at: string
          from_state: string | null
          id: string
          tenant_id: string
          to_state: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name?: string | null
          actor_user_id?: string | null
          content_item_id: string
          created_at?: string
          from_state?: string | null
          id?: string
          tenant_id: string
          to_state?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string | null
          actor_user_id?: string | null
          content_item_id?: string
          created_at?: string
          from_state?: string | null
          id?: string
          tenant_id?: string
          to_state?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "social_content_approval_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_content_approval_events_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "social_content_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_content_approval_events_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      social_content_channels: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          slug: string
          sort_order: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          slug: string
          sort_order?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
          sort_order?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_content_channels_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      social_content_item_channels: {
        Row: {
          channel_id: string
          content_item_id: string
          created_at: string
          created_by: string
          is_primary: boolean
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          channel_id: string
          content_item_id: string
          created_at?: string
          created_by: string
          is_primary?: boolean
          tenant_id: string
        }
        Update: {
          channel_id?: string
          content_item_id?: string
          created_at?: string
          created_by?: string
          is_primary?: boolean
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_content_item_channels_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "social_content_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_content_item_channels_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "social_content_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_content_item_channels_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_content_item_channels_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      social_content_items: {
        Row: {
          alt_text: string | null
          appointment_id: string | null
          approval_required: boolean
          approval_state: string
          approved_at: string | null
          approved_by: string | null
          asset_requirements: string[]
          campaign_id: string | null
          content_goal: string | null
          content_pillar: string | null
          core_message: string | null
          created_at: string
          created_by: string
          cta: string | null
          draft_text: string | null
          format: string | null
          format_variant: string | null
          hashtags: string[]
          hashtags_in_comment: boolean
          hook: string | null
          id: string
          image_url: string | null
          notes: string | null
          performance_notes: string | null
          publish_link: string | null
          published_at: string | null
          recurrence_group_id: string | null
          recurrence_rule: Json | null
          reminder_sent_at: string | null
          responsible_user_id: string | null
          scheduled_for: string | null
          tenant_id: string
          topic_backlog_id: string
          updated_at: string
          workflow_status: string
        }
        ComputedFields: never
        Insert: {
          alt_text?: string | null
          appointment_id?: string | null
          approval_required?: boolean
          approval_state?: string
          approved_at?: string | null
          approved_by?: string | null
          asset_requirements?: string[]
          campaign_id?: string | null
          content_goal?: string | null
          content_pillar?: string | null
          core_message?: string | null
          created_at?: string
          created_by: string
          cta?: string | null
          draft_text?: string | null
          format?: string | null
          format_variant?: string | null
          hashtags?: string[]
          hashtags_in_comment?: boolean
          hook?: string | null
          id?: string
          image_url?: string | null
          notes?: string | null
          performance_notes?: string | null
          publish_link?: string | null
          published_at?: string | null
          recurrence_group_id?: string | null
          recurrence_rule?: Json | null
          reminder_sent_at?: string | null
          responsible_user_id?: string | null
          scheduled_for?: string | null
          tenant_id: string
          topic_backlog_id: string
          updated_at?: string
          workflow_status?: string
        }
        Update: {
          alt_text?: string | null
          appointment_id?: string | null
          approval_required?: boolean
          approval_state?: string
          approved_at?: string | null
          approved_by?: string | null
          asset_requirements?: string[]
          campaign_id?: string | null
          content_goal?: string | null
          content_pillar?: string | null
          core_message?: string | null
          created_at?: string
          created_by?: string
          cta?: string | null
          draft_text?: string | null
          format?: string | null
          format_variant?: string | null
          hashtags?: string[]
          hashtags_in_comment?: boolean
          hook?: string | null
          id?: string
          image_url?: string | null
          notes?: string | null
          performance_notes?: string | null
          publish_link?: string | null
          published_at?: string | null
          recurrence_group_id?: string | null
          recurrence_rule?: Json | null
          reminder_sent_at?: string | null
          responsible_user_id?: string | null
          scheduled_for?: string | null
          tenant_id?: string
          topic_backlog_id?: string
          updated_at?: string
          workflow_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_content_items_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_content_items_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "social_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_content_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_content_items_responsible_user_id_fkey"
            columns: ["responsible_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_content_items_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_content_items_topic_backlog_id_fkey"
            columns: ["topic_backlog_id"]
            isOneToOne: false
            referencedRelation: "topic_backlog"
            referencedColumns: ["id"]
          },
        ]
      }
      social_content_variants: {
        Row: {
          asset_ids: string[]
          caption: string | null
          channel_id: string
          content_item_id: string
          created_at: string
          created_by: string
          first_comment: string | null
          id: string
          media_type: string | null
          platform_metadata: NonNullable<Json>
          platform_status: string
          publish_link: string | null
          published_at: string | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          asset_ids?: string[]
          caption?: string | null
          channel_id: string
          content_item_id: string
          created_at?: string
          created_by: string
          first_comment?: string | null
          id?: string
          media_type?: string | null
          platform_metadata?: NonNullable<Json>
          platform_status?: string
          publish_link?: string | null
          published_at?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          asset_ids?: string[]
          caption?: string | null
          channel_id?: string
          content_item_id?: string
          created_at?: string
          created_by?: string
          first_comment?: string | null
          id?: string
          media_type?: string | null
          platform_metadata?: NonNullable<Json>
          platform_status?: string
          publish_link?: string | null
          published_at?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_content_variants_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "social_content_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_content_variants_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "social_content_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_content_variants_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_content_variants_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      social_hashtag_sets: {
        Row: {
          channel_slug: string | null
          created_at: string
          created_by: string
          description: string | null
          hashtags: string[]
          id: string
          name: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel_slug?: string | null
          created_at?: string
          created_by: string
          description?: string | null
          hashtags?: string[]
          id?: string
          name: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          channel_slug?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          hashtags?: string[]
          id?: string
          name?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      social_planner_notes: {
        Row: {
          color: string
          content: string
          created_at: string | null
          created_by: string | null
          id: string
          note_date: string
          tenant_id: string
          updated_at: string | null
          visible_to_all: boolean
        }
        ComputedFields: never
        Insert: {
          color?: string
          content?: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          note_date: string
          tenant_id: string
          updated_at?: string | null
          visible_to_all?: boolean
        }
        Update: {
          color?: string
          content?: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          note_date?: string
          tenant_id?: string
          updated_at?: string | null
          visible_to_all?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "social_planner_notes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      starred_appointments: {
        Row: {
          appointment_id: string | null
          assigned_to: string[] | null
          created_at: string | null
          external_event_id: string | null
          id: string
          meeting_id: string | null
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          appointment_id?: string | null
          assigned_to?: string[] | null
          created_at?: string | null
          external_event_id?: string | null
          id?: string
          meeting_id?: string | null
          tenant_id: string
          user_id: string
        }
        Update: {
          appointment_id?: string | null
          assigned_to?: string[] | null
          created_at?: string | null
          external_event_id?: string | null
          id?: string
          meeting_id?: string | null
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "starred_appointments_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "starred_appointments_external_event_id_fkey"
            columns: ["external_event_id"]
            isOneToOne: false
            referencedRelation: "external_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "starred_appointments_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "starred_appointments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      subtasks: {
        Row: {
          assigned_to: string | null
          completed_at: string | null
          created_at: string
          description: string
          due_date: string | null
          id: string
          is_completed: boolean
          order_index: number
          result_text: string | null
          task_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          completed_at?: string | null
          created_at?: string
          description: string
          due_date?: string | null
          id?: string
          is_completed?: boolean
          order_index?: number
          result_text?: string | null
          task_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          assigned_to?: string | null
          completed_at?: string | null
          created_at?: string
          description?: string
          due_date?: string | null
          id?: string
          is_completed?: boolean
          order_index?: number
          result_text?: string | null
          task_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subtasks_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      superadmin_users: {
        Row: {
          granted_at: string
          granted_by: string | null
          note: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          granted_at?: string
          granted_by?: string | null
          note?: string | null
          user_id: string
        }
        Update: {
          granted_at?: string
          granted_by?: string | null
          note?: string | null
          user_id?: string
        }
        Relationships: []
      }
      system_health: {
        Row: {
          check_name: string
          checked_at: string
          details: Json | null
          id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          check_name: string
          checked_at?: string
          details?: Json | null
          id?: string
          status: string
        }
        Update: {
          check_name?: string
          checked_at?: string
          details?: Json | null
          id?: string
          status?: string
        }
        Relationships: []
      }
      tags: {
        Row: {
          color: string | null
          created_at: string
          icon: string | null
          id: string
          is_active: boolean
          label: string
          name: string
          order_index: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          label: string
          name: string
          order_index?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          label?: string
          name?: string
          order_index?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tags_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      task_archive_settings: {
        Row: {
          auto_delete_after_days: number | null
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auto_delete_after_days?: number | null
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auto_delete_after_days?: number | null
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      task_assignees: {
        Row: {
          assigned_by: string | null
          created_at: string
          task_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_by?: string | null
          created_at?: string
          task_id: string
          user_id: string
        }
        Update: {
          assigned_by?: string | null
          created_at?: string
          task_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_assignees_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "task_assignees_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_assignees_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      task_batch_actions: {
        Row: {
          action: string
          actor_id: string
          affected_count: number
          created_at: string
          id: string
          skipped_count: number
          tenant_id: string
          undo_payload: NonNullable<Json>
          undone_at: string | null
          undone_by: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          affected_count: number
          created_at?: string
          id?: string
          skipped_count?: number
          tenant_id: string
          undo_payload: NonNullable<Json>
          undone_at?: string | null
          undone_by?: string | null
        }
        Update: {
          action?: string
          actor_id?: string
          affected_count?: number
          created_at?: string
          id?: string
          skipped_count?: number
          tenant_id?: string
          undo_payload?: NonNullable<Json>
          undone_at?: string | null
          undone_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "task_batch_actions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      task_categories: {
        Row: {
          color: string | null
          created_at: string
          icon: string | null
          id: string
          is_active: boolean
          label: string
          name: string
          order_index: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          label: string
          name: string
          order_index?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          label?: string
          name?: string
          order_index?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_categories_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      task_comments: {
        Row: {
          content: string
          created_at: string
          id: string
          parent_id: string | null
          task_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          parent_id?: string | null
          task_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          parent_id?: string | null
          task_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_comments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "task_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_comments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_decision_attachments: {
        Row: {
          created_at: string
          decision_id: string
          email_metadata: Json | null
          file_name: string
          file_path: string
          file_size: number | null
          file_type: string | null
          id: string
          updated_at: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decision_id: string
          email_metadata?: Json | null
          file_name: string
          file_path: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          updated_at?: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          decision_id?: string
          email_metadata?: Json | null
          file_name?: string
          file_path?: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          updated_at?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_decision_attachments_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
        ]
      }
      task_decision_comment_reactions: {
        Row: {
          comment_id: string
          created_at: string
          emoji: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comment_id: string
          created_at?: string
          emoji: string
          id?: string
          user_id: string
        }
        Update: {
          comment_id?: string
          created_at?: string
          emoji?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_decision_comment_reactions_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "task_decision_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      task_decision_comments: {
        Row: {
          content: string
          created_at: string
          decision_id: string
          id: string
          parent_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          decision_id: string
          id?: string
          parent_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          decision_id?: string
          id?: string
          parent_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_decision_comments_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_decision_comments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "task_decision_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      task_decision_participants: {
        Row: {
          decision_id: string
          id: string
          invited_at: string
          token: string | null
          token_expires_at: string | null
          token_failed_attempts: number
          token_last_used_at: string | null
          token_locked_until: string | null
          token_revoked_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          decision_id: string
          id?: string
          invited_at?: string
          token?: string | null
          token_expires_at?: string | null
          token_failed_attempts?: number
          token_last_used_at?: string | null
          token_locked_until?: string | null
          token_revoked_at?: string | null
          user_id: string
        }
        Update: {
          decision_id?: string
          id?: string
          invited_at?: string
          token?: string | null
          token_expires_at?: string | null
          token_failed_attempts?: number
          token_last_used_at?: string | null
          token_locked_until?: string | null
          token_revoked_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_decision_participants_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
        ]
      }
      task_decision_response_history: {
        Row: {
          changed_by: string | null
          comment: string | null
          created_at: string
          decision_id: string
          id: string
          participant_id: string
          response_id: string
          response_type: string
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          comment?: string | null
          created_at?: string
          decision_id: string
          id?: string
          participant_id: string
          response_id: string
          response_type: string
        }
        Update: {
          changed_by?: string | null
          comment?: string | null
          created_at?: string
          decision_id?: string
          id?: string
          participant_id?: string
          response_id?: string
          response_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_decision_response_history_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_decision_response_history_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "task_decision_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_decision_response_history_response_id_fkey"
            columns: ["response_id"]
            isOneToOne: false
            referencedRelation: "task_decision_responses"
            referencedColumns: ["id"]
          },
        ]
      }
      task_decision_responses: {
        Row: {
          comment: string | null
          created_at: string
          creator_response: string | null
          decision_id: string
          id: string
          parent_response_id: string | null
          participant_id: string
          response_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          creator_response?: string | null
          decision_id: string
          id?: string
          parent_response_id?: string | null
          participant_id: string
          response_type: string
          updated_at?: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          creator_response?: string | null
          decision_id?: string
          id?: string
          parent_response_id?: string | null
          participant_id?: string
          response_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_decision_responses_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_decision_responses_parent_response_id_fkey"
            columns: ["parent_response_id"]
            isOneToOne: false
            referencedRelation: "task_decision_responses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_decision_responses_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "task_decision_participants"
            referencedColumns: ["id"]
          },
        ]
      }
      task_decision_topics: {
        Row: {
          created_at: string
          created_by: string | null
          decision_id: string
          id: string
          tenant_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          decision_id: string
          id?: string
          tenant_id: string
          topic_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          decision_id?: string
          id?: string
          tenant_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_decision_topics_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_decision_topics_tenant_topic_fkey"
            columns: ["tenant_id", "topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "task_decision_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      task_decision_vote_effects: {
        Row: {
          applied_ball_assignee_id: string | null
          applied_ball_owner: string
          applied_next_action: string | null
          applied_next_action_due: string | null
          created_at: string
          decision_id: string
          previous_ball_assignee_id: string | null
          previous_ball_owner: string | null
          previous_next_action: string | null
          previous_next_action_due: string | null
          response_id: string
          task_id: string
          tenant_id: string
          timeline_entry_ids: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          applied_ball_assignee_id?: string | null
          applied_ball_owner: string
          applied_next_action?: string | null
          applied_next_action_due?: string | null
          created_at?: string
          decision_id: string
          previous_ball_assignee_id?: string | null
          previous_ball_owner?: string | null
          previous_next_action?: string | null
          previous_next_action_due?: string | null
          response_id: string
          task_id: string
          tenant_id: string
          timeline_entry_ids?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          applied_ball_assignee_id?: string | null
          applied_ball_owner?: string
          applied_next_action?: string | null
          applied_next_action_due?: string | null
          created_at?: string
          decision_id?: string
          previous_ball_assignee_id?: string | null
          previous_ball_owner?: string | null
          previous_next_action?: string | null
          previous_next_action_due?: string | null
          response_id?: string
          task_id?: string
          tenant_id?: string
          timeline_entry_ids?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_decision_vote_effects_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "task_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_decision_vote_effects_response_id_fkey"
            columns: ["response_id"]
            isOneToOne: true
            referencedRelation: "task_decision_responses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_decision_vote_effects_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_decision_vote_effects_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      task_decisions: {
        Row: {
          appointment_id: string | null
          appointment_request_location: string | null
          appointment_request_requester: string | null
          appointment_request_start: string | null
          appointment_request_target_user: string | null
          appointment_request_title: string | null
          archived_at: string | null
          archived_by: string | null
          case_file_id: string | null
          case_item_id: string | null
          created_at: string
          created_by: string
          decided_at: string | null
          decision_result: Json | null
          decision_rule: NonNullable<Json>
          description: string | null
          id: string
          implementation_started_at: string | null
          invite_via_email: boolean
          jour_fixe_reserved_meeting_id: string | null
          letter_id: string | null
          meeting_id: string | null
          meeting_result: string | null
          pending_for_jour_fixe: boolean
          phase: string
          phase_changed_at: string
          priority: number | null
          response_deadline: string | null
          response_options: Json | null
          search_vector: unknown
          status: string
          subtask_id: string | null
          task_id: string | null
          tenant_id: string | null
          title: string
          updated_at: string
          visible_to_all: boolean
        }
        ComputedFields: never
        Insert: {
          appointment_id?: string | null
          appointment_request_location?: string | null
          appointment_request_requester?: string | null
          appointment_request_start?: string | null
          appointment_request_target_user?: string | null
          appointment_request_title?: string | null
          archived_at?: string | null
          archived_by?: string | null
          case_file_id?: string | null
          case_item_id?: string | null
          created_at?: string
          created_by: string
          decided_at?: string | null
          decision_result?: Json | null
          decision_rule?: NonNullable<Json>
          description?: string | null
          id?: string
          implementation_started_at?: string | null
          invite_via_email?: boolean
          jour_fixe_reserved_meeting_id?: string | null
          letter_id?: string | null
          meeting_id?: string | null
          meeting_result?: string | null
          pending_for_jour_fixe?: boolean
          phase?: string
          phase_changed_at?: string
          priority?: number | null
          response_deadline?: string | null
          response_options?: Json | null
          search_vector?: never
          status?: string
          subtask_id?: string | null
          task_id?: string | null
          tenant_id?: string | null
          title: string
          updated_at?: string
          visible_to_all?: boolean
        }
        Update: {
          appointment_id?: string | null
          appointment_request_location?: string | null
          appointment_request_requester?: string | null
          appointment_request_start?: string | null
          appointment_request_target_user?: string | null
          appointment_request_title?: string | null
          archived_at?: string | null
          archived_by?: string | null
          case_file_id?: string | null
          case_item_id?: string | null
          created_at?: string
          created_by?: string
          decided_at?: string | null
          decision_result?: Json | null
          decision_rule?: NonNullable<Json>
          description?: string | null
          id?: string
          implementation_started_at?: string | null
          invite_via_email?: boolean
          jour_fixe_reserved_meeting_id?: string | null
          letter_id?: string | null
          meeting_id?: string | null
          meeting_result?: string | null
          pending_for_jour_fixe?: boolean
          phase?: string
          phase_changed_at?: string
          priority?: number | null
          response_deadline?: string | null
          response_options?: Json | null
          search_vector?: never
          status?: string
          subtask_id?: string | null
          task_id?: string | null
          tenant_id?: string | null
          title?: string
          updated_at?: string
          visible_to_all?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "task_decisions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_decisions_case_file_id_fkey"
            columns: ["case_file_id"]
            isOneToOne: false
            referencedRelation: "case_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_decisions_case_item_id_fkey"
            columns: ["case_item_id"]
            isOneToOne: false
            referencedRelation: "case_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_decisions_letter_id_fkey"
            columns: ["letter_id"]
            isOneToOne: false
            referencedRelation: "letters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_decisions_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_decisions_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_decisions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      task_documents: {
        Row: {
          created_at: string
          file_name: string
          file_path: string
          file_size: number | null
          file_type: string | null
          id: string
          task_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          file_path: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          task_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          file_name?: string
          file_path?: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          task_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_documents_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_snoozes: {
        Row: {
          created_at: string
          id: string
          snoozed_until: string
          subtask_id: string | null
          task_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          snoozed_until: string
          subtask_id?: string | null
          task_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          snoozed_until?: string
          subtask_id?: string | null
          task_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      task_statuses: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          label: string
          name: string
          order_index: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          label: string
          name: string
          order_index?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          label?: string
          name?: string
          order_index?: number
          updated_at?: string
        }
        Relationships: []
      }
      task_topics: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          task_id: string
          tenant_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          task_id: string
          tenant_id: string
          topic_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          task_id?: string
          tenant_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_topics_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_topics_tenant_topic_fkey"
            columns: ["tenant_id", "topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "task_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          assigned_to: string | null
          ball_accepted_at: string | null
          ball_assignee_id: string | null
          ball_external_label: string | null
          ball_handed_at: string | null
          ball_handed_by: string | null
          ball_owner: string
          call_log_id: string | null
          category: string
          checklist: NonNullable<Json>
          completed_at: string | null
          created_at: string
          description: string | null
          due_date: string | null
          id: string
          jour_fixe_reserved_meeting_id: string | null
          meeting_id: string | null
          next_action: string | null
          next_action_due: string | null
          nudge_count: number
          nudge_note: string | null
          nudge_seen_at: string | null
          nudged_at: string | null
          nudged_by: string | null
          parent_task_id: string | null
          pending_for_jour_fixe: boolean | null
          priority: string
          progress: number | null
          recurrence_rule: string | null
          reminder_at: string | null
          reminder_note: string | null
          reminder_notified_at: string | null
          source_id: string | null
          source_type: string | null
          stafette_resume_on: string | null
          status: string
          tenant_id: string
          timeline: NonNullable<Json>
          title: string
          updated_at: string
          user_id: string
          task_stafette_batch_snapshot: Json | null
        }
        ComputedFields: "task_stafette_batch_snapshot"
        Insert: {
          assigned_to?: string | null
          ball_accepted_at?: string | null
          ball_assignee_id?: string | null
          ball_external_label?: string | null
          ball_handed_at?: string | null
          ball_handed_by?: string | null
          ball_owner?: string
          call_log_id?: string | null
          category?: string
          checklist?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          jour_fixe_reserved_meeting_id?: string | null
          meeting_id?: string | null
          next_action?: string | null
          next_action_due?: string | null
          nudge_count?: number
          nudge_note?: string | null
          nudge_seen_at?: string | null
          nudged_at?: string | null
          nudged_by?: string | null
          parent_task_id?: string | null
          pending_for_jour_fixe?: boolean | null
          priority?: string
          progress?: number | null
          recurrence_rule?: string | null
          reminder_at?: string | null
          reminder_note?: string | null
          reminder_notified_at?: string | null
          source_id?: string | null
          source_type?: string | null
          stafette_resume_on?: string | null
          status?: string
          tenant_id: string
          timeline?: NonNullable<Json>
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          assigned_to?: string | null
          ball_accepted_at?: string | null
          ball_assignee_id?: string | null
          ball_external_label?: string | null
          ball_handed_at?: string | null
          ball_handed_by?: string | null
          ball_owner?: string
          call_log_id?: string | null
          category?: string
          checklist?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          jour_fixe_reserved_meeting_id?: string | null
          meeting_id?: string | null
          next_action?: string | null
          next_action_due?: string | null
          nudge_count?: number
          nudge_note?: string | null
          nudge_seen_at?: string | null
          nudged_at?: string | null
          nudged_by?: string | null
          parent_task_id?: string | null
          pending_for_jour_fixe?: boolean | null
          priority?: string
          progress?: number | null
          recurrence_rule?: string | null
          reminder_at?: string | null
          reminder_note?: string | null
          reminder_notified_at?: string | null
          source_id?: string | null
          source_type?: string | null
          stafette_resume_on?: string | null
          status?: string
          tenant_id?: string
          timeline?: NonNullable<Json>
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_call_log_id_fkey"
            columns: ["call_log_id"]
            isOneToOne: false
            referencedRelation: "call_logs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_parent_task_id_fkey"
            columns: ["parent_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      team_announcement_dismissals: {
        Row: {
          announcement_id: string
          dismissed_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: string
          dismissed_at?: string
          id?: string
          user_id: string
        }
        Update: {
          announcement_id?: string
          dismissed_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_announcement_dismissals_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "team_announcements"
            referencedColumns: ["id"]
          },
        ]
      }
      team_announcements: {
        Row: {
          author_id: string
          created_at: string
          expires_at: string | null
          id: string
          is_active: boolean
          message: string
          priority: string
          starts_at: string | null
          tenant_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          created_at?: string
          expires_at?: string | null
          id?: string
          is_active?: boolean
          message: string
          priority?: string
          starts_at?: string | null
          tenant_id: string
          title: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          created_at?: string
          expires_at?: string | null
          id?: string
          is_active?: boolean
          message?: string
          priority?: string
          starts_at?: string | null
          tenant_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_announcements_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      team_bingo_settings: {
        Row: {
          fields: string[]
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          fields: string[]
          tenant_id: string
        }
        Update: {
          fields?: string[]
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_bingo_settings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      team_dashboard_members: {
        Row: {
          added_at: string
          id: string
          role: string | null
          team_dashboard_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          id?: string
          role?: string | null
          team_dashboard_id: string
          user_id: string
        }
        Update: {
          added_at?: string
          id?: string
          role?: string | null
          team_dashboard_id?: string
          user_id?: string
        }
        Relationships: []
      }
      team_dashboards: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_public: boolean | null
          layout_data: NonNullable<Json>
          name: string
          owner_id: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_public?: boolean | null
          layout_data?: NonNullable<Json>
          name: string
          owner_id: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_public?: boolean | null
          layout_data?: NonNullable<Json>
          name?: string
          owner_id?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_dashboards_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      team_fun_facts: {
        Row: {
          facts: string[]
          lie_index: number
          shared: boolean
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          facts: string[]
          lie_index: number
          shared?: boolean
          tenant_id: string
          user_id: string
        }
        Update: {
          facts?: string[]
          lie_index?: number
          shared?: boolean
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_fun_facts_tenant_id_user_id_fkey"
            columns: ["tenant_id", "user_id"]
            isOneToOne: true
            referencedRelation: "team_ritual_profiles"
            referencedColumns: ["tenant_id", "user_id"]
          },
        ]
      }
      team_question_answers: {
        Row: {
          answer: string
          tenant_id: string
          user_id: string
          week_id: string
        }
        ComputedFields: never
        Insert: {
          answer: string
          tenant_id: string
          user_id: string
          week_id: string
        }
        Update: {
          answer?: string
          tenant_id?: string
          user_id?: string
          week_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_question_answers_tenant_id_user_id_fkey"
            columns: ["tenant_id", "user_id"]
            isOneToOne: false
            referencedRelation: "team_ritual_profiles"
            referencedColumns: ["tenant_id", "user_id"]
          },
          {
            foreignKeyName: "team_question_answers_tenant_id_week_id_fkey"
            columns: ["tenant_id", "week_id"]
            isOneToOne: false
            referencedRelation: "team_question_weeks"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      team_question_weeks: {
        Row: {
          id: string
          question: string
          question_id: string
          tenant_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          question: string
          question_id: string
          tenant_id: string
          week_start: string
        }
        Update: {
          id?: string
          question?: string
          question_id?: string
          tenant_id?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_question_weeks_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_question_weeks_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "team_questions"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      team_questions: {
        Row: {
          active: boolean
          id: string
          question: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          id?: string
          question: string
          tenant_id: string
        }
        Update: {
          active?: boolean
          id?: string
          question?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_questions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      team_ritual_profiles: {
        Row: {
          birth_year: number | null
          birthday: string | null
          joined_on: string | null
          opted_in: boolean
          show_events: boolean
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          birth_year?: number | null
          birthday?: string | null
          joined_on?: string | null
          opted_in?: boolean
          show_events?: boolean
          tenant_id: string
          user_id: string
        }
        Update: {
          birth_year?: number | null
          birthday?: string | null
          joined_on?: string | null
          opted_in?: boolean
          show_events?: boolean
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_ritual_profiles_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      team_ritual_settings: {
        Row: {
          enabled: boolean
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          tenant_id: string
        }
        Update: {
          enabled?: boolean
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_ritual_settings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      team_two_truths_answers: {
        Row: {
          guess_index: number
          quiz_id: string
          tenant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          guess_index: number
          quiz_id: string
          tenant_id: string
          user_id: string
        }
        Update: {
          guess_index?: number
          quiz_id?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_two_truths_answers_tenant_id_quiz_id_fkey"
            columns: ["tenant_id", "quiz_id"]
            isOneToOne: false
            referencedRelation: "team_two_truths_months"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "team_two_truths_answers_tenant_id_user_id_fkey"
            columns: ["tenant_id", "user_id"]
            isOneToOne: false
            referencedRelation: "team_ritual_profiles"
            referencedColumns: ["tenant_id", "user_id"]
          },
        ]
      }
      team_two_truths_months: {
        Row: {
          facts: string[]
          id: string
          lie_index: number
          month_start: string
          subject_user_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          facts: string[]
          id?: string
          lie_index: number
          month_start: string
          subject_user_id: string
          tenant_id: string
        }
        Update: {
          facts?: string[]
          id?: string
          lie_index?: number
          month_start?: string
          subject_user_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_two_truths_months_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_two_truths_months_tenant_id_subject_user_id_fkey"
            columns: ["tenant_id", "subject_user_id"]
            isOneToOne: false
            referencedRelation: "team_fun_facts"
            referencedColumns: ["tenant_id", "user_id"]
          },
        ]
      }
      tenant_collaborations: {
        Row: {
          approved_by_a: string | null
          approved_by_b: string | null
          collaboration_type: string
          created_at: string
          id: string
          is_active: boolean
          tenant_a_id: string
          tenant_b_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_by_a?: string | null
          approved_by_b?: string | null
          collaboration_type?: string
          created_at?: string
          id?: string
          is_active?: boolean
          tenant_a_id: string
          tenant_b_id: string
          updated_at?: string
        }
        Update: {
          approved_by_a?: string | null
          approved_by_b?: string | null
          collaboration_type?: string
          created_at?: string
          id?: string
          is_active?: boolean
          tenant_a_id?: string
          tenant_b_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_collaborations_tenant_a_id_fkey"
            columns: ["tenant_a_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_collaborations_tenant_b_id_fkey"
            columns: ["tenant_b_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_feature_flags: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          enabled: boolean
          feature_key: string
          id: string
          tenant_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          created_at?: string
          enabled?: boolean
          feature_key: string
          id?: string
          tenant_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          enabled?: boolean
          feature_key?: string
          id?: string
          tenant_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_feature_flags_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_notification_settings: {
        Row: {
          decision_digest_minutes: number
          decision_reaction_window_minutes: number
          tenant_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          decision_digest_minutes?: number
          decision_reaction_window_minutes?: number
          tenant_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          decision_digest_minutes?: number
          decision_reaction_window_minutes?: number
          tenant_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_notification_settings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_onboarding_checklist_items: {
        Row: {
          active: boolean
          created_at: string
          cta_route: string | null
          description: string | null
          icon: string | null
          id: string
          item_key: string
          label: string
          position: number
          required_role: string | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          cta_route?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          item_key: string
          label: string
          position?: number
          required_role?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          cta_route?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          item_key?: string
          label?: string
          position?: number
          required_role?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_onboarding_checklist_items_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_onboarding_slides: {
        Row: {
          accent: string | null
          active: boolean
          body: string
          created_at: string
          created_by: string | null
          icon: string | null
          id: string
          position: number
          tenant_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accent?: string | null
          active?: boolean
          body?: string
          created_at?: string
          created_by?: string | null
          icon?: string | null
          id?: string
          position?: number
          tenant_id: string
          title: string
          updated_at?: string
        }
        Update: {
          accent?: string | null
          active?: boolean
          body?: string
          created_at?: string
          created_by?: string | null
          icon?: string | null
          id?: string
          position?: number
          tenant_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_onboarding_slides_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenants: {
        Row: {
          automations_paused: boolean
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          is_template: boolean
          name: string
          settings: Json | null
          tenant_type: Database["public"]["Enums"]["tenant_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          automations_paused?: boolean
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_template?: boolean
          name: string
          settings?: Json | null
          tenant_type?: Database["public"]["Enums"]["tenant_type"]
          updated_at?: string
        }
        Update: {
          automations_paused?: boolean
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_template?: boolean
          name?: string
          settings?: Json | null
          tenant_type?: Database["public"]["Enums"]["tenant_type"]
          updated_at?: string
        }
        Relationships: []
      }
      time_entries: {
        Row: {
          arbzg_pause_minutes: number
          created_at: string
          edit_reason: string | null
          edited_at: string | null
          edited_by: string | null
          ended_at: string | null
          id: string
          minutes: number
          notes: string | null
          pause_minutes: number | null
          started_at: string | null
          tenant_id: string | null
          updated_at: string
          user_id: string
          work_date: string
        }
        ComputedFields: never
        Insert: {
          arbzg_pause_minutes?: number
          created_at?: string
          edit_reason?: string | null
          edited_at?: string | null
          edited_by?: string | null
          ended_at?: string | null
          id?: string
          minutes: number
          notes?: string | null
          pause_minutes?: number | null
          started_at?: string | null
          tenant_id?: string | null
          updated_at?: string
          user_id: string
          work_date: string
        }
        Update: {
          arbzg_pause_minutes?: number
          created_at?: string
          edit_reason?: string | null
          edited_at?: string | null
          edited_by?: string | null
          ended_at?: string | null
          id?: string
          minutes?: number
          notes?: string | null
          pause_minutes?: number | null
          started_at?: string | null
          tenant_id?: string | null
          updated_at?: string
          user_id?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "time_entries_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      time_entry_corrections: {
        Row: {
          correction_date: string
          correction_minutes: number
          created_at: string | null
          created_by: string
          id: string
          reason: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          correction_date?: string
          correction_minutes: number
          created_at?: string | null
          created_by: string
          id?: string
          reason: string
          user_id: string
        }
        Update: {
          correction_date?: string
          correction_minutes?: number
          created_at?: string | null
          created_by?: string
          id?: string
          reason?: string
          user_id?: string
        }
        Relationships: []
      }
      time_entry_history: {
        Row: {
          change_type: string
          changed_at: string
          changed_by: string | null
          created_at: string
          ended_at: string | null
          entry_date: string
          id: string
          minutes: number | null
          notes: string | null
          pause_minutes: number | null
          started_at: string | null
          time_entry_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          change_type: string
          changed_at?: string
          changed_by?: string | null
          created_at?: string
          ended_at?: string | null
          entry_date: string
          id?: string
          minutes?: number | null
          notes?: string | null
          pause_minutes?: number | null
          started_at?: string | null
          time_entry_id: string
          user_id: string
        }
        Update: {
          change_type?: string
          changed_at?: string
          changed_by?: string | null
          created_at?: string
          ended_at?: string | null
          entry_date?: string
          id?: string
          minutes?: number | null
          notes?: string | null
          pause_minutes?: number | null
          started_at?: string | null
          time_entry_id?: string
          user_id?: string
        }
        Relationships: []
      }
      todo_categories: {
        Row: {
          color: string | null
          created_at: string
          icon: string | null
          id: string
          is_active: boolean
          label: string
          name: string
          order_index: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          label: string
          name: string
          order_index?: number
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean
          label?: string
          name?: string
          order_index?: number
          updated_at?: string
        }
        Relationships: []
      }
      todos: {
        Row: {
          assigned_to: string[] | null
          category_id: string
          completed_at: string | null
          created_at: string
          due_date: string | null
          id: string
          is_completed: boolean
          tenant_id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string[] | null
          category_id: string
          completed_at?: string | null
          created_at?: string
          due_date?: string | null
          id?: string
          is_completed?: boolean
          tenant_id: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          assigned_to?: string[] | null
          category_id?: string
          completed_at?: string | null
          created_at?: string
          due_date?: string | null
          id?: string
          is_completed?: boolean
          tenant_id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "todos_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "todo_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "todos_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_backlog: {
        Row: {
          campaign_id: string | null
          cluster: string | null
          content_pillar: string | null
          created_at: string
          created_by: string
          id: string
          notes: string | null
          owner_id: string | null
          priority: number
          short_description: string | null
          status: string
          tags: string[]
          tenant_id: string
          topic: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campaign_id?: string | null
          cluster?: string | null
          content_pillar?: string | null
          created_at?: string
          created_by: string
          id?: string
          notes?: string | null
          owner_id?: string | null
          priority?: number
          short_description?: string | null
          status?: string
          tags?: string[]
          tenant_id: string
          topic: string
          updated_at?: string
        }
        Update: {
          campaign_id?: string | null
          cluster?: string | null
          content_pillar?: string | null
          created_at?: string
          created_by?: string
          id?: string
          notes?: string | null
          owner_id?: string | null
          priority?: number
          short_description?: string | null
          status?: string
          tags?: string[]
          tenant_id?: string
          topic?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_backlog_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "social_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_backlog_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_backlog_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_backlog_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_catalog_links: {
        Row: {
          committee_id: string | null
          created_at: string
          id: string
          kind: string
          region_id: string | null
          tenant_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          committee_id?: string | null
          created_at?: string
          id?: string
          kind: string
          region_id?: string | null
          tenant_id: string
          topic_id: string
        }
        Update: {
          committee_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          region_id?: string | null
          tenant_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_catalog_links_tenant_id_committee_id_fkey"
            columns: ["tenant_id", "committee_id"]
            isOneToOne: false
            referencedRelation: "committees"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "topic_catalog_links_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_catalog_links_tenant_id_region_id_fkey"
            columns: ["tenant_id", "region_id"]
            isOneToOne: false
            referencedRelation: "regions"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "topic_catalog_links_tenant_id_topic_id_fkey"
            columns: ["tenant_id", "topic_id"]
            isOneToOne: true
            referencedRelation: "topics"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      topic_module_settings: {
        Row: {
          creation_policy: string
          is_enabled: boolean
          max_topics: number
          module: string
          requirement: string
          show_filter: boolean
          tenant_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          creation_policy?: string
          is_enabled?: boolean
          max_topics?: number
          module: string
          requirement?: string
          show_filter?: boolean
          tenant_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          creation_policy?: string
          is_enabled?: boolean
          max_topics?: number
          module?: string
          requirement?: string
          show_filter?: boolean
          tenant_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "topic_module_settings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      topics: {
        Row: {
          color: string | null
          created_at: string
          created_by: string | null
          description: string | null
          icon: string | null
          id: string
          is_active: boolean
          label: string
          merged_at: string | null
          merged_into: string | null
          name: string
          order_index: number
          tenant_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          label: string
          merged_at?: string | null
          merged_into?: string | null
          name: string
          order_index?: number
          tenant_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          color?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          label?: string
          merged_at?: string | null
          merged_into?: string | null
          name?: string
          order_index?: number
          tenant_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "topics_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topics_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      user_mywork_settings: {
        Row: {
          badge_display_mode: string
          created_at: string | null
          id: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          badge_display_mode?: string
          created_at?: string | null
          id?: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          badge_display_mode?: string
          created_at?: string | null
          id?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_navigation_visits: {
        Row: {
          created_at: string
          id: string
          last_visited_at: string
          navigation_context: string
          tenant_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_visited_at?: string
          navigation_context: string
          tenant_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          last_visited_at?: string
          navigation_context?: string
          tenant_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_navigation_visits_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      user_notification_privacy: {
        Row: {
          mode: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          mode?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          mode?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_notification_settings: {
        Row: {
          created_at: string
          email_enabled: boolean
          id: string
          is_enabled: boolean
          matrix_enabled: boolean | null
          notification_type_id: string
          push_enabled: boolean
          quiet_hours_end: string | null
          quiet_hours_start: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_enabled?: boolean
          id?: string
          is_enabled?: boolean
          matrix_enabled?: boolean | null
          notification_type_id: string
          push_enabled?: boolean
          quiet_hours_end?: string | null
          quiet_hours_start?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email_enabled?: boolean
          id?: string
          is_enabled?: boolean
          matrix_enabled?: boolean | null
          notification_type_id?: string
          push_enabled?: boolean
          quiet_hours_end?: string | null
          quiet_hours_start?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_notification_settings_notification_type_id_fkey"
            columns: ["notification_type_id"]
            isOneToOne: false
            referencedRelation: "notification_types"
            referencedColumns: ["id"]
          },
        ]
      }
      user_onboarding_state: {
        Row: {
          checklist_dismissed_at: string | null
          checklist_progress: NonNullable<Json>
          completed_at: string | null
          created_at: string
          tenant_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          checklist_dismissed_at?: string | null
          checklist_progress?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          checklist_dismissed_at?: string | null
          checklist_progress?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_onboarding_state_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      user_planning_preferences: {
        Row: {
          created_at: string
          default_collaborators: Json | null
          id: string
          tenant_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          default_collaborators?: Json | null
          id?: string
          tenant_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          default_collaborators?: Json | null
          id?: string
          tenant_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_planning_preferences_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      user_preferences: {
        Row: {
          id: string
          key: string
          tenant_id: string | null
          updated_at: string
          user_id: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id?: string
          key: string
          tenant_id?: string | null
          updated_at?: string
          user_id: string
          value?: NonNullable<Json>
        }
        Update: {
          id?: string
          key?: string
          tenant_id?: string | null
          updated_at?: string
          user_id?: string
          value?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "user_preferences_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          user_id: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_sessions: {
        Row: {
          created_at: string | null
          device_id: string | null
          device_info: string | null
          id: string
          ip_address: string | null
          is_current: boolean | null
          last_active_at: string | null
          session_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          device_id?: string | null
          device_info?: string | null
          id?: string
          ip_address?: string | null
          is_current?: boolean | null
          last_active_at?: string | null
          session_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          device_id?: string | null
          device_info?: string | null
          id?: string
          ip_address?: string | null
          is_current?: boolean | null
          last_active_at?: string | null
          session_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_status: {
        Row: {
          auto_away_enabled: boolean
          color: string | null
          created_at: string
          custom_message: string | null
          emoji: string | null
          id: string
          last_activity: string
          notifications_enabled: boolean
          status_type: Database["public"]["Enums"]["user_status_type"]
          status_until: string | null
          tenant_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auto_away_enabled?: boolean
          color?: string | null
          created_at?: string
          custom_message?: string | null
          emoji?: string | null
          id?: string
          last_activity?: string
          notifications_enabled?: boolean
          status_type?: Database["public"]["Enums"]["user_status_type"]
          status_until?: string | null
          tenant_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          auto_away_enabled?: boolean
          color?: string | null
          created_at?: string
          custom_message?: string | null
          emoji?: string | null
          id?: string
          last_activity?: string
          notifications_enabled?: boolean
          status_type?: Database["public"]["Enums"]["user_status_type"]
          status_until?: string | null
          tenant_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_status_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      user_tenant_memberships: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          role: string
          tenant_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          role?: string
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          role?: string
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_tenant_memberships_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      vacation_checklist_responses: {
        Row: {
          assigned_to: string | null
          checklist_item_id: string
          completed: boolean
          completed_at: string | null
          completed_by: string | null
          created_at: string
          due_on: string | null
          id: string
          leave_request_id: string
          note: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          checklist_item_id: string
          completed?: boolean
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          due_on?: string | null
          id?: string
          leave_request_id: string
          note?: string | null
          user_id: string
        }
        Update: {
          assigned_to?: string | null
          checklist_item_id?: string
          completed?: boolean
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          due_on?: string | null
          id?: string
          leave_request_id?: string
          note?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vacation_checklist_responses_checklist_item_id_fkey"
            columns: ["checklist_item_id"]
            isOneToOne: false
            referencedRelation: "vacation_checklist_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vacation_checklist_responses_leave_request_id_fkey"
            columns: ["leave_request_id"]
            isOneToOne: false
            referencedRelation: "leave_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      vacation_checklist_templates: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          label: string
          reminder_after: boolean
          sort_order: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          label: string
          reminder_after?: boolean
          sort_order?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          label?: string
          reminder_after?: boolean
          sort_order?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vacation_checklist_templates_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      vacation_history: {
        Row: {
          annual_entitlement: number
          carry_over_from_previous: number | null
          carry_over_to_next: number | null
          created_at: string | null
          expired_days: number | null
          id: string
          notes: string | null
          total_taken: number | null
          updated_at: string | null
          user_id: string
          year: number
        }
        ComputedFields: never
        Insert: {
          annual_entitlement?: number
          carry_over_from_previous?: number | null
          carry_over_to_next?: number | null
          created_at?: string | null
          expired_days?: number | null
          id?: string
          notes?: string | null
          total_taken?: number | null
          updated_at?: string | null
          user_id: string
          year: number
        }
        Update: {
          annual_entitlement?: number
          carry_over_from_previous?: number | null
          carry_over_to_next?: number | null
          created_at?: string | null
          expired_days?: number | null
          id?: string
          notes?: string | null
          total_taken?: number | null
          updated_at?: string | null
          user_id?: string
          year?: number
        }
        Relationships: []
      }
      widget_configurations: {
        Row: {
          configuration: NonNullable<Json>
          created_at: string
          id: string
          updated_at: string
          user_id: string
          widget_id: string
          widget_type: string
        }
        ComputedFields: never
        Insert: {
          configuration?: NonNullable<Json>
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
          widget_id: string
          widget_type: string
        }
        Update: {
          configuration?: NonNullable<Json>
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
          widget_id?: string
          widget_type?: string
        }
        Relationships: []
      }
      widget_rate_limits: {
        Row: {
          created_at: string
          event_type: string
          id: string
          ip_address: string
          limit_key: string
          request_count: number
          session_id: string
          updated_at: string
          window_expires_at: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          ip_address: string
          limit_key: string
          request_count?: number
          session_id: string
          updated_at?: string
          window_expires_at: string
          window_started_at: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          ip_address?: string
          limit_key?: string
          request_count?: number
          session_id?: string
          updated_at?: string
          window_expires_at?: string
          window_started_at?: string
        }
        Relationships: []
      }
      workflow_action_log: {
        Row: {
          action_config: NonNullable<Json>
          action_type: string
          created_at: string
          error: string | null
          id: string
          result: Json | null
          run_id: string
          status: string
          step_index: number
        }
        ComputedFields: never
        Insert: {
          action_config?: NonNullable<Json>
          action_type: string
          created_at?: string
          error?: string | null
          id?: string
          result?: Json | null
          run_id: string
          status?: string
          step_index: number
        }
        Update: {
          action_config?: NonNullable<Json>
          action_type?: string
          created_at?: string
          error?: string | null
          id?: string
          result?: Json | null
          run_id?: string
          status?: string
          step_index?: number
        }
        Relationships: [
          {
            foreignKeyName: "workflow_action_log_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "workflow_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      workflow_definitions: {
        Row: {
          actions: NonNullable<Json>
          conditions: NonNullable<Json>
          created_at: string
          created_by: string | null
          cron_expression: string | null
          description: string | null
          id: string
          is_active: boolean
          last_triggered_at: string | null
          name: string
          tenant_id: string
          trigger_config: NonNullable<Json>
          trigger_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actions?: NonNullable<Json>
          conditions?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          cron_expression?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          last_triggered_at?: string | null
          name: string
          tenant_id: string
          trigger_config?: NonNullable<Json>
          trigger_type: string
          updated_at?: string
        }
        Update: {
          actions?: NonNullable<Json>
          conditions?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          cron_expression?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          last_triggered_at?: string | null
          name?: string
          tenant_id?: string
          trigger_config?: NonNullable<Json>
          trigger_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      workflow_runs: {
        Row: {
          error: string | null
          finished_at: string | null
          id: string
          is_dry_run: boolean
          parent_run_id: string | null
          result: Json | null
          started_at: string
          status: string
          step_log: NonNullable<Json>
          tenant_id: string
          trigger_payload: Json | null
          trigger_type: string
          workflow_id: string
        }
        ComputedFields: never
        Insert: {
          error?: string | null
          finished_at?: string | null
          id?: string
          is_dry_run?: boolean
          parent_run_id?: string | null
          result?: Json | null
          started_at?: string
          status?: string
          step_log?: NonNullable<Json>
          tenant_id: string
          trigger_payload?: Json | null
          trigger_type: string
          workflow_id: string
        }
        Update: {
          error?: string | null
          finished_at?: string | null
          id?: string
          is_dry_run?: boolean
          parent_run_id?: string | null
          result?: Json | null
          started_at?: string
          status?: string
          step_log?: NonNullable<Json>
          tenant_id?: string
          trigger_payload?: Json | null
          trigger_type?: string
          workflow_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workflow_runs_parent_run_id_fkey"
            columns: ["parent_run_id"]
            isOneToOne: false
            referencedRelation: "workflow_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workflow_runs_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "workflow_definitions"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      archived_meeting_protocol_tasks: {
        Row: {
          archive_id: string | null
          archived_at: string | null
          assigned_to: string | null
          completed_at: string | null
          description: string | null
          due_date: string | null
          id: string | null
          meeting_id: string | null
          parent_task_id: string | null
          tenant_id: string | null
          title: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "archived_tasks_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meetings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      fraktion_buero_aktive_links: {
        Row: {
          buero_tenant_id: string | null
          created_at: string | null
          fraktion_tenant_id: string | null
          id: string | null
          valid_from: string | null
          valid_until: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "fraktion_buero_links_buero_tenant_id_fkey"
            columns: ["buero_tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fraktion_buero_links_fraktion_tenant_id_fkey"
            columns: ["fraktion_tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_question_cards: {
        Row: {
          answer_content: Json | null
          answer_revision: number | null
          answer_short: string | null
          answer_text: string | null
          answer_updated_at: string | null
          answered_at: string | null
          answered_by: string | null
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          assigned_to_person: Json | null
          created_at: string | null
          created_by: string | null
          created_by_person: Json | null
          description: string | null
          effective_review_status: string | null
          id: string | null
          merged_into: string | null
          review_due_at: string | null
          review_status: string | null
          revision: number | null
          search_vector: unknown
          server_now: string | null
          tags: Json | null
          tenant_id: string | null
          title: string | null
          title_search_vector: unknown
          updated_at: string | null
          updated_by: string | null
          verified_answer_revision: number | null
          verified_at: string | null
          verified_by: string | null
          verified_by_person: Json | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "knowledge_questions_merge_target"
            columns: ["tenant_id", "merged_into"]
            isOneToOne: false
            referencedRelation: "knowledge_question_cards"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_questions_merge_target"
            columns: ["tenant_id", "merged_into"]
            isOneToOne: false
            referencedRelation: "knowledge_question_summaries"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_questions_merge_target"
            columns: ["tenant_id", "merged_into"]
            isOneToOne: false
            referencedRelation: "knowledge_questions"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_questions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_question_comment_cards: {
        Row: {
          author_id: string | null
          author_person: Json | null
          body: string | null
          created_at: string | null
          id: string | null
          question_id: string | null
          revision: number | null
          tenant_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "knowledge_question_comments_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_cards"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_comments_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_question_summaries"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "knowledge_question_comments_tenant_id_question_id_fkey"
            columns: ["tenant_id", "question_id"]
            isOneToOne: false
            referencedRelation: "knowledge_questions"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      knowledge_question_summaries: {
        Row: {
          answer_excerpt: string | null
          answer_short: string | null
          answer_updated_at: string | null
          answered_at: string | null
          assigned_to: string | null
          assigned_to_person: Json | null
          created_at: string | null
          created_by: string | null
          created_by_person: Json | null
          description: string | null
          effective_review_status: string | null
          id: string | null
          review_due_at: string | null
          review_status: string | null
          revision: number | null
          server_now: string | null
          tags: Json | null
          tenant_id: string | null
          title: string | null
          updated_at: string | null
          verified_at: string | null
          verified_by_person: Json | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "knowledge_questions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      matrix_widget_feedback_admin_stats: {
        Row: {
          helpful_count: number | null
          helpful_ratio: number | null
          last_feedback_at: string | null
          not_helpful_count: number | null
          not_helpful_ratio: number | null
          open_improvement_triggers: number | null
          tenant_id: string | null
          total_feedback: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "matrix_widget_message_feedback_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_protocol_tasks: {
        Row: {
          archived: boolean | null
          assigned_to: string | null
          completed_at: string | null
          due_date: string | null
          id: string | null
          meeting_id: string | null
          parent_task_id: string | null
          status: string | null
          tenant_id: string | null
          title: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      notification_delivery_health: {
        Row: {
          email_failed_count: number | null
          email_oldest_open_age_seconds: number | null
          email_oldest_open_at: string | null
          email_open_count: number | null
          failed_count: number | null
          oldest_open_age_seconds: number | null
          oldest_open_at: string | null
          open_count: number | null
          processing_count: number | null
          tenant_id: string | null
          urgent_unconfirmed_count: number | null
          urgent_unconfirmed_since: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      parlis_deputy_profiles: {
        Row: {
          deputy_name: string | null
          legislature: number | null
          mandate_id: string | null
          profile_key: string | null
          vorgangs_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "parlis_deputy_mandates_legislature_vorgangs_id_fkey"
            columns: ["legislature", "vorgangs_id"]
            isOneToOne: false
            referencedRelation: "parlis_proceedings"
            referencedColumns: ["legislature", "vorgangs_id"]
          },
          {
            foreignKeyName: "parlis_deputy_mandates_mandate_id_fkey"
            columns: ["mandate_id"]
            isOneToOne: false
            referencedRelation: "election_history_mandates"
            referencedColumns: ["id"]
          },
        ]
      }
      parlis_initiative_rankings: {
        Row: {
          legislature: number | null
          rankings: Json | null
        }
        ComputedFields: never
        Relationships: []
      }
      parlis_wp17_deputy_activity: {
        Row: {
          document_count: number | null
          document_kind: string | null
          profile_key: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_rls_coverage: {
        Row: {
          client_grant: boolean | null
          has_tenant_id: boolean | null
          has_user_id: boolean | null
          policy_count: number | null
          rls_enabled: boolean | null
          rls_forced: boolean | null
          table_name: unknown
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      _briefing_task_event: {
        Args: { _task: string; _text: string }
        Returns: undefined
      }
      _create_default_checklist_items_impl: {
        Args: { planning_id: string; template_id_param?: string }
        Returns: undefined
      }
      _ensure_topic: {
        Args: { p_label: string; p_tenant: string }
        Returns: string
      }
      _meeting_default_end: { Args: { _date: string }; Returns: string }
      _meeting_default_start: { Args: { _date: string }; Returns: string }
      _ministry_topic_cloud: {
        Args: Record<PropertyKey, never>
        Returns: {
          color: string
          description: string
          icon: string
          label: string
          lines: string[]
          sort: number
        }[]
      }
      ack_task_nudge: {
        Args: { _reply?: string; _task_id: string }
        Returns: undefined
      }
      acknowledge_meeting_protocol: {
        Args: {
          p_comment?: string
          p_meeting_id: string
          p_protocol_hash?: string
        }
        Returns: undefined
      }
      active_tenant_role_internal: {
        Args: { _tenant_id: string; _user_id: string }
        Returns: string
      }
      add_decision_participants:
        | { Args: { _decision_id: string; _user_ids: string[] }; Returns: Json }
        | {
            Args: {
              _decision_id: string
              _tenant_id: string
              _user_ids: string[]
            }
            Returns: Json
          }
      adopt_fraktion_decision_task: {
        Args: {
          _faellig_am?: string
          _idempotency_key: string
          _package_id: string
          _tenant_id: string
        }
        Returns: Json
      }
      advance_appointment_briefing: {
        Args: { _action: string; _appointment_id: string }
        Returns: undefined
      }
      answer_two_truths_quiz: {
        Args: { p_guess: number; p_quiz: string; p_tenant: string }
        Returns: Json
      }
      apply_verified_election_period: {
        Args: { period_number_to_apply: number }
        Returns: Json
      }
      approve_gdpr_delete: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      archive_completed_task: {
        Args: { p_task_id: string; p_user_id: string }
        Returns: string
      }
      archive_contact: {
        Args: { p_contact_id: string; p_reason?: string }
        Returns: Json
      }
      archive_decision_system: {
        Args: { _decision_id: string; _tenant_id: string }
        Returns: Json
      }
      archive_employee_year_stats: {
        Args: { target_year: number }
        Returns: number
      }
      archive_meeting_with_stafette: {
        Args: { _meeting_id: string }
        Returns: Json
      }
      assemble_election_history: {
        Args: { selected_period: string }
        Returns: undefined
      }
      assert_demo_notification_admin: {
        Args: {
          p_entity_ids: string[]
          p_max_ids?: number
          p_tenant_id: string
        }
        Returns: undefined
      }
      assign_contact_to_organization: {
        Args: { contact_id: string; org_id: string }
        Returns: undefined
      }
      assign_from_responsibility_matrix: {
        Args: { p_id: string; p_kind: string; p_tenant: string; p_user: string }
        Returns: undefined
      }
      audit_request_ip: { Args: Record<PropertyKey, never>; Returns: string }
      audit_rls_gaps: {
        Args: Record<PropertyKey, never>
        Returns: {
          has_tenant_id: boolean
          policy_count: number
          reason: string
          severity: string
          table_name: string
        }[]
      }
      audit_rls_policies: {
        Args: { _tables?: string[] }
        Returns: {
          command: string
          has_check: boolean
          has_using: boolean
          permissive: string
          policy_name: string
          roles: unknown[]
          table_name: string
        }[]
      }
      auto_archive_completed_preparations: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      auto_update_poll_status: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      batch_task_stafette_action: {
        Args: { _action: string; _task_ids: string[]; _tenant_id: string }
        Returns: Json
      }
      batch_task_stafette_preview: {
        Args: { _action: string; _task_ids: string[]; _tenant_id: string }
        Returns: Json
      }
      buero_fachvermerk_freigaben: {
        Args: { _buero_tenant_id: string }
        Returns: Json
      }
      buero_fachvermerk_uebernahmen: {
        Args: { _buero_tenant_id: string }
        Returns: Json
      }
      buero_fachvermerk_uebernehmen: {
        Args: {
          _buero_tenant_id: string
          _freigabe_id: string
          _ziel_art: string
          _ziel_id: string
        }
        Returns: string
      }
      bulk_update_contact_fields: {
        Args: {
          _ids: string[]
          _operation: string
          _tenant_id: string
          _value: Json
        }
        Returns: number
      }
      calendar_sync_slot: {
        Args: {
          _interval: number
          _now: string
          _time: string
          _timezone: string
        }
        Returns: string
      }
      can_access_decision: {
        Args: { p_decision_id: string; p_user_id: string }
        Returns: boolean
      }
      can_access_knowledge_document: {
        Args: { _document_id: string; _user_id: string }
        Returns: boolean
      }
      can_access_letter_for_collaboration: {
        Args: { _letter_id: string; _user_id: string }
        Returns: boolean
      }
      can_edit_knowledge_document: {
        Args: { _document_id: string; _user_id: string }
        Returns: boolean
      }
      can_manage_case_item_visibility: {
        Args: { _case_item_id: string; _user_id: string }
        Returns: boolean
      }
      can_manage_dashboard: {
        Args: { dashboard_id: string; user_id: string }
        Returns: boolean
      }
      can_read_field: {
        Args: { _column: string; _table: string; _user_id: string }
        Returns: boolean
      }
      can_read_fraktion_exchange_package: {
        Args: { _package_id: string; _user_id: string }
        Returns: boolean
      }
      can_respond_fraktion_exchange_package: {
        Args: { _package_id: string; _user_id: string }
        Returns: boolean
      }
      can_revoke_fraktion_exchange_package: {
        Args: { _package_id: string; _user_id: string }
        Returns: boolean
      }
      can_view_daily_briefing_receipt: {
        Args: { _briefing_id: string; _reader_id: string }
        Returns: boolean
      }
      can_view_employee_hr: {
        Args: { p_tenant: string; p_user: string }
        Returns: boolean
      }
      can_view_event_planning: {
        Args: { _planning_id: string; _user_id: string }
        Returns: boolean
      }
      can_view_message_confirmations: {
        Args: { message_id_param: string }
        Returns: boolean
      }
      can_view_message_recipients: {
        Args: { message_id_param: string }
        Returns: boolean
      }
      can_write_field: {
        Args: { _column: string; _table: string; _user_id: string }
        Returns: boolean
      }
      case_interaction_mention_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      case_item_access_selftest: { Args: { p_tenant: string }; Returns: Json }
      case_timeline_event_json: {
        Args: {
          p_actor_name?: string
          p_created_at: string
          p_description: string
          p_event_type: string
          p_id: string
          p_metadata: Json
          p_title: string
        }
        Returns: Json
      }
      check_and_archive_decision: {
        Args: { p_decision_id: string }
        Returns: undefined
      }
      claim_calendar_sync: { Args: { _setting_id: string }; Returns: string }
      claim_decision_invitation_dispatches: {
        Args: { _limit?: number }
        Returns: {
          decision_description: string
          decision_id: string
          decision_title: string
          dispatch_id: string
          participant_id: string
          participant_token: string
          task_title: string
          tenant_id: string
          user_id: string
        }[]
      }
      claim_decision_notification_email_dispatch_for: {
        Args: { _notification_id: string }
        Returns: {
          claim_token: string
          dispatch_id: string
        }[]
      }
      claim_decision_notification_email_dispatches: {
        Args: { _limit?: number }
        Returns: {
          claim_token: string
          decision_id: string
          dispatch_id: string
          message: string
          notification_id: string
          notification_type_id: string
          priority: string
          tenant_id: string
          title: string
          type_name: string
          user_id: string
        }[]
      }
      claim_jour_fixe_reservations: {
        Args: { _meeting_id: string }
        Returns: number
      }
      claim_matrix_revocation_outbox: {
        Args: { _limit?: number }
        Returns: {
          attempt: number
          outbox_id: string
          target_tenant: string
          target_user: string
        }[]
      }
      claim_notification_deliveries: {
        Args: { _limit?: number; _notification_id?: string }
        Returns: {
          attempts: number
          channel: string
          claim_token: string
          data: Json
          delivery_id: string
          message: string
          notification_id: string
          priority: string
          target_id: string
          tenant_id: string
          title: string
          user_id: string
        }[]
      }
      claim_notification_delivery_receipts: {
        Args: { _delivery_id?: string; _limit?: number }
        Returns: {
          delivery_id: string
          provider_message_id: string
          receipt_claim_token: string
          target_id: string
          tenant_id: string
          user_id: string
        }[]
      }
      claim_poll_followup: {
        Args: {
          _claim_timeout_minutes?: number
          _expected_attempt: number
          _poll_id: string
        }
        Returns: number
      }
      cleanup_bulk_action_audit: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      cleanup_edge_function_cache: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      cleanup_quick_note_receipts: {
        Args: { p_days?: number; p_limit?: number }
        Returns: number
      }
      cleanup_stale_news_articles: {
        Args: { retention_days?: number }
        Returns: number
      }
      cleanup_workflow_runs: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      complete_appointment_briefing: {
        Args: { _appointment_id: string }
        Returns: undefined
      }
      complete_employee_hr_step: {
        Args: {
          p_confirmed_on?: string
          p_deputy?: string
          p_document?: string
          p_step: string
        }
        Returns: undefined
      }
      complete_leave_handover_item: {
        Args: { _completed: boolean; _item_id: string; _note?: string }
        Returns: Json
      }
      config_delete_impact: {
        Args: { _id: string; _table: string }
        Returns: Json
      }
      config_item_name: { Args: { _label: string }; Returns: string }
      config_item_references: {
        Args: { _id: string; _table: string }
        Returns: Json
      }
      config_rename_action_field: {
        Args: {
          _actions: Json
          _field: string
          _new: string
          _old: string[]
          _tables: string[]
        }
        Returns: Json
      }
      config_rename_conditions: {
        Args: { _fields: string[]; _new: string; _node: Json; _old: string[] }
        Returns: Json
      }
      config_rename_keys: {
        Args: { _fields: string[]; _new: string; _node: Json; _old: string[] }
        Returns: Json
      }
      configure_team_rituals: {
        Args: { p_enabled: boolean; p_tenant: string }
        Returns: undefined
      }
      confirm_analysis_candidate_identity: {
        Args: { candidacy: string }
        Returns: undefined
      }
      confirm_election_history_deputy: {
        Args: {
          mandate_ids: string[]
          person_name: string
          target_person?: string
        }
        Returns: string
      }
      confirm_employee_hr_gdpr: {
        Args: { p_step: string; p_version: string }
        Returns: undefined
      }
      confirm_event_planning_calendar_date: {
        Args: {
          _calendar_user?: string
          _date_id: string
          _planning_id: string
        }
        Returns: string
      }
      confirm_ministry_history_assignments: {
        Args: { expected_entries: Json }
        Returns: number
      }
      confirm_poll_winner: {
        Args: { _poll_id: string; _slot_id: string }
        Returns: {
          appointment_id: string
          slot_id: string
        }[]
      }
      connect_election_history_mandates: {
        Args: { mandate_ids: string[] }
        Returns: string
      }
      contacts_secured:
        | {
            Args: {
              _row: Omit<
                Database["public"]["Tables"]["appointment_contacts"]["Row"],
                Database["public"]["Tables"]["appointment_contacts"]["ComputedFields"]
              >
            }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.contacts_secured(_row => appointments), public.contacts_secured(_row => appointment_contacts), public.contacts_secured(_row => contacts), public.contacts_secured(_row => distribution_list_members), public.contacts_secured(_row => contact_activities), public.contacts_secured(_row => document_contacts), public.contacts_secured(_row => funding_participants), public.contacts_secured(_row => case_file_contacts), public.contacts_secured(_row => contact_topics), public.contacts_secured(_row => case_items), public.contacts_secured(_row => contact_briefing_memory), public.contacts_secured(_row => facts). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
            SetofOptions: {
              from: "appointment_contacts"
              to: "contacts"
              isOneToOne: true
              isSetofReturn: true
            }
          }
        | {
            Args: {
              _row: Omit<
                Database["public"]["Tables"]["appointments"]["Row"],
                Database["public"]["Tables"]["appointments"]["ComputedFields"]
              >
            }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.contacts_secured(_row => appointments), public.contacts_secured(_row => appointment_contacts), public.contacts_secured(_row => contacts), public.contacts_secured(_row => distribution_list_members), public.contacts_secured(_row => contact_activities), public.contacts_secured(_row => document_contacts), public.contacts_secured(_row => funding_participants), public.contacts_secured(_row => case_file_contacts), public.contacts_secured(_row => contact_topics), public.contacts_secured(_row => case_items), public.contacts_secured(_row => contact_briefing_memory), public.contacts_secured(_row => facts). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
            SetofOptions: {
              from: "appointments"
              to: "contacts"
              isOneToOne: true
              isSetofReturn: true
            }
          }
        | {
            Args: {
              _row: Omit<
                Database["public"]["Tables"]["case_file_contacts"]["Row"],
                Database["public"]["Tables"]["case_file_contacts"]["ComputedFields"]
              >
            }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.contacts_secured(_row => appointments), public.contacts_secured(_row => appointment_contacts), public.contacts_secured(_row => contacts), public.contacts_secured(_row => distribution_list_members), public.contacts_secured(_row => contact_activities), public.contacts_secured(_row => document_contacts), public.contacts_secured(_row => funding_participants), public.contacts_secured(_row => case_file_contacts), public.contacts_secured(_row => contact_topics), public.contacts_secured(_row => case_items), public.contacts_secured(_row => contact_briefing_memory), public.contacts_secured(_row => facts). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
            SetofOptions: {
              from: "case_file_contacts"
              to: "contacts"
              isOneToOne: true
              isSetofReturn: true
            }
          }
        | {
            Args: {
              _row: Omit<
                Database["public"]["Tables"]["case_items"]["Row"],
                Database["public"]["Tables"]["case_items"]["ComputedFields"]
              >
            }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.contacts_secured(_row => appointments), public.contacts_secured(_row => appointment_contacts), public.contacts_secured(_row => contacts), public.contacts_secured(_row => distribution_list_members), public.contacts_secured(_row => contact_activities), public.contacts_secured(_row => document_contacts), public.contacts_secured(_row => funding_participants), public.contacts_secured(_row => case_file_contacts), public.contacts_secured(_row => contact_topics), public.contacts_secured(_row => case_items), public.contacts_secured(_row => contact_briefing_memory), public.contacts_secured(_row => facts). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
            SetofOptions: {
              from: "case_items"
              to: "contacts"
              isOneToOne: true
              isSetofReturn: true
            }
          }
        | {
            Args: {
              _row: Omit<
                Database["public"]["Tables"]["contact_activities"]["Row"],
                Database["public"]["Tables"]["contact_activities"]["ComputedFields"]
              >
            }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.contacts_secured(_row => appointments), public.contacts_secured(_row => appointment_contacts), public.contacts_secured(_row => contacts), public.contacts_secured(_row => distribution_list_members), public.contacts_secured(_row => contact_activities), public.contacts_secured(_row => document_contacts), public.contacts_secured(_row => funding_participants), public.contacts_secured(_row => case_file_contacts), public.contacts_secured(_row => contact_topics), public.contacts_secured(_row => case_items), public.contacts_secured(_row => contact_briefing_memory), public.contacts_secured(_row => facts). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
            SetofOptions: {
              from: "contact_activities"
              to: "contacts"
              isOneToOne: true
              isSetofReturn: true
            }
          }
        | {
            Args: {
              _row: Omit<
                Database["public"]["Tables"]["contact_briefing_memory"]["Row"],
                Database["public"]["Tables"]["contact_briefing_memory"]["ComputedFields"]
              >
            }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.contacts_secured(_row => appointments), public.contacts_secured(_row => appointment_contacts), public.contacts_secured(_row => contacts), public.contacts_secured(_row => distribution_list_members), public.contacts_secured(_row => contact_activities), public.contacts_secured(_row => document_contacts), public.contacts_secured(_row => funding_participants), public.contacts_secured(_row => case_file_contacts), public.contacts_secured(_row => contact_topics), public.contacts_secured(_row => case_items), public.contacts_secured(_row => contact_briefing_memory), public.contacts_secured(_row => facts). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
            SetofOptions: {
              from: "contact_briefing_memory"
              to: "contacts"
              isOneToOne: true
              isSetofReturn: true
            }
          }
        | {
            Args: {
              _row: Omit<
                Database["public"]["Tables"]["contact_topics"]["Row"],
                Database["public"]["Tables"]["contact_topics"]["ComputedFields"]
              >
            }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.contacts_secured(_row => appointments), public.contacts_secured(_row => appointment_contacts), public.contacts_secured(_row => contacts), public.contacts_secured(_row => distribution_list_members), public.contacts_secured(_row => contact_activities), public.contacts_secured(_row => document_contacts), public.contacts_secured(_row => funding_participants), public.contacts_secured(_row => case_file_contacts), public.contacts_secured(_row => contact_topics), public.contacts_secured(_row => case_items), public.contacts_secured(_row => contact_briefing_memory), public.contacts_secured(_row => facts). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
            SetofOptions: {
              from: "contact_topics"
              to: "contacts"
              isOneToOne: true
              isSetofReturn: true
            }
          }
        | {
            Args: {
              _row: Omit<
                Database["public"]["Tables"]["contacts"]["Row"],
                Database["public"]["Tables"]["contacts"]["ComputedFields"]
              >
            }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.contacts_secured(_row => appointments), public.contacts_secured(_row => appointment_contacts), public.contacts_secured(_row => contacts), public.contacts_secured(_row => distribution_list_members), public.contacts_secured(_row => contact_activities), public.contacts_secured(_row => document_contacts), public.contacts_secured(_row => funding_participants), public.contacts_secured(_row => case_file_contacts), public.contacts_secured(_row => contact_topics), public.contacts_secured(_row => case_items), public.contacts_secured(_row => contact_briefing_memory), public.contacts_secured(_row => facts). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
            SetofOptions: {
              from: "contacts"
              to: "contacts"
              isOneToOne: true
              isSetofReturn: true
            }
          }
        | {
            Args: {
              _row: Omit<
                Database["public"]["Tables"]["distribution_list_members"]["Row"],
                Database["public"]["Tables"]["distribution_list_members"]["ComputedFields"]
              >
            }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.contacts_secured(_row => appointments), public.contacts_secured(_row => appointment_contacts), public.contacts_secured(_row => contacts), public.contacts_secured(_row => distribution_list_members), public.contacts_secured(_row => contact_activities), public.contacts_secured(_row => document_contacts), public.contacts_secured(_row => funding_participants), public.contacts_secured(_row => case_file_contacts), public.contacts_secured(_row => contact_topics), public.contacts_secured(_row => case_items), public.contacts_secured(_row => contact_briefing_memory), public.contacts_secured(_row => facts). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
            SetofOptions: {
              from: "distribution_list_members"
              to: "contacts"
              isOneToOne: true
              isSetofReturn: true
            }
          }
        | {
            Args: {
              _row: Omit<
                Database["public"]["Tables"]["document_contacts"]["Row"],
                Database["public"]["Tables"]["document_contacts"]["ComputedFields"]
              >
            }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.contacts_secured(_row => appointments), public.contacts_secured(_row => appointment_contacts), public.contacts_secured(_row => contacts), public.contacts_secured(_row => distribution_list_members), public.contacts_secured(_row => contact_activities), public.contacts_secured(_row => document_contacts), public.contacts_secured(_row => funding_participants), public.contacts_secured(_row => case_file_contacts), public.contacts_secured(_row => contact_topics), public.contacts_secured(_row => case_items), public.contacts_secured(_row => contact_briefing_memory), public.contacts_secured(_row => facts). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
            SetofOptions: {
              from: "document_contacts"
              to: "contacts"
              isOneToOne: true
              isSetofReturn: true
            }
          }
        | {
            Args: {
              _row: Omit<
                Database["public"]["Tables"]["facts"]["Row"],
                Database["public"]["Tables"]["facts"]["ComputedFields"]
              >
            }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.contacts_secured(_row => appointments), public.contacts_secured(_row => appointment_contacts), public.contacts_secured(_row => contacts), public.contacts_secured(_row => distribution_list_members), public.contacts_secured(_row => contact_activities), public.contacts_secured(_row => document_contacts), public.contacts_secured(_row => funding_participants), public.contacts_secured(_row => case_file_contacts), public.contacts_secured(_row => contact_topics), public.contacts_secured(_row => case_items), public.contacts_secured(_row => contact_briefing_memory), public.contacts_secured(_row => facts). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
            SetofOptions: {
              from: "facts"
              to: "contacts"
              isOneToOne: true
              isSetofReturn: true
            }
          }
        | {
            Args: {
              _row: Omit<
                Database["public"]["Tables"]["funding_participants"]["Row"],
                Database["public"]["Tables"]["funding_participants"]["ComputedFields"]
              >
            }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.contacts_secured(_row => appointments), public.contacts_secured(_row => appointment_contacts), public.contacts_secured(_row => contacts), public.contacts_secured(_row => distribution_list_members), public.contacts_secured(_row => contact_activities), public.contacts_secured(_row => document_contacts), public.contacts_secured(_row => funding_participants), public.contacts_secured(_row => case_file_contacts), public.contacts_secured(_row => contact_topics), public.contacts_secured(_row => case_items), public.contacts_secured(_row => contact_briefing_memory), public.contacts_secured(_row => facts). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
            SetofOptions: {
              from: "funding_participants"
              to: "contacts"
              isOneToOne: true
              isSetofReturn: true
            }
          }
      convert_topic_to_catalog: {
        Args: { p_kind: string; p_region_kind?: string; p_topic: string }
        Returns: Json
      }
      core_task_status_keys: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      count_demo_notifications: {
        Args: {
          p_entity_ids: string[]
          p_office_wide?: boolean
          p_tenant_id: string
        }
        Returns: number
      }
      count_quick_notes: { Args: { p_tenant_id: string }; Returns: Json }
      create_appointment_poll_with_details: {
        Args: {
          p_deadline?: string
          p_description?: string
          p_participants?: Json
          p_time_slots?: Json
          p_title: string
        }
        Returns: string
      }
      create_briefing_follow_up_task: {
        Args: {
          _appointment_id: string
          _assignee?: string
          _description?: string
          _due?: string
          _feedback_id?: string
          _priority?: string
          _title: string
        }
        Returns: string
      }
      create_case_file_document: {
        Args: {
          p_case_file_id: string
          p_file_name: string
          p_file_path: string
          p_file_size: number
          p_file_type: string
          p_notes: string
          p_relevance: string
          p_tenant_id: string
          p_title: string
        }
        Returns: string
      }
      create_case_file_task: {
        Args: {
          p_assigned_to?: string
          p_case_file_id: string
          p_id: string
          p_title: string
        }
        Returns: string
      }
      create_decision_task:
        | {
            Args: { _decision_id: string; _tenant_id: string }
            Returns: string
          }
        | { Args: { p_decision_id: string }; Returns: string }
      create_default_checklist_items:
        | { Args: { planning_id: string }; Returns: undefined }
        | {
            Args: { planning_id: string; template_id_param?: string }
            Returns: undefined
          }
      create_document_annotation_task: {
        Args: { _annotation: string; _assignee?: string; _title?: string }
        Returns: string
      }
      create_election_candidate_person: {
        Args: { identity_note?: string; person_name: string }
        Returns: Json
      }
      create_fraktion_decision: {
        Args: {
          p_data: Json
          p_draft: Json
          p_id: string
          p_kind: string
          p_participants: string[]
          p_tenant_id: string
        }
        Returns: Json
      }
      create_knowledge_document_snapshot:
        | {
            Args: {
              _document_id: string
              _snapshot_type?: string
              _yjs_state: string
            }
            Returns: string
          }
        | {
            Args: {
              _document_id: string
              _snapshot_type?: string
              _yjs_state: string
            }
            Returns: string
          }
      create_leave_handover_items: {
        Args: { _leave_id: string }
        Returns: number
      }
      create_letter_archive_follow_up_task: {
        Args: { _letter_id: string }
        Returns: string
      }
      create_meeting_action_task: {
        Args: { p_action_item_id: string }
        Returns: string
      }
      create_note_work: {
        Args: { p_kind: string; p_note_id: string }
        Returns: string
      }
      create_notification:
        | {
            Args: {
              data_param?: Json
              message_param: string
              priority_param?: string
              title_param: string
              type_name: string
              user_id_param: string
            }
            Returns: string
          }
        | {
            Args: {
              data_param: Json
              message_param: string
              priority_param: string
              tenant_id_param: string
              title_param: string
              type_name: string
              user_id_param: string
            }
            Returns: string
          }
      create_poll_notification: {
        Args: {
          _notification_type: string
          _participant_id: string
          _poll_id: string
        }
        Returns: string
      }
      create_preparation_followup: {
        Args: { _point_id?: string; _preparation_id: string }
        Returns: string
      }
      create_tenant_notification: {
        Args: {
          data_param?: Json
          message_param: string
          priority_param?: string
          tenant_id_param?: string
          title_param: string
          type_name: string
          user_id_param: string
        }
        Returns: string
      }
      create_work_decision:
        | {
            Args: {
              p_data: Json
              p_id: string
              p_note_id?: string
              p_participants: string[]
            }
            Returns: Json
          }
        | {
            Args: {
              p_data: Json
              p_id: string
              p_note_id?: string
              p_participants: string[]
              p_tenant_id: string
            }
            Returns: Json
          }
      day_slip_tenant_guard_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      deactivate_my_push_targets: {
        Args: { p_device_id: string }
        Returns: Json
      }
      deactivate_push_targets: {
        Args: { p_device_id: string; p_reason: string; p_user_id: string }
        Returns: Json
      }
      decide_appointment_request: {
        Args: {
          _briefing?: string
          _briefing_assignee?: string
          _briefing_due?: string
          _briefing_instructions?: string
          _decision: string
          _request_id: string
        }
        Returns: string
      }
      decide_decision:
        | { Args: { _decision_id: string }; Returns: Json }
        | { Args: { _decision_id: string; _tenant_id: string }; Returns: Json }
      decide_leave_request: {
        Args: { _decision: string; _leave_id: string; _note?: string }
        Returns: Json
      }
      decision_appointment_follow_up: {
        Args: {
          _actor: string
          _decision_id: string
          _response_id: string
          _response_type: string
        }
        Returns: Json
      }
      decision_archive_retention_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_comment_mentions: {
        Args: { _content: string; _tenant_id: string }
        Returns: {
          user_id: string
        }[]
      }
      decision_creator_deadline_warning_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_daily_digest_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_deadline_rearm_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_deadline_reminder_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_delete_block_reason: {
        Args: { _decision_id: string }
        Returns: string
      }
      decision_delivery_preference_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_digest_items_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_digest_result_actor_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_digest_selftest: { Args: { p_tenant: string }; Returns: Json }
      decision_discussion_write_path_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_editable_for_actor: {
        Args: { _decision_id: string }
        Returns: {
          appointment_id: string | null
          appointment_request_location: string | null
          appointment_request_requester: string | null
          appointment_request_start: string | null
          appointment_request_target_user: string | null
          appointment_request_title: string | null
          archived_at: string | null
          archived_by: string | null
          case_file_id: string | null
          case_item_id: string | null
          created_at: string
          created_by: string
          decided_at: string | null
          decision_result: Json | null
          decision_rule: NonNullable<Json>
          description: string | null
          id: string
          implementation_started_at: string | null
          invite_via_email: boolean
          jour_fixe_reserved_meeting_id: string | null
          letter_id: string | null
          meeting_id: string | null
          meeting_result: string | null
          pending_for_jour_fixe: boolean
          phase: string
          phase_changed_at: string
          priority: number | null
          response_deadline: string | null
          response_options: Json | null
          search_vector: unknown
          status: string
          subtask_id: string | null
          task_id: string | null
          tenant_id: string | null
          title: string
          updated_at: string
          visible_to_all: boolean
        }
        SetofOptions: {
          from: "*"
          to: "task_decisions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      decision_follow_up_apply_once: {
        Args: {
          _decision_id: string
          _entity_id: string
          _kind: string
          _response_id: string
        }
        Returns: boolean
      }
      decision_follow_up_enqueue_failure: {
        Args: {
          _actor: string
          _comment: string
          _decision_id: string
          _error: string
          _kind: string
          _response_id: string
          _response_type: string
        }
        Returns: string
      }
      decision_follow_up_job_tenant_guard: {
        Args: { _job_id: string; _tenant_id: string }
        Returns: undefined
      }
      decision_follow_up_process_job: {
        Args: { _job_id: string }
        Returns: Json
      }
      decision_follow_up_resolve: {
        Args: { _decision_id: string; _kind: string; _result: Json }
        Returns: undefined
      }
      decision_follow_up_retry_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_follow_ups_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_inbox_hygiene_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_invitation_dispatch_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_letter_follow_up: {
        Args: {
          _actor: string
          _comment: string
          _decision_id: string
          _response_id: string
          _response_type: string
        }
        Returns: Json
      }
      decision_lifecycle_notification_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_mention_notification_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_notification_actions_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_notification_email_claim_token_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_notification_email_expiry_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_notification_email_membership_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_notification_email_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_notification_metrics_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_notification_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_notification_single_path_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_nudge_selftest: { Args: { p_tenant: string }; Returns: Json }
      decision_open_question_stats: {
        Args: { _at?: string; _decision_id: string }
        Returns: Json
      }
      decision_option_outcome: {
        Args: { _key: string; _option: Json }
        Returns: string
      }
      decision_outbox_hardening_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_outcome_for: {
        Args: {
          _counts: Json
          _options: Json
          _participants: number
          _rule: Json
        }
        Returns: Json
      }
      decision_outcome_selftest: { Args: { p_tenant: string }; Returns: Json }
      decision_participant_id_for_token: {
        Args: { _token: string }
        Returns: string
      }
      decision_participant_token_lifetime: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      decision_participant_token_state: {
        Args: { _participant_id: string; _token: string }
        Returns: string
      }
      decision_phase_for: { Args: { _decision_id: string }; Returns: string }
      decision_phase_model_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_push_allowed: {
        Args: {
          _at?: string
          _tenant_id: string
          _type_name: string
          _user_id: string
        }
        Returns: boolean
      }
      decision_question_age_label: {
        Args: { _at?: string; _since: string }
        Returns: string
      }
      decision_quiet_hours_active: {
        Args: {
          _at?: string
          _tenant_id: string
          _type_name: string
          _user_id: string
        }
        Returns: boolean
      }
      decision_quiet_hours_end_at: {
        Args: {
          _at?: string
          _tenant_id: string
          _type_name: string
          _user_id: string
        }
        Returns: string
      }
      decision_quiet_push_catchup_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_read_access_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_response_label: { Args: { _key: string }; Returns: string }
      decision_response_record: {
        Args: {
          _comment?: string
          _decision_id: string
          _participant_id: string
          _response_type: string
          _source?: string
        }
        Returns: Json
      }
      decision_response_tenant_guard: {
        Args: { _response_id: string; _tenant_id: string }
        Returns: undefined
      }
      decision_response_write_path_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_result_counts: { Args: { _decision_id: string }; Returns: Json }
      decision_result_summary: {
        Args: { _decision_id: string }
        Returns: string
      }
      decision_result_summary_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_rule_normalized: { Args: { _rule: Json }; Returns: Json }
      decision_search_cursor_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_security_boundaries_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_server_rules_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_status_transition_allowed: {
        Args: { _from: string; _to: string }
        Returns: boolean
      }
      decision_tenant_guard: {
        Args: { _decision_id: string; _tenant_id: string }
        Returns: undefined
      }
      decision_tenant_scope_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_token_invalid_payload: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      decision_token_register_failure: {
        Args: { _participant_id: string }
        Returns: number
      }
      decision_token_register_success: {
        Args: { _participant_id: string }
        Returns: undefined
      }
      decision_token_security_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_try_timestamptz: { Args: { _value: string }; Returns: string }
      decision_try_uuid: { Args: { _value: string }; Returns: string }
      decision_typed_references_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_vote_idempotency_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      decision_vote_revision_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      delete_config_item: {
        Args: { _expected_refs: number; _id: string; _table: string }
        Returns: Json
      }
      delete_decision: {
        Args: { _decision_id: string; _tenant_id: string }
        Returns: Json
      }
      delete_decision_selftest_record: {
        Args: { _decision_id: string }
        Returns: Json
      }
      delete_employee_hr: { Args: { p_run: string }; Returns: undefined }
      delete_employee_lifecycle: {
        Args: { p_lifecycle: string }
        Returns: undefined
      }
      delete_employee_meeting: {
        Args: { p_meeting_id: string }
        Returns: undefined
      }
      delete_private_calendar_appointment: {
        Args: { p_id: string; p_tenant_id: string }
        Returns: undefined
      }
      delete_quick_note_with_links: {
        Args: {
          p_archive_case_item?: boolean
          p_delete_decision?: boolean
          p_delete_task?: boolean
          p_note_id: string
          p_remove_meeting?: boolean
        }
        Returns: undefined
      }
      delete_selftest_notification: {
        Args: { _notification_id: string }
        Returns: boolean
      }
      delete_team_fun_facts: { Args: { p_tenant: string }; Returns: undefined }
      delete_weekly_answer: {
        Args: { p_tenant: string; p_week: string }
        Returns: undefined
      }
      demo_notification_ids: {
        Args: {
          p_entity_ids: string[]
          p_office_wide: boolean
          p_tenant_id: string
        }
        Returns: {
          notification_id: string
        }[]
      }
      discard_decision_draft: {
        Args: { _decision_id: string; _tenant_id: string }
        Returns: Json
      }
      dispatch_decision_daily_digests: {
        Args: { _at?: string }
        Returns: number
      }
      dispatch_decision_deadline_reminders: {
        Args: { _at?: string }
        Returns: number
      }
      dispatch_decision_notification_email_dispatches: {
        Args: { _lease?: string; _limit?: number; _max_age?: string }
        Returns: boolean
      }
      dispatch_deferred_decision_pushes: {
        Args: { _at?: string; _deliver?: boolean }
        Returns: number
      }
      dispatch_due_appointment_reminders: {
        Args: { _limit?: number }
        Returns: {
          appointment_id: string
          end_time: string
          location: string
          minutes_before: number
          notification_id: string
          notified: boolean
          start_time: string
          tenant_id: string
          title: string
          user_id: string
        }[]
      }
      dispatch_due_knowledge_reviews: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      dispatch_due_task_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      dispatch_employee_preparation_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      dispatch_notification_deliveries: {
        Args: { _limit?: number }
        Returns: boolean
      }
      dispatch_notification_receipts: {
        Args: { _limit?: number }
        Returns: boolean
      }
      dispatch_office_feedback_reminders: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      dispatch_scheduled_emails_if_due: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      dispatch_settled_topic_mentions: {
        Args: { p_quiet_seconds?: number; p_window_hours?: number }
        Returns: number
      }
      dispatch_topic_mentions_for_note: {
        Args: { p_note_id: string }
        Returns: number
      }
      dispatch_workflow_trigger: {
        Args: {
          _entity_id: string
          _payload: Json
          _tenant_id: string
          _trigger_type: string
        }
        Returns: undefined
      }
      document_annotation_can_manage: {
        Args: { _author: string; _tenant: string }
        Returns: boolean
      }
      document_annotation_mention_ids: {
        Args: { _content: string }
        Returns: string[]
      }
      document_annotation_mention_members: {
        Args: { _tenant: string }
        Returns: {
          display_name: string
          user_id: string
        }[]
      }
      document_annotation_task_selftest: {
        Args: { _tenant: string }
        Returns: Json
      }
      document_annotations_permissions_selftest: {
        Args: { _tenant: string }
        Returns: Json
      }
      document_meeting_decision: {
        Args: { _decision: string; _meeting: string; _result: string }
        Returns: undefined
      }
      dossier_is_duplicate_entry: {
        Args: {
          p_dossier_id: string
          p_source_hash: string
          p_tenant_id: string
          p_title: string
        }
        Returns: boolean
      }
      edit_decision:
        | {
            Args: {
              _decision_id: string
              _description: string
              _participant_ids: string[]
              _response_deadline: string
              _title: string
              _visible_to_all: boolean
            }
            Returns: Json
          }
        | {
            Args: {
              _decision_id: string
              _description: string
              _participant_ids: string[]
              _response_deadline: string
              _tenant_id: string
              _title: string
              _visible_to_all: boolean
            }
            Returns: Json
          }
      edit_decision_selftest: { Args: { p_tenant: string }; Returns: Json }
      election_history_1952_source: {
        Args: Record<PropertyKey, never>
        Returns: {
          historical_number: number
          name: string
          region: string
          source_key: string
          technical_number: number
        }[]
      }
      election_history_issue_rows: {
        Args: Record<PropertyKey, never>
        Returns: {
          entity: string
          issue_code: string
          issue_label: string
          label: string
          list_id: string
          period_id: string
          period_name: string
          period_number: number
          record_id: string
        }[]
      }
      election_history_source_district_name: {
        Args: { source_number: number; source_year: number }
        Returns: string
      }
      employee_protocol_hash: {
        Args: { p_meeting_id: string }
        Returns: string
      }
      ensure_decision_participant_token: {
        Args: { _participant_id: string }
        Returns: Json
      }
      ensure_topic: {
        Args: { p_label: string; p_module?: string; p_tenant: string }
        Returns: string
      }
      ensure_weekly_question: { Args: { p_tenant: string }; Returns: string }
      escalate_task: {
        Args: { _note?: string; _task_id: string }
        Returns: undefined
      }
      execute_annual_automation_routine: {
        Args: { _annual_task_id: string; _rule_id: string; _year: number }
        Returns: Json
      }
      execute_archive_sick_days: {
        Args: { p_tenant_id: string }
        Returns: Json
      }
      execute_expire_carry_over: {
        Args: { p_tenant_id: string }
        Returns: Json
      }
      execute_reset_vacation_days: {
        Args: { p_tenant_id: string }
        Returns: Json
      }
      execute_task_package: {
        Args: { _actor_user_id: string; _rule_id: string; _start_date?: string }
        Returns: string
      }
      expire_carry_over_vacation: {
        Args: { p_tenant_id: string }
        Returns: undefined
      }
      explain_action_permission: {
        Args: {
          _action_key: string
          _simulate_role?: string
          _tenant_id: string
          _user_id: string
        }
        Returns: Json
      }
      explain_feature_flag: {
        Args: { _feature_key: string; _tenant_id: string; _user_id: string }
        Returns: Json
      }
      explain_field_permission: {
        Args: {
          _column_name: string
          _simulate_role?: string
          _table_name: string
          _tenant_id: string
          _user_id: string
        }
        Returns: Json
      }
      explain_permissions: {
        Args: {
          _actions?: string[]
          _features?: string[]
          _fields?: Json
          _simulate_role?: string
          _tenant_id: string
          _user_id: string
        }
        Returns: Json
      }
      export_admin_audit_logs: {
        Args: {
          _as_of?: string
          _before_created?: string
          _before_id?: string
          _ip?: string
          _search?: string
          _tenant_id: string
        }
        Returns: Json
      }
      fail_abandoned_decision_notification_email_dispatches: {
        Args: { _lease?: string }
        Returns: number
      }
      fail_abandoned_notification_deliveries: {
        Args: { _lease?: string }
        Returns: number
      }
      field_read_rule: {
        Args: { _column: string; _table: string; _tenant: string }
        Returns: string
      }
      field_row_visible: {
        Args: { _table: string; _tenant: string }
        Returns: boolean
      }
      finalize_poll_followup: {
        Args: {
          _attempt: number
          _max_send_attempts?: number
          _poll_id: string
        }
        Returns: {
          counted: boolean
          pending: number
        }[]
      }
      find_contact_duplicates_trgm: {
        Args: {
          _contact_id?: string
          _limit?: number
          _tenant_id: string
          _threshold?: number
        }
        Returns: {
          contact1_email: string
          contact1_id: string
          contact1_name: string
          contact2_email: string
          contact2_id: string
          contact2_name: string
          match_reasons: string[]
          match_score: number
        }[]
      }
      finish_calendar_sync: {
        Args: { _setting_id: string; _slot: string; _success: boolean }
        Returns: undefined
      }
      finish_decision_invitation_dispatch: {
        Args: { _dispatch_id: string; _error?: string; _success: boolean }
        Returns: undefined
      }
      finish_decision_notification_email_dispatch: {
        Args: {
          _claim_token: string
          _dispatch_id: string
          _error?: string
          _outcome: string
        }
        Returns: boolean
      }
      finish_notification_delivery: {
        Args: {
          _claim_token: string
          _delivery_id: string
          _error?: string
          _outcome: string
          _provider_message_id?: string
          _provider_status?: string
        }
        Returns: boolean
      }
      finish_notification_delivery_receipt: {
        Args: {
          _delivery_id: string
          _error?: string
          _invalidate_target?: boolean
          _receipt_token: string
          _status: string
        }
        Returns: boolean
      }
      flush_decision_notification_digests: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      fraktion_action_roles: {
        Args: { _action: string }
        Returns: Database["public"]["Enums"]["app_role"][]
      }
      fraktion_arbeitskreis_delete: {
        Args: { _id: string; _tenant_id: string }
        Returns: undefined
      }
      fraktion_arbeitskreis_frist_erledigen: {
        Args: {
          _arbeitskreis_id: string
          _erledigt_am?: string
          _id: string
          _tenant_id: string
        }
        Returns: undefined
      }
      fraktion_arbeitskreis_frist_save: {
        Args: {
          _arbeitskreis_id: string
          _bezeichnung: string
          _faellig_am: string
          _frist_art: string
          _id?: string
          _notiz?: string
          _tenant_id: string
          _thema_id?: string
          _verantwortlich_user_id?: string
          _verknuepfung_id?: string
        }
        Returns: string
      }
      fraktion_arbeitskreis_link_delete: {
        Args: { _arbeitskreis_id: string; _id: string; _tenant_id: string }
        Returns: undefined
      }
      fraktion_arbeitskreis_link_save: {
        Args: {
          _arbeitskreis_id: string
          _bezeichnung: string
          _id?: string
          _notiz?: string
          _tenant_id: string
          _ziel_art: string
          _ziel_id?: string
          _ziel_key?: string
        }
        Returns: string
      }
      fraktion_arbeitskreis_mitglied_set: {
        Args: {
          _active?: boolean
          _arbeitskreis_id: string
          _rolle: string
          _tenant_id: string
          _user_id: string
        }
        Returns: undefined
      }
      fraktion_arbeitskreis_overview: {
        Args: { _tenant_id: string }
        Returns: Json
      }
      fraktion_arbeitskreis_save: {
        Args: {
          _beschreibung?: string
          _id?: string
          _is_active?: boolean
          _name: string
          _tenant_id: string
        }
        Returns: string
      }
      fraktion_arbeitskreis_sprecher_set: {
        Args: {
          _arbeitskreis_id: string
          _tenant_id: string
          _thema_id: string
          _user_id?: string
        }
        Returns: undefined
      }
      fraktion_arbeitskreis_thema_delete: {
        Args: { _arbeitskreis_id: string; _id: string; _tenant_id: string }
        Returns: undefined
      }
      fraktion_arbeitskreis_thema_save: {
        Args: {
          _arbeitskreis_id: string
          _beschreibung?: string
          _bezeichnung: string
          _id?: string
          _sort_order?: number
          _tenant_id: string
        }
        Returns: string
      }
      fraktion_arbeitskreis_wiedervorlage_erledigen: {
        Args: {
          _arbeitskreis_id: string
          _erledigt?: boolean
          _id: string
          _tenant_id: string
        }
        Returns: undefined
      }
      fraktion_arbeitskreis_wiedervorlage_set: {
        Args: {
          _arbeitskreis_id: string
          _faellig_am: string
          _id?: string
          _notiz?: string
          _tenant_id: string
          _thema_id?: string
          _verknuepfung_id?: string
        }
        Returns: string
      }
      fraktion_arbeitskreis_zustaendigkeit_set: {
        Args: {
          _active?: boolean
          _arbeitskreis_id: string
          _rolle: string
          _tenant_id: string
          _thema_id?: string
          _user_id: string
          _verknuepfung_id?: string
        }
        Returns: undefined
      }
      fraktion_berater_entscheidung_verknuepfen: {
        Args: { _decision_id: string; _tenant_id: string; _vorgang_id: string }
        Returns: Json
      }
      fraktion_berater_entwurf_feststellen: {
        Args: { _entwurf_id: string; _tenant_id: string; _vorgang_id: string }
        Returns: Json
      }
      fraktion_berater_entwurf_save: {
        Args: { _tenant_id: string; _text: string; _vorgang_id: string }
        Returns: Json
      }
      fraktion_berater_overview: { Args: { _tenant_id: string }; Returns: Json }
      fraktion_berater_save: {
        Args: {
          _dossier_id: string
          _id?: string
          _parlis_referenz?: string
          _rechtsakt_id?: string
          _tenant_id: string
          _titel: string
        }
        Returns: string
      }
      fraktion_berater_veroeffentlichen: {
        Args: {
          _body: string
          _idempotency_key: string
          _recipient_tenant_ids: string[]
          _tenant_id: string
          _text_bestaetigt: boolean
          _titel: string
          _vorgang_id: string
        }
        Returns: Json
      }
      fraktion_decision_capabilities: {
        Args: { p_tenant_id: string }
        Returns: Json
      }
      fraktion_decision_umsetzung_save: {
        Args: {
          _bezeichnung: string
          _decision_id: string
          _faellig_am?: string
          _id?: string
          _notiz?: string
          _status?: string
          _tenant_id: string
          _verantwortlich_user_id?: string
        }
        Returns: string
      }
      fraktion_fachvermerk_archivieren: {
        Args: { _tenant_id: string; _vermerk_id: string }
        Returns: undefined
      }
      fraktion_fachvermerk_freigabe_widerrufen: {
        Args: { _grund: string; _id: string; _tenant_id: string }
        Returns: undefined
      }
      fraktion_fachvermerk_freigeben: {
        Args: {
          _empfaenger_tenant_ids: string[]
          _notiz?: string
          _tenant_id: string
          _vermerk_id: string
        }
        Returns: Json
      }
      fraktion_fachvermerk_overview: {
        Args: { _tenant_id: string }
        Returns: Json
      }
      fraktion_fachvermerk_pruefen: {
        Args: {
          _ergebnis: string
          _hinweis?: string
          _tenant_id: string
          _vermerk_id: string
        }
        Returns: string
      }
      fraktion_fachvermerk_quelle_delete: {
        Args: { _id: string; _tenant_id: string; _vermerk_id: string }
        Returns: undefined
      }
      fraktion_fachvermerk_quelle_save: {
        Args: {
          _art: string
          _extern_url?: string
          _id?: string
          _label: string
          _locator?: string
          _ref_id?: string
          _tenant_id: string
          _vermerk_id: string
        }
        Returns: string
      }
      fraktion_fachvermerk_save: {
        Args: {
          _act_id?: string
          _art: string
          _dossier_id?: string
          _id?: string
          _provision_id?: string
          _tenant_id: string
          _titel: string
          _zusammenfassung?: string
        }
        Returns: string
      }
      fraktion_fachvermerk_version_save: {
        Args: {
          _aenderung?: string
          _body: string
          _tenant_id: string
          _titel?: string
          _vermerk_id: string
        }
        Returns: number
      }
      generate_current_year_stats: {
        Args: { p_tenant_id: string }
        Returns: Json
      }
      generate_decision_participant_token: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_guest_invitation_token: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_participant_token: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_yearly_stats_for_year: {
        Args: { p_tenant_id: string; p_year: number }
        Returns: Json
      }
      get_active_deputyships_for_user: {
        Args: { _user_id: string }
        Returns: {
          absent_user_id: string
          end_date: string
          leave_request_id: string
          leave_type: string
          start_date: string
        }[]
      }
      get_admin_tenant_health: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_analysis_comparison: {
        Args: {
          after_ballot: string
          after_year: number
          before_ballot: string
          before_year: number
          selected_parties: string[]
        }
        Returns: Json
      }
      get_analysis_deputy: { Args: { name_key: string }; Returns: Json }
      get_analysis_deputy_election_result: {
        Args: { selected_mandate: string }
        Returns: Json
      }
      get_analysis_district_history: {
        Args: { district: number; selected_year: number }
        Returns: Json
      }
      get_analysis_district_series: {
        Args: { district: number; selected_years: number[] }
        Returns: Json
      }
      get_analysis_local_page: {
        Args: {
          area_type: string
          district: number
          page_offset: number
          search_text: string
          selected_ballot: string
          selected_party: string
          selected_year: number
        }
        Returns: Json
      }
      get_analysis_turnout_comparison: {
        Args: {
          after_ballot: string
          after_year: number
          before_ballot: string
          before_year: number
          selected_party: string
        }
        Returns: Json
      }
      get_authored_daily_briefing_read_status: {
        Args: { p_tenant: string }
        Returns: {
          briefing_date: string
          id: string
          read_at: string
        }[]
      }
      get_authored_messages: {
        Args: { author_id_param: string }
        Returns: {
          author_id: string
          content: string
          created_at: string
          id: string
          is_for_all_users: boolean
          read_count: number
          recipients_count: number
          status: string
          title: string
        }[]
      }
      get_case_files_with_counts: {
        Args: { p_tenant_id: string }
        Returns: {
          appointments_count: number
          assigned_to: string
          case_scale: string
          case_type: string
          contacts_count: number
          created_at: string
          current_status_note: string
          current_status_updated_at: string
          description: string
          documents_count: number
          id: string
          is_private: boolean
          letters_count: number
          priority: string
          processing_status: string
          processing_statuses: string[]
          reference_number: string
          risks_and_opportunities: Json
          start_date: string
          status: string
          tags: string[]
          target_date: string
          tasks_count: number
          tenant_id: string
          title: string
          updated_at: string
          user_id: string
          visibility: string
        }[]
      }
      get_contact_counts: { Args: { p_tenant_id: string }; Returns: Json }
      get_current_tenant_role: { Args: { _tenant_id: string }; Returns: string }
      get_daily_hours: { Args: { _user_id: string }; Returns: number }
      get_dashboard_data: {
        Args: { p_tenant_id: string; p_user_id: string }
        Returns: Json
      }
      get_database_size: { Args: Record<PropertyKey, never>; Returns: number }
      get_decision_follow_up_failures:
        | { Args: Record<PropertyKey, never>; Returns: Json }
        | { Args: { _tenant_id: string }; Returns: Json }
      get_decision_follow_up_jobs:
        | { Args: { _decision_id: string }; Returns: Json }
        | { Args: { _decision_id: string; _tenant_id: string }; Returns: Json }
      get_decision_page: {
        Args: {
          p_bucket: string
          p_cursor?: string
          p_limit?: number
          p_search?: string
          p_tenant_id: string
        }
        Returns: Json
      }
      get_decision_response_invitation: {
        Args: { _token: string }
        Returns: Json
      }
      get_decision_token_status: { Args: { _token: string }; Returns: Json }
      get_deputy_dashboard_decisions: {
        Args: { _decision_ids?: string[]; _tenant_id: string }
        Returns: {
          decision_id: string
          nudge_count: number
          nudge_note: string
          nudged_at: string
          nudged_by_name: string
          title: string
        }[]
      }
      get_deputy_dashboard_queue: {
        Args: { _tenant_id: string }
        Returns: {
          decision_id: string
          detail: string
          due_at: string
          item_id: string
          item_kind: string
          nudge_count: number
          nudge_note: string
          nudged_at: string
          nudged_by_name: string
          task_id: string
          title: string
        }[]
      }
      get_deputy_state_list_places: {
        Args: { connection: string; selected_period?: string }
        Returns: Json
      }
      get_due_poll_followups: {
        Args: {
          _claim_timeout_minutes?: number
          _deadline_window_hours: number
          _first_delay_hours: number
          _limit: number
          _max_attempts: number
          _min_gap_hours: number
          _repeat_hours: number
        }
        Returns: {
          attempt: number
          due_at: string
          open_external: number
          open_participants: number
          poll_id: string
        }[]
      }
      get_election_candidate_results: {
        Args: { selected_district: string; selected_period: string }
        Returns: Json
      }
      get_election_history_assembly_status: {
        Args: { selected_period: string }
        Returns: Json
      }
      get_election_history_deputy: { Args: { name_key: string }; Returns: Json }
      get_election_history_issues: {
        Args: {
          entity_filter?: string
          issue_filter?: string
          page_offset?: number
          period_filter?: string
          search_text?: string
          sort_by?: string
        }
        Returns: Json
      }
      get_election_history_period: { Args: { period: string }; Returns: Json }
      get_election_history_period_overview: {
        Args: Record<PropertyKey, never>
        Returns: {
          candidacy_count: number
          district_count: number
          mandate_count: number
          open_identity_count: number
          period_id: string
        }[]
      }
      get_election_person_career: { Args: { person: string }; Returns: Json }
      get_election_person_summary: {
        Args: { person: string; through_period: string }
        Returns: Json
      }
      get_employee_admin_overview: {
        Args: { p_tenant_id: string }
        Returns: Json
      }
      get_employee_meeting_trend: {
        Args: { p_employee_id: string; p_tenant_id: string }
        Returns: {
          balance: number
          id: string
          meeting_date: string
          mood: number
          status: string
          workload: number
        }[]
      }
      get_fraktion_decision_register: {
        Args: {
          p_bereich?: string
          p_cursor?: string
          p_filter?: Json
          p_limit?: number
          p_search?: string
          p_tenant_id: string
        }
        Returns: Json
      }
      get_fraktion_decision_start_overview: {
        Args: { p_tenant_id: string }
        Returns: Json
      }
      get_fraktion_decision_version: {
        Args: { p_decision_id: string; p_tenant_id: string }
        Returns: Json
      }
      get_fraktion_decision_versions: {
        Args: { p_decision_ids: string[]; p_tenant_id: string }
        Returns: {
          content_hash: string
          decision_id: string
          draft_version: Json
          procedure_kind: string
        }[]
      }
      get_fraktion_exchange_audit: {
        Args: { _package_id: string; _tenant_id: string }
        Returns: Json
      }
      get_fraktion_exchange_package: {
        Args: { _package_id: string; _tenant_id: string }
        Returns: Json
      }
      get_globally_shared_user_ids: {
        Args: { _user_id: string }
        Returns: string[]
      }
      get_latest_employee_meetings: {
        Args: { p_employee_ids: string[] }
        Returns: {
          employee_id: string
          meeting_date: string
          meeting_id: string
        }[]
      }
      get_latest_selftest_runs: {
        Args: { p_tenant_id: string }
        Returns: {
          app_version: string
          cleanup: Json
          created_at: string
          definition_components: Json
          definition_fingerprint: string
          duration_ms: number
          failed_steps: number
          keep_data: boolean
          scenario_id: string
          scenario_title: string
          status: string
          steps: Json
          total_steps: number
        }[]
      }
      get_meeting_protocol_participants: {
        Args: { _meeting_id: string }
        Returns: {
          role: string
          user_id: string
        }[]
      }
      get_my_work_counts:
        | {
            Args: { p_include_team?: boolean; p_user_id: string }
            Returns: Json
          }
        | {
            Args: {
              p_include_team?: boolean
              p_tenant_id: string
              p_user_id: string
            }
            Returns: Json
          }
      get_my_work_decisions:
        | { Args: { p_user_id: string }; Returns: Json }
        | { Args: { p_tenant_id: string; p_user_id: string }; Returns: Json }
      get_my_work_new_counts:
        | { Args: { p_contexts?: string[]; p_user_id: string }; Returns: Json }
        | {
            Args: {
              p_contexts?: string[]
              p_tenant_id: string
              p_user_id: string
            }
            Returns: Json
          }
      get_office_feedback_promise_hint_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          discarded: number
          edited: number
          last_updated: string
          shown: number
          unchanged: number
          users: number
        }[]
      }
      get_parlis_deputy_motions: {
        Args: { deputy_key: string; period: number }
        Returns: {
          datum: string
          drucksache: string
          pdf_url: string
          titel: string
          vorgangs_id: string
        }[]
      }
      get_parlis_initiative_rankings: {
        Args: { period: number }
        Returns: Json
      }
      get_parlis_ministry_sources: {
        Args: Record<PropertyKey, never>
        Returns: {
          legislature: number
          requests: number
          ressort: string
          suggested_line: string
        }[]
      }
      get_parlis_wp17_deputy_activity: {
        Args: { deputy_key: string }
        Returns: {
          document_count: number
          document_kind: string
        }[]
      }
      get_poll_availability: {
        Args: {
          _emails: string[]
          _from?: string
          _tenant_id: string
          _to?: string
        }
        Returns: {
          busy_end: string
          busy_start: string
          email: string
          source: string
        }[]
      }
      get_routine_packages: { Args: { _rule_ids: string[] }; Returns: Json }
      get_selftest_run_history: {
        Args: { p_runs_per_scenario?: number; p_tenant_id: string }
        Returns: {
          created_at: string
          definition_components: Json
          definition_fingerprint: string
          duration_ms: number
          failed_steps: number
          scenario_id: string
          status: string
          total_steps: number
        }[]
      }
      get_shared_note_ids: { Args: { _user_id: string }; Returns: string[] }
      get_table_size_metrics: {
        Args: Record<PropertyKey, never>
        Returns: {
          row_count: number
          table_name: string
          total_bytes: number
        }[]
      }
      get_unread_notification_counts:
        | { Args: { p_user_id: string }; Returns: Json }
        | { Args: { p_tenant_id: string; p_user_id: string }; Returns: Json }
      get_user_messages: {
        Args: { user_id_param: string }
        Returns: {
          author_avatar: string
          author_id: string
          author_name: string
          content: string
          created_at: string
          has_read: boolean
          id: string
          is_for_all_users: boolean
          status: string
          title: string
        }[]
      }
      get_user_polls_with_aggregation: {
        Args: Record<PropertyKey, never>
        Returns: {
          confirmed_appointment_id: string
          confirmed_slot_id: string
          created_at: string
          creator_name: string
          deadline: string
          description: string
          id: string
          participant_count: number
          response_count: number
          status: string
          time_slots_count: number
          title: string
        }[]
      }
      get_user_primary_tenant_id: {
        Args: { _user_id: string }
        Returns: string
      }
      get_user_role_level: { Args: { _user_id: string }; Returns: number }
      get_user_tenant_ids: { Args: { _user_id: string }; Returns: string[] }
      handover_case_items: {
        Args: { p_item_ids: string[]; p_to_user_id: string }
        Returns: number
      }
      handover_tasks_to_deputy: {
        Args: { p_deputy: string; p_tenant: string; p_user: string }
        Returns: number
      }
      has_active_tenant_role: {
        Args: { _roles: string[]; _tenant_id: string; _user_id: string }
        Returns: boolean
      }
      has_private_calendar_source: {
        Args: { p_tenant_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      history_faction_key: { Args: { value: string }; Returns: string }
      history_list_person_key: { Args: { label: string }; Returns: string }
      history_result_party: { Args: { label: string }; Returns: string }
      hr_task_visible: { Args: { p_task: string }; Returns: boolean }
      import_analysis_local_rows: {
        Args: { rows_to_import: Json }
        Returns: Json
      }
      import_election_history_candidacies: {
        Args: { entries: Json; import_source_url: string; period: string }
        Returns: number
      }
      increment_fact_usage: { Args: { _fact_id: string }; Returns: undefined }
      insert_sample_contacts: {
        Args: { target_user_id: string }
        Returns: undefined
      }
      is_action_allowed: {
        Args: { _action_key: string; _user_id: string }
        Returns: boolean
      }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      is_admin_for_audit_logs: { Args: { _user_id: string }; Returns: boolean }
      is_admin_of: { Args: { employee: string }; Returns: boolean }
      is_case_file_participant: {
        Args: { _case_file_id: string; _user_id: string }
        Returns: boolean
      }
      is_demo_entity_id: { Args: { p_value: string }; Returns: boolean }
      is_deputy_for: {
        Args: { _absent_user_id: string; _deputy_id: string }
        Returns: boolean
      }
      is_feature_enabled: {
        Args: { _feature_key: string; _tenant_id: string }
        Returns: boolean
      }
      is_leave_workday: {
        Args: { _day: string; _tenant_id: string; _user_id: string }
        Returns: boolean
      }
      is_meeting_participant: {
        Args: { p_meeting_id: string }
        Returns: boolean
      }
      is_message_recipient: {
        Args: { message_id_param: string; user_id_param: string }
        Returns: boolean
      }
      is_note_owner: {
        Args: { _note_id: string; _user_id: string }
        Returns: boolean
      }
      is_same_tenant_leader: {
        Args: { _target_user_id: string }
        Returns: boolean
      }
      is_superadmin: { Args: { _user_id: string }; Returns: boolean }
      is_tenant_action_allowed: {
        Args: { _action: string; _tenant_id: string; _user_id: string }
        Returns: boolean
      }
      is_tenant_admin: {
        Args: { _tenant_id: string; _user_id: string }
        Returns: boolean
      }
      is_tenant_config_admin: { Args: { _tenant_id: string }; Returns: boolean }
      is_tenant_member: {
        Args: { _tenant_id: string; _user_id: string }
        Returns: boolean
      }
      issue_decision_participant_token: {
        Args: { _participant_id: string; _valid_for?: string }
        Returns: Json
      }
      knowledge_law_detail_actions_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      knowledge_law_link_assign_many: {
        Args: {
          p_law: string
          p_legal_as_of?: string
          p_legal_provision?: string
          p_legal_provision_version?: string
          p_provision_reference?: string
          p_question_ids: string[]
        }
        Returns: Json
      }
      knowledge_law_link_create: {
        Args: {
          p_expected_revision: number
          p_law: string
          p_legal_as_of?: string
          p_legal_provision?: string
          p_legal_provision_version?: string
          p_provision_reference?: string
          p_question: string
        }
        Returns: {
          created_at: string
          created_by: string
          id: string
          legal_act_id: string
          legal_as_of: string | null
          legal_provision_id: string | null
          legal_provision_version_id: string | null
          provision_reference: string | null
          question_id: string
          superseded_at: string | null
          superseded_by_link_id: string | null
          tenant_id: string
          transferred_from_link_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "knowledge_law_links"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      knowledge_law_link_remove: {
        Args: { p_expected_revision: number; p_link: string }
        Returns: undefined
      }
      knowledge_law_link_target: {
        Args: { p_legal_act: string }
        Returns: {
          act_type: string | null
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          canonical_key: string
          created_at: string
          created_by: string | null
          delete_reason: string | null
          deleted_at: string | null
          deleted_by: string | null
          description: string
          ever_published: boolean
          external_identifiers: NonNullable<Json>
          gliederungsnummer: string | null
          id: string
          jurisdiction: string
          language: string | null
          official_abbreviation: string | null
          official_reference: string | null
          revision: number
          short_title: string
          source_url: string | null
          title: string
          updated_at: string
          updated_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "legal_acts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      knowledge_law_link_update: {
        Args: {
          p_expected_revision: number
          p_law: string
          p_legal_as_of?: string
          p_legal_provision?: string
          p_legal_provision_version?: string
          p_link: string
          p_provision_reference?: string
        }
        Returns: {
          created_at: string
          created_by: string
          id: string
          legal_act_id: string
          legal_as_of: string | null
          legal_provision_id: string | null
          legal_provision_version_id: string | null
          provision_reference: string | null
          question_id: string
          superseded_at: string | null
          superseded_by_link_id: string | null
          tenant_id: string
          transferred_from_link_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "knowledge_law_links"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      knowledge_law_links_lifecycle_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      knowledge_law_links_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      knowledge_qa_add_source: {
        Args: {
          p_as_of?: string
          p_case?: string
          p_document?: string
          p_expected_revision: number
          p_kind: Database["public"]["Enums"]["knowledge_source_kind"]
          p_question: string
          p_title?: string
          p_url?: string
        }
        Returns: undefined
      }
      knowledge_qa_can_access: {
        Args: { p_action?: string; p_tenant: string }
        Returns: boolean
      }
      knowledge_qa_comment: {
        Args: {
          p_body: string
          p_expected_revision: number
          p_question: string
        }
        Returns: undefined
      }
      knowledge_qa_counts: {
        Args: { p_law?: string; p_tenant: string }
        Returns: {
          answers: number
          assigned: number
          mine: number
          open: number
          review: number
        }[]
      }
      knowledge_qa_create_question: {
        Args: {
          p_assigned_to?: string
          p_description?: string
          p_tenant: string
          p_title: string
        }
        Returns: {
          answer_content: Json | null
          answer_revision: number
          answer_short: string | null
          answer_text: string
          answer_updated_at: string | null
          answered_at: string | null
          answered_by: string | null
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          created_at: string
          created_by: string
          description: string
          id: string
          merged_into: string | null
          metadata_event: string | null
          metadata_note: string | null
          metadata_revision: number
          review_due_at: string | null
          review_status: string
          revision: number
          search_vector: unknown
          tag_search_text: string
          tenant_id: string
          title: string
          title_search_vector: unknown
          updated_at: string
          updated_by: string
          verified_answer_revision: number | null
          verified_at: string | null
          verified_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "knowledge_questions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      knowledge_qa_create_question_with_law: {
        Args: {
          p_assigned_to?: string
          p_description?: string
          p_law?: string
          p_legal_as_of?: string
          p_legal_provision?: string
          p_legal_provision_version?: string
          p_provision_reference?: string
          p_tenant: string
          p_title: string
        }
        Returns: {
          answer_content: Json | null
          answer_revision: number
          answer_short: string | null
          answer_text: string
          answer_updated_at: string | null
          answered_at: string | null
          answered_by: string | null
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          created_at: string
          created_by: string
          description: string
          id: string
          merged_into: string | null
          metadata_event: string | null
          metadata_note: string | null
          metadata_revision: number
          review_due_at: string | null
          review_status: string
          revision: number
          search_vector: unknown
          tag_search_text: string
          tenant_id: string
          title: string
          title_search_vector: unknown
          updated_at: string
          updated_by: string
          verified_answer_revision: number | null
          verified_at: string | null
          verified_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "knowledge_questions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      knowledge_qa_file_allowed: {
        Args: { p_action: string; p_path: string }
        Returns: boolean
      }
      knowledge_qa_finish_attachment: {
        Args: {
          p_attachment: string
          p_expected_revision: number
          p_remove?: boolean
        }
        Returns: {
          answer_content: Json | null
          answer_revision: number
          answer_short: string | null
          answer_text: string
          answer_updated_at: string | null
          answered_at: string | null
          answered_by: string | null
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          created_at: string
          created_by: string
          description: string
          id: string
          merged_into: string | null
          metadata_event: string | null
          metadata_note: string | null
          metadata_revision: number
          review_due_at: string | null
          review_status: string
          revision: number
          search_vector: unknown
          tag_search_text: string
          tenant_id: string
          title: string
          title_search_vector: unknown
          updated_at: string
          updated_by: string
          verified_answer_revision: number | null
          verified_at: string | null
          verified_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "knowledge_questions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      knowledge_qa_follow: {
        Args: { p_follow: boolean; p_question: string }
        Returns: undefined
      }
      knowledge_qa_law_filter_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      knowledge_qa_list: {
        Args: {
          p_assignee?: string
          p_cursor?: Json
          p_law?: string
          p_limit?: number
          p_query?: string
          p_quick?: string
          p_sort?: string
          p_status?: string
          p_tag?: string
          p_tenant: string
          p_view?: string
        }
        Returns: {
          counts: Json
          items: Json
          next_cursor: Json
          topics: Json
          total_count: number
        }[]
      }
      knowledge_qa_manage: {
        Args: {
          p_action: string
          p_description?: string
          p_expected_revision: number
          p_question: string
          p_reason?: string
          p_target?: string
          p_target_revision?: number
          p_title?: string
        }
        Returns: {
          answer_content: Json | null
          answer_revision: number
          answer_short: string | null
          answer_text: string
          answer_updated_at: string | null
          answered_at: string | null
          answered_by: string | null
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          created_at: string
          created_by: string
          description: string
          id: string
          merged_into: string | null
          metadata_event: string | null
          metadata_note: string | null
          metadata_revision: number
          review_due_at: string | null
          review_status: string
          revision: number
          search_vector: unknown
          tag_search_text: string
          tenant_id: string
          title: string
          title_search_vector: unknown
          updated_at: string
          updated_by: string
          verified_answer_revision: number | null
          verified_at: string | null
          verified_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "knowledge_questions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      knowledge_qa_manage_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      knowledge_qa_manage_tag: {
        Args: { p_merge_into?: string; p_name?: string; p_tag: string }
        Returns: undefined
      }
      knowledge_qa_max_valid_until: {
        Args: { p_start: string }
        Returns: string
      }
      knowledge_qa_node_text: {
        Args: { p_depth?: number; p_node: Json }
        Returns: string
      }
      knowledge_qa_normalize: { Args: { value: string }; Returns: string }
      knowledge_qa_notification_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      knowledge_qa_notify: {
        Args: {
          p_key: string
          p_question: string
          p_recipient: string
          p_tenant: string
          p_title: string
          p_type: string
        }
        Returns: undefined
      }
      knowledge_qa_refresh_tags: {
        Args: { p_question: string }
        Returns: undefined
      }
      knowledge_qa_remove_source: {
        Args: { p_expected_revision: number; p_source: string }
        Returns: undefined
      }
      knowledge_qa_report_outdated: {
        Args: {
          p_body?: string
          p_expected_revision: number
          p_question: string
        }
        Returns: undefined
      }
      knowledge_qa_reserve_attachment: {
        Args: {
          p_name: string
          p_question: string
          p_size: number
          p_type: string
        }
        Returns: {
          created_at: string
          file_name: string
          file_size: number
          file_type: string
          id: string
          question_id: string
          state: string
          storage_path: string
          tenant_id: string
          uploaded_by: string
        }
        SetofOptions: {
          from: "*"
          to: "knowledge_question_attachments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      knowledge_qa_review: {
        Args: {
          p_due_at?: string
          p_expected_revision: number
          p_question: string
          p_verified: boolean
        }
        Returns: {
          answer_content: Json | null
          answer_revision: number
          answer_short: string | null
          answer_text: string
          answer_updated_at: string | null
          answered_at: string | null
          answered_by: string | null
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          created_at: string
          created_by: string
          description: string
          id: string
          merged_into: string | null
          metadata_event: string | null
          metadata_note: string | null
          metadata_revision: number
          review_due_at: string | null
          review_status: string
          revision: number
          search_vector: unknown
          tag_search_text: string
          tenant_id: string
          title: string
          title_search_vector: unknown
          updated_at: string
          updated_by: string
          verified_answer_revision: number | null
          verified_at: string | null
          verified_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "knowledge_questions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      knowledge_qa_save_answer: {
        Args: {
          p_content: Json
          p_expected_revision: number
          p_question: string
          p_short?: string
        }
        Returns: {
          answer_content: Json | null
          answer_revision: number
          answer_short: string | null
          answer_text: string
          answer_updated_at: string | null
          answered_at: string | null
          answered_by: string | null
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          created_at: string
          created_by: string
          description: string
          id: string
          merged_into: string | null
          metadata_event: string | null
          metadata_note: string | null
          metadata_revision: number
          review_due_at: string | null
          review_status: string
          revision: number
          search_vector: unknown
          tag_search_text: string
          tenant_id: string
          title: string
          title_search_vector: unknown
          updated_at: string
          updated_by: string
          verified_answer_revision: number | null
          verified_at: string | null
          verified_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "knowledge_questions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      knowledge_qa_seed_notifications: {
        Args: { p_tenant: string }
        Returns: undefined
      }
      knowledge_qa_selftest: { Args: { p_tenant: string }; Returns: Json }
      knowledge_qa_set_assignee: {
        Args: {
          p_assigned_to: string
          p_expected_revision: number
          p_question: string
        }
        Returns: {
          answer_content: Json | null
          answer_revision: number
          answer_short: string | null
          answer_text: string
          answer_updated_at: string | null
          answered_at: string | null
          answered_by: string | null
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          created_at: string
          created_by: string
          description: string
          id: string
          merged_into: string | null
          metadata_event: string | null
          metadata_note: string | null
          metadata_revision: number
          review_due_at: string | null
          review_status: string
          revision: number
          search_vector: unknown
          tag_search_text: string
          tenant_id: string
          title: string
          title_search_vector: unknown
          updated_at: string
          updated_by: string
          verified_answer_revision: number | null
          verified_at: string | null
          verified_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "knowledge_questions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      knowledge_qa_set_tags: {
        Args: {
          p_expected_revision: number
          p_names: string[]
          p_question: string
        }
        Returns: undefined
      }
      knowledge_qa_set_topics: {
        Args: {
          p_expected_revision: number
          p_question: string
          p_topic_ids: string[]
        }
        Returns: undefined
      }
      knowledge_qa_sync_review_task: {
        Args: { p_question: string }
        Returns: undefined
      }
      knowledge_qa_tag_suggestions: {
        Args: { p_exclude_names?: string[]; p_query?: string; p_tenant: string }
        Returns: {
          exact_match: boolean
          items: Json
          total_count: number
        }[]
      }
      knowledge_qa_tag_topics: {
        Args: { p_tenant: string }
        Returns: {
          count: number
          id: string
          name: string
        }[]
      }
      knowledge_qa_topic_counts: {
        Args: { p_law?: string; p_tenant: string }
        Returns: {
          count: number
          id: string
          name: string
        }[]
      }
      law_catalog_central_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      law_catalog_list: {
        Args: {
          p_cursor?: Json
          p_limit?: number
          p_pinned?: boolean
          p_query?: string
          p_tenant: string
          p_watched?: boolean
        }
        Returns: {
          items: Json
          limit_cap: number
          next_cursor: Json
          total_count: number
        }[]
      }
      law_catalog_pin_set: {
        Args: { p_legal_act: string; p_pinned?: boolean; p_tenant: string }
        Returns: Json
      }
      law_chronology: {
        Args: {
          p_cursor?: Json
          p_from?: string | null
          p_kind?: string
          p_law: string
          p_limit?: number
          p_provision?: string | null
          p_tenant: string
          p_to?: string
        }
        Returns: {
          items: Json
          limit_cap: number
          next_cursor: Json
          total_count: number
        }[]
      }
      law_fraktion_note_context: {
        Args: { p_tenant: string }
        Returns: Json
      }
      law_fraktion_note_delete: {
        Args: { p_act: string; p_provision: string; p_tenant: string }
        Returns: boolean
      }
      law_fraktion_note_get: {
        Args: { p_act: string; p_provision: string; p_tenant: string }
        Returns: Json
      }
      law_fraktion_note_save: {
        Args: {
          p_act: string
          p_body: string
          p_expected_revision?: number
          p_provision: string
          p_tenant: string
        }
        Returns: Json
      }
      law_change_impact_list: {
        Args: { p_law: string; p_tenant: string; p_version?: string }
        Returns: Json
      }
      law_knowledge_list: {
        Args: {
          p_cursor?: Json
          p_law: string
          p_limit?: number
          p_provision?: string
          p_provision_mode?: string
          p_status?: string
          p_tenant: string
        }
        Returns: {
          items: Json
          limit_cap: number
          needs_review_count: number
          next_cursor: Json
          open_count: number
          provisions: Json
          total_count: number
          verified_count: number
          visible_count: number
        }[]
      }
      law_knowledge_ordering_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      law_private_note_carry: {
        Args: { p_note: string; p_target_version: string; p_tenant: string }
        Returns: Json
      }
      law_private_note_delete: {
        Args: { p_note: string; p_tenant: string }
        Returns: boolean
      }
      law_private_note_save: {
        Args: {
          p_act: string
          p_body: string
          p_expected_revision?: number
          p_highlight?: string
          p_note?: string
          p_paragraph?: string
          p_provision: string
          p_tenant: string
          p_version?: string
        }
        Returns: Json
      }
      law_private_notes_list: {
        Args: {
          p_act: string
          p_provision: string
          p_tenant: string
          p_version?: string
        }
        Returns: Json
      }
      law_proceeding_link_create: {
        Args: {
          p_law: string
          p_legislature: number
          p_note?: string
          p_provision_reference?: string
          p_relation_type: string
          p_tenant: string
          p_vorgangs_id: string
        }
        Returns: {
          created_at: string
          created_by: string
          id: string
          legal_act_id: string
          legislature: number
          note: string | null
          provision_reference: string | null
          relation_type: string
          revision: number
          tenant_id: string
          updated_at: string
          updated_by: string
          vorgangs_id: string
        }
        SetofOptions: {
          from: "*"
          to: "law_proceedings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      law_proceeding_link_remove: {
        Args: { p_expected_revision: number; p_link: string }
        Returns: undefined
      }
      law_proceeding_link_update: {
        Args: {
          p_expected_revision: number
          p_link: string
          p_note?: string
          p_provision_reference?: string
          p_relation_type: string
        }
        Returns: {
          created_at: string
          created_by: string
          id: string
          legal_act_id: string
          legislature: number
          note: string | null
          provision_reference: string | null
          relation_type: string
          revision: number
          tenant_id: string
          updated_at: string
          updated_by: string
          vorgangs_id: string
        }
        SetofOptions: {
          from: "*"
          to: "law_proceedings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      law_proceeding_list: {
        Args: {
          p_cursor?: Json
          p_law: string
          p_legislature?: number
          p_limit?: number
          p_relation_type?: string
          p_tenant: string
        }
        Returns: {
          items: Json
          legislature_counts: Json
          limit_cap: number
          next_cursor: Json
          relation_counts: Json
          total_count: number
          visible_count: number
        }[]
      }
      law_proceeding_targets: {
        Args: { p_targets: Json; p_tenant: string }
        Returns: Json
      }
      law_proceedings_selftest: { Args: { p_tenant: string }; Returns: Json }
      law_provision_knowledge_counts: {
        Args: { p_law: string; p_tenant: string }
        Returns: {
          open_count: number
          provision_id: string
          visible_count: number
        }[]
      }
      law_provision_knowledge_list: {
        Args: {
          p_law: string
          p_limit?: number
          p_provision: string
          p_tenant: string
          p_version?: string
        }
        Returns: {
          items: Json
          no_version_count: number
          other_count: number
          selected_count: number
        }[]
      }
      law_provision_note_delete: {
        Args: { p_note: string; p_tenant: string }
        Returns: boolean
      }
      law_provision_note_history_list: {
        Args: { p_limit?: number; p_note: string; p_tenant: string }
        Returns: Json
      }
      law_provision_note_save:
        | {
            Args: {
              p_act: string
              p_body?: string
              p_expected_revision?: number
              p_note?: string
              p_provision: string
              p_question?: string
              p_tenant: string
              p_version?: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_act: string
              p_body: string
              p_expected_revision: number
              p_note: string
              p_paragraph: string
              p_provision: string
              p_question: string
              p_tenant: string
              p_version: string
            }
            Returns: Json
          }
      law_provision_notes_list: {
        Args: {
          p_act: string
          p_provision: string
          p_tenant: string
          p_version?: string
        }
        Returns: Json
      }
      law_provision_tasks_list: {
        Args: {
          p_act: string
          p_limit?: number
          p_provision: string
          p_tenant: string
        }
        Returns: Json
      }
      law_provision_text_present: {
        Args: {
          p_act: string
          p_provision: string
          p_quote: string
          p_version: string
        }
        Returns: boolean
      }
      law_task_link_create: {
        Args: {
          p_act: string
          p_paragraph?: string
          p_provision: string
          p_task: string
          p_tenant: string
          p_version?: string
        }
        Returns: Json
      }
      law_text_highlight_carry: {
        Args: {
          p_highlight: string
          p_target_version: string
          p_tenant: string
        }
        Returns: Json
      }
      law_text_highlight_delete: {
        Args: { p_highlight: string; p_tenant: string }
        Returns: boolean
      }
      law_text_highlight_save: {
        Args: {
          p_act: string
          p_after?: string
          p_before?: string
          p_end?: number
          p_paragraph?: string
          p_provision: string
          p_quote: string
          p_start?: number
          p_tenant: string
          p_version: string
        }
        Returns: Json
      }
      law_text_highlights_list: {
        Args: {
          p_act: string
          p_provision: string
          p_tenant: string
          p_version?: string
        }
        Returns: Json
      }
      leave_appointment_category: {
        Args: { _type: Database["public"]["Enums"]["leave_type"] }
        Returns: string
      }
      leave_carry_over_expired_days: {
        Args: { _on?: string; _user_id: string; _year: number }
        Returns: number
      }
      leave_carry_over_expiry: {
        Args: { _user_id: string; _year: number }
        Returns: string
      }
      leave_carry_over_valid_days: {
        Args: { _on?: string; _user_id: string; _year: number }
        Returns: number
      }
      leave_counted_days_in_year: {
        Args: { _tenant_id: string; _user_id: string; _year: number }
        Returns: number
      }
      leave_covered_absences: {
        Args: Record<PropertyKey, never>
        Returns: {
          end_date: string
          leave_id: string
          start_date: string
          status: Database["public"]["Enums"]["leave_status"]
          user_id: string
          user_name: string
        }[]
      }
      leave_handover_items: {
        Args: { _leave_id: string }
        Returns: {
          assigned_to: string
          assignee_name: string
          completed: boolean
          completed_at: string
          description: string
          due_on: string
          item_id: string
          label: string
          note: string
        }[]
      }
      leave_request_decider_allowed: {
        Args: {
          _request: Omit<
            Database["public"]["Tables"]["leave_requests"]["Row"],
            Database["public"]["Tables"]["leave_requests"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      leave_workdays: {
        Args: {
          _end: string
          _start: string
          _tenant_id: string
          _user_id: string
        }
        Returns: number
      }
      legal_act_classify: {
        Args: {
          p_act_canonical_key: string
          p_act_type: string
          p_language?: string
        }
        Returns: Json
      }
      legal_act_create: {
        Args: {
          p_canonical_key: string
          p_description?: string
          p_gliederungsnummer?: string
          p_jurisdiction: string
          p_official_abbreviation?: string
          p_official_reference?: string
          p_short_title: string
          p_source_url?: string
          p_title: string
        }
        Returns: {
          act_type: string | null
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          canonical_key: string
          created_at: string
          created_by: string | null
          delete_reason: string | null
          deleted_at: string | null
          deleted_by: string | null
          description: string
          ever_published: boolean
          external_identifiers: NonNullable<Json>
          gliederungsnummer: string | null
          id: string
          jurisdiction: string
          language: string | null
          official_abbreviation: string | null
          official_reference: string | null
          revision: number
          short_title: string
          source_url: string | null
          title: string
          updated_at: string
          updated_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "legal_acts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      legal_act_version_create: {
        Args: {
          p_act: string
          p_completeness?: string
          p_content_hash?: string
          p_notes?: string
          p_official_reference?: string
          p_promulgated_on?: string
          p_provenance?: Json
          p_source_document_id?: string
          p_source_key?: string
          p_source_retrieved_at?: string
          p_source_url?: string
          p_status?: string
          p_valid_from: string
          p_valid_to?: string
          p_verification_status?: string
          p_version_kind: string
          p_version_label: string
        }
        Returns: {
          act_id: string
          change_kind: string
          completeness: string
          content_hash: string
          correction_reason: string | null
          created_at: string
          id: string
          import_run_id: string | null
          imported_at: string
          imported_by: string | null
          is_published: boolean
          notes: string | null
          official_reference: string | null
          promulgated_on: string | null
          provenance: NonNullable<Json>
          published_at: string | null
          published_by: string | null
          revision: number
          source_document_id: string | null
          source_key: string
          source_retrieved_at: string | null
          source_url: string | null
          status: string
          updated_at: string
          valid_from: string
          valid_to: string | null
          validity: unknown
          verification_status: string
          verified_at: string | null
          verified_by: string | null
          version_kind: string
          version_label: string
        }
        SetofOptions: {
          from: "*"
          to: "legal_act_versions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      legal_act_version_publish: {
        Args: { p_version: string }
        Returns: {
          act_id: string
          change_kind: string
          completeness: string
          content_hash: string
          correction_reason: string | null
          created_at: string
          id: string
          import_run_id: string | null
          imported_at: string
          imported_by: string | null
          is_published: boolean
          notes: string | null
          official_reference: string | null
          promulgated_on: string | null
          provenance: NonNullable<Json>
          published_at: string | null
          published_by: string | null
          revision: number
          source_document_id: string | null
          source_key: string
          source_retrieved_at: string | null
          source_url: string | null
          status: string
          updated_at: string
          valid_from: string
          valid_to: string | null
          validity: unknown
          verification_status: string
          verified_at: string | null
          verified_by: string | null
          version_kind: string
          version_label: string
        }
        SetofOptions: {
          from: "*"
          to: "legal_act_versions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      legal_act_version_read: { Args: { p_version: string }; Returns: Json }
      legal_admin_provision_hash: {
        Args: { p_heading: string; p_label: string; p_text_content: string }
        Returns: string
      }
      legal_base_selftest: { Args: { p_tenant: string }; Returns: Json }
      legal_corpus_admin_act: { Args: { p_act: string }; Returns: Json }
      legal_corpus_admin_act_archive: {
        Args: { p_act: string; p_reason: string; p_revision: number }
        Returns: Json
      }
      legal_corpus_admin_act_purge: {
        Args: {
          p_acknowledge_usage?: boolean
          p_act: string
          p_revision: number
        }
        Returns: Json
      }
      legal_corpus_admin_act_restore: {
        Args: { p_act: string; p_revision: number }
        Returns: Json
      }
      legal_corpus_admin_act_soft_delete: {
        Args: { p_act: string; p_reason: string; p_revision: number }
        Returns: Json
      }
      legal_corpus_admin_act_soft_delete_restore: {
        Args: { p_act: string; p_revision: number }
        Returns: Json
      }
      legal_corpus_admin_act_update: {
        Args: {
          p_act: string
          p_description?: string
          p_gliederungsnummer?: string
          p_official_abbreviation?: string
          p_official_reference?: string
          p_revision: number
          p_short_title: string
          p_source_url?: string
          p_title: string
        }
        Returns: {
          act_type: string | null
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          canonical_key: string
          created_at: string
          created_by: string | null
          delete_reason: string | null
          deleted_at: string | null
          deleted_by: string | null
          description: string
          ever_published: boolean
          external_identifiers: NonNullable<Json>
          gliederungsnummer: string | null
          id: string
          jurisdiction: string
          language: string | null
          official_abbreviation: string | null
          official_reference: string | null
          revision: number
          short_title: string
          source_url: string | null
          title: string
          updated_at: string
          updated_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "legal_acts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      legal_corpus_admin_act_usage: { Args: { p_act: string }; Returns: Json }
      legal_corpus_admin_acts: {
        Args: { p_limit?: number; p_offset?: number; p_query?: string }
        Returns: Json
      }
      legal_corpus_admin_correction_create: {
        Args: {
          p_reason: string
          p_source_version: string
          p_version_label: string
        }
        Returns: Json
      }
      legal_corpus_admin_identity: {
        Args: { p_canonical_key: string }
        Returns: Json
      }
      legal_corpus_admin_imports: {
        Args: {
          p_act?: string
          p_from?: string
          p_limit?: number
          p_offset?: number
          p_source?: string
          p_status?: string
          p_to?: string
        }
        Returns: Json
      }
      legal_corpus_admin_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      legal_corpus_admin_sources: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      legal_corpus_admin_usage: { Args: { p_days?: number }; Returns: Json }
      legal_corpus_admin_verify: {
        Args: { p_note?: string; p_status: string; p_version: string }
        Returns: Json
      }
      legal_corpus_admin_version: { Args: { p_version: string }; Returns: Json }
      legal_corpus_admin_version_edit: {
        Args: {
          p_completeness: string
          p_items?: Json
          p_notes?: string
          p_official_reference?: string
          p_promulgated_on?: string
          p_revision: number
          p_source_url?: string
          p_status: string
          p_valid_from: string
          p_valid_to?: string
          p_version: string
          p_version_label: string
        }
        Returns: Json
      }
      legal_corpus_admin_version_unpublish: {
        Args: { p_revision: number; p_version: string }
        Returns: Json
      }
      legal_corpus_archive_selftest: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      legal_corpus_can_write: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      legal_corpus_edit_selftest: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      legal_corpus_import: {
        Args: {
          p_change_kind?: string
          p_correction_reason?: string
          p_dry_run?: boolean
          p_idempotency_key?: string
          p_payload: Json
          p_payload_hash: string
        }
        Returns: Json
      }
      legal_corpus_import_after_purge_selftest: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      legal_corpus_hyphenation_correct: {
        Args: { p_provision_version: string; p_reason: string; p_revision: number; p_text: string }
        Returns: Json
      }
      legal_corpus_hyphenation_history: {
        Args: { p_limit?: number; p_offset?: number }
        Returns: {
          act_short_title: string | null
          act_title: string
          actor: string | null
          correction_version_id: string | null
          created_at: string
          note: string
          provision_label: string
          report_id: string
        }[]
      }
      legal_corpus_hyphenation_provision: { Args: { p_provision_version: string }; Returns: Json }
      legal_corpus_hyphenation_scan: {
        Args: { p_include_unpublished?: boolean; p_limit?: number; p_offset?: number; p_reason?: string }
        Returns: {
          act_id: string
          act_short_title: string | null
          act_title: string
          canonical_key: string
          heading: string | null
          is_published: boolean
          issue: string
          label: string
          matched: string
          provision_id: string
          provision_version_id: string
          snippet: string
          version_id: string
          version_label: string
        }[]
      }
      legal_corpus_hyphenation_selftest: { Args: Record<PropertyKey, never>; Returns: Json }
      legal_corpus_norm_view_selftest: { Args: Record<PropertyKey, never>; Returns: Json }
      legal_corpus_import_read: { Args: { p_run: string }; Returns: Json }
      legal_corpus_purge_selftest: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      legal_corpus_quality_dashboard: {
        Args: { p_days?: number }
        Returns: Json
      }
      legal_corpus_selftest: { Args: Record<PropertyKey, never>; Returns: Json }
      legal_corpus_soft_delete_selftest: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      legal_fulltext_search: {
        Args: { p_cursor?: string; p_limit?: number; p_query: string }
        Returns: {
          fuzzy: boolean
          items: Json
          next_cursor: string
          total_count: number
        }[]
      }
      legal_import_conflict_update: {
        Args: {
          p_assignee?: string
          p_conflict: string
          p_expected_revision?: number
          p_note?: string
          p_status: string
        }
        Returns: Json
      }
      legal_import_conflicts_list: {
        Args: { p_limit?: number; p_offset?: number; p_status?: string }
        Returns: Json
      }
      legal_import_conflicts_scan: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      legal_import_count_provisions: {
        Args: { p_provisions: Json }
        Returns: number
      }
      legal_import_date: {
        Args: { p_path: string; p_required: boolean; p_value: Json }
        Returns: string
      }
      legal_import_insert_provisions: {
        Args: {
          p_act: string
          p_act_version: string
          p_depth?: number
          p_import_run: string
          p_parent: string
          p_provisions: Json
          p_version: Json
        }
        Returns: number
      }
      legal_import_nodes: {
        Args: { p_provisions: Json }
        Returns: {
          depth: number
          node: Json
          path: string
        }[]
      }
      legal_import_nullable_text: {
        Args: {
          p_max: number
          p_path: string
          p_pattern?: string
          p_value: Json
        }
        Returns: string
      }
      legal_import_test_payload: {
        Args: { p_act_key: string; p_content_hash?: string; p_text?: string }
        Returns: Json
      }
      legal_import_text: {
        Args: {
          p_max: number
          p_min: number
          p_path: string
          p_pattern?: string
          p_value: Json
        }
        Returns: string
      }
      legal_import_timestamp: {
        Args: { p_path: string; p_value: Json }
        Returns: string
      }
      legal_import_validate_document: {
        Args: { p_payload: Json }
        Returns: undefined
      }
      legal_import_validate_identifiers: {
        Args: { p_path: string; p_value: Json }
        Returns: undefined
      }
      legal_norm_lookup: {
        Args: { p_limit?: number; p_query: string }
        Returns: Json
      }
      legal_norm_view_record: { Args: { p_provision: string }; Returns: Json }
      legal_provision_create: {
        Args: {
          p_act: string
          p_canonical_key: string
          p_provision_type: string
        }
        Returns: {
          act_id: string
          canonical_key: string
          created_at: string
          created_by: string | null
          external_identifiers: NonNullable<Json>
          id: string
          provision_type: string
        }
        SetofOptions: {
          from: "*"
          to: "legal_provisions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      legal_provision_version_create: {
        Args: {
          p_act_version: string
          p_change_type?: string
          p_completeness?: string
          p_content_hash?: string
          p_heading?: string
          p_label: string
          p_parent_provision?: string
          p_provenance?: Json
          p_provision: string
          p_sort_order?: number
          p_source_document_id?: string
          p_source_key?: string
          p_source_retrieved_at?: string
          p_source_url?: string
          p_status?: string
          p_text_content?: string
          p_text_format?: string
          p_valid_from: string
          p_valid_to?: string
          p_verification_status?: string
        }
        Returns: {
          act_id: string
          act_version_id: string
          change_type: string
          completeness: string
          content_hash: string
          created_at: string
          heading: string | null
          id: string
          import_run_id: string | null
          imported_at: string
          imported_by: string | null
          label: string
          paragraphs: NonNullable<Json>
          parent_provision_id: string | null
          provenance: NonNullable<Json>
          provision_id: string
          revision: number
          search_text: string | null
          search_vector: unknown
          sort_order: number
          source_document_id: string | null
          source_key: string
          source_retrieved_at: string | null
          source_url: string | null
          status: string
          text_content: string
          text_format: string
          updated_at: string
          valid_from: string
          valid_to: string | null
          validity: unknown
          verification_status: string
          verified_at: string | null
          verified_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "legal_provision_versions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      legal_search_fold: { Args: { p_value: string }; Returns: string }
      legal_search_history_clear: { Args: { p_tenant: string }; Returns: Json }
      legal_search_history_delete: {
        Args: { p_history: string; p_tenant: string }
        Returns: Json
      }
      legal_search_history_list: {
        Args: { p_limit?: number; p_tenant: string }
        Returns: Json
      }
      legal_search_history_record: {
        Args: {
          p_kind?: string
          p_query: string
          p_result_count?: number
          p_tenant: string
        }
        Returns: Json
      }
      legal_search_norm_number: { Args: { p_label: string }; Returns: string }
      legal_search_paragraph_text: {
        Args: { p_paragraphs: Json }
        Returns: string
      }
      legal_search_parse_norm: { Args: { p_query: string }; Returns: Json }
      legal_search_plain_text: {
        Args: { p_format?: string; p_text: string }
        Returns: string
      }
      legal_search_suggest: {
        Args: { p_limit?: number; p_query: string }
        Returns: Json
      }
      legal_search_vector: {
        Args: {
          p_format: string
          p_heading: string
          p_label: string
          p_paragraphs: Json
          p_text: string
        }
        Returns: unknown
      }
      legal_source_document_record: {
        Args: {
          p_act_canonical_key?: string
          p_adapter_key?: string
          p_adapter_version?: string
          p_content_hash: string
          p_etag: string
          p_fetch_status: string
          p_fetched_at?: string
          p_final_url: string
          p_last_modified: string
          p_media_type?: string
          p_source_document_id: string
          p_source_key: string
          p_source_url: string
        }
        Returns: Json
      }
      legal_watch_set: {
        Args: {
          p_legal_act?: string
          p_tenant: string
          p_topic?: string
          p_watch?: boolean
        }
        Returns: Json
      }
      legal_watchlist_list: { Args: { p_tenant: string }; Returns: Json }
      legislative_memory_selftest: { Args: { p_tenant: string }; Returns: Json }
      letter_cover_assignments: {
        Args: {
          _approval_user_ids?: string[]
          _dispatch_user_ids?: string[]
          _tenant_id: string
        }
        Returns: {
          responsibility: string
          responsible_user_id: string
          stand_in_user_ids: string[]
        }[]
      }
      letters_secured:
        | {
            Args: {
              _row: Omit<
                Database["public"]["Tables"]["case_file_letters"]["Row"],
                Database["public"]["Tables"]["case_file_letters"]["ComputedFields"]
              >
            }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.letters_secured(_row => letter_collaborators), public.letters_secured(_row => letter_comments), public.letters_secured(_row => case_file_letters). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
            SetofOptions: {
              from: "case_file_letters"
              to: "letters"
              isOneToOne: true
              isSetofReturn: true
            }
          }
        | {
            Args: {
              _row: Omit<
                Database["public"]["Tables"]["letter_collaborators"]["Row"],
                Database["public"]["Tables"]["letter_collaborators"]["ComputedFields"]
              >
            }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.letters_secured(_row => letter_collaborators), public.letters_secured(_row => letter_comments), public.letters_secured(_row => case_file_letters). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
            SetofOptions: {
              from: "letter_collaborators"
              to: "letters"
              isOneToOne: true
              isSetofReturn: true
            }
          }
        | {
            Args: {
              _row: Omit<
                Database["public"]["Tables"]["letter_comments"]["Row"],
                Database["public"]["Tables"]["letter_comments"]["ComputedFields"]
              >
            }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.letters_secured(_row => letter_collaborators), public.letters_secured(_row => letter_comments), public.letters_secured(_row => case_file_letters). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
            SetofOptions: {
              from: "letter_comments"
              to: "letters"
              isOneToOne: true
              isSetofReturn: true
            }
          }
      list_analysis_deputies: {
        Args: {
          faction_text?: string
          page_offset?: number
          search_text?: string
          selected_mandate?: string
          selected_period?: string
        }
        Returns: Json
      }
      list_analysis_deputy_factions: {
        Args: { selected_period?: string }
        Returns: Json
      }
      list_decision_profiles: {
        Args: { p_tenant_id: string; p_user_ids?: string[] }
        Returns: {
          avatar_url: string
          badge_color: string
          display_name: string
          user_id: string
        }[]
      }
      list_election_history_deputies: {
        Args: { page_offset?: number; search_text?: string }
        Returns: Json
      }
      list_fraktion_decision_adoptions: {
        Args: { _decision_ids?: string[]; _tenant_id: string }
        Returns: Json
      }
      list_fraktion_exchange_packages: {
        Args: { _query?: string; _tenant_id: string }
        Returns: Json
      }
      list_fraktion_exchange_partners: {
        Args: { _tenant_id: string }
        Returns: Json
      }
      list_office_debriefs: {
        Args: { _deputy_view?: boolean; _tenant: string }
        Returns: Json
      }
      list_office_profiles: {
        Args: { p_tenant_id: string; p_user_ids?: string[] }
        Returns: {
          avatar_url: string
          badge_color: string
          display_name: string
          user_id: string
        }[]
      }
      list_private_calendar_appointments: {
        Args: { p_from: string; p_tenant_id: string; p_to: string }
        Returns: {
          all_day: boolean
          end_time: string
          owner_details: Json
          start_time: string
        }[]
      }
      list_quick_notes: {
        Args: { p_note_id?: string; p_tenant_id: string }
        Returns: Json
      }
      list_quick_notes_archive: {
        Args: {
          p_cursor?: Json
          p_filter?: string
          p_limit?: number
          p_query?: string
          p_tenant_id: string
        }
        Returns: Json
      }
      list_quick_notes_page: {
        Args: { p_cursor?: Json; p_limit?: number; p_tenant_id: string }
        Returns: Json
      }
      list_quick_notes_trash: {
        Args: {
          p_cursor?: Json
          p_filter?: string
          p_limit?: number
          p_query?: string
          p_tenant_id: string
        }
        Returns: Json
      }
      list_task_assignees: {
        Args: { p_tenant_id: string }
        Returns: {
          display_name: string
          is_linked: boolean
          role: string
          tenant_id: string
          tenant_name: string
          user_id: string
        }[]
      }
      list_task_deputy_ids: { Args: { p_tenant_id: string }; Returns: string[] }
      log_collaboration_event: {
        Args: {
          details?: Json
          document_id: string
          event_type: string
          user_id: string
        }
        Returns: undefined
      }
      log_decision_notification_error: {
        Args: {
          _decision_id: string
          _message: string
          _source: string
          _tenant_id: string
        }
        Returns: undefined
      }
      mark_decision_request_notifications_read:
        | { Args: { _decision_id: string }; Returns: number }
        | {
            Args: { _decision_id: string; _tenant_id: string }
            Returns: number
          }
      mark_message_read: {
        Args: {
          is_for_all_param: boolean
          message_id_param: string
          user_id_param: string
        }
        Returns: undefined
      }
      mask_secured_record: {
        Args: { _row: Json; _table: string }
        Returns: Json
      }
      match_analysis_history_district: {
        Args: { election_district: number; election_year: number }
        Returns: string
      }
      merge_contacts: {
        Args: { p_source: string; p_target: string; p_updates?: Json }
        Returns: Json
      }
      merge_election_history_deputies: {
        Args: { source_key: string; target_key: string }
        Returns: string
      }
      merge_responsibility_catalog: {
        Args: {
          p_kind: string
          p_source: string
          p_target: string
          p_tenant: string
        }
        Returns: undefined
      }
      merge_topics: {
        Args: { p_source: string; p_target: string }
        Returns: undefined
      }
      ministry_topic_cloud_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      mutate_employee_meeting_action: {
        Args: {
          p_action: string
          p_data?: Json
          p_item_id?: string
          p_meeting_id: string
        }
        Returns: string
      }
      mutate_secured_records: {
        Args: {
          _data?: Json
          _ids: string[]
          _method: string
          _table: string
          _upsert?: boolean
        }
        Returns: Json[]
      }
      next_recurrence_date: {
        Args: { _base: string; _rule: string }
        Returns: string
      }
      notification_delivery_claim_token_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      notification_delivery_cleanup_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      notification_delivery_health_email_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      notification_delivery_health_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      notification_delivery_is_urgent: {
        Args: { _type_name: string }
        Returns: boolean
      }
      notification_delivery_outbox_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      notification_delivery_permission_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      notification_delivery_receipt_resolution_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      notification_delivery_receipt_token_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      notification_delivery_token_required_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      notification_delivery_verdict: {
        Args: { _at?: string; _delivery_id: string }
        Returns: {
          defer_until: string
          reason: string
          verdict: string
        }[]
      }
      notification_dispatch_payload: {
        Args: { _notification_id: string }
        Returns: Json
      }
      notification_metrics: {
        Args: { _days?: number; _tenant_id: string }
        Returns: Json
      }
      notification_privacy_mode_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      notification_push_text: {
        Args: { _message: string; _title: string; _user_id: string }
        Returns: {
          message: string
          title: string
        }[]
      }
      notification_references_demo_data: {
        Args: { p_data: Json }
        Returns: boolean
      }
      nudge_dashboard_decision: {
        Args: { _decision_id: string; _note?: string }
        Returns: string
      }
      nudge_deputy_dashboard_item: {
        Args: {
          _item_id: string
          _item_kind: string
          _note?: string
          _tenant_id: string
        }
        Returns: string
      }
      nudge_task: {
        Args: { _note?: string; _task_id: string }
        Returns: undefined
      }
      office_routine_deadline: {
        Args: { _payload: Json; _start: string }
        Returns: string
      }
      office_routine_step_kinds: { Args: { _payload: Json }; Returns: Json }
      office_routine_step_settings: {
        Args: { _payload: Json; _tenant_id: string }
        Returns: Json
      }
      office_routine_step_settings_v2: {
        Args: { _payload: Json; _tenant_id: string }
        Returns: Json
      }
      office_routine_steps: {
        Args: { _text: string }
        Returns: {
          days_before: number
          description: string
          step_index: number
        }[]
      }
      open_leave_return: { Args: { _leave_id: string }; Returns: Json }
      own_team_fun_facts: { Args: { p_tenant: string }; Returns: Json }
      parlis_filter_options: { Args: { period: number }; Returns: Json }
      parlis_page: {
        Args: {
          chart_dimension?: string
          chart_selection?: string
          date_from?: string
          date_to?: string
          deputy_key?: string
          document_kind?: string
          faction?: string
          oldest_first?: boolean
          options_only?: boolean
          page_offset?: number
          period: number
          search_text?: string
          topic?: string
        }
        Returns: Json
      }
      parlis_topic_suggestions: {
        Args: { period: number; term: string }
        Returns: string[]
      }
      parse_task_assignee_ids: {
        Args: { p_assigned_to: string }
        Returns: string[]
      }
      permission_action_decision: {
        Args: {
          _action_key: string
          _simulate_role?: string
          _tenant_id: string
          _user_id: string
        }
        Returns: Json
      }
      permission_feature_decision: {
        Args: { _feature_key: string; _tenant_id: string; _user_id?: string }
        Returns: Json
      }
      permission_field_decision: {
        Args: {
          _column_name: string
          _simulate_role?: string
          _table_name: string
          _tenant_id: string
          _user_id: string
        }
        Returns: Json
      }
      permission_role_label: { Args: { _role: string }; Returns: string }
      poll_followup_send_key: {
        Args: { _attempt: number; _participant_id: string; _poll_id: string }
        Returns: string
      }
      process_decision_follow_up_jobs: {
        Args: { _limit?: number; _tenant?: string }
        Returns: Json
      }
      provision_fraktion_tenant: {
        Args: {
          p_app_settings: Json
          p_description: string
          p_name: string
          p_settings: Json
        }
        Returns: string
      }
      provision_fraktion_user: {
        Args: {
          p_actor_id: string
          p_display_name: string
          p_role: string
          p_tenant_id: string
          p_user_id: string
        }
        Returns: undefined
      }
      provision_tenant_request: {
        Args: {
          p_actor_id: string
          p_batches?: Json
          p_input: Json
          p_request_id: string
        }
        Returns: Json
      }
      prune_quick_note_versions: {
        Args: { p_days?: number; p_keep?: number; p_limit?: number }
        Returns: number
      }
      publish_fraktion_exchange_package: {
        Args: {
          _body: string
          _decision_date?: string
          _decision_outcome?: string
          _id: string
          _idempotency_key: string
          _metadata?: Json
          _package_type: string
          _recipient_tenant_id: string
          _reply_to_package_id?: string
          _response_deadline?: string
          _source_tenant_id: string
          _supersedes_id?: string
          _title: string
        }
        Returns: Json
      }
      purge_case_item_timeline: {
        Args: { p_case_item_ids: string[] }
        Returns: number
      }
      purge_demo_notifications: {
        Args: { p_entity_ids: string[]; p_tenant_id: string }
        Returns: number
      }
      purge_demo_notifications_office: {
        Args: { p_entity_ids: string[]; p_tenant_id: string }
        Returns: number
      }
      purge_expired_decision_archive: {
        Args: { _limit?: number; _tenant_id: string; _user_id: string }
        Returns: Json
      }
      purge_expired_decision_archive_internal: {
        Args: {
          _limit?: number
          _only_decision_id?: string
          _tenant_id: string
          _user_id: string
        }
        Returns: Json
      }
      purge_quick_note_trash: { Args: { p_limit?: number }; Returns: number }
      purge_quick_note_with_links: {
        Args: { p_note_id: string }
        Returns: undefined
      }
      queue_social_content_reapproval: {
        Args: { _event_id?: string; _item_id: string }
        Returns: undefined
      }
      quick_note_access: {
        Args: { p_edit?: boolean; p_note_id: string }
        Returns: boolean
      }
      quick_note_list_row: {
        Args: {
          n: Omit<
            Database["public"]["Tables"]["quick_notes"]["Row"],
            Database["public"]["Tables"]["quick_notes"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      quick_note_list_row_with_access: {
        Args: {
          n: Omit<
            Database["public"]["Tables"]["quick_notes"]["Row"],
            Database["public"]["Tables"]["quick_notes"]["ComputedFields"]
          >
          p_can_edit: boolean
        }
        Returns: Json
      }
      quick_note_member: {
        Args: { p_tenant_id: string; p_user_id: string }
        Returns: boolean
      }
      quick_note_owned: { Args: { p_note_id: string }; Returns: boolean }
      quick_note_plain_text: { Args: { p_text: string }; Returns: string }
      quick_note_share_notification_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      quick_note_storage_page: {
        Args: {
          p_bucket: string
          p_cursor?: Json
          p_filter?: string
          p_limit?: number
          p_query?: string
          p_tenant_id: string
        }
        Returns: Json
      }
      read_secured_contacts: {
        Args: { _ids?: string[]; _tenant_id?: string }
        Returns: {
          address: string | null
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          avatar_url: string | null
          birthday: string | null
          business_city: string | null
          business_country: string | null
          business_house_number: string | null
          business_phone: string | null
          business_postal_code: string | null
          business_street: string | null
          category: string | null
          consent_given_at: string | null
          contact_type: string | null
          coordinates: Json | null
          created_at: string
          email: string | null
          facebook: string | null
          first_name: string | null
          gender: string | null
          geocoded_at: string | null
          id: string
          industry: string | null
          instagram: string | null
          is_favorite: boolean | null
          last_contact: string | null
          last_name: string | null
          legal_basis: string | null
          linkedin: string | null
          main_contact_person: string | null
          mobile_phone: string | null
          name: string
          notes: string | null
          organization: string | null
          organization_id: string | null
          phone: string | null
          position: string | null
          priority: string | null
          processing_purpose: string | null
          retention_review_date: string | null
          retention_status: string
          source_origin: string | null
          tags: string[] | null
          tenant_id: string
          title: string | null
          updated_at: string
          user_id: string
          website: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "contacts"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      read_secured_letters: {
        Args: { _ids?: string[]; _tenant_id?: string }
        Returns: {
          approved_at: string | null
          approved_by: string | null
          archived_document_id: string | null
          attachments_list: string[] | null
          closing_formula: string | null
          closing_name: string | null
          contact_id: string | null
          content: string
          content_html: string
          content_nodes: Json | null
          created_at: string
          created_by: string
          expected_response_date: string | null
          id: string
          information_block_id: string | null
          information_block_ids: string[] | null
          letter_date: string | null
          recipient_address: string | null
          recipient_name: string | null
          reference_number: string | null
          revision_comment: string | null
          revision_requested_at: string | null
          revision_requested_by: string | null
          salutation_override: string | null
          sender_info_id: string | null
          sender_information_id: string | null
          sent_at: string | null
          sent_by: string | null
          sent_date: string | null
          sent_method: string | null
          show_pagination: boolean | null
          status: string
          subject: string | null
          subject_line: string | null
          submitted_for_review_at: string | null
          submitted_for_review_by: string | null
          submitted_to_user: string | null
          template_id: string | null
          tenant_id: string
          title: string
          updated_at: string
          workflow_locked: boolean | null
        }[]
        SetofOptions: {
          from: "*"
          to: "letters"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      reassign_routine_step: {
        Args: { _approver_id?: string; _assignee_id: string; _step_id: string }
        Returns: undefined
      }
      reconcile_decision_notification_email_dispatches: {
        Args: { _limit?: number; _max_age?: string }
        Returns: Json
      }
      reconcile_employee_meeting_requests: {
        Args: {
          p_employee_id?: string
          p_explicit_request_id?: string
          p_meeting_id?: string
          p_source?: string
          p_tenant_id: string
          p_time_window_days?: number
        }
        Returns: {
          linked_meeting_id: string
          updated_request_id: string
        }[]
      }
      record_audit_entry: {
        Args: { _action: string; _payload?: Json; _tenant_id?: string }
        Returns: string
      }
      record_letter_approval: { Args: { _decision_id: string }; Returns: Json }
      refresh_decision_phase: {
        Args: { _decision_id: string }
        Returns: string
      }
      refresh_routine_package: {
        Args: { _retry_step_id?: string; _run_id: string }
        Returns: undefined
      }
      remind_employee_hr: { Args: { p_lifecycle: string }; Returns: number }
      remove_decision_participant:
        | { Args: { _decision_id: string; _user_id: string }; Returns: Json }
        | {
            Args: { _decision_id: string; _tenant_id: string; _user_id: string }
            Returns: Json
          }
      rename_config_item: {
        Args: {
          _color?: string
          _icon?: string
          _id: string
          _label: string
          _set_color?: boolean
          _set_icon?: boolean
          _table: string
        }
        Returns: Json
      }
      rename_config_item_unprotected: {
        Args: {
          _color?: string
          _icon?: string
          _id: string
          _label: string
          _set_color?: boolean
          _set_icon?: boolean
          _table: string
        }
        Returns: Json
      }
      reopen_meeting_protocol: {
        Args: { p_meeting_id: string; p_reason: string }
        Returns: undefined
      }
      reorder_admin_items: {
        Args: { _ids: string[]; _table: string; _tenant_id: string }
        Returns: undefined
      }
      replace_user_role: {
        Args: { _role: string; _tenant_id: string; _user_id: string }
        Returns: undefined
      }
      reply_to_decision_response:
        | { Args: { _comment: string; _response_id: string }; Returns: Json }
        | {
            Args: { _comment: string; _response_id: string; _tenant_id: string }
            Returns: Json
          }
      request_birthday_congratulations: {
        Args: { _contact_id: string; _tenant_id: string }
        Returns: string
      }
      request_decision_email_invites:
        | { Args: { _decision_id: string }; Returns: boolean }
        | {
            Args: { _decision_id: string; _tenant_id: string }
            Returns: boolean
          }
      request_leave_cancellation: { Args: { _leave_id: string }; Returns: Json }
      request_notification_delivery_dispatch: {
        Args: { _notification_id: string }
        Returns: boolean
      }
      request_protocol_acknowledgement: {
        Args: { p_meeting_id: string }
        Returns: undefined
      }
      request_social_post_changes: {
        Args: { _comment: string; _due_days?: number; _item: string }
        Returns: Json
      }
      require_employee_meeting_access: {
        Args: { p_meeting_id: string; p_supervisor?: boolean }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          acknowledgement_comment: string | null
          acknowledgement_requested_at: string | null
          action_items: Json | null
          cancellation_reason: string | null
          completed_at: string | null
          conducted_by: string
          created_at: string
          employee_id: string
          employee_notes: string | null
          employee_preparation: Json | null
          id: string
          meeting_date: string
          meeting_type: string
          next_meeting_due: string | null
          preparation_notified_at: string | null
          protocol: Json | null
          protocol_data: Json | null
          protocol_hash: string | null
          reschedule_request_reason: string | null
          shared_during_meeting: boolean | null
          status: string
          supervisor_notes: string | null
          supervisor_preparation: Json | null
          tenant_id: string
          updated_at: string
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "employee_meetings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      resolve_history_faction: { Args: { value: string }; Returns: string }
      resolve_matrix_revocation_outbox: {
        Args: { _error?: string; _id: string; _resolved: boolean }
        Returns: undefined
      }
      resolve_stale_notification_delivery_receipts: {
        Args: { _max_age?: string }
        Returns: number
      }
      respond_to_decision:
        | {
            Args: {
              _comment?: string
              _decision_id: string
              _response_type: string
            }
            Returns: Json
          }
        | {
            Args: {
              _comment: string
              _decision_id: string
              _response_type: string
              _tenant_id: string
            }
            Returns: Json
          }
      respond_to_decision_with_token: {
        Args: {
          _comment?: string
          _response_type: string
          _source?: string
          _token: string
        }
        Returns: Json
      }
      respond_to_meeting_invitation: {
        Args: { _meeting_id: string; _status: string }
        Returns: {
          created_at: string | null
          id: string
          meeting_id: string
          role: string | null
          status: string | null
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "meeting_participants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      restore_archived_task: {
        Args: { _archived_id: string; _tenant_id: string }
        Returns: number
      }
      retry_decision_follow_up:
        | { Args: { _job_id: string }; Returns: Json }
        | { Args: { _job_id: string; _tenant_id: string }; Returns: Json }
      return_letter_for_revision: {
        Args: { _letter_id: string; _reason: string }
        Returns: string
      }
      revoke_decision_participant_token: {
        Args: { _participant_id: string }
        Returns: string
      }
      revoke_fraktion_exchange_package: {
        Args: { _package_id: string; _reason: string; _tenant_id: string }
        Returns: Json
      }
      run_data_lint: {
        Args: { _tenant_id: string }
        Returns: {
          finding_count: number
          scope: string
        }[]
      }
      run_quick_note_retention: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      save_appointment_debrief_memory: {
        Args: {
          _appointment_id: string
          _contact_id: string
          _content: string
          _due?: string
          _source_preparation_id?: string
          _task_description?: string
          _task_title?: string
          _tenant: string
        }
        Returns: Json
      }
      save_day_slip: {
        Args: {
          p_base_revision: number
          p_data: Json
          p_day_key: string
          p_tenant_id: string
        }
        Returns: Json
      }
      save_employee_hr_gdpr_declaration: {
        Args: { p_expected_version: string; p_tenant: string; p_text: string }
        Returns: string
      }
      save_employee_hr_template: {
        Args: {
          p_direction: string
          p_id?: string
          p_name: string
          p_steps: Json
          p_tenant: string
          p_type: string
        }
        Returns: string
      }
      save_employee_lifecycle: {
        Args: {
          p_end?: string
          p_id?: string
          p_mentor?: string
          p_start: string
          p_tenant: string
          p_type: string
          p_user: string
        }
        Returns: string
      }
      save_employee_meeting: {
        Args: {
          p_meeting_id: string
          p_patch: Json
          p_private_notes?: string
          p_version: number
        }
        Returns: number
      }
      save_office_debrief_memory: {
        Args: {
          _contact_id: string
          _content: string
          _due?: string
          _feedback_id: string
          _task_description?: string
          _task_title?: string
          _tenant: string
        }
        Returns: Json
      }
      save_private_calendar_appointment: {
        Args: {
          p_all_day: boolean
          p_description: string
          p_ends_at: string
          p_frequency: string
          p_id: string
          p_location: string
          p_repeat_until: string
          p_starts_at: string
          p_tenant_id: string
          p_title: string
        }
        Returns: string
      }
      save_quick_note: {
        Args: {
          p_actor_id: string
          p_base_revision: number
          p_color: string
          p_content: string
          p_create: boolean
          p_is_pinned: boolean
          p_note_id: string
          p_operation_id: string
          p_tenant_id: string
          p_title: string
        }
        Returns: Json
      }
      save_responsibility_catalog: {
        Args: {
          p_active?: boolean
          p_election_district?: string
          p_id?: string
          p_kind: string
          p_name: string
          p_region_kind?: string
          p_tenant: string
        }
        Returns: string
      }
      save_team_bingo_config: {
        Args: { p_fields: string[]; p_tenant: string }
        Returns: undefined
      }
      save_team_fun_facts: {
        Args: {
          p_facts: string[]
          p_lie_index: number
          p_shared: boolean
          p_tenant: string
        }
        Returns: undefined
      }
      save_team_question: {
        Args: {
          p_active: boolean
          p_id: string
          p_question: string
          p_tenant: string
        }
        Returns: undefined
      }
      save_team_ritual_profile: {
        Args: {
          p_birth_year: number
          p_birthday: string
          p_joined_on: string
          p_opted_in: boolean
          p_show_events: boolean
          p_tenant: string
        }
        Returns: undefined
      }
      schedule_leave_handover_item: {
        Args: { _assigned_to: string; _due_on: string; _item_id: string }
        Returns: Json
      }
      search_admin_audit_logs: {
        Args: {
          _ip?: string
          _limit?: number
          _offset?: number
          _search?: string
          _tenant_id: string
        }
        Returns: Json
      }
      search_day_slips: {
        Args: {
          p_from?: string
          p_limit?: number
          p_offset?: number
          p_query: string
          p_tenant_id: string
          p_to?: string
        }
        Returns: {
          data: Json
          day_key: string
          revision: number
        }[]
      }
      search_election_person_careers: {
        Args: { page_offset?: number; search_text?: string }
        Returns: Json
      }
      search_election_state_list_people: {
        Args: { search_text: string }
        Returns: Json
      }
      search_knowledge_questions: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_query?: string
          p_question?: string
          p_tenant: string
          p_view?: string
        }
        Returns: {
          answer_content: Json | null
          answer_revision: number | null
          answer_short: string | null
          answer_text: string | null
          answer_updated_at: string | null
          answered_at: string | null
          answered_by: string | null
          archive_reason: string | null
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          assigned_to_person: Json | null
          created_at: string | null
          created_by: string | null
          created_by_person: Json | null
          description: string | null
          effective_review_status: string | null
          id: string | null
          merged_into: string | null
          review_due_at: string | null
          review_status: string | null
          revision: number | null
          search_vector: unknown
          server_now: string | null
          tags: Json | null
          tenant_id: string | null
          title: string | null
          title_search_vector: unknown
          updated_at: string | null
          updated_by: string | null
          verified_answer_revision: number | null
          verified_at: string | null
          verified_by: string | null
          verified_by_person: Json | null
        }[]
        SetofOptions: {
          from: "*"
          to: "knowledge_question_cards"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      search_quick_notes: {
        Args: {
          p_cursor?: Json
          p_limit?: number
          p_query: string
          p_tenant_id: string
        }
        Returns: Json
      }
      seed_employee_hr_templates: {
        Args: { p_tenant: string }
        Returns: undefined
      }
      seed_ministry_topic_cloud: {
        Args: { p_tenant: string }
        Returns: undefined
      }
      seed_topic_module_settings: {
        Args: { p_tenant: string }
        Returns: number
      }
      selftest_employee_hr: { Args: { p_tenant: string }; Returns: Json }
      selftest_employee_protocol: {
        Args: { p_meeting_id: string }
        Returns: Json
      }
      send_message: {
        Args: {
          author_id_param: string
          content_param: string
          is_for_all_param: boolean
          recipient_ids_param: string[]
          title_param: string
        }
        Returns: undefined
      }
      set_admin_user_colors: {
        Args: { _tenant_id: string; _updates: Json }
        Returns: undefined
      }
      set_appointment_briefing: {
        Args: {
          _appointment_id: string
          _assignee?: string
          _decision: string
          _depth?: string
          _due?: string
          _instructions?: string
        }
        Returns: string
      }
      set_appointment_briefing_depth: {
        Args: { _appointment_id: string; _depth: string }
        Returns: undefined
      }
      set_current_election_history_period: {
        Args: { period: string }
        Returns: undefined
      }
      set_decision_creator_response:
        | { Args: { _response: string; _response_id: string }; Returns: Json }
        | {
            Args: {
              _response: string
              _response_id: string
              _tenant_id: string
            }
            Returns: Json
          }
      set_decision_daily_digest: {
        Args: { _enabled: boolean; _tenant_id: string }
        Returns: Json
      }
      set_decision_notification_preference: {
        Args: { _delivery_mode: string; _tenant_id: string }
        Returns: Json
      }
      set_decision_notification_timing: {
        Args: {
          _digest_minutes: number
          _reaction_minutes: number
          _tenant_id: string
        }
        Returns: Json
      }
      set_decision_status:
        | { Args: { _decision_id: string; _status: string }; Returns: Json }
        | {
            Args: { _decision_id: string; _status: string; _tenant_id: string }
            Returns: Json
          }
      set_employee_responsibility: {
        Args: {
          p_kind: string
          p_level?: string
          p_reference: string
          p_tenant: string
          p_user: string
        }
        Returns: string
      }
      set_fraktion_membership: {
        Args: {
          _active?: boolean
          _role: string
          _tenant_id: string
          _user_id: string
        }
        Returns: undefined
      }
      set_notification_privacy_mode: {
        Args: { _mode: string }
        Returns: string
      }
      settle_decision_notification_email_dispatches: {
        Args: { _limit?: number }
        Returns: Json
      }
      settle_notification_deliveries: {
        Args: { _at?: string; _limit?: number }
        Returns: Json
      }
      skip_stale_decision_notification_email_dispatches: {
        Args: { _max_age?: string }
        Returns: number
      }
      skip_stale_notification_deliveries: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      snapshot_rls_coverage: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      snapshot_rls_coverage_internal: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      spawn_annual_task_to_stafette: {
        Args: { _annual_task_id: string; _assignee?: string; _year: number }
        Returns: string
      }
      start_decision_implementation:
        | { Args: { _decision_id: string }; Returns: Json }
        | { Args: { _decision_id: string; _tenant_id: string }; Returns: Json }
      start_employee_hr: {
        Args: { p_lifecycle: string; p_template: string }
        Returns: string
      }
      storage_folder_uuid: { Args: { p_folder: string }; Returns: string }
      sync_analysis_history_links: {
        Args: { selected_year: number }
        Returns: undefined
      }
      sync_birthday_appointments: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      sync_existing_contact_tags: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      sync_jour_fixe_agenda_timer: {
        Args: { _item_id?: string; _meeting_id: string }
        Returns: Json
      }
      sync_leave_appointment: { Args: { _leave_id: string }; Returns: Json }
      task_approval_sla: { Args: { _tenant_id: string }; Returns: Json }
      task_batch_plan: {
        Args: { _action: string; _task_ids: string[]; _tenant_id: string }
        Returns: {
          after_text: string
          before_text: string
          eligible: boolean
          reason: string
          task_id: string
          title: string
        }[]
      }
      task_linked_access: {
        Args: { p_task: string; p_user: string }
        Returns: boolean
      }
      task_stafette_batch_snapshot: {
        Args: {
          _task: Omit<
            Database["public"]["Tables"]["tasks"]["Row"],
            Database["public"]["Tables"]["tasks"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      team_bingo_config: { Args: { p_tenant: string }; Returns: Json }
      team_ritual_employment: { Args: { p_tenant: string }; Returns: Json }
      team_ritual_enabled: { Args: { p_tenant: string }; Returns: boolean }
      team_ritual_member: { Args: { p_tenant: string }; Returns: boolean }
      team_ritual_participant: { Args: { p_tenant: string }; Returns: boolean }
      team_ritual_snapshot: { Args: { p_tenant: string }; Returns: Json }
      team_ritual_visible: {
        Args: { p_events: boolean; p_tenant: string; p_user: string }
        Returns: boolean
      }
      team_two_truths_archive: { Args: { p_tenant: string }; Returns: Json }
      team_two_truths_snapshot: { Args: { p_tenant: string }; Returns: Json }
      team_weekly_question_participation: {
        Args: { p_tenant: string }
        Returns: {
          answered: boolean
          display_name: string
          user_id: string
        }[]
      }
      tenant_role_matches_type: {
        Args: {
          _role: string
          _type: Database["public"]["Enums"]["tenant_type"]
        }
        Returns: boolean
      }
      topic_catalog_conversion_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      topic_mention_selftest: { Args: { p_tenant: string }; Returns: Json }
      topic_module_settings_selftest: {
        Args: { p_tenant: string }
        Returns: Json
      }
      topic_name_from_label: { Args: { p_label: string }; Returns: string }
      topic_usage: {
        Args: { p_tenant: string }
        Returns: {
          appointments: number
          case_files: number
          case_items: number
          contacts: number
          decisions: number
          documents: number
          knowledge_documents: number
          knowledge_questions: number
          map_flags: number
          tasks: number
          topic_id: string
          total: number
        }[]
      }
      unarchive_contact: { Args: { p_contact_id: string }; Returns: Json }
      undo_contact_bulk_action: { Args: { _audit_id: string }; Returns: number }
      undo_task_batch_action: { Args: { _batch_id: string }; Returns: number }
      update_contact_usage: {
        Args: { p_contact_id: string; p_tenant_id?: string; p_user_id?: string }
        Returns: undefined
      }
      update_meeting_protocol: {
        Args: { _action: string; _data?: Json; _meeting_id: string }
        Returns: undefined
      }
      update_office_debrief: {
        Args: {
          _action: string
          _due?: string
          _external?: boolean
          _id: string
          _promise?: string
          _seconds?: number
          _source?: string
          _tenant: string
          _text?: string
        }
        Returns: undefined
      }
      update_quick_note: {
        Args: {
          p_actor_id: string
          p_base_revision: number
          p_note_id: string
          p_operation_id: string
          p_patch: Json
          p_tenant_id: string
        }
        Returns: Json
      }
      update_waiting_routine_steps: {
        Args: { _run_id: string }
        Returns: number
      }
      upsert_appointment_guests: {
        Args: { _appointment_id: string; _guests: Json }
        Returns: Json
      }
      upsert_weekly_answer: {
        Args: { p_answer: string; p_tenant: string; p_week: string }
        Returns: undefined
      }
      user_belongs_to_tenant: { Args: { _tenant_id: string }; Returns: boolean }
      user_can_access_case_item: {
        Args: { _case_item_id: string; _user_id: string }
        Returns: boolean
      }
      user_can_access_case_item_interaction: {
        Args: { _interaction_id: string; _user_id: string }
        Returns: boolean
      }
      user_can_access_task_decision: {
        Args: { _decision_id: string; _user_id: string }
        Returns: boolean
      }
      user_can_edit_case_item: {
        Args: { _case_item_id: string; _user_id: string }
        Returns: boolean
      }
      user_has_tenant_access: {
        Args: { _tenant_id: string; _user_id: string }
        Returns: boolean
      }
      valid_bw_poll_shares: {
        Args: { other: number; shares: Json }
        Returns: boolean
      }
      withdraw_decision_response:
        | {
            Args: { _decision_id: string; _participant_id?: string }
            Returns: Json
          }
        | {
            Args: {
              _decision_id: string
              _participant_id: string
              _tenant_id: string
            }
            Returns: Json
          }
      withdraw_decision_response_internal: {
        Args: { _decision_id: string; _participant_id?: string }
        Returns: Json
      }
      write_debrief_memory: {
        Args: {
          _appointment_id: string
          _contact_id: string
          _content: string
          _due?: string
          _feedback_id?: string
          _source_preparation_id?: string
          _task_description?: string
          _task_title?: string
          _tenant: string
        }
        Returns: Json
      }
    }
    Enums: {
      app_role:
        | "abgeordneter"
        | "bueroleitung"
        | "mitarbeiter"
        | "praktikant"
        | "fraktionsgeschaeftsfuehrer"
        | "parlamentarischer_berater"
        | "fraktionsverwaltung"
        | "fraktionsmitglied"
      case_item_escalation_status: "pending" | "accepted" | "rejected"
      case_item_interaction_visibility:
        | "internal"
        | "team"
        | "public_to_case_participants"
      case_item_priority: "low" | "medium" | "high" | "urgent"
      case_item_source_channel:
        | "phone"
        | "email"
        | "social"
        | "in_person"
        | "other"
      case_item_status:
        | "neu"
        | "in_klaerung"
        | "antwort_ausstehend"
        | "erledigt"
        | "archiviert"
      flag_visibility: "public" | "private" | "team"
      knowledge_source_kind:
        | "link"
        | "document"
        | "law"
        | "person"
        | "case"
        | "other"
      leave_status:
        | "pending"
        | "approved"
        | "rejected"
        | "cancel_requested"
        | "cancelled"
      leave_type:
        | "vacation"
        | "sick"
        | "other"
        | "medical"
        | "overtime_reduction"
      tenant_type: "buero" | "fraktion"
      user_status_type:
        | "online"
        | "meeting"
        | "break"
        | "away"
        | "offline"
        | "custom"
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
      app_role: [
        "abgeordneter",
        "bueroleitung",
        "mitarbeiter",
        "praktikant",
        "fraktionsgeschaeftsfuehrer",
        "parlamentarischer_berater",
        "fraktionsverwaltung",
        "fraktionsmitglied",
      ],
      case_item_escalation_status: ["pending", "accepted", "rejected"],
      case_item_interaction_visibility: [
        "internal",
        "team",
        "public_to_case_participants",
      ],
      case_item_priority: ["low", "medium", "high", "urgent"],
      case_item_source_channel: [
        "phone",
        "email",
        "social",
        "in_person",
        "other",
      ],
      case_item_status: [
        "neu",
        "in_klaerung",
        "antwort_ausstehend",
        "erledigt",
        "archiviert",
      ],
      flag_visibility: ["public", "private", "team"],
      knowledge_source_kind: [
        "link",
        "document",
        "law",
        "person",
        "case",
        "other",
      ],
      leave_status: [
        "pending",
        "approved",
        "rejected",
        "cancel_requested",
        "cancelled",
      ],
      leave_type: [
        "vacation",
        "sick",
        "other",
        "medical",
        "overtime_reduction",
      ],
      tenant_type: ["buero", "fraktion"],
      user_status_type: [
        "online",
        "meeting",
        "break",
        "away",
        "offline",
        "custom",
      ],
    },
  },
} as const
