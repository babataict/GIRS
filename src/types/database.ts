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
      access_log: {
        Row: {
          actor_id: string | null
          actor_role: string
          case_ref: string | null
          created_at: string
          fields: string[]
          id: number
          purpose: string
          taxpayer_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          actor_role: string
          case_ref?: string | null
          created_at?: string
          fields: string[]
          id?: never
          purpose: string
          taxpayer_id: string
        }
        Update: {
          actor_id?: string | null
          actor_role?: string
          case_ref?: string | null
          created_at?: string
          fields?: string[]
          id?: never
          purpose?: string
          taxpayer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "access_log_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "access_log_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers_masked"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_roles: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          permissions: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          permissions?: string[]
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          permissions?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          is_template: boolean
          key: string
          updated_at: string
          updated_by: string | null
          value_kobo: number | null
        }
        ComputedFields: never
        Insert: {
          is_template?: boolean
          key: string
          updated_at?: string
          updated_by?: string | null
          value_kobo?: number | null
        }
        Update: {
          is_template?: boolean
          key?: string
          updated_at?: string
          updated_by?: string | null
          value_kobo?: number | null
        }
        Relationships: []
      }
      assessments: {
        Row: {
          amount_kobo: number
          approved_at: string | null
          approved_by: string | null
          created_at: string
          created_by: string
          decision_note: string | null
          due_date: string
          id: string
          issued_at: string | null
          issued_by_name: string | null
          period_label: string
          proposed_by: string | null
          reference: string
          remarks: string | null
          return_id: string | null
          status: string
          tax_type_id: string
          taxpayer_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_kobo: number
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by: string
          decision_note?: string | null
          due_date: string
          id?: string
          issued_at?: string | null
          issued_by_name?: string | null
          period_label: string
          proposed_by?: string | null
          reference: string
          remarks?: string | null
          return_id?: string | null
          status?: string
          tax_type_id: string
          taxpayer_id: string
          updated_at?: string
        }
        Update: {
          amount_kobo?: number
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string
          decision_note?: string | null
          due_date?: string
          id?: string
          issued_at?: string | null
          issued_by_name?: string | null
          period_label?: string
          proposed_by?: string | null
          reference?: string
          remarks?: string | null
          return_id?: string | null
          status?: string
          tax_type_id?: string
          taxpayer_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessments_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "returns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_tax_type_id_fkey"
            columns: ["tax_type_id"]
            isOneToOne: false
            referencedRelation: "tax_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers_masked"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          actor_role: string | null
          at: string
          changed_columns: string[] | null
          new_data: Json | null
          old_data: Json | null
          prev_hash: string
          record_id: string | null
          row_hash: string
          seq: number
          table_name: string
          audit_row_hash: string | null
        }
        ComputedFields: "audit_row_hash"
        Insert: {
          action: string
          actor_id?: string | null
          actor_role?: string | null
          at: string
          changed_columns?: string[] | null
          new_data?: Json | null
          old_data?: Json | null
          prev_hash: string
          record_id?: string | null
          row_hash: string
          seq: number
          table_name: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_role?: string | null
          at?: string
          changed_columns?: string[] | null
          new_data?: Json | null
          old_data?: Json | null
          prev_hash?: string
          record_id?: string | null
          row_hash?: string
          seq?: number
          table_name?: string
        }
        Relationships: []
      }
      auth_attempts: {
        Row: {
          failed_count: number
          identifier_hash: string
          locked_until: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          failed_count?: number
          identifier_hash: string
          locked_until?: string | null
          updated_at?: string
        }
        Update: {
          failed_count?: number
          identifier_hash?: string
          locked_until?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      breaches: {
        Row: {
          closed_at: string | null
          consequences: string | null
          contained_at: string | null
          created_at: string
          created_by: string | null
          data_categories: string | null
          description: string | null
          detected_at: string
          id: string
          measures: string | null
          ndpc_draft: string | null
          ndpc_notified_at: string | null
          records_affected: number
          reference: string
          severity: string
          status: string
          subject_notice_draft: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          consequences?: string | null
          contained_at?: string | null
          created_at?: string
          created_by?: string | null
          data_categories?: string | null
          description?: string | null
          detected_at: string
          id?: string
          measures?: string | null
          ndpc_draft?: string | null
          ndpc_notified_at?: string | null
          records_affected?: number
          reference: string
          severity: string
          status?: string
          subject_notice_draft?: string | null
          title: string
        }
        Update: {
          closed_at?: string | null
          consequences?: string | null
          contained_at?: string | null
          created_at?: string
          created_by?: string | null
          data_categories?: string | null
          description?: string | null
          detected_at?: string
          id?: string
          measures?: string | null
          ndpc_draft?: string | null
          ndpc_notified_at?: string | null
          records_affected?: number
          reference?: string
          severity?: string
          status?: string
          subject_notice_draft?: string | null
          title?: string
        }
        Relationships: []
      }
      business_agents: {
        Row: {
          agent_user_id: string
          business_taxpayer_id: string
          created_at: string
          id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          agent_user_id: string
          business_taxpayer_id: string
          created_at?: string
          id?: string
          status?: string
        }
        Update: {
          agent_user_id?: string
          business_taxpayer_id?: string
          created_at?: string
          id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_agents_business_taxpayer_id_fkey"
            columns: ["business_taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "business_agents_business_taxpayer_id_fkey"
            columns: ["business_taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers_masked"
            referencedColumns: ["id"]
          },
        ]
      }
      consent_events: {
        Row: {
          created_at: string
          granted: boolean
          id: number
          notice_version: string
          purpose: string
          taxpayer_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted: boolean
          id?: never
          notice_version: string
          purpose: string
          taxpayer_id: string
        }
        Update: {
          created_at?: string
          granted?: boolean
          id?: never
          notice_version?: string
          purpose?: string
          taxpayer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "consent_events_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_events_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers_masked"
            referencedColumns: ["id"]
          },
        ]
      }
      consent_purposes: {
        Row: {
          key: string
          label: string
          required: boolean
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          key: string
          label: string
          required?: boolean
          sort_order?: number
        }
        Update: {
          key?: string
          label?: string
          required?: boolean
          sort_order?: number
        }
        Relationships: []
      }
      consents: {
        Row: {
          created_at: string
          given_at: string | null
          granted: boolean
          id: string
          notice_version: string
          purpose: string
          required: boolean
          taxpayer_id: string
          updated_at: string
          withdrawn_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          given_at?: string | null
          granted: boolean
          id?: string
          notice_version: string
          purpose: string
          required?: boolean
          taxpayer_id: string
          updated_at?: string
          withdrawn_at?: string | null
        }
        Update: {
          created_at?: string
          given_at?: string | null
          granted?: boolean
          id?: string
          notice_version?: string
          purpose?: string
          required?: boolean
          taxpayer_id?: string
          updated_at?: string
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "consents_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consents_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers_masked"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          confirmed_at: string | null
          created_at: string
          doc_type: string
          id: string
          mime_type: string
          original_name: string | null
          return_id: string | null
          scan_status: string
          sha256: string
          size_bytes: number
          storage_path: string
          taxpayer_id: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string | null
          created_at?: string
          doc_type: string
          id?: string
          mime_type: string
          original_name?: string | null
          return_id?: string | null
          scan_status?: string
          sha256: string
          size_bytes: number
          storage_path: string
          taxpayer_id: string
          uploaded_by?: string | null
        }
        Update: {
          confirmed_at?: string | null
          created_at?: string
          doc_type?: string
          id?: string
          mime_type?: string
          original_name?: string | null
          return_id?: string | null
          scan_status?: string
          sha256?: string
          size_bytes?: number
          storage_path?: string
          taxpayer_id?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documents_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "returns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers_masked"
            referencedColumns: ["id"]
          },
        ]
      }
      dpias: {
        Row: {
          assessed_on: string | null
          created_at: string
          created_by: string | null
          id: string
          mitigations: string | null
          necessity: string | null
          owner_unit: string
          project: string
          reference: string
          residual_risk: string | null
          risk: string
          status: string
        }
        ComputedFields: never
        Insert: {
          assessed_on?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          mitigations?: string | null
          necessity?: string | null
          owner_unit: string
          project: string
          reference: string
          residual_risk?: string | null
          risk: string
          status?: string
        }
        Update: {
          assessed_on?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          mitigations?: string | null
          necessity?: string | null
          owner_unit?: string
          project?: string
          reference?: string
          residual_risk?: string | null
          risk?: string
          status?: string
        }
        Relationships: []
      }
      dsr_requests: {
        Row: {
          completed_at: string | null
          details: string | null
          due_at: string
          extended_until: string | null
          extension_reason: string | null
          handled_by: string | null
          id: string
          reference: string
          request_type: string
          response_note: string | null
          status: string
          submitted_at: string
          taxpayer_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          details?: string | null
          due_at?: string
          extended_until?: string | null
          extension_reason?: string | null
          handled_by?: string | null
          id?: string
          reference: string
          request_type: string
          response_note?: string | null
          status?: string
          submitted_at?: string
          taxpayer_id: string
        }
        Update: {
          completed_at?: string | null
          details?: string | null
          due_at?: string
          extended_until?: string | null
          extension_reason?: string | null
          handled_by?: string | null
          id?: string
          reference?: string
          request_type?: string
          response_note?: string | null
          status?: string
          submitted_at?: string
          taxpayer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dsr_requests_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dsr_requests_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers_masked"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_config: {
        Row: {
          key: string
          updated_at: string
          value: string
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value: string
        }
        Update: {
          key?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      lgas: {
        Row: {
          name: string
        }
        ComputedFields: never
        Insert: {
          name: string
        }
        Update: {
          name?: string
        }
        Relationships: []
      }
      mdas: {
        Row: {
          active: boolean
          code: string
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      notices: {
        Row: {
          body: string
          created_at: string
          id: string
          kind: string
          read_at: string | null
          taxpayer_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          kind: string
          read_at?: string | null
          taxpayer_id: string
          title: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          kind?: string
          read_at?: string | null
          taxpayer_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "notices_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notices_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers_masked"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_outbox: {
        Row: {
          attempts: number
          channel: string
          created_at: string
          id: string
          last_error: string | null
          notice_id: string
          sent_at: string | null
          status: string
          taxpayer_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          channel?: string
          created_at?: string
          id?: string
          last_error?: string | null
          notice_id: string
          sent_at?: string | null
          status?: string
          taxpayer_id: string
        }
        Update: {
          attempts?: number
          channel?: string
          created_at?: string
          id?: string
          last_error?: string | null
          notice_id?: string
          sent_at?: string | null
          status?: string
          taxpayer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_outbox_notice_id_fkey"
            columns: ["notice_id"]
            isOneToOne: false
            referencedRelation: "notices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_outbox_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_outbox_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers_masked"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          email_enabled: boolean
          email_muted_kinds: string[]
          taxpayer_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          email_enabled?: boolean
          email_muted_kinds?: string[]
          taxpayer_id: string
          updated_at?: string
        }
        Update: {
          email_enabled?: boolean
          email_muted_kinds?: string[]
          taxpayer_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_preferences_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: true
            referencedRelation: "taxpayers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_preferences_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: true
            referencedRelation: "taxpayers_masked"
            referencedColumns: ["id"]
          },
        ]
      }
      objections: {
        Row: {
          assessment_id: string
          created_at: string
          escalated_by: string | null
          id: string
          new_amount_kobo: number | null
          previous_amount_kobo: number | null
          raised_by: string | null
          reason: string
          reference: string
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
          taxpayer_id: string
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          created_at?: string
          escalated_by?: string | null
          id?: string
          new_amount_kobo?: number | null
          previous_amount_kobo?: number | null
          raised_by?: string | null
          reason: string
          reference: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          taxpayer_id: string
        }
        Update: {
          assessment_id?: string
          created_at?: string
          escalated_by?: string | null
          id?: string
          new_amount_kobo?: number | null
          previous_amount_kobo?: number | null
          raised_by?: string | null
          reason?: string
          reference?: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          taxpayer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "objections_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "objections_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "objections_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers_masked"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_events: {
        Row: {
          event_key: string
          payment_reference: string | null
          received_at: string
        }
        ComputedFields: never
        Insert: {
          event_key: string
          payment_reference?: string | null
          received_at?: string
        }
        Update: {
          event_key?: string
          payment_reference?: string | null
          received_at?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount_kobo: number
          assessment_id: string | null
          claim_hash: string | null
          confirmed_via: string | null
          created_at: string
          gateway_reference: string | null
          id: string
          method: string
          needs_refund: boolean
          paid_at: string | null
          receipt_no: string | null
          reference: string
          revenue_invoice_id: string | null
          status: string
          taxpayer_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_kobo: number
          assessment_id?: string | null
          claim_hash?: string | null
          confirmed_via?: string | null
          created_at?: string
          gateway_reference?: string | null
          id?: string
          method: string
          needs_refund?: boolean
          paid_at?: string | null
          receipt_no?: string | null
          reference: string
          revenue_invoice_id?: string | null
          status?: string
          taxpayer_id?: string | null
        }
        Update: {
          amount_kobo?: number
          assessment_id?: string | null
          claim_hash?: string | null
          confirmed_via?: string | null
          created_at?: string
          gateway_reference?: string | null
          id?: string
          method?: string
          needs_refund?: boolean
          paid_at?: string | null
          receipt_no?: string | null
          reference?: string
          revenue_invoice_id?: string | null
          status?: string
          taxpayer_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_revenue_invoice_id_fkey"
            columns: ["revenue_invoice_id"]
            isOneToOne: false
            referencedRelation: "revenue_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers_masked"
            referencedColumns: ["id"]
          },
        ]
      }
      privacy_notice_versions: {
        Row: {
          created_at: string
          effective_from: string
          is_current: boolean
          summary: string
          version: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          effective_from: string
          is_current?: boolean
          summary: string
          version: string
        }
        Update: {
          created_at?: string
          effective_from?: string
          is_current?: boolean
          summary?: string
          version?: string
        }
        Relationships: []
      }
      processing_activities: {
        Row: {
          activity: string
          created_at: string
          data_categories: string
          id: string
          lawful_basis: string
          purpose: string
          recipients: string
          transfer_note: string
        }
        ComputedFields: never
        Insert: {
          activity: string
          created_at?: string
          data_categories: string
          id?: string
          lawful_basis: string
          purpose: string
          recipients: string
          transfer_note?: string
        }
        Update: {
          activity?: string
          created_at?: string
          data_categories?: string
          id?: string
          lawful_basis?: string
          purpose?: string
          recipients?: string
          transfer_note?: string
        }
        Relationships: []
      }
      processors: {
        Row: {
          created_at: string
          data_categories: string
          dpa_signed: boolean
          id: string
          location: string
          name: string
          notes: string | null
          service: string
          transfer_mechanism: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_categories: string
          dpa_signed?: boolean
          id?: string
          location: string
          name: string
          notes?: string | null
          service: string
          transfer_mechanism?: string
        }
        Update: {
          created_at?: string
          data_categories?: string
          dpa_signed?: boolean
          id?: string
          location?: string
          name?: string
          notes?: string | null
          service?: string
          transfer_mechanism?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          full_name: string | null
          id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name?: string | null
          id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          full_name?: string | null
          id?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      rate_limits: {
        Row: {
          hits: number
          key: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          hits?: number
          key: string
          window_start?: string
        }
        Update: {
          hits?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      reauth_otps: {
        Row: {
          attempts: number
          code_hash: string
          expires_at: string
          last_sent_at: string
          purpose: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          expires_at: string
          last_sent_at?: string
          purpose: string
          user_id: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          expires_at?: string
          last_sent_at?: string
          purpose?: string
          user_id?: string
        }
        Relationships: []
      }
      registration_otps: {
        Row: {
          attempts: number
          code_hash: string
          expires_at: string
          last_sent_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          expires_at: string
          last_sent_at?: string
          user_id: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          expires_at?: string
          last_sent_at?: string
          user_id?: string
        }
        Relationships: []
      }
      retention_candidates: {
        Row: {
          action: string
          category: string
          decided_at: string | null
          decided_by: string | null
          done_at: string | null
          flagged_at: string
          id: string
          record_id: string
          record_table: string
          status: string
        }
        ComputedFields: never
        Insert: {
          action: string
          category: string
          decided_at?: string | null
          decided_by?: string | null
          done_at?: string | null
          flagged_at?: string
          id?: string
          record_id: string
          record_table: string
          status?: string
        }
        Update: {
          action?: string
          category?: string
          decided_at?: string | null
          decided_by?: string | null
          done_at?: string | null
          flagged_at?: string
          id?: string
          record_id?: string
          record_table?: string
          status?: string
        }
        Relationships: []
      }
      retention_rules: {
        Row: {
          action: string
          created_at: string
          data_category: string
          id: string
          legal_basis: string
          retention_months: number
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          data_category: string
          id?: string
          legal_basis: string
          retention_months: number
        }
        Update: {
          action?: string
          created_at?: string
          data_category?: string
          id?: string
          legal_basis?: string
          retention_months?: number
        }
        Relationships: []
      }
      returns: {
        Row: {
          ack_number: string | null
          assigned_officer: string | null
          created_at: string
          declared_kobo: number
          details: NonNullable<Json>
          estimate_is_template: boolean
          estimated_kobo: number | null
          id: string
          period_label: string
          review_note: string | null
          rule_id: string | null
          status: string
          submitted_at: string | null
          tax_type_id: string
          taxpayer_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ack_number?: string | null
          assigned_officer?: string | null
          created_at?: string
          declared_kobo?: number
          details?: NonNullable<Json>
          estimate_is_template?: boolean
          estimated_kobo?: number | null
          id?: string
          period_label: string
          review_note?: string | null
          rule_id?: string | null
          status?: string
          submitted_at?: string | null
          tax_type_id: string
          taxpayer_id: string
          updated_at?: string
        }
        Update: {
          ack_number?: string | null
          assigned_officer?: string | null
          created_at?: string
          declared_kobo?: number
          details?: NonNullable<Json>
          estimate_is_template?: boolean
          estimated_kobo?: number | null
          id?: string
          period_label?: string
          review_note?: string | null
          rule_id?: string | null
          status?: string
          submitted_at?: string | null
          tax_type_id?: string
          taxpayer_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "returns_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "tax_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "returns_tax_type_id_fkey"
            columns: ["tax_type_id"]
            isOneToOne: false
            referencedRelation: "tax_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "returns_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "returns_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers_masked"
            referencedColumns: ["id"]
          },
        ]
      }
      revenue_heads: {
        Row: {
          active: boolean
          code: string
          created_at: string
          id: string
          mda_id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          id?: string
          mda_id: string
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          id?: string
          mda_id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "revenue_heads_mda_id_fkey"
            columns: ["mda_id"]
            isOneToOne: false
            referencedRelation: "mdas"
            referencedColumns: ["id"]
          },
        ]
      }
      revenue_invoices: {
        Row: {
          amount_kobo: number
          created_at: string
          created_by: string | null
          description: string
          due_date: string
          head_name: string
          id: string
          issued_by_name: string | null
          mda_name: string
          note: string | null
          paid_at: string | null
          payer_email_enc: string | null
          payer_email_hint: string | null
          payer_kind: string | null
          payer_name: string | null
          payer_phone_enc: string | null
          payer_phone_hint: string | null
          reference: string
          source: string
          status: string
          subhead_id: string | null
          subhead_name: string
          taxpayer_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_kobo: number
          created_at?: string
          created_by?: string | null
          description: string
          due_date: string
          head_name: string
          id?: string
          issued_by_name?: string | null
          mda_name: string
          note?: string | null
          paid_at?: string | null
          payer_email_enc?: string | null
          payer_email_hint?: string | null
          payer_kind?: string | null
          payer_name?: string | null
          payer_phone_enc?: string | null
          payer_phone_hint?: string | null
          reference: string
          source?: string
          status?: string
          subhead_id?: string | null
          subhead_name: string
          taxpayer_id?: string | null
        }
        Update: {
          amount_kobo?: number
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string
          head_name?: string
          id?: string
          issued_by_name?: string | null
          mda_name?: string
          note?: string | null
          paid_at?: string | null
          payer_email_enc?: string | null
          payer_email_hint?: string | null
          payer_kind?: string | null
          payer_name?: string | null
          payer_phone_enc?: string | null
          payer_phone_hint?: string | null
          reference?: string
          source?: string
          status?: string
          subhead_id?: string | null
          subhead_name?: string
          taxpayer_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "revenue_invoices_subhead_id_fkey"
            columns: ["subhead_id"]
            isOneToOne: false
            referencedRelation: "revenue_subheads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "revenue_invoices_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "revenue_invoices_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers_masked"
            referencedColumns: ["id"]
          },
        ]
      }
      revenue_subheads: {
        Row: {
          active: boolean
          amount_type: string
          code: string
          created_at: string
          fixed_amount_kobo: number | null
          head_id: string
          id: string
          max_amount_kobo: number | null
          min_amount_kobo: number | null
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount_type: string
          code: string
          created_at?: string
          fixed_amount_kobo?: number | null
          head_id: string
          id?: string
          max_amount_kobo?: number | null
          min_amount_kobo?: number | null
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          amount_type?: string
          code?: string
          created_at?: string
          fixed_amount_kobo?: number | null
          head_id?: string
          id?: string
          max_amount_kobo?: number | null
          min_amount_kobo?: number | null
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "revenue_subheads_head_id_fkey"
            columns: ["head_id"]
            isOneToOne: false
            referencedRelation: "revenue_heads"
            referencedColumns: ["id"]
          },
        ]
      }
      role_change_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          kind: string
          previous_lgas: string[] | null
          previous_role: Database["public"]["Enums"]["app_role"] | null
          reason: string | null
          requested_by: string
          requested_lgas: string[]
          requested_role: Database["public"]["Enums"]["app_role"] | null
          status: string
          target_user: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          kind: string
          previous_lgas?: string[] | null
          previous_role?: Database["public"]["Enums"]["app_role"] | null
          reason?: string | null
          requested_by: string
          requested_lgas?: string[]
          requested_role?: Database["public"]["Enums"]["app_role"] | null
          status?: string
          target_user: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          kind?: string
          previous_lgas?: string[] | null
          previous_role?: Database["public"]["Enums"]["app_role"] | null
          reason?: string | null
          requested_by?: string
          requested_lgas?: string[]
          requested_role?: Database["public"]["Enums"]["app_role"] | null
          status?: string
          target_user?: string
        }
        Relationships: []
      }
      security_alerts: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          actor_id: string | null
          actor_role: string | null
          created_at: string
          id: string
          kind: string
          observed_count: number
          window_start: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          actor_id?: string | null
          actor_role?: string | null
          created_at?: string
          id?: string
          kind: string
          observed_count: number
          window_start: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          actor_id?: string | null
          actor_role?: string | null
          created_at?: string
          id?: string
          kind?: string
          observed_count?: number
          window_start?: string
        }
        Relationships: []
      }
      security_settings: {
        Row: {
          description: string
          key: string
          max_value: number
          min_value: number
          updated_at: string
          updated_by: string | null
          value: number
        }
        ComputedFields: never
        Insert: {
          description: string
          key: string
          max_value: number
          min_value: number
          updated_at?: string
          updated_by?: string | null
          value: number
        }
        Update: {
          description?: string
          key?: string
          max_value?: number
          min_value?: number
          updated_at?: string
          updated_by?: string | null
          value?: number
        }
        Relationships: []
      }
      staff_assignments: {
        Row: {
          created_at: string
          lga: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          lga: string
          user_id: string
        }
        Update: {
          created_at?: string
          lga?: string
          user_id?: string
        }
        Relationships: []
      }
      support_messages: {
        Row: {
          author_id: string | null
          author_role: string
          body: string
          created_at: string
          id: string
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          author_role: string
          body: string
          created_at?: string
          id?: string
          ticket_id: string
        }
        Update: {
          author_id?: string | null
          author_role?: string
          body?: string
          created_at?: string
          id?: string
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_messages_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          category: string
          created_at: string
          id: string
          reference: string
          resolved_at: string | null
          status: string
          subject: string
          taxpayer_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          id?: string
          reference: string
          resolved_at?: string | null
          status?: string
          subject: string
          taxpayer_id: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          reference?: string
          resolved_at?: string | null
          status?: string
          subject?: string
          taxpayer_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_tickets_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_tickets_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers_masked"
            referencedColumns: ["id"]
          },
        ]
      }
      tax_rules: {
        Row: {
          created_at: string
          effective_from: string
          effective_to: string | null
          flat_amount_kobo: number | null
          id: string
          is_template: boolean
          label: string | null
          note: string | null
          rate_bps: number | null
          tax_type_id: string
          threshold_kobo: number | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          effective_from: string
          effective_to?: string | null
          flat_amount_kobo?: number | null
          id?: string
          is_template?: boolean
          label?: string | null
          note?: string | null
          rate_bps?: number | null
          tax_type_id: string
          threshold_kobo?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          effective_from?: string
          effective_to?: string | null
          flat_amount_kobo?: number | null
          id?: string
          is_template?: boolean
          label?: string | null
          note?: string | null
          rate_bps?: number | null
          tax_type_id?: string
          threshold_kobo?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tax_rules_tax_type_id_fkey"
            columns: ["tax_type_id"]
            isOneToOne: false
            referencedRelation: "tax_types"
            referencedColumns: ["id"]
          },
        ]
      }
      tax_types: {
        Row: {
          active: boolean
          description: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          description: string
          id: string
          name: string
        }
        Update: {
          active?: boolean
          description?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      taxpayers: {
        Row: {
          address_enc: string | null
          address_hint: string | null
          business_name: string | null
          bvn_bidx: string | null
          bvn_enc: string | null
          bvn_hint: string | null
          created_at: string
          display_name: string
          dob_enc: string | null
          dob_hint: string | null
          email_bidx: string | null
          email_enc: string | null
          email_hint: string | null
          id: string
          lga: string
          nin_bidx: string | null
          nin_enc: string | null
          nin_hint: string | null
          phone_bidx: string | null
          phone_enc: string | null
          phone_hint: string | null
          rc_bidx: string | null
          rc_enc: string | null
          rc_hint: string | null
          restricted_at: string | null
          restriction_reason: string | null
          status: string
          taxpayer_type: string
          tin: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          address_enc?: string | null
          address_hint?: string | null
          business_name?: string | null
          bvn_bidx?: string | null
          bvn_enc?: string | null
          bvn_hint?: string | null
          created_at?: string
          display_name: string
          dob_enc?: string | null
          dob_hint?: string | null
          email_bidx?: string | null
          email_enc?: string | null
          email_hint?: string | null
          id?: string
          lga: string
          nin_bidx?: string | null
          nin_enc?: string | null
          nin_hint?: string | null
          phone_bidx?: string | null
          phone_enc?: string | null
          phone_hint?: string | null
          rc_bidx?: string | null
          rc_enc?: string | null
          rc_hint?: string | null
          restricted_at?: string | null
          restriction_reason?: string | null
          status?: string
          taxpayer_type: string
          tin: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          address_enc?: string | null
          address_hint?: string | null
          business_name?: string | null
          bvn_bidx?: string | null
          bvn_enc?: string | null
          bvn_hint?: string | null
          created_at?: string
          display_name?: string
          dob_enc?: string | null
          dob_hint?: string | null
          email_bidx?: string | null
          email_enc?: string | null
          email_hint?: string | null
          id?: string
          lga?: string
          nin_bidx?: string | null
          nin_enc?: string | null
          nin_hint?: string | null
          phone_bidx?: string | null
          phone_enc?: string | null
          phone_hint?: string | null
          rc_bidx?: string | null
          rc_enc?: string | null
          rc_hint?: string | null
          restricted_at?: string | null
          restriction_reason?: string | null
          status?: string
          taxpayer_type?: string
          tin?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "taxpayers_lga_fkey"
            columns: ["lga"]
            isOneToOne: false
            referencedRelation: "lgas"
            referencedColumns: ["name"]
          },
        ]
      }
      tccs: {
        Row: {
          certificate_no: string | null
          compliance: Json | null
          decided_at: string | null
          decided_by: string | null
          id: string
          issued_at: string | null
          purpose: string | null
          reference: string
          refusal_reason: string | null
          requested_at: string
          status: string
          taxpayer_id: string
          valid_until: string | null
          years_covered: string
        }
        ComputedFields: never
        Insert: {
          certificate_no?: string | null
          compliance?: Json | null
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          issued_at?: string | null
          purpose?: string | null
          reference?: string
          refusal_reason?: string | null
          requested_at?: string
          status?: string
          taxpayer_id: string
          valid_until?: string | null
          years_covered: string
        }
        Update: {
          certificate_no?: string | null
          compliance?: Json | null
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          issued_at?: string | null
          purpose?: string | null
          reference?: string
          refusal_reason?: string | null
          requested_at?: string
          status?: string
          taxpayer_id?: string
          valid_until?: string | null
          years_covered?: string
        }
        Relationships: [
          {
            foreignKeyName: "tccs_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tccs_taxpayer_id_fkey"
            columns: ["taxpayer_id"]
            isOneToOne: false
            referencedRelation: "taxpayers_masked"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          admin_role_id: string | null
          created_at: string
          permissions: string[] | null
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_role_id?: string | null
          created_at?: string
          permissions?: string[] | null
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          admin_role_id?: string | null
          created_at?: string
          permissions?: string[] | null
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_admin_role_id_fkey"
            columns: ["admin_role_id"]
            isOneToOne: false
            referencedRelation: "admin_roles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      data_catalog: {
        Row: {
          column_name: string | null
          description: string | null
          table_name: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      taxpayers_masked: {
        Row: {
          business_name: string | null
          bvn_hint: string | null
          created_at: string | null
          display_name: string | null
          email_hint: string | null
          id: string | null
          lga: string | null
          nin_hint: string | null
          phone_hint: string | null
          rc_hint: string | null
          status: string | null
          taxpayer_type: string | null
          tin: string | null
        }
        ComputedFields: never
        Insert: {
          business_name?: string | null
          bvn_hint?: string | null
          created_at?: string | null
          display_name?: string | null
          email_hint?: string | null
          id?: string | null
          lga?: string | null
          nin_hint?: string | null
          phone_hint?: string | null
          rc_hint?: string | null
          status?: string | null
          taxpayer_type?: string | null
          tin?: string | null
        }
        Update: {
          business_name?: string | null
          bvn_hint?: string | null
          created_at?: string | null
          display_name?: string | null
          email_hint?: string | null
          id?: string | null
          lga?: string | null
          nin_hint?: string | null
          phone_hint?: string | null
          rc_hint?: string | null
          status?: string | null
          taxpayer_type?: string | null
          tin?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "taxpayers_lga_fkey"
            columns: ["lga"]
            isOneToOne: false
            referencedRelation: "lgas"
            referencedColumns: ["name"]
          },
        ]
      }
    }
    Functions: {
      acknowledge_alert: {
        Args: { p_actor: string; p_alert: string }
        Returns: undefined
      }
      acts_for_taxpayer: {
        Args: { p_taxpayer: string; p_user: string }
        Returns: boolean
      }
      admin_apply: {
        Args: {
          p_actor: string
          p_kind: string
          p_lgas: string[]
          p_reason: string
          p_role: Database["public"]["Enums"]["app_role"]
          p_target: string
        }
        Returns: undefined
      }
      admin_approval_queue: {
        Args: Record<PropertyKey, never>
        Returns: {
          amount_kobo: number
          created_at: string
          declared_kobo: number
          estimate_is_template: boolean
          estimated_kobo: number
          id: string
          period_label: string
          raised_by: string
          reference: string
          remarks: string
          tax_type_id: string
        }[]
      }
      admin_can: { Args: { p_perm: string }; Returns: boolean }
      admin_cancel_invoice: {
        Args: { p_actor: string; p_invoice: string }
        Returns: undefined
      }
      admin_cancel_request: {
        Args: { p_actor: string; p_request: string }
        Returns: undefined
      }
      admin_collection_mdas: {
        Args: Record<PropertyKey, never>
        Returns: {
          mda: string
        }[]
      }
      admin_collection_report: {
        Args: {
          p_from: string
          p_limit?: number
          p_mda?: string
          p_method?: string
          p_offset?: number
          p_search?: string
          p_to: string
        }
        Returns: {
          amount_kobo: number
          head: string
          id: string
          invoice_ref: string
          item: string
          mda: string
          method: string
          paid_at: string
          payer: string
          receipt_no: string
          reference: string
          subhead: string
          tin: string
          total_count: number
          total_kobo: number
        }[]
      }
      admin_collection_summary: {
        Args: {
          p_from: string
          p_mda?: string
          p_method?: string
          p_to: string
        }
        Returns: Json
      }
      admin_create_invoice: {
        Args: {
          p_actor: string
          p_amount_kobo: number
          p_due: string
          p_note: string
          p_subhead: string
          p_taxpayer: string
        }
        Returns: {
          id: string
          reference: string
        }[]
      }
      admin_create_payment: {
        Args: {
          p_actor: string
          p_id: string
          p_kind: string
          p_method: string
          p_reference: string
        }
        Returns: {
          amount_kobo: number
          id: string
          label: string
          taxpayer_id: string
        }[]
      }
      admin_dashboard: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_decide: {
        Args: {
          p_actor: string
          p_approve: boolean
          p_note: string
          p_request: string
        }
        Returns: string
      }
      admin_delete_staff: {
        Args: { p_actor: string; p_target: string }
        Returns: undefined
      }
      admin_invoice_list: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_search?: string
          p_status?: string
        }
        Returns: {
          amount_kobo: number
          created_at: string
          description: string
          due_date: string
          head_name: string
          id: string
          kind: string
          mda_name: string
          note: string
          paid_at: string
          payable: boolean
          payment_id: string
          payment_ref: string
          receipt_no: string
          reference: string
          status: string
          subhead_name: string
          taxpayer_id: string
          taxpayer_name: string
          tin: string
          total_count: number
        }[]
      }
      admin_monthly_report: {
        Args: Record<PropertyKey, never>
        Returns: {
          average_kobo: number
          collected_kobo: number
          invoiced_kobo: number
          invoices_count: number
          month: string
          payers: number
          payments_count: number
        }[]
      }
      admin_objection_queue: {
        Args: Record<PropertyKey, never>
        Returns: {
          assessment_reference: string
          created_at: string
          escalation_note: string
          id: string
          period_label: string
          previous_amount_kobo: number
          reason: string
          reference: string
          status: string
          tax_type_id: string
        }[]
      }
      admin_payment_log: {
        Args: {
          p_from?: string
          p_limit?: number
          p_offset?: number
          p_search?: string
          p_status?: string
          p_to?: string
        }
        Returns: {
          amount_kobo: number
          created_at: string
          gateway_reference: string
          id: string
          invoice_ref: string
          item: string
          mda_name: string
          method: string
          needs_refund: boolean
          paid_at: string
          receipt_no: string
          reference: string
          status: string
          taxpayer_name: string
          tin: string
          total_count: number
        }[]
      }
      admin_platform_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_request: {
        Args: {
          p_actor: string
          p_kind: string
          p_lgas: string[]
          p_reason: string
          p_role: Database["public"]["Enums"]["app_role"]
          p_target: string
        }
        Returns: string
      }
      admin_revenue_breakdown: {
        Args: { p_from: string; p_to: string }
        Returns: {
          collected_kobo: number
          label: string
          payments_count: number
        }[]
      }
      admin_revenue_series: {
        Args: { p_from: string; p_grain: string; p_to: string }
        Returns: {
          collected_kobo: number
          payments_count: number
          period: string
        }[]
      }
      admin_role_delete: {
        Args: { p_actor: string; p_id: string }
        Returns: undefined
      }
      admin_role_save: {
        Args: {
          p_actor: string
          p_description: string
          p_id: string
          p_name: string
          p_permissions: string[]
        }
        Returns: string
      }
      admin_save_security_setting: {
        Args: { p_actor: string; p_key: string; p_value: number }
        Returns: undefined
      }
      admin_save_setting: {
        Args: { p_actor: string; p_key: string; p_value_kobo: number }
        Returns: undefined
      }
      admin_save_tax_rule: {
        Args: {
          p_actor: string
          p_effective_from: string
          p_effective_to: string
          p_flat_kobo: number
          p_id: string
          p_label: string
          p_note: string
          p_rate_bps: number
          p_tax_type: string
          p_threshold_kobo: number
        }
        Returns: string
      }
      admin_set_permissions: {
        Args: {
          p_actor: string
          p_admin_role: string
          p_permissions: string[]
          p_target: string
        }
        Returns: undefined
      }
      admin_set_status: {
        Args: { p_actor: string; p_status: string; p_target: string }
        Returns: undefined
      }
      admin_taxpayer_detail: { Args: { p_id: string }; Returns: Json }
      admin_taxpayer_list: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_search?: string
          p_status?: string
          p_type?: string
        }
        Returns: {
          created_at: string
          display_name: string
          email_hint: string
          id: string
          lga: string
          paid_kobo: number
          phone_hint: string
          status: string
          taxpayer_type: string
          tin: string
          total_count: number
          unpaid_kobo: number
        }[]
      }
      admin_taxpayer_performance: {
        Args: {
          p_from: string
          p_limit?: number
          p_offset?: number
          p_search?: string
          p_to: string
        }
        Returns: {
          invoiced_kobo: number
          invoices_count: number
          last_payment: string
          lga: string
          name: string
          outstanding_kobo: number
          paid_count: number
          paid_kobo: number
          rate_pct: number
          taxpayer_id: string
          taxpayer_type: string
          tin: string
          total_count: number
        }[]
      }
      admin_update_taxpayer: {
        Args: {
          p_actor: string
          p_business_name: string
          p_display_name: string
          p_email_bidx: string
          p_email_enc: string
          p_email_hint: string
          p_id: string
          p_lga: string
          p_phone_bidx: string
          p_phone_enc: string
          p_phone_hint: string
          p_status: string
        }
        Returns: undefined
      }
      analytics_assessments_by_lga: {
        Args: Record<PropertyKey, never>
        Returns: {
          assessments_count: number
          lga: string
          suppressed: boolean
          total_kobo: number
        }[]
      }
      analytics_assessments_by_tax_type: {
        Args: Record<PropertyKey, never>
        Returns: {
          assessments_count: number
          suppressed: boolean
          tax_type_id: string
          total_kobo: number
        }[]
      }
      analytics_min_cell: { Args: Record<PropertyKey, never>; Returns: number }
      approval_threshold: { Args: Record<PropertyKey, never>; Returns: number }
      audit_redact: { Args: { j: Json }; Returns: Json }
      audit_row_hash: {
        Args: {
          r: Omit<
            Database["public"]["Tables"]["audit_log"]["Row"],
            Database["public"]["Tables"]["audit_log"]["ComputedFields"]
          >
        }
        Returns: string
      }
      audit_search: {
        Args: {
          p_action?: string
          p_actor_role?: string
          p_before?: number
          p_from?: string
          p_limit?: number
          p_record?: string
          p_table?: string
          p_to?: string
        }
        Returns: {
          action: string
          actor_id: string
          actor_role: string
          at: string
          changed_columns: string[]
          new_data: Json
          old_data: Json
          record_id: string
          row_hash: string
          seq: number
          table_name: string
        }[]
      }
      audit_strip_pii: { Args: { j: Json }; Returns: Json }
      case_notice: {
        Args: {
          p_body: string
          p_kind: string
          p_taxpayer: string
          p_title: string
        }
        Returns: undefined
      }
      case_role: { Args: { p_user: string }; Returns: string }
      compliance_metrics: { Args: Record<PropertyKey, never>; Returns: Json }
      confirm_payment: {
        Args: {
          p_amount_kobo: number
          p_channel: string
          p_event_key: string
          p_gateway_ref: string
          p_reference: string
          p_via: string
        }
        Returns: string
      }
      consent_granted: {
        Args: { p_purpose: string; p_taxpayer: string }
        Returns: boolean
      }
      create_payment: {
        Args: {
          p_actor: string
          p_assessment: string
          p_method: string
          p_reference: string
        }
        Returns: {
          amount_kobo: number
          assessment_reference: string
          id: string
          taxpayer_id: string
        }[]
      }
      current_app_role: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["app_role"]
      }
      custom_access_token_hook: { Args: { event: Json }; Returns: Json }
      dispatch_notifications: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      dpo_save: {
        Args: { p_actor: string; p_id: string; p_row: Json; p_table: string }
        Returns: string
      }
      dsr_apply_rectification: {
        Args: { p_actor: string; p_cols: Json; p_request: string }
        Returns: undefined
      }
      dsr_decide: {
        Args: {
          p_action: string
          p_actor: string
          p_note: string
          p_request: string
        }
        Returns: string
      }
      dsr_export_delivered: { Args: { p_actor: string }; Returns: number }
      dsr_extend: {
        Args: { p_actor: string; p_reason: string; p_request: string }
        Returns: string
      }
      dsr_submit: {
        Args: { p_actor: string; p_details: string; p_type: string }
        Returns: {
          due_at: string
          id: string
          reference: string
        }[]
      }
      estimate_liability: {
        Args: { p_base_kobo: number; p_on?: string; p_tax_type: string }
        Returns: {
          estimated_kobo: number
          is_template: boolean
          rule_id: string
        }[]
      }
      fail_payment: {
        Args: { p_event_key: string; p_reference: string }
        Returns: undefined
      }
      has_aal2: { Args: Record<PropertyKey, never>; Returns: boolean }
      has_lga_scope: { Args: { target_lga: string }; Returns: boolean }
      has_permission: {
        Args: { p_perm: string; p_user: string }
        Returns: boolean
      }
      insert_catalogue_invoice: {
        Args: {
          p_actor: string
          p_amount_kobo: number
          p_due: string
          p_note: string
          p_source: string
          p_subhead: string
          p_taxpayer: string
        }
        Returns: {
          amount_kobo: number
          id: string
          reference: string
        }[]
      }
      invoice_rows: {
        Args: Record<PropertyKey, never>
        Returns: {
          amount_kobo: number
          created_at: string
          description: string
          due_date: string
          head_name: string
          id: string
          kind: string
          mda_name: string
          note: string
          paid_at: string
          payable: boolean
          payer_name: string
          payment_id: string
          payment_ref: string
          receipt_no: string
          reference: string
          status: string
          subhead_name: string
          taxpayer_id: string
        }[]
      }
      is_active_admin: { Args: { p_user: string }; Returns: boolean }
      is_dpo: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_system_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      mark_notices_read: { Args: { p_ids?: string[] }; Returns: number }
      my_permissions: { Args: Record<PropertyKey, never>; Returns: string[] }
      my_taxpayer_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      next_breach_reference: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      next_dpia_reference: { Args: Record<PropertyKey, never>; Returns: string }
      notification_kinds: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      payment_facts: {
        Args: Record<PropertyKey, never>
        Returns: {
          amount_kobo: number
          head: string
          id: string
          invoice_ref: string
          item: string
          mda: string
          method: string
          paid_at: string
          paid_on: string
          payer: string
          receipt_no: string
          reference: string
          subhead: string
          taxpayer_id: string
          tin: string
        }[]
      }
      permissions_of: { Args: { p_user: string }; Returns: string[] }
      public_pay_existing: {
        Args: {
          p_claim_hash: string
          p_id: string
          p_kind: string
          p_method: string
          p_reference: string
          p_taxpayer: string
        }
        Returns: {
          amount_kobo: number
          id: string
          label: string
          taxpayer_id: string
        }[]
      }
      public_pay_housekeeping: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      public_pay_new: {
        Args: {
          p_amount_kobo: number
          p_claim_hash: string
          p_email_enc: string
          p_email_hint: string
          p_method: string
          p_payer_kind: string
          p_payer_name: string
          p_phone_enc: string
          p_phone_hint: string
          p_reference: string
          p_subhead: string
          p_taxpayer: string
        }
        Returns: {
          amount_kobo: number
          id: string
          label: string
        }[]
      }
      queue_reminder: {
        Args: { p_body: string; p_taxpayer: string; p_title: string }
        Returns: boolean
      }
      raise_objection: {
        Args: { p_actor: string; p_assessment: string; p_reason: string }
        Returns: {
          id: string
          reference: string
        }[]
      }
      rate_limit_hit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number }
        Returns: boolean
      }
      register_taxpayer: {
        Args: {
          p_consents: Json
          p_notice_version: string
          p_otp_expires: string
          p_otp_hash: string
          p_taxpayer: Json
          p_user_id: string
        }
        Returns: string
      }
      retention_decide: {
        Args: { p_actor: string; p_approve: boolean; p_ids: string[] }
        Returns: number
      }
      retention_execute: { Args: { p_actor: string }; Returns: number }
      retention_flag: { Args: Record<PropertyKey, never>; Returns: number }
      retention_months: { Args: { p_category: string }; Returns: number }
      reveal_alert_threshold: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      revenue_delete: {
        Args: { p_actor: string; p_id: string; p_table: string }
        Returns: undefined
      }
      revenue_save: {
        Args: { p_actor: string; p_id: string; p_row: Json; p_table: string }
        Returns: string
      }
      save_return: {
        Args: {
          p_actor: string
          p_declared_kobo: number
          p_details: Json
          p_period: string
          p_return_id: string
          p_submit: boolean
          p_tax_type: string
          p_taxpayer_id: string
        }
        Returns: Json
      }
      set_consent: {
        Args: { p_actor: string; p_granted: boolean; p_purpose: string }
        Returns: undefined
      }
      set_notification_preferences: {
        Args: { p_email_enabled: boolean; p_muted: string[] }
        Returns: undefined
      }
      staff_assign_return: {
        Args: { p_actor: string; p_assignee: string; p_return: string }
        Returns: undefined
      }
      staff_can_see_taxpayer: { Args: { tid: string }; Returns: boolean }
      staff_claim_return: {
        Args: { p_actor: string; p_return: string }
        Returns: undefined
      }
      staff_decide_assessment: {
        Args: {
          p_actor: string
          p_approve: boolean
          p_assessment: string
          p_note: string
        }
        Returns: string
      }
      staff_in_scope: {
        Args: { p_taxpayer: string; p_user: string }
        Returns: boolean
      }
      staff_issue_assessment: {
        Args: {
          p_actor: string
          p_amount_kobo: number
          p_due: string
          p_remarks: string
          p_return: string
        }
        Returns: {
          id: string
          reference: string
          status: string
        }[]
      }
      staff_mfa_summary: {
        Args: Record<PropertyKey, never>
        Returns: {
          role: string
          total: number
          with_mfa: number
        }[]
      }
      staff_query_return: {
        Args: { p_actor: string; p_note: string; p_return: string }
        Returns: undefined
      }
      staff_resolve_objection: {
        Args: {
          p_actor: string
          p_new_amount_kobo: number
          p_note: string
          p_objection: string
          p_outcome: string
        }
        Returns: string
      }
      support_create: {
        Args: {
          p_actor: string
          p_category: string
          p_message: string
          p_subject: string
        }
        Returns: {
          id: string
          reference: string
        }[]
      }
      support_reply: {
        Args: { p_actor: string; p_message: string; p_ticket: string }
        Returns: string
      }
      support_set_status: {
        Args: { p_actor: string; p_status: string; p_ticket: string }
        Returns: undefined
      }
      support_staff_can: {
        Args: { p_category: string; p_taxpayer: string; p_user: string }
        Returns: boolean
      }
      taxpayer_create_invoice: {
        Args: {
          p_actor: string
          p_amount_kobo: number
          p_due: string
          p_note: string
          p_subhead: string
          p_taxpayer: string
        }
        Returns: {
          amount_kobo: number
          id: string
          reference: string
        }[]
      }
      taxpayer_pay_invoice: {
        Args: {
          p_actor: string
          p_invoice: string
          p_method: string
          p_reference: string
        }
        Returns: {
          amount_kobo: number
          id: string
          label: string
        }[]
      }
      tcc_compliance: {
        Args: { p_taxpayer: string }
        Returns: {
          assessments_count: number
          ok: boolean
          open_returns_count: number
          tax_year: number
          unsettled_count: number
        }[]
      }
      tcc_decide: {
        Args: {
          p_actor: string
          p_approve: boolean
          p_reason: string
          p_tcc: string
        }
        Returns: string
      }
      tcc_request: {
        Args: { p_actor: string; p_purpose: string }
        Returns: {
          id: string
          reference: string
        }[]
      }
      verify_audit_chain: {
        Args: Record<PropertyKey, never>
        Returns: {
          checked: number
          first_bad_seq: number
          ok: boolean
        }[]
      }
    }
    Enums: {
      app_role:
        | "taxpayer"
        | "business_agent"
        | "tax_officer"
        | "supervisor"
        | "dpo"
        | "system_admin"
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
        "taxpayer",
        "business_agent",
        "tax_officer",
        "supervisor",
        "dpo",
        "system_admin",
      ],
    },
  },
} as const
