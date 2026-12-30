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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      admin_notification_events: {
        Row: {
          created_at: string
          deduplication_key: string | null
          destinatarios: string[]
          id: string
          intentos: number
          last_error: string | null
          payload: NonNullable<Json>
          prioridad: string
          reservation_id: string | null
          sent_at: string | null
          status: string
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deduplication_key?: string | null
          destinatarios?: string[]
          id?: string
          intentos?: number
          last_error?: string | null
          payload?: NonNullable<Json>
          prioridad?: string
          reservation_id?: string | null
          sent_at?: string | null
          status?: string
          tipo: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          deduplication_key?: string | null
          destinatarios?: string[]
          id?: string
          intentos?: number
          last_error?: string | null
          payload?: NonNullable<Json>
          prioridad?: string
          reservation_id?: string | null
          sent_at?: string | null
          status?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_notification_events_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_notification_events_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      admin_profiles: {
        Row: {
          created_at: string
          email: string
          first_name: string
          id: string
          invite_send_count: number
          last_invite_sent_at: string | null
          last_login_at: string | null
          last_name: string
          notification_prefs: NonNullable<Json>
          password_set: boolean
          role: Database["public"]["Enums"]["admin_role"]
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          first_name: string
          id?: string
          invite_send_count?: number
          last_invite_sent_at?: string | null
          last_login_at?: string | null
          last_name: string
          notification_prefs?: NonNullable<Json>
          password_set?: boolean
          role?: Database["public"]["Enums"]["admin_role"]
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          first_name?: string
          id?: string
          invite_send_count?: number
          last_invite_sent_at?: string | null
          last_login_at?: string | null
          last_name?: string
          notification_prefs?: NonNullable<Json>
          password_set?: boolean
          role?: Database["public"]["Enums"]["admin_role"]
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      admin_section_seen: {
        Row: {
          section_key: string
          seen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          section_key: string
          seen_at?: string
          user_id: string
        }
        Update: {
          section_key?: string
          seen_at?: string
          user_id?: string
        }
        Relationships: []
      }
      afip_wsaa_tickets: {
        Row: {
          emisor_id: string
          expires_at: string
          obtained_at: string
          service: string
          sign: string
          token: string
        }
        ComputedFields: never
        Insert: {
          emisor_id: string
          expires_at: string
          obtained_at?: string
          service: string
          sign: string
          token: string
        }
        Update: {
          emisor_id?: string
          expires_at?: string
          obtained_at?: string
          service?: string
          sign?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "afip_wsaa_tickets_emisor_id_fkey"
            columns: ["emisor_id"]
            isOneToOne: false
            referencedRelation: "emisor_facturado_anual"
            referencedColumns: ["emisor_id"]
          },
          {
            foreignKeyName: "afip_wsaa_tickets_emisor_id_fkey"
            columns: ["emisor_id"]
            isOneToOne: false
            referencedRelation: "emisores_fiscales"
            referencedColumns: ["id"]
          },
        ]
      }
      agenda_grupal: {
        Row: {
          activo: boolean
          coach_id: string | null
          created_at: string
          dia_semana: number
          fecha: string | null
          fechas_excluidas: string[]
          grupo: string
          honorario_id: string | null
          hora_fin: string
          hora_inicio: string
          id: string
          notas: string | null
          sede_id: string | null
          serie_origen_id: string | null
          tipo_clase: string
          updated_at: string
          vigente_desde: string | null
          vigente_hasta: string | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          coach_id?: string | null
          created_at?: string
          dia_semana: number
          fecha?: string | null
          fechas_excluidas?: string[]
          grupo?: string
          honorario_id?: string | null
          hora_fin: string
          hora_inicio: string
          id?: string
          notas?: string | null
          sede_id?: string | null
          serie_origen_id?: string | null
          tipo_clase?: string
          updated_at?: string
          vigente_desde?: string | null
          vigente_hasta?: string | null
        }
        Update: {
          activo?: boolean
          coach_id?: string | null
          created_at?: string
          dia_semana?: number
          fecha?: string | null
          fechas_excluidas?: string[]
          grupo?: string
          honorario_id?: string | null
          hora_fin?: string
          hora_inicio?: string
          id?: string
          notas?: string | null
          sede_id?: string | null
          serie_origen_id?: string | null
          tipo_clase?: string
          updated_at?: string
          vigente_desde?: string | null
          vigente_hasta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agenda_grupal_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agenda_grupal_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agenda_grupal_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
          {
            foreignKeyName: "agenda_grupal_honorario_id_fkey"
            columns: ["honorario_id"]
            isOneToOne: false
            referencedRelation: "honorarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agenda_grupal_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agenda_grupal_serie_origen_fk"
            columns: ["serie_origen_id"]
            isOneToOne: false
            referencedRelation: "agenda_grupal"
            referencedColumns: ["id"]
          },
        ]
      }
      agenda_solicitudes: {
        Row: {
          alcance: string | null
          coach_id: string
          created_at: string
          entidad_id: string | null
          entidad_tipo: string | null
          estado: string
          fecha_efectiva: string | null
          id: string
          motivo: string | null
          respuesta_admin: string | null
          resuelto_at: string | null
          resuelto_por: string | null
          solicitado_por: string | null
          tipo: string
          updated_at: string
          valores_anteriores: NonNullable<Json>
          valores_nuevos: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          alcance?: string | null
          coach_id: string
          created_at?: string
          entidad_id?: string | null
          entidad_tipo?: string | null
          estado?: string
          fecha_efectiva?: string | null
          id?: string
          motivo?: string | null
          respuesta_admin?: string | null
          resuelto_at?: string | null
          resuelto_por?: string | null
          solicitado_por?: string | null
          tipo: string
          updated_at?: string
          valores_anteriores?: NonNullable<Json>
          valores_nuevos?: NonNullable<Json>
        }
        Update: {
          alcance?: string | null
          coach_id?: string
          created_at?: string
          entidad_id?: string | null
          entidad_tipo?: string | null
          estado?: string
          fecha_efectiva?: string | null
          id?: string
          motivo?: string | null
          respuesta_admin?: string | null
          resuelto_at?: string | null
          resuelto_por?: string | null
          solicitado_por?: string | null
          tipo?: string
          updated_at?: string
          valores_anteriores?: NonNullable<Json>
          valores_nuevos?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "agenda_solicitudes_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agenda_solicitudes_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agenda_solicitudes_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
        ]
      }
      alumno_auth_aliases: {
        Row: {
          active: boolean
          alumno_id: string
          created_at: string
          email: string | null
          id: string
          is_primary: boolean
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          alumno_id: string
          created_at?: string
          email?: string | null
          id?: string
          is_primary?: boolean
          user_id?: string | null
        }
        Update: {
          active?: boolean
          alumno_id?: string
          created_at?: string
          email?: string | null
          id?: string
          is_primary?: boolean
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "alumno_auth_aliases_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alumno_auth_aliases_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "alumno_auth_aliases_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      alumno_email_links: {
        Row: {
          alumno_id: string
          confirmed_at: string | null
          created_at: string
          estado: string
          expires_at: string
          id: string
          motivo: string
          nuevo_email: string
          token: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          confirmed_at?: string | null
          created_at?: string
          estado?: string
          expires_at?: string
          id?: string
          motivo: string
          nuevo_email: string
          token: string
          updated_at?: string
        }
        Update: {
          alumno_id?: string
          confirmed_at?: string | null
          created_at?: string
          estado?: string
          expires_at?: string
          id?: string
          motivo?: string
          nuevo_email?: string
          token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "alumno_email_links_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alumno_email_links_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "alumno_email_links_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      alumno_equipamiento: {
        Row: {
          alumno_id: string
          estado: string
          item_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          estado?: string
          item_id: string
          updated_at?: string
        }
        Update: {
          alumno_id?: string
          estado?: string
          item_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "alumno_equipamiento_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alumno_equipamiento_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "alumno_equipamiento_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "alumno_equipamiento_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "equipamiento_items"
            referencedColumns: ["id"]
          },
        ]
      }
      alumno_evaluaciones_coach: {
        Row: {
          actitud: number | null
          actitud_nota: string | null
          alumno_id: string
          cadencia: number | null
          cadencia_nota: string | null
          coach_id_ultimo: string | null
          constancia: number | null
          constancia_nota: string | null
          created_at: string
          fisico: number | null
          fisico_nota: string | null
          id: string
          manejo: number | null
          manejo_nota: string | null
          postura: number | null
          postura_nota: string | null
          potencia: number | null
          potencia_nota: string | null
          progreso: number | null
          progreso_nota: string | null
          promedio_rendimiento: number | null
          promedio_tecnico: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actitud?: number | null
          actitud_nota?: string | null
          alumno_id: string
          cadencia?: number | null
          cadencia_nota?: string | null
          coach_id_ultimo?: string | null
          constancia?: number | null
          constancia_nota?: string | null
          created_at?: string
          fisico?: number | null
          fisico_nota?: string | null
          id?: string
          manejo?: number | null
          manejo_nota?: string | null
          postura?: number | null
          postura_nota?: string | null
          potencia?: number | null
          potencia_nota?: string | null
          progreso?: number | null
          progreso_nota?: string | null
          promedio_rendimiento?: never
          promedio_tecnico?: never
          updated_at?: string
        }
        Update: {
          actitud?: number | null
          actitud_nota?: string | null
          alumno_id?: string
          cadencia?: number | null
          cadencia_nota?: string | null
          coach_id_ultimo?: string | null
          constancia?: number | null
          constancia_nota?: string | null
          created_at?: string
          fisico?: number | null
          fisico_nota?: string | null
          id?: string
          manejo?: number | null
          manejo_nota?: string | null
          postura?: number | null
          postura_nota?: string | null
          potencia?: number | null
          potencia_nota?: string | null
          progreso?: number | null
          progreso_nota?: string | null
          promedio_rendimiento?: never
          promedio_tecnico?: never
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "alumno_evaluaciones_coach_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: true
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alumno_evaluaciones_coach_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: true
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "alumno_evaluaciones_coach_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: true
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "alumno_evaluaciones_coach_coach_id_ultimo_fkey"
            columns: ["coach_id_ultimo"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alumno_evaluaciones_coach_coach_id_ultimo_fkey"
            columns: ["coach_id_ultimo"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alumno_evaluaciones_coach_coach_id_ultimo_fkey"
            columns: ["coach_id_ultimo"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
        ]
      }
      alumno_evaluaciones_coach_notas: {
        Row: {
          alumno_id: string
          autor_nombre: string | null
          coach_id: string | null
          created_at: string
          feedback_id: string | null
          id: string
          nota: string
          snapshot_scores: Json | null
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          autor_nombre?: string | null
          coach_id?: string | null
          created_at?: string
          feedback_id?: string | null
          id?: string
          nota: string
          snapshot_scores?: Json | null
        }
        Update: {
          alumno_id?: string
          autor_nombre?: string | null
          coach_id?: string | null
          created_at?: string
          feedback_id?: string | null
          id?: string
          nota?: string
          snapshot_scores?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "alumno_evaluaciones_coach_notas_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alumno_evaluaciones_coach_notas_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "alumno_evaluaciones_coach_notas_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "alumno_evaluaciones_coach_notas_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alumno_evaluaciones_coach_notas_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alumno_evaluaciones_coach_notas_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
          {
            foreignKeyName: "alumno_evaluaciones_coach_notas_feedback_id_fkey"
            columns: ["feedback_id"]
            isOneToOne: false
            referencedRelation: "feedback_coach"
            referencedColumns: ["id"]
          },
        ]
      }
      alumno_familiares: {
        Row: {
          alumno_id: string
          created_at: string
          created_by: string | null
          familiar_alumno_id: string | null
          familiar_externo_nombre: string | null
          familiar_externo_telefono: string | null
          id: string
          notas: string | null
          relacion: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          created_at?: string
          created_by?: string | null
          familiar_alumno_id?: string | null
          familiar_externo_nombre?: string | null
          familiar_externo_telefono?: string | null
          id?: string
          notas?: string | null
          relacion?: string
        }
        Update: {
          alumno_id?: string
          created_at?: string
          created_by?: string | null
          familiar_alumno_id?: string | null
          familiar_externo_nombre?: string | null
          familiar_externo_telefono?: string | null
          id?: string
          notas?: string | null
          relacion?: string
        }
        Relationships: [
          {
            foreignKeyName: "alumno_familiares_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alumno_familiares_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "alumno_familiares_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "alumno_familiares_familiar_alumno_id_fkey"
            columns: ["familiar_alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alumno_familiares_familiar_alumno_id_fkey"
            columns: ["familiar_alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "alumno_familiares_familiar_alumno_id_fkey"
            columns: ["familiar_alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      alumno_notas: {
        Row: {
          alumno_id: string
          contenido: string
          created_at: string
          created_by: string | null
          created_by_email: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          contenido: string
          created_at?: string
          created_by?: string | null
          created_by_email?: string | null
          id?: string
          updated_at?: string
        }
        Update: {
          alumno_id?: string
          contenido?: string
          created_at?: string
          created_by?: string | null
          created_by_email?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "alumno_notas_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alumno_notas_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "alumno_notas_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      alumno_portal_access_audit: {
        Row: {
          action: string
          actor: string | null
          alumno_id: string
          authority: string
          id: string
          note: string
          occurred_at: string
          review_snapshot: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          alumno_id: string
          authority: string
          id?: string
          note: string
          occurred_at?: string
          review_snapshot?: Json | null
        }
        Update: {
          action?: string
          actor?: string | null
          alumno_id?: string
          authority?: string
          id?: string
          note?: string
          occurred_at?: string
          review_snapshot?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "alumno_portal_access_audit_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumno_portal_access_reviews"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      alumno_portal_access_reviews: {
        Row: {
          alumno_id: string
          authority: string
          blocked: boolean
          created_at: string
          reason: string
          release_note: string | null
          released_at: string | null
          released_by: string | null
          revision: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          authority: string
          blocked?: boolean
          created_at?: string
          reason: string
          release_note?: string | null
          released_at?: string | null
          released_by?: string | null
          revision?: string
        }
        Update: {
          alumno_id?: string
          authority?: string
          blocked?: boolean
          created_at?: string
          reason?: string
          release_note?: string | null
          released_at?: string | null
          released_by?: string | null
          revision?: string
        }
        Relationships: [
          {
            foreignKeyName: "alumno_portal_access_reviews_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: true
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alumno_portal_access_reviews_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: true
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "alumno_portal_access_reviews_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: true
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      alumno_sedes: {
        Row: {
          alumno_id: string
          created_at: string
          es_principal: boolean
          sede_id: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          created_at?: string
          es_principal?: boolean
          sede_id: string
        }
        Update: {
          alumno_id?: string
          created_at?: string
          es_principal?: boolean
          sede_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "alumno_sedes_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alumno_sedes_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "alumno_sedes_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "alumno_sedes_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
        ]
      }
      alumnos: {
        Row: {
          afip_padron_snapshot: Json | null
          afip_verificado_at: string | null
          apellido: string | null
          baja_confirmada_por_user_id: string | null
          baja_solicitud_id: string | null
          ciudad: string | null
          como_se_entero: string | null
          condicion_fiscal: string
          condicion_medica: string | null
          contacto_emergencia_nombre: string | null
          contacto_emergencia_nombre_2: string | null
          contacto_emergencia_relacion: string | null
          contacto_emergencia_relacion_2: string | null
          contacto_emergencia_telefono: string | null
          contacto_emergencia_telefono_2: string | null
          created_at: string
          direccion: string | null
          documento: string | null
          domicilio_fiscal: string | null
          email: string
          emails_adicionales: string[]
          es_staff: boolean
          estado: string
          fecha_baja: string | null
          fecha_ingreso_escuela: string | null
          fecha_nacimiento: string | null
          fusionada_at: string | null
          fusionada_en: string | null
          grupo: Database["public"]["Enums"]["grupo_ciclismo"]
          grupo_preferido: string | null
          id: string
          invite_send_count: number
          invited_at: string | null
          last_invite_sent_at: string | null
          medical_certificate_expiration_date: string | null
          medical_certificate_requested_at: string | null
          medical_certificate_signature_date: string | null
          medical_certificate_status: string
          medical_certificate_uploaded_at: string | null
          medical_certificate_url: string | null
          motivo_baja: string | null
          nombre: string
          nombre_fiscal: string | null
          nombres_bancarios: string[]
          notas: string | null
          obra_social_nombre: string | null
          obra_social_numero_socio: string | null
          obra_social_plan: string | null
          origen_cohort: string | null
          origen_cohort_fecha: string | null
          password_set: boolean
          pause_fecha_estimada_retorno: string | null
          pause_motivo: string | null
          pause_proximo_followup: string | null
          pause_ultimo_contacto_at: string | null
          profile_complete: boolean
          provincia: string | null
          reactivada_at: string | null
          reactivada_por_user_id: string | null
          recibe_entrenamientos_email: boolean
          registration_status: string
          saldo_a_favor: number
          sede_id: string | null
          telefono: string | null
          tipo_documento: string
          ultimo_saludo_cumple_year: number | null
          updated_at: string
          user_id: string | null
          whatsapp_grupo_confirmado: string | null
          whatsapp_grupo_sync_at: string | null
          whatsapp_grupo_sync_by: string | null
        }
        ComputedFields: never
        Insert: {
          afip_padron_snapshot?: Json | null
          afip_verificado_at?: string | null
          apellido?: string | null
          baja_confirmada_por_user_id?: string | null
          baja_solicitud_id?: string | null
          ciudad?: string | null
          como_se_entero?: string | null
          condicion_fiscal?: string
          condicion_medica?: string | null
          contacto_emergencia_nombre?: string | null
          contacto_emergencia_nombre_2?: string | null
          contacto_emergencia_relacion?: string | null
          contacto_emergencia_relacion_2?: string | null
          contacto_emergencia_telefono?: string | null
          contacto_emergencia_telefono_2?: string | null
          created_at?: string
          direccion?: string | null
          documento?: string | null
          domicilio_fiscal?: string | null
          email: string
          emails_adicionales?: string[]
          es_staff?: boolean
          estado?: string
          fecha_baja?: string | null
          fecha_ingreso_escuela?: string | null
          fecha_nacimiento?: string | null
          fusionada_at?: string | null
          fusionada_en?: string | null
          grupo?: Database["public"]["Enums"]["grupo_ciclismo"]
          grupo_preferido?: string | null
          id?: string
          invite_send_count?: number
          invited_at?: string | null
          last_invite_sent_at?: string | null
          medical_certificate_expiration_date?: string | null
          medical_certificate_requested_at?: string | null
          medical_certificate_signature_date?: string | null
          medical_certificate_status?: string
          medical_certificate_uploaded_at?: string | null
          medical_certificate_url?: string | null
          motivo_baja?: string | null
          nombre: string
          nombre_fiscal?: string | null
          nombres_bancarios?: string[]
          notas?: string | null
          obra_social_nombre?: string | null
          obra_social_numero_socio?: string | null
          obra_social_plan?: string | null
          origen_cohort?: string | null
          origen_cohort_fecha?: string | null
          password_set?: boolean
          pause_fecha_estimada_retorno?: string | null
          pause_motivo?: string | null
          pause_proximo_followup?: string | null
          pause_ultimo_contacto_at?: string | null
          profile_complete?: boolean
          provincia?: string | null
          reactivada_at?: string | null
          reactivada_por_user_id?: string | null
          recibe_entrenamientos_email?: boolean
          registration_status?: string
          saldo_a_favor?: number
          sede_id?: string | null
          telefono?: string | null
          tipo_documento?: string
          ultimo_saludo_cumple_year?: number | null
          updated_at?: string
          user_id?: string | null
          whatsapp_grupo_confirmado?: string | null
          whatsapp_grupo_sync_at?: string | null
          whatsapp_grupo_sync_by?: string | null
        }
        Update: {
          afip_padron_snapshot?: Json | null
          afip_verificado_at?: string | null
          apellido?: string | null
          baja_confirmada_por_user_id?: string | null
          baja_solicitud_id?: string | null
          ciudad?: string | null
          como_se_entero?: string | null
          condicion_fiscal?: string
          condicion_medica?: string | null
          contacto_emergencia_nombre?: string | null
          contacto_emergencia_nombre_2?: string | null
          contacto_emergencia_relacion?: string | null
          contacto_emergencia_relacion_2?: string | null
          contacto_emergencia_telefono?: string | null
          contacto_emergencia_telefono_2?: string | null
          created_at?: string
          direccion?: string | null
          documento?: string | null
          domicilio_fiscal?: string | null
          email?: string
          emails_adicionales?: string[]
          es_staff?: boolean
          estado?: string
          fecha_baja?: string | null
          fecha_ingreso_escuela?: string | null
          fecha_nacimiento?: string | null
          fusionada_at?: string | null
          fusionada_en?: string | null
          grupo?: Database["public"]["Enums"]["grupo_ciclismo"]
          grupo_preferido?: string | null
          id?: string
          invite_send_count?: number
          invited_at?: string | null
          last_invite_sent_at?: string | null
          medical_certificate_expiration_date?: string | null
          medical_certificate_requested_at?: string | null
          medical_certificate_signature_date?: string | null
          medical_certificate_status?: string
          medical_certificate_uploaded_at?: string | null
          medical_certificate_url?: string | null
          motivo_baja?: string | null
          nombre?: string
          nombre_fiscal?: string | null
          nombres_bancarios?: string[]
          notas?: string | null
          obra_social_nombre?: string | null
          obra_social_numero_socio?: string | null
          obra_social_plan?: string | null
          origen_cohort?: string | null
          origen_cohort_fecha?: string | null
          password_set?: boolean
          pause_fecha_estimada_retorno?: string | null
          pause_motivo?: string | null
          pause_proximo_followup?: string | null
          pause_ultimo_contacto_at?: string | null
          profile_complete?: boolean
          provincia?: string | null
          reactivada_at?: string | null
          reactivada_por_user_id?: string | null
          recibe_entrenamientos_email?: boolean
          registration_status?: string
          saldo_a_favor?: number
          sede_id?: string | null
          telefono?: string | null
          tipo_documento?: string
          ultimo_saludo_cumple_year?: number | null
          updated_at?: string
          user_id?: string | null
          whatsapp_grupo_confirmado?: string | null
          whatsapp_grupo_sync_at?: string | null
          whatsapp_grupo_sync_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "alumnos_baja_solicitud_id_fkey"
            columns: ["baja_solicitud_id"]
            isOneToOne: false
            referencedRelation: "bajas_solicitudes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alumnos_fusionada_en_fkey"
            columns: ["fusionada_en"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alumnos_fusionada_en_fkey"
            columns: ["fusionada_en"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "alumnos_fusionada_en_fkey"
            columns: ["fusionada_en"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "alumnos_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
        ]
      }
      app_config: {
        Row: {
          created_at: string
          description: string | null
          id: string
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          key: string
          updated_at?: string
          value: NonNullable<Json>
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      asesoria_asignaciones: {
        Row: {
          activa: boolean
          alumno_id: string
          coach_id: string
          created_at: string
          fecha_fin: string | null
          fecha_inicio: string
          id: string
          notas: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          alumno_id: string
          coach_id: string
          created_at?: string
          fecha_fin?: string | null
          fecha_inicio?: string
          id?: string
          notas?: string | null
          updated_at?: string
        }
        Update: {
          activa?: boolean
          alumno_id?: string
          coach_id?: string
          created_at?: string
          fecha_fin?: string | null
          fecha_inicio?: string
          id?: string
          notas?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "asesoria_asignaciones_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asesoria_asignaciones_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "asesoria_asignaciones_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "asesoria_asignaciones_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asesoria_asignaciones_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asesoria_asignaciones_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
        ]
      }
      asistencias: {
        Row: {
          alumno_id: string
          created_at: string
          entrenamiento_id: string
          estado: string
          id: string
          registrado_por: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          created_at?: string
          entrenamiento_id: string
          estado?: string
          id?: string
          registrado_por?: string | null
          updated_at?: string
        }
        Update: {
          alumno_id?: string
          created_at?: string
          entrenamiento_id?: string
          estado?: string
          id?: string
          registrado_por?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "asistencias_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asistencias_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "asistencias_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "asistencias_entrenamiento_id_fkey"
            columns: ["entrenamiento_id"]
            isOneToOne: false
            referencedRelation: "entrenamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          created_at: string
          details: Json | null
          entity_id: string | null
          entity_type: string
          id: string
          user_email: string | null
          user_id: string | null
          user_role: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type: string
          id?: string
          user_email?: string | null
          user_id?: string | null
          user_role: string
        }
        Update: {
          action?: string
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type?: string
          id?: string
          user_email?: string | null
          user_id?: string | null
          user_role?: string
        }
        Relationships: []
      }
      ausencias_coaches: {
        Row: {
          coach_id: string
          creado_por: string | null
          created_at: string
          fecha_fin: string
          fecha_inicio: string
          hora_fin: string | null
          hora_inicio: string | null
          id: string
          motivo: string | null
          todo_el_dia: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          coach_id: string
          creado_por?: string | null
          created_at?: string
          fecha_fin: string
          fecha_inicio: string
          hora_fin?: string | null
          hora_inicio?: string | null
          id?: string
          motivo?: string | null
          todo_el_dia?: boolean
          updated_at?: string
        }
        Update: {
          coach_id?: string
          creado_por?: string | null
          created_at?: string
          fecha_fin?: string
          fecha_inicio?: string
          hora_fin?: string | null
          hora_inicio?: string | null
          id?: string
          motivo?: string | null
          todo_el_dia?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ausencias_coaches_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ausencias_coaches_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ausencias_coaches_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
        ]
      }
      bajas_solicitudes: {
        Row: {
          alumno_id: string
          cobertura_hasta: string | null
          comentario: string | null
          confirmada_at: string | null
          confirmada_notas: string | null
          confirmada_por_user_id: string | null
          created_at: string
          efectiva_desde: string | null
          email_notificado: boolean
          estado: string
          evitada_at: string | null
          evitada_motivo: string | null
          evitada_por_user_id: string | null
          finalizada_at: string | null
          id: string
          motivo: string
          motivo_otro_detalle: string | null
          origen: string
          snapshot: NonNullable<Json>
          solicitada_por_user_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          cobertura_hasta?: string | null
          comentario?: string | null
          confirmada_at?: string | null
          confirmada_notas?: string | null
          confirmada_por_user_id?: string | null
          created_at?: string
          efectiva_desde?: string | null
          email_notificado?: boolean
          estado?: string
          evitada_at?: string | null
          evitada_motivo?: string | null
          evitada_por_user_id?: string | null
          finalizada_at?: string | null
          id?: string
          motivo: string
          motivo_otro_detalle?: string | null
          origen: string
          snapshot?: NonNullable<Json>
          solicitada_por_user_id?: string | null
          updated_at?: string
        }
        Update: {
          alumno_id?: string
          cobertura_hasta?: string | null
          comentario?: string | null
          confirmada_at?: string | null
          confirmada_notas?: string | null
          confirmada_por_user_id?: string | null
          created_at?: string
          efectiva_desde?: string | null
          email_notificado?: boolean
          estado?: string
          evitada_at?: string | null
          evitada_motivo?: string | null
          evitada_por_user_id?: string | null
          finalizada_at?: string | null
          id?: string
          motivo?: string
          motivo_otro_detalle?: string | null
          origen?: string
          snapshot?: NonNullable<Json>
          solicitada_por_user_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bajas_solicitudes_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bajas_solicitudes_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "bajas_solicitudes_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      broadcast_dispatch_claims: {
        Row: {
          broadcast_id: string
          claimed_at: string
          email: string
        }
        ComputedFields: never
        Insert: {
          broadcast_id: string
          claimed_at?: string
          email: string
        }
        Update: {
          broadcast_id?: string
          claimed_at?: string
          email?: string
        }
        Relationships: [
          {
            foreignKeyName: "broadcast_dispatch_claims_broadcast_id_fkey"
            columns: ["broadcast_id"]
            isOneToOne: false
            referencedRelation: "broadcasts"
            referencedColumns: ["id"]
          },
        ]
      }
      broadcast_recipients: {
        Row: {
          alumno_id: string | null
          brevo_message_id: string | null
          broadcast_id: string
          created_at: string
          email: string
          error_message: string | null
          id: string
          name: string | null
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          brevo_message_id?: string | null
          broadcast_id: string
          created_at?: string
          email: string
          error_message?: string | null
          id?: string
          name?: string | null
          sent_at?: string | null
          status?: string
        }
        Update: {
          alumno_id?: string | null
          brevo_message_id?: string | null
          broadcast_id?: string
          created_at?: string
          email?: string
          error_message?: string | null
          id?: string
          name?: string | null
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "broadcast_recipients_broadcast_id_fkey"
            columns: ["broadcast_id"]
            isOneToOne: false
            referencedRelation: "broadcasts"
            referencedColumns: ["id"]
          },
        ]
      }
      broadcast_send_guards: {
        Row: {
          actor_id: string
          audience_hash: string
          broadcast_id: string | null
          claimed_at: string | null
          created_at: string
          eligible_count: number
          id: string
          payload_hash: string
          test_accepted_at: string | null
          test_message_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          audience_hash: string
          broadcast_id?: string | null
          claimed_at?: string | null
          created_at?: string
          eligible_count: number
          id?: string
          payload_hash: string
          test_accepted_at?: string | null
          test_message_id?: string | null
        }
        Update: {
          actor_id?: string
          audience_hash?: string
          broadcast_id?: string | null
          claimed_at?: string | null
          created_at?: string
          eligible_count?: number
          id?: string
          payload_hash?: string
          test_accepted_at?: string | null
          test_message_id?: string | null
        }
        Relationships: []
      }
      broadcast_sender_config: {
        Row: {
          id: string
          reply_to: string | null
          sender_email: string
          sender_name: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          reply_to?: string | null
          sender_email: string
          sender_name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          reply_to?: string | null
          sender_email?: string
          sender_name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      broadcast_templates: {
        Row: {
          content_html: string
          created_at: string
          created_by: string | null
          cta_label: string | null
          cta_url: string | null
          description: string | null
          id: string
          name: string
          preheader: string | null
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content_html: string
          created_at?: string
          created_by?: string | null
          cta_label?: string | null
          cta_url?: string | null
          description?: string | null
          id?: string
          name: string
          preheader?: string | null
          subject: string
          updated_at?: string
        }
        Update: {
          content_html?: string
          created_at?: string
          created_by?: string | null
          cta_label?: string | null
          cta_url?: string | null
          description?: string | null
          id?: string
          name?: string
          preheader?: string | null
          subject?: string
          updated_at?: string
        }
        Relationships: []
      }
      broadcasts: {
        Row: {
          brevo_message_ids: Json | null
          content_html: string
          created_at: string
          created_by: string | null
          error_message: string | null
          failed_count: number
          id: string
          preheader: string | null
          promo_product_ids: string[]
          reply_to: string | null
          segment_filters: NonNullable<Json>
          sender_email: string
          sender_name: string
          sent_at: string | null
          sent_count: number
          status: string
          subject: string
          total_recipients: number
        }
        ComputedFields: never
        Insert: {
          brevo_message_ids?: Json | null
          content_html: string
          created_at?: string
          created_by?: string | null
          error_message?: string | null
          failed_count?: number
          id?: string
          preheader?: string | null
          promo_product_ids?: string[]
          reply_to?: string | null
          segment_filters?: NonNullable<Json>
          sender_email: string
          sender_name: string
          sent_at?: string | null
          sent_count?: number
          status?: string
          subject: string
          total_recipients?: number
        }
        Update: {
          brevo_message_ids?: Json | null
          content_html?: string
          created_at?: string
          created_by?: string | null
          error_message?: string | null
          failed_count?: number
          id?: string
          preheader?: string | null
          promo_product_ids?: string[]
          reply_to?: string | null
          segment_filters?: NonNullable<Json>
          sender_email?: string
          sender_name?: string
          sent_at?: string | null
          sent_count?: number
          status?: string
          subject?: string
          total_recipients?: number
        }
        Relationships: []
      }
      cambios_plan: {
        Row: {
          alumno_id: string
          costo_nuevo_prorrateado: number
          created_at: string
          credito_calculado: number
          dias_restantes: number
          dias_totales: number
          diferencia: number
          id: string
          notas: string | null
          plan_anterior_id: string
          plan_nuevo_id: string
          precio_anterior: number
          precio_nuevo: number
          realizado_por: string | null
          saldo_aplicado: number
          suscripcion_anterior_id: string
          suscripcion_nueva_id: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          costo_nuevo_prorrateado?: number
          created_at?: string
          credito_calculado?: number
          dias_restantes: number
          dias_totales: number
          diferencia?: number
          id?: string
          notas?: string | null
          plan_anterior_id: string
          plan_nuevo_id: string
          precio_anterior: number
          precio_nuevo: number
          realizado_por?: string | null
          saldo_aplicado?: number
          suscripcion_anterior_id: string
          suscripcion_nueva_id: string
        }
        Update: {
          alumno_id?: string
          costo_nuevo_prorrateado?: number
          created_at?: string
          credito_calculado?: number
          dias_restantes?: number
          dias_totales?: number
          diferencia?: number
          id?: string
          notas?: string | null
          plan_anterior_id?: string
          plan_nuevo_id?: string
          precio_anterior?: number
          precio_nuevo?: number
          realizado_por?: string | null
          saldo_aplicado?: number
          suscripcion_anterior_id?: string
          suscripcion_nueva_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cambios_plan_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cambios_plan_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "cambios_plan_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "cambios_plan_plan_anterior_id_fkey"
            columns: ["plan_anterior_id"]
            isOneToOne: false
            referencedRelation: "planes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cambios_plan_plan_anterior_id_fkey"
            columns: ["plan_anterior_id"]
            isOneToOne: false
            referencedRelation: "planes_con_inscriptos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cambios_plan_plan_nuevo_id_fkey"
            columns: ["plan_nuevo_id"]
            isOneToOne: false
            referencedRelation: "planes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cambios_plan_plan_nuevo_id_fkey"
            columns: ["plan_nuevo_id"]
            isOneToOne: false
            referencedRelation: "planes_con_inscriptos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cambios_plan_suscripcion_anterior_id_fkey"
            columns: ["suscripcion_anterior_id"]
            isOneToOne: false
            referencedRelation: "suscripciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cambios_plan_suscripcion_anterior_id_fkey"
            columns: ["suscripcion_anterior_id"]
            isOneToOne: false
            referencedRelation: "vw_inconsistencias_early_renewal"
            referencedColumns: ["obligacion_id"]
          },
          {
            foreignKeyName: "cambios_plan_suscripcion_anterior_id_fkey"
            columns: ["suscripcion_anterior_id"]
            isOneToOne: false
            referencedRelation: "vw_inconsistencias_early_renewal"
            referencedColumns: ["pago_id"]
          },
          {
            foreignKeyName: "cambios_plan_suscripcion_anterior_id_fkey"
            columns: ["suscripcion_anterior_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_posibles_duplicados"
            referencedColumns: ["suscripcion_1_id"]
          },
          {
            foreignKeyName: "cambios_plan_suscripcion_anterior_id_fkey"
            columns: ["suscripcion_anterior_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_posibles_duplicados"
            referencedColumns: ["suscripcion_2_id"]
          },
          {
            foreignKeyName: "cambios_plan_suscripcion_nueva_id_fkey"
            columns: ["suscripcion_nueva_id"]
            isOneToOne: false
            referencedRelation: "suscripciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cambios_plan_suscripcion_nueva_id_fkey"
            columns: ["suscripcion_nueva_id"]
            isOneToOne: false
            referencedRelation: "vw_inconsistencias_early_renewal"
            referencedColumns: ["obligacion_id"]
          },
          {
            foreignKeyName: "cambios_plan_suscripcion_nueva_id_fkey"
            columns: ["suscripcion_nueva_id"]
            isOneToOne: false
            referencedRelation: "vw_inconsistencias_early_renewal"
            referencedColumns: ["pago_id"]
          },
          {
            foreignKeyName: "cambios_plan_suscripcion_nueva_id_fkey"
            columns: ["suscripcion_nueva_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_posibles_duplicados"
            referencedColumns: ["suscripcion_1_id"]
          },
          {
            foreignKeyName: "cambios_plan_suscripcion_nueva_id_fkey"
            columns: ["suscripcion_nueva_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_posibles_duplicados"
            referencedColumns: ["suscripcion_2_id"]
          },
        ]
      }
      cash_box_manual_movements: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          currency: string
          description: string
          direction: string
          id: string
          notes: string | null
          occurred_at: string
          unit: string
          updated_at: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          currency?: string
          description: string
          direction: string
          id?: string
          notes?: string | null
          occurred_at?: string
          unit?: string
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string
          direction?: string
          id?: string
          notes?: string | null
          occurred_at?: string
          unit?: string
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: []
      }
      cierres_caja_diarios: {
        Row: {
          cerrado_at: string | null
          cerrado_por: string | null
          created_at: string
          diferencia_escuela: number | null
          diferencia_tienda: number | null
          diferencia_total: number | null
          diferencia_viajes: number | null
          efectivo_escuela_contado: number | null
          efectivo_escuela_sistema: number
          efectivo_tienda_contado: number | null
          efectivo_tienda_sistema: number
          efectivo_viajes_contado: number | null
          efectivo_viajes_sistema: number
          estado: string
          fecha: string
          huerfanos_count: number | null
          huerfanos_monto: number | null
          id: string
          mp_app_total: number | null
          mp_banco_total: number | null
          notas: string | null
          transfer_app_total: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cerrado_at?: string | null
          cerrado_por?: string | null
          created_at?: string
          diferencia_escuela?: number | null
          diferencia_tienda?: number | null
          diferencia_total?: number | null
          diferencia_viajes?: number | null
          efectivo_escuela_contado?: number | null
          efectivo_escuela_sistema?: number
          efectivo_tienda_contado?: number | null
          efectivo_tienda_sistema?: number
          efectivo_viajes_contado?: number | null
          efectivo_viajes_sistema?: number
          estado?: string
          fecha: string
          huerfanos_count?: number | null
          huerfanos_monto?: number | null
          id?: string
          mp_app_total?: number | null
          mp_banco_total?: number | null
          notas?: string | null
          transfer_app_total?: number | null
          updated_at?: string
        }
        Update: {
          cerrado_at?: string | null
          cerrado_por?: string | null
          created_at?: string
          diferencia_escuela?: number | null
          diferencia_tienda?: number | null
          diferencia_total?: number | null
          diferencia_viajes?: number | null
          efectivo_escuela_contado?: number | null
          efectivo_escuela_sistema?: number
          efectivo_tienda_contado?: number | null
          efectivo_tienda_sistema?: number
          efectivo_viajes_contado?: number | null
          efectivo_viajes_sistema?: number
          estado?: string
          fecha?: string
          huerfanos_count?: number | null
          huerfanos_monto?: number | null
          id?: string
          mp_app_total?: number | null
          mp_banco_total?: number | null
          notas?: string | null
          transfer_app_total?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      clases_consumidas: {
        Row: {
          alumno_id: string
          coach_id: string | null
          creada_por: string | null
          created_at: string
          fecha: string
          id: string
          notas: string | null
          reserva_id: string | null
          suscripcion_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          coach_id?: string | null
          creada_por?: string | null
          created_at?: string
          fecha?: string
          id?: string
          notas?: string | null
          reserva_id?: string | null
          suscripcion_id: string
          updated_at?: string
        }
        Update: {
          alumno_id?: string
          coach_id?: string | null
          creada_por?: string | null
          created_at?: string
          fecha?: string
          id?: string
          notas?: string | null
          reserva_id?: string | null
          suscripcion_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "clases_consumidas_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clases_consumidas_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "clases_consumidas_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "clases_consumidas_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clases_consumidas_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clases_consumidas_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
          {
            foreignKeyName: "clases_consumidas_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "suscripciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clases_consumidas_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_inconsistencias_early_renewal"
            referencedColumns: ["obligacion_id"]
          },
          {
            foreignKeyName: "clases_consumidas_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_inconsistencias_early_renewal"
            referencedColumns: ["pago_id"]
          },
          {
            foreignKeyName: "clases_consumidas_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_posibles_duplicados"
            referencedColumns: ["suscripcion_1_id"]
          },
          {
            foreignKeyName: "clases_consumidas_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_posibles_duplicados"
            referencedColumns: ["suscripcion_2_id"]
          },
        ]
      }
      clases_dictadas: {
        Row: {
          agenda_id: string | null
          asistencia_cargada: boolean
          cantidad_asistentes: number | null
          coach_id: string
          created_at: string
          fecha: string
          foto_grupal_url: string | null
          honorario_id: string | null
          hora_fin: string | null
          hora_inicio: string | null
          id: string
          movimiento_id: string | null
          notas: string | null
          sede_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agenda_id?: string | null
          asistencia_cargada?: boolean
          cantidad_asistentes?: number | null
          coach_id: string
          created_at?: string
          fecha: string
          foto_grupal_url?: string | null
          honorario_id?: string | null
          hora_fin?: string | null
          hora_inicio?: string | null
          id?: string
          movimiento_id?: string | null
          notas?: string | null
          sede_id?: string | null
          updated_at?: string
        }
        Update: {
          agenda_id?: string | null
          asistencia_cargada?: boolean
          cantidad_asistentes?: number | null
          coach_id?: string
          created_at?: string
          fecha?: string
          foto_grupal_url?: string | null
          honorario_id?: string | null
          hora_fin?: string | null
          hora_inicio?: string | null
          id?: string
          movimiento_id?: string | null
          notas?: string | null
          sede_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "clases_dictadas_agenda_id_fkey"
            columns: ["agenda_id"]
            isOneToOne: false
            referencedRelation: "agenda_grupal"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clases_dictadas_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clases_dictadas_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clases_dictadas_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
          {
            foreignKeyName: "clases_dictadas_honorario_id_fkey"
            columns: ["honorario_id"]
            isOneToOne: false
            referencedRelation: "honorarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clases_dictadas_movimiento_id_fkey"
            columns: ["movimiento_id"]
            isOneToOne: false
            referencedRelation: "movimientos_liquidacion"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clases_dictadas_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
        ]
      }
      coach_feedback_delivery: {
        Row: {
          alumno_id: string
          email_message_id: string | null
          feedback_id: string
          read_at: string | null
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          email_message_id?: string | null
          feedback_id: string
          read_at?: string | null
          sent_at?: string
        }
        Update: {
          alumno_id?: string
          email_message_id?: string | null
          feedback_id?: string
          read_at?: string | null
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "coach_feedback_delivery_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_feedback_delivery_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "coach_feedback_delivery_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "coach_feedback_delivery_feedback_id_fkey"
            columns: ["feedback_id"]
            isOneToOne: true
            referencedRelation: "feedback_coach"
            referencedColumns: ["id"]
          },
        ]
      }
      coach_mp_contrapartes: {
        Row: {
          alias: string | null
          coach_id: string
          created_at: string
          created_by: string | null
          id: string
          mp_collector_id: string | null
          nombre_contraparte: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alias?: string | null
          coach_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          mp_collector_id?: string | null
          nombre_contraparte?: string | null
          updated_at?: string
        }
        Update: {
          alias?: string | null
          coach_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          mp_collector_id?: string | null
          nombre_contraparte?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "coach_mp_contrapartes_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_mp_contrapartes_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_mp_contrapartes_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
        ]
      }
      coach_sedes: {
        Row: {
          coach_id: string
          created_at: string
          sede_id: string
        }
        ComputedFields: never
        Insert: {
          coach_id: string
          created_at?: string
          sede_id: string
        }
        Update: {
          coach_id?: string
          created_at?: string
          sede_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "coach_sedes_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_sedes_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_sedes_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
          {
            foreignKeyName: "coach_sedes_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
        ]
      }
      coaches: {
        Row: {
          created_at: string
          email: string
          estado: string
          grupos: Database["public"]["Enums"]["grupo_ciclismo"][]
          id: string
          invite_send_count: number
          invited_at: string | null
          last_invite_sent_at: string | null
          nombre: string
          password_set: boolean
          sede_id: string | null
          updated_at: string
          user_id: string
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          estado?: string
          grupos?: Database["public"]["Enums"]["grupo_ciclismo"][]
          id?: string
          invite_send_count?: number
          invited_at?: string | null
          last_invite_sent_at?: string | null
          nombre: string
          password_set?: boolean
          sede_id?: string | null
          updated_at?: string
          user_id: string
          whatsapp?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          estado?: string
          grupos?: Database["public"]["Enums"]["grupo_ciclismo"][]
          id?: string
          invite_send_count?: number
          invited_at?: string | null
          last_invite_sent_at?: string | null
          nombre?: string
          password_set?: boolean
          sede_id?: string | null
          updated_at?: string
          user_id?: string
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "coaches_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
        ]
      }
      cron_run_tickets: {
        Row: {
          consumed_at: string | null
          created_at: string
          expires_at: string
          id: string
          job: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          id?: string
          job: string
          token_hash: string
        }
        Update: {
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          job?: string
          token_hash?: string
        }
        Relationships: []
      }
      cuenta_ajustes: {
        Row: {
          alumno_id: string
          aplicado_a_fuente_id: string | null
          aplicado_a_fuente_tabla: string | null
          comprobante_url: string | null
          concepto: string
          created_at: string
          created_by: string | null
          cuenta_mp_id: string | null
          fecha: string
          id: string
          medio_pago: string | null
          moneda: string
          monto: number
          notas: string | null
          referencia_externa: string | null
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          aplicado_a_fuente_id?: string | null
          aplicado_a_fuente_tabla?: string | null
          comprobante_url?: string | null
          concepto: string
          created_at?: string
          created_by?: string | null
          cuenta_mp_id?: string | null
          fecha?: string
          id?: string
          medio_pago?: string | null
          moneda?: string
          monto: number
          notas?: string | null
          referencia_externa?: string | null
          tipo: string
          updated_at?: string
        }
        Update: {
          alumno_id?: string
          aplicado_a_fuente_id?: string | null
          aplicado_a_fuente_tabla?: string | null
          comprobante_url?: string | null
          concepto?: string
          created_at?: string
          created_by?: string | null
          cuenta_mp_id?: string | null
          fecha?: string
          id?: string
          medio_pago?: string | null
          moneda?: string
          monto?: number
          notas?: string | null
          referencia_externa?: string | null
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cuenta_ajustes_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cuenta_ajustes_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "cuenta_ajustes_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "cuenta_ajustes_cuenta_mp_id_fkey"
            columns: ["cuenta_mp_id"]
            isOneToOne: false
            referencedRelation: "cuentas_mp"
            referencedColumns: ["id"]
          },
        ]
      }
      cuenta_corriente_tokens: {
        Row: {
          access_count: number
          alumno_id: string
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          last_accessed_at: string | null
          last_ip: string | null
          last_user_agent: string | null
          revoked_at: string | null
          revoked_by: string | null
          token: string
        }
        ComputedFields: never
        Insert: {
          access_count?: number
          alumno_id: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          last_accessed_at?: string | null
          last_ip?: string | null
          last_user_agent?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          token?: string
        }
        Update: {
          access_count?: number
          alumno_id?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          last_accessed_at?: string | null
          last_ip?: string | null
          last_user_agent?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "cuenta_corriente_tokens_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cuenta_corriente_tokens_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "cuenta_corriente_tokens_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      cuenta_mp_routing: {
        Row: {
          activa: boolean
          created_at: string
          cuenta_mp_id: string
          emisor_fiscal_id: string | null
          id: string
          notas: string | null
          prioridad: number
          unidad_negocio: Database["public"]["Enums"]["unidad_negocio_mp"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          created_at?: string
          cuenta_mp_id: string
          emisor_fiscal_id?: string | null
          id?: string
          notas?: string | null
          prioridad?: number
          unidad_negocio: Database["public"]["Enums"]["unidad_negocio_mp"]
          updated_at?: string
        }
        Update: {
          activa?: boolean
          created_at?: string
          cuenta_mp_id?: string
          emisor_fiscal_id?: string | null
          id?: string
          notas?: string | null
          prioridad?: number
          unidad_negocio?: Database["public"]["Enums"]["unidad_negocio_mp"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cuenta_mp_routing_cuenta_mp_id_fkey"
            columns: ["cuenta_mp_id"]
            isOneToOne: false
            referencedRelation: "cuentas_mp"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cuenta_mp_routing_emisor_fiscal_id_fkey"
            columns: ["emisor_fiscal_id"]
            isOneToOne: false
            referencedRelation: "emisor_facturado_anual"
            referencedColumns: ["emisor_id"]
          },
          {
            foreignKeyName: "cuenta_mp_routing_emisor_fiscal_id_fkey"
            columns: ["emisor_fiscal_id"]
            isOneToOne: false
            referencedRelation: "emisores_fiscales"
            referencedColumns: ["id"]
          },
        ]
      }
      cuentas_mp: {
        Row: {
          activa: boolean
          created_at: string
          emisor_fiscal_default_id: string | null
          es_default_global: boolean
          id: string
          limite_mensual_ars: number | null
          modo: Database["public"]["Enums"]["modo_mp"]
          nombre: string
          notas: string | null
          secret_name_pubkey: string | null
          secret_name_token: string
          secret_name_webhook: string | null
          slug: string
          tiene_secrets: boolean | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          created_at?: string
          emisor_fiscal_default_id?: string | null
          es_default_global?: boolean
          id?: string
          limite_mensual_ars?: number | null
          modo?: Database["public"]["Enums"]["modo_mp"]
          nombre: string
          notas?: string | null
          secret_name_pubkey?: string | null
          secret_name_token: string
          secret_name_webhook?: string | null
          slug: string
          tiene_secrets?: never
          updated_at?: string
        }
        Update: {
          activa?: boolean
          created_at?: string
          emisor_fiscal_default_id?: string | null
          es_default_global?: boolean
          id?: string
          limite_mensual_ars?: number | null
          modo?: Database["public"]["Enums"]["modo_mp"]
          nombre?: string
          notas?: string | null
          secret_name_pubkey?: string | null
          secret_name_token?: string
          secret_name_webhook?: string | null
          slug?: string
          tiene_secrets?: never
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cuentas_mp_emisor_fiscal_default_id_fkey"
            columns: ["emisor_fiscal_default_id"]
            isOneToOne: false
            referencedRelation: "emisor_facturado_anual"
            referencedColumns: ["emisor_id"]
          },
          {
            foreignKeyName: "cuentas_mp_emisor_fiscal_default_id_fkey"
            columns: ["emisor_fiscal_default_id"]
            isOneToOne: false
            referencedRelation: "emisores_fiscales"
            referencedColumns: ["id"]
          },
        ]
      }
      date_poll_invites: {
        Row: {
          alumno_id: string | null
          change_count: number
          choice: string | null
          created_at: string
          id: string
          is_test: boolean
          last_sent_at: string | null
          poll_id: string
          recipient_email: string
          recipient_name: string | null
          responded_at: string | null
          suggestion: string | null
          token: string
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          change_count?: number
          choice?: string | null
          created_at?: string
          id?: string
          is_test?: boolean
          last_sent_at?: string | null
          poll_id: string
          recipient_email: string
          recipient_name?: string | null
          responded_at?: string | null
          suggestion?: string | null
          token?: string
        }
        Update: {
          alumno_id?: string | null
          change_count?: number
          choice?: string | null
          created_at?: string
          id?: string
          is_test?: boolean
          last_sent_at?: string | null
          poll_id?: string
          recipient_email?: string
          recipient_name?: string | null
          responded_at?: string | null
          suggestion?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "date_poll_invites_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "date_polls"
            referencedColumns: ["id"]
          },
        ]
      }
      date_polls: {
        Row: {
          created_at: string
          event_id: string | null
          id: string
          is_open: boolean
          options: NonNullable<Json>
          question: string
          slug: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id?: string | null
          id?: string
          is_open?: boolean
          options: NonNullable<Json>
          question: string
          slug: string
          title: string
        }
        Update: {
          created_at?: string
          event_id?: string | null
          id?: string
          is_open?: boolean
          options?: NonNullable<Json>
          question?: string
          slug?: string
          title?: string
        }
        Relationships: []
      }
      delivery_item_check_log: {
        Row: {
          actor_type: string
          actor_user_id: string | null
          cantidad: number | null
          cliente_nombre: string
          created_at: string
          id: string
          item_id: string | null
          list_id: string
          preparado: boolean
          producto: string
          variante: string | null
        }
        ComputedFields: never
        Insert: {
          actor_type?: string
          actor_user_id?: string | null
          cantidad?: number | null
          cliente_nombre: string
          created_at?: string
          id?: string
          item_id?: string | null
          list_id: string
          preparado: boolean
          producto: string
          variante?: string | null
        }
        Update: {
          actor_type?: string
          actor_user_id?: string | null
          cantidad?: number | null
          cliente_nombre?: string
          created_at?: string
          id?: string
          item_id?: string | null
          list_id?: string
          preparado?: boolean
          producto?: string
          variante?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_item_check_log_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "delivery_list_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_item_check_log_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "delivery_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_list_items: {
        Row: {
          alumno_id: string | null
          aviso_retiro_channel: string | null
          aviso_retiro_enviado_at: string | null
          aviso_retiro_enviado_por: string | null
          cantidad: number
          cliente_alumno_id: string | null
          cliente_nombre: string
          costo_unitario: number | null
          created_at: string
          id: string
          list_id: string
          modalidad_retiro: string | null
          moneda: string
          notas: string | null
          posicion: number
          precio_venta: number | null
          preparado: boolean
          preparado_at: string | null
          preparado_by: string | null
          producto: string
          sede_retiro_id: string | null
          source_order_id: string | null
          source_order_item_id: string | null
          source_preorder_id: string | null
          source_type: string | null
          store_product_id: string | null
          updated_at: string
          variante: string | null
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          aviso_retiro_channel?: string | null
          aviso_retiro_enviado_at?: string | null
          aviso_retiro_enviado_por?: string | null
          cantidad?: number
          cliente_alumno_id?: string | null
          cliente_nombre: string
          costo_unitario?: number | null
          created_at?: string
          id?: string
          list_id: string
          modalidad_retiro?: string | null
          moneda?: string
          notas?: string | null
          posicion?: number
          precio_venta?: number | null
          preparado?: boolean
          preparado_at?: string | null
          preparado_by?: string | null
          producto: string
          sede_retiro_id?: string | null
          source_order_id?: string | null
          source_order_item_id?: string | null
          source_preorder_id?: string | null
          source_type?: string | null
          store_product_id?: string | null
          updated_at?: string
          variante?: string | null
        }
        Update: {
          alumno_id?: string | null
          aviso_retiro_channel?: string | null
          aviso_retiro_enviado_at?: string | null
          aviso_retiro_enviado_por?: string | null
          cantidad?: number
          cliente_alumno_id?: string | null
          cliente_nombre?: string
          costo_unitario?: number | null
          created_at?: string
          id?: string
          list_id?: string
          modalidad_retiro?: string | null
          moneda?: string
          notas?: string | null
          posicion?: number
          precio_venta?: number | null
          preparado?: boolean
          preparado_at?: string | null
          preparado_by?: string | null
          producto?: string
          sede_retiro_id?: string | null
          source_order_id?: string | null
          source_order_item_id?: string | null
          source_preorder_id?: string | null
          source_type?: string | null
          store_product_id?: string | null
          updated_at?: string
          variante?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_list_items_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_list_items_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "delivery_list_items_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "delivery_list_items_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "delivery_lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_list_items_sede_retiro_id_fkey"
            columns: ["sede_retiro_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_list_items_store_product_id_fkey"
            columns: ["store_product_id"]
            isOneToOne: false
            referencedRelation: "store_products"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_list_payments: {
        Row: {
          alumno_id: string | null
          cargado_por_email: string | null
          cargado_por_nombre: string | null
          cargado_por_user_id: string | null
          cliente_nombre: string
          comprobante_path: string | null
          created_at: string
          forma_pago: string
          forma_pago_esperada: string | null
          id: string
          list_id: string
          moneda: string
          moneda_esperada: string | null
          monto: number
          monto_esperado: number | null
          notas: string | null
          origen: string
          rechazado: boolean
          rechazado_at: string | null
          rechazado_motivo: string | null
          rechazado_por: string | null
          updated_at: string
          validado: boolean
          validado_at: string | null
          validado_notas: string | null
          validado_por: string | null
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          cargado_por_email?: string | null
          cargado_por_nombre?: string | null
          cargado_por_user_id?: string | null
          cliente_nombre: string
          comprobante_path?: string | null
          created_at?: string
          forma_pago: string
          forma_pago_esperada?: string | null
          id?: string
          list_id: string
          moneda?: string
          moneda_esperada?: string | null
          monto: number
          monto_esperado?: number | null
          notas?: string | null
          origen?: string
          rechazado?: boolean
          rechazado_at?: string | null
          rechazado_motivo?: string | null
          rechazado_por?: string | null
          updated_at?: string
          validado?: boolean
          validado_at?: string | null
          validado_notas?: string | null
          validado_por?: string | null
        }
        Update: {
          alumno_id?: string | null
          cargado_por_email?: string | null
          cargado_por_nombre?: string | null
          cargado_por_user_id?: string | null
          cliente_nombre?: string
          comprobante_path?: string | null
          created_at?: string
          forma_pago?: string
          forma_pago_esperada?: string | null
          id?: string
          list_id?: string
          moneda?: string
          moneda_esperada?: string | null
          monto?: number
          monto_esperado?: number | null
          notas?: string | null
          origen?: string
          rechazado?: boolean
          rechazado_at?: string | null
          rechazado_motivo?: string | null
          rechazado_por?: string | null
          updated_at?: string
          validado?: boolean
          validado_at?: string | null
          validado_notas?: string | null
          validado_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_list_payments_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_list_payments_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "delivery_list_payments_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "delivery_list_payments_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "delivery_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_lists: {
        Row: {
          caja_abierta_at: string | null
          caja_abierta_por: string | null
          caja_cerrada_at: string | null
          caja_cerrada_por: string | null
          caja_estado: string
          costo_total_mercaderia: number | null
          created_at: string
          created_by: string | null
          descripcion: string | null
          estado: string
          fecha_entrega: string | null
          id: string
          moneda_costo: string | null
          notas_cierre: string | null
          origen: string
          pagado_a_proveedor: number | null
          proveedor_nombre: string | null
          public_editable: boolean
          public_token: string
          tc_usd: number | null
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          caja_abierta_at?: string | null
          caja_abierta_por?: string | null
          caja_cerrada_at?: string | null
          caja_cerrada_por?: string | null
          caja_estado?: string
          costo_total_mercaderia?: number | null
          created_at?: string
          created_by?: string | null
          descripcion?: string | null
          estado?: string
          fecha_entrega?: string | null
          id?: string
          moneda_costo?: string | null
          notas_cierre?: string | null
          origen?: string
          pagado_a_proveedor?: number | null
          proveedor_nombre?: string | null
          public_editable?: boolean
          public_token?: string
          tc_usd?: number | null
          titulo: string
          updated_at?: string
        }
        Update: {
          caja_abierta_at?: string | null
          caja_abierta_por?: string | null
          caja_cerrada_at?: string | null
          caja_cerrada_por?: string | null
          caja_estado?: string
          costo_total_mercaderia?: number | null
          created_at?: string
          created_by?: string | null
          descripcion?: string | null
          estado?: string
          fecha_entrega?: string | null
          id?: string
          moneda_costo?: string | null
          notas_cierre?: string | null
          origen?: string
          pagado_a_proveedor?: number | null
          proveedor_nombre?: string | null
          public_editable?: boolean
          public_token?: string
          tc_usd?: number | null
          titulo?: string
          updated_at?: string
        }
        Relationships: []
      }
      delivery_supplier_payments: {
        Row: {
          categoria: string
          comprobante_url: string | null
          concepto: string | null
          created_at: string
          delivery_list_id: string
          fecha: string
          id: string
          metodo: string
          moneda: string
          monto: number
          notas: string | null
          registrado_por: string | null
          registrado_por_nombre: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string
          comprobante_url?: string | null
          concepto?: string | null
          created_at?: string
          delivery_list_id: string
          fecha?: string
          id?: string
          metodo?: string
          moneda?: string
          monto: number
          notas?: string | null
          registrado_por?: string | null
          registrado_por_nombre?: string | null
          updated_at?: string
        }
        Update: {
          categoria?: string
          comprobante_url?: string | null
          concepto?: string | null
          created_at?: string
          delivery_list_id?: string
          fecha?: string
          id?: string
          metodo?: string
          moneda?: string
          monto?: number
          notas?: string | null
          registrado_por?: string | null
          registrado_por_nombre?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_supplier_payments_delivery_list_id_fkey"
            columns: ["delivery_list_id"]
            isOneToOne: false
            referencedRelation: "delivery_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      deposito_profiles: {
        Row: {
          created_at: string
          email: string
          estado: string
          id: string
          invite_send_count: number
          invited_at: string | null
          last_invite_sent_at: string | null
          nombre: string
          password_set: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          estado?: string
          id?: string
          invite_send_count?: number
          invited_at?: string | null
          last_invite_sent_at?: string | null
          nombre: string
          password_set?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          estado?: string
          id?: string
          invite_send_count?: number
          invited_at?: string | null
          last_invite_sent_at?: string | null
          nombre?: string
          password_set?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      descuentos: {
        Row: {
          activo: boolean
          aplica_a: string
          categoria: string
          codigo: string | null
          created_at: string
          evento_id: string | null
          id: string
          max_usos: number | null
          nombre: string
          tipo: string
          updated_at: string
          usos_actuales: number
          valor: number
          vigencia_desde: string | null
          vigencia_hasta: string | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          aplica_a?: string
          categoria?: string
          codigo?: string | null
          created_at?: string
          evento_id?: string | null
          id?: string
          max_usos?: number | null
          nombre: string
          tipo?: string
          updated_at?: string
          usos_actuales?: number
          valor?: number
          vigencia_desde?: string | null
          vigencia_hasta?: string | null
        }
        Update: {
          activo?: boolean
          aplica_a?: string
          categoria?: string
          codigo?: string | null
          created_at?: string
          evento_id?: string | null
          id?: string
          max_usos?: number | null
          nombre?: string
          tipo?: string
          updated_at?: string
          usos_actuales?: number
          valor?: number
          vigencia_desde?: string | null
          vigencia_hasta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "descuentos_evento_id_fkey"
            columns: ["evento_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      descuentos_alumno: {
        Row: {
          activo: boolean
          alumno_id: string
          asignado_por: string | null
          created_at: string
          descuento_id: string
          fecha_fin: string | null
          fecha_inicio: string
          id: string
          nota: string | null
          origen: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          alumno_id: string
          asignado_por?: string | null
          created_at?: string
          descuento_id: string
          fecha_fin?: string | null
          fecha_inicio?: string
          id?: string
          nota?: string | null
          origen?: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          alumno_id?: string
          asignado_por?: string | null
          created_at?: string
          descuento_id?: string
          fecha_fin?: string | null
          fecha_inicio?: string
          id?: string
          nota?: string | null
          origen?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "descuentos_alumno_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "descuentos_alumno_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "descuentos_alumno_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "descuentos_alumno_descuento_id_fkey"
            columns: ["descuento_id"]
            isOneToOne: false
            referencedRelation: "descuentos"
            referencedColumns: ["id"]
          },
        ]
      }
      devoluciones: {
        Row: {
          ajuste_id: string | null
          alumno_id: string
          baja_solicitud_id: string | null
          created_at: string
          created_by: string | null
          cuenta_mp_id: string | null
          fecha: string
          gasto_id: string | null
          id: string
          metodo: string
          moneda: string
          monto: number
          motivo: string
          mp_movement_id: string | null
          notas: string | null
          referencia: string | null
          reservation_id: string | null
          reservation_payment_id: string | null
          store_order_id: string | null
          suscripcion_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ajuste_id?: string | null
          alumno_id: string
          baja_solicitud_id?: string | null
          created_at?: string
          created_by?: string | null
          cuenta_mp_id?: string | null
          fecha?: string
          gasto_id?: string | null
          id?: string
          metodo?: string
          moneda?: string
          monto: number
          motivo: string
          mp_movement_id?: string | null
          notas?: string | null
          referencia?: string | null
          reservation_id?: string | null
          reservation_payment_id?: string | null
          store_order_id?: string | null
          suscripcion_id?: string | null
          updated_at?: string
        }
        Update: {
          ajuste_id?: string | null
          alumno_id?: string
          baja_solicitud_id?: string | null
          created_at?: string
          created_by?: string | null
          cuenta_mp_id?: string | null
          fecha?: string
          gasto_id?: string | null
          id?: string
          metodo?: string
          moneda?: string
          monto?: number
          motivo?: string
          mp_movement_id?: string | null
          notas?: string | null
          referencia?: string | null
          reservation_id?: string | null
          reservation_payment_id?: string | null
          store_order_id?: string | null
          suscripcion_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "devoluciones_ajuste_id_fkey"
            columns: ["ajuste_id"]
            isOneToOne: false
            referencedRelation: "cuenta_ajustes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devoluciones_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devoluciones_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "devoluciones_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "devoluciones_baja_solicitud_id_fkey"
            columns: ["baja_solicitud_id"]
            isOneToOne: false
            referencedRelation: "bajas_solicitudes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devoluciones_cuenta_mp_id_fkey"
            columns: ["cuenta_mp_id"]
            isOneToOne: false
            referencedRelation: "cuentas_mp"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devoluciones_gasto_id_fkey"
            columns: ["gasto_id"]
            isOneToOne: false
            referencedRelation: "gastos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devoluciones_mp_movement_id_fkey"
            columns: ["mp_movement_id"]
            isOneToOne: true
            referencedRelation: "mp_account_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devoluciones_mp_movement_id_fkey"
            columns: ["mp_movement_id"]
            isOneToOne: true
            referencedRelation: "vw_mp_preapproval_movimientos"
            referencedColumns: ["movimiento_id"]
          },
          {
            foreignKeyName: "devoluciones_mp_movement_id_fkey"
            columns: ["mp_movement_id"]
            isOneToOne: true
            referencedRelation: "vw_pagos_disponibles"
            referencedColumns: ["pago_origen_id"]
          },
          {
            foreignKeyName: "devoluciones_mp_movement_id_fkey"
            columns: ["mp_movement_id"]
            isOneToOne: true
            referencedRelation: "vw_posibles_pagos_profesor"
            referencedColumns: ["movement_id"]
          },
          {
            foreignKeyName: "devoluciones_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devoluciones_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
          {
            foreignKeyName: "devoluciones_reservation_payment_id_fkey"
            columns: ["reservation_payment_id"]
            isOneToOne: false
            referencedRelation: "reservation_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devoluciones_store_order_id_fkey"
            columns: ["store_order_id"]
            isOneToOne: false
            referencedRelation: "store_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devoluciones_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "suscripciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devoluciones_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_inconsistencias_early_renewal"
            referencedColumns: ["obligacion_id"]
          },
          {
            foreignKeyName: "devoluciones_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_inconsistencias_early_renewal"
            referencedColumns: ["pago_id"]
          },
          {
            foreignKeyName: "devoluciones_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_posibles_duplicados"
            referencedColumns: ["suscripcion_1_id"]
          },
          {
            foreignKeyName: "devoluciones_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_posibles_duplicados"
            referencedColumns: ["suscripcion_2_id"]
          },
        ]
      }
      disponibilidad_ajustada: {
        Row: {
          coach_id: string | null
          creado_por: string | null
          created_at: string
          fecha: string
          hora_fin: string | null
          hora_inicio: string | null
          id: string
          motivo: string | null
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          coach_id?: string | null
          creado_por?: string | null
          created_at?: string
          fecha: string
          hora_fin?: string | null
          hora_inicio?: string | null
          id?: string
          motivo?: string | null
          tipo: string
          updated_at?: string
        }
        Update: {
          coach_id?: string | null
          creado_por?: string | null
          created_at?: string
          fecha?: string
          hora_fin?: string | null
          hora_inicio?: string | null
          id?: string
          motivo?: string | null
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "disponibilidad_ajustada_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disponibilidad_ajustada_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disponibilidad_ajustada_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
        ]
      }
      disponibilidad_coaches: {
        Row: {
          activo: boolean
          coach_id: string
          created_at: string
          dia_semana: number
          fecha_excepcional: string | null
          hora_fin: string
          hora_inicio: string
          id: string
          omitir_anticipacion_minima: boolean
          sede_id: string | null
          servicio_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          coach_id: string
          created_at?: string
          dia_semana: number
          fecha_excepcional?: string | null
          hora_fin: string
          hora_inicio: string
          id?: string
          omitir_anticipacion_minima?: boolean
          sede_id?: string | null
          servicio_id: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          coach_id?: string
          created_at?: string
          dia_semana?: number
          fecha_excepcional?: string | null
          hora_fin?: string
          hora_inicio?: string
          id?: string
          omitir_anticipacion_minima?: boolean
          sede_id?: string | null
          servicio_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "disponibilidad_coaches_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disponibilidad_coaches_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disponibilidad_coaches_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
          {
            foreignKeyName: "disponibilidad_coaches_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disponibilidad_coaches_servicio_id_fkey"
            columns: ["servicio_id"]
            isOneToOne: false
            referencedRelation: "servicios_turnera"
            referencedColumns: ["id"]
          },
        ]
      }
      email_dlq_decisions: {
        Row: {
          decided_at: string
          decided_by: string | null
          decision: string
          id: string
          message_id: string | null
          original_error: string | null
          reason: string | null
          recipient_email: string | null
          template_name: string | null
        }
        ComputedFields: never
        Insert: {
          decided_at?: string
          decided_by?: string | null
          decision: string
          id?: string
          message_id?: string | null
          original_error?: string | null
          reason?: string | null
          recipient_email?: string | null
          template_name?: string | null
        }
        Update: {
          decided_at?: string
          decided_by?: string | null
          decision?: string
          id?: string
          message_id?: string | null
          original_error?: string | null
          reason?: string | null
          recipient_email?: string | null
          template_name?: string | null
        }
        Relationships: []
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_templates: {
        Row: {
          category: string
          created_at: string
          description: string | null
          html_body: string
          is_active: boolean
          key: string
          required_variables: NonNullable<Json>
          subject: string
          text_body: string | null
          updated_at: string
          updated_by: string | null
          updated_by_name: string | null
          variables: NonNullable<Json>
          wired: boolean
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          description?: string | null
          html_body: string
          is_active?: boolean
          key: string
          required_variables?: NonNullable<Json>
          subject: string
          text_body?: string | null
          updated_at?: string
          updated_by?: string | null
          updated_by_name?: string | null
          variables?: NonNullable<Json>
          wired?: boolean
        }
        Update: {
          category?: string
          created_at?: string
          description?: string | null
          html_body?: string
          is_active?: boolean
          key?: string
          required_variables?: NonNullable<Json>
          subject?: string
          text_body?: string | null
          updated_at?: string
          updated_by?: string | null
          updated_by_name?: string | null
          variables?: NonNullable<Json>
          wired?: boolean
        }
        Relationships: []
      }
      email_templates_versions: {
        Row: {
          changed_at: string
          changed_by: string | null
          changed_by_name: string | null
          html_body: string
          id: string
          note: string | null
          subject: string
          template_key: string
          text_body: string | null
          version_number: number
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          html_body: string
          id?: string
          note?: string | null
          subject: string
          template_key: string
          text_body?: string | null
          version_number: number
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          html_body?: string
          id?: string
          note?: string | null
          subject?: string
          template_key?: string
          text_body?: string | null
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "email_templates_versions_template_key_fkey"
            columns: ["template_key"]
            isOneToOne: false
            referencedRelation: "email_templates"
            referencedColumns: ["key"]
          },
        ]
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      emisor_segmento_config: {
        Row: {
          auto_actualizado_at: string | null
          auto_actualizado_por: string | null
          auto_desde: string | null
          auto_habilitado: boolean
          created_at: string
          emisor_id: string
          habilitado: boolean
          id: string
          segmento: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_actualizado_at?: string | null
          auto_actualizado_por?: string | null
          auto_desde?: string | null
          auto_habilitado?: boolean
          created_at?: string
          emisor_id: string
          habilitado?: boolean
          id?: string
          segmento: string
          updated_at?: string
        }
        Update: {
          auto_actualizado_at?: string | null
          auto_actualizado_por?: string | null
          auto_desde?: string | null
          auto_habilitado?: boolean
          created_at?: string
          emisor_id?: string
          habilitado?: boolean
          id?: string
          segmento?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "emisor_segmento_config_emisor_id_fkey"
            columns: ["emisor_id"]
            isOneToOne: false
            referencedRelation: "emisor_facturado_anual"
            referencedColumns: ["emisor_id"]
          },
          {
            foreignKeyName: "emisor_segmento_config_emisor_id_fkey"
            columns: ["emisor_id"]
            isOneToOne: false
            referencedRelation: "emisores_fiscales"
            referencedColumns: ["id"]
          },
        ]
      }
      emisores_fiscales: {
        Row: {
          activo: boolean
          auto_facturar_origenes: string[]
          categoria_monotributo: string | null
          cert_pem: string | null
          condicion_iva: string | null
          created_at: string
          cuit: string
          domicilio_comercial: string | null
          email_contacto: string | null
          es_predeterminado: boolean
          facturacion_automatica: boolean
          facturacion_automatica_desde: string | null
          id: string
          ingresos_brutos: string | null
          inicio_actividades: string | null
          key_pem: string | null
          limite_anual_ars: number | null
          logo_url: string | null
          nombre_fiscal: string
          punto_venta: number
          telefono_contacto: string | null
          tiene_credenciales: boolean | null
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          auto_facturar_origenes?: string[]
          categoria_monotributo?: string | null
          cert_pem?: string | null
          condicion_iva?: string | null
          created_at?: string
          cuit: string
          domicilio_comercial?: string | null
          email_contacto?: string | null
          es_predeterminado?: boolean
          facturacion_automatica?: boolean
          facturacion_automatica_desde?: string | null
          id?: string
          ingresos_brutos?: string | null
          inicio_actividades?: string | null
          key_pem?: string | null
          limite_anual_ars?: number | null
          logo_url?: string | null
          nombre_fiscal: string
          punto_venta?: number
          telefono_contacto?: string | null
          tiene_credenciales?: never
          updated_at?: string
          website?: string | null
        }
        Update: {
          activo?: boolean
          auto_facturar_origenes?: string[]
          categoria_monotributo?: string | null
          cert_pem?: string | null
          condicion_iva?: string | null
          created_at?: string
          cuit?: string
          domicilio_comercial?: string | null
          email_contacto?: string | null
          es_predeterminado?: boolean
          facturacion_automatica?: boolean
          facturacion_automatica_desde?: string | null
          id?: string
          ingresos_brutos?: string | null
          inicio_actividades?: string | null
          key_pem?: string | null
          limite_anual_ars?: number | null
          logo_url?: string | null
          nombre_fiscal?: string
          punto_venta?: number
          telefono_contacto?: string | null
          tiene_credenciales?: never
          updated_at?: string
          website?: string | null
        }
        Relationships: []
      }
      entrenamientos: {
        Row: {
          alumno_id: string | null
          created_at: string
          descripcion: string | null
          fecha: string
          grupo: Database["public"]["Enums"]["grupo_ciclismo"]
          id: string
          intensidad: number
          link_archivo: string | null
          origen_importacion_id: string | null
          resistencia: number
          tecnica: number
          tipo: Database["public"]["Enums"]["tipo_entrenamiento"] | null
          titulo: string
          updated_at: string
          visible: boolean
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          created_at?: string
          descripcion?: string | null
          fecha: string
          grupo: Database["public"]["Enums"]["grupo_ciclismo"]
          id?: string
          intensidad?: number
          link_archivo?: string | null
          origen_importacion_id?: string | null
          resistencia?: number
          tecnica?: number
          tipo?: Database["public"]["Enums"]["tipo_entrenamiento"] | null
          titulo: string
          updated_at?: string
          visible?: boolean
        }
        Update: {
          alumno_id?: string | null
          created_at?: string
          descripcion?: string | null
          fecha?: string
          grupo?: Database["public"]["Enums"]["grupo_ciclismo"]
          id?: string
          intensidad?: number
          link_archivo?: string | null
          origen_importacion_id?: string | null
          resistencia?: number
          tecnica?: number
          tipo?: Database["public"]["Enums"]["tipo_entrenamiento"] | null
          titulo?: string
          updated_at?: string
          visible?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "entrenamientos_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entrenamientos_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "entrenamientos_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "entrenamientos_origen_importacion_id_fkey"
            columns: ["origen_importacion_id"]
            isOneToOne: false
            referencedRelation: "plan_mensual"
            referencedColumns: ["id"]
          },
        ]
      }
      entrenamientos_realizados: {
        Row: {
          alumno_id: string
          created_at: string
          entrenamiento_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          created_at?: string
          entrenamiento_id: string
          id?: string
        }
        Update: {
          alumno_id?: string
          created_at?: string
          entrenamiento_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "entrenamientos_realizados_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entrenamientos_realizados_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "entrenamientos_realizados_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "entrenamientos_realizados_entrenamiento_id_fkey"
            columns: ["entrenamiento_id"]
            isOneToOne: false
            referencedRelation: "entrenamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      equipamiento_items: {
        Row: {
          activo: boolean
          codigo: string
          created_at: string
          descripcion: string
          etapa: number
          id: string
          marcas: string[]
          nombre: string
          obligatorio: boolean
          orden: number
          prioridad: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          codigo: string
          created_at?: string
          descripcion?: string
          etapa: number
          id?: string
          marcas?: string[]
          nombre: string
          obligatorio?: boolean
          orden?: number
          prioridad: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          codigo?: string
          created_at?: string
          descripcion?: string
          etapa?: number
          id?: string
          marcas?: string[]
          nombre?: string
          obligatorio?: boolean
          orden?: number
          prioridad?: string
          updated_at?: string
        }
        Relationships: []
      }
      event_accommodation_waitlist_requests: {
        Row: {
          alumno_id: string | null
          created_at: string
          estado: string
          event_id: string
          genero_preferido: string | null
          id: string
          nota_admin: string | null
          nota_alumno: string | null
          package_id: string
          prospect_email: string | null
          prospect_nombre: string | null
          prospect_telefono: string | null
          reservation_id: string | null
          resolved_at: string | null
          resolved_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          created_at?: string
          estado?: string
          event_id: string
          genero_preferido?: string | null
          id?: string
          nota_admin?: string | null
          nota_alumno?: string | null
          package_id: string
          prospect_email?: string | null
          prospect_nombre?: string | null
          prospect_telefono?: string | null
          reservation_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          updated_at?: string
        }
        Update: {
          alumno_id?: string | null
          created_at?: string
          estado?: string
          event_id?: string
          genero_preferido?: string | null
          id?: string
          nota_admin?: string | null
          nota_alumno?: string | null
          package_id?: string
          prospect_email?: string | null
          prospect_nombre?: string | null
          prospect_telefono?: string | null
          reservation_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_accommodation_waitlist_requests_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_accommodation_waitlist_requests_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "event_accommodation_waitlist_requests_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "event_accommodation_waitlist_requests_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_accommodation_waitlist_requests_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "event_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_accommodation_waitlist_requests_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_accommodation_waitlist_requests_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      event_addons: {
        Row: {
          activo: boolean
          aplica_a_paquetes: string[]
          categoria: string
          created_at: string
          currency: string
          descripcion: string | null
          event_id: string
          id: string
          max_por_participante: number | null
          nombre: string
          precio: number
          sort_order: number
          stock_total: number | null
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          aplica_a_paquetes?: string[]
          categoria?: string
          created_at?: string
          currency?: string
          descripcion?: string | null
          event_id: string
          id?: string
          max_por_participante?: number | null
          nombre: string
          precio?: number
          sort_order?: number
          stock_total?: number | null
          tipo?: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          aplica_a_paquetes?: string[]
          categoria?: string
          created_at?: string
          currency?: string
          descripcion?: string | null
          event_id?: string
          id?: string
          max_por_participante?: number | null
          nombre?: string
          precio?: number
          sort_order?: number
          stock_total?: number | null
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_addons_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_announcements: {
        Row: {
          category: string
          content: string
          created_at: string
          email_recipients_count: number
          email_sent_at: string | null
          event_id: string
          id: string
          is_highlighted: boolean
          published_at: string
          send_email_on_publish: boolean
          sort_order: number
          title: string
          updated_at: string
          visible: boolean
        }
        ComputedFields: never
        Insert: {
          category?: string
          content: string
          created_at?: string
          email_recipients_count?: number
          email_sent_at?: string | null
          event_id: string
          id?: string
          is_highlighted?: boolean
          published_at?: string
          send_email_on_publish?: boolean
          sort_order?: number
          title: string
          updated_at?: string
          visible?: boolean
        }
        Update: {
          category?: string
          content?: string
          created_at?: string
          email_recipients_count?: number
          email_sent_at?: string | null
          event_id?: string
          id?: string
          is_highlighted?: boolean
          published_at?: string
          send_email_on_publish?: boolean
          sort_order?: number
          title?: string
          updated_at?: string
          visible?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "event_announcements_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_benefit_codes: {
        Row: {
          benefit_id: string
          code: string
          created_at: string
          distance_label: string | null
          id: string
          position: number
        }
        ComputedFields: never
        Insert: {
          benefit_id: string
          code: string
          created_at?: string
          distance_label?: string | null
          id?: string
          position?: number
        }
        Update: {
          benefit_id?: string
          code?: string
          created_at?: string
          distance_label?: string | null
          id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "event_benefit_codes_benefit_id_fkey"
            columns: ["benefit_id"]
            isOneToOne: false
            referencedRelation: "event_benefits"
            referencedColumns: ["id"]
          },
        ]
      }
      event_benefits: {
        Row: {
          access_mode: string
          conditions: string | null
          created_at: string
          created_by: string | null
          discount_label: string
          event_id: string
          id: string
          registration_url_override: string | null
          status: string
          updated_at: string
          updated_by: string | null
          valid_from: string
          valid_until: string
        }
        ComputedFields: never
        Insert: {
          access_mode?: string
          conditions?: string | null
          created_at?: string
          created_by?: string | null
          discount_label: string
          event_id: string
          id?: string
          registration_url_override?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          valid_from: string
          valid_until: string
        }
        Update: {
          access_mode?: string
          conditions?: string | null
          created_at?: string
          created_by?: string | null
          discount_label?: string
          event_id?: string
          id?: string
          registration_url_override?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          valid_from?: string
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_benefits_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_booking_opening_log: {
        Row: {
          action: string
          actor: string
          created_at: string
          detail: NonNullable<Json>
          event_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor: string
          created_at?: string
          detail: NonNullable<Json>
          event_id: string
          id?: string
        }
        Update: {
          action?: string
          actor?: string
          created_at?: string
          detail?: NonNullable<Json>
          event_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_booking_opening_log_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_booking_openings: {
        Row: {
          alps_bike_package_ids: string[]
          alps_event_id: string | null
          enabled: boolean
          event_id: string
          hotel_capacity: number | null
          hotel_evidence: string | null
          native_flow_verified: boolean
          payment_url: string | null
          payment_verified: boolean
          race_capacity: number | null
          race_evidence: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          alps_bike_package_ids?: string[]
          alps_event_id?: string | null
          enabled?: boolean
          event_id: string
          hotel_capacity?: number | null
          hotel_evidence?: string | null
          native_flow_verified?: boolean
          payment_url?: string | null
          payment_verified?: boolean
          race_capacity?: number | null
          race_evidence?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          alps_bike_package_ids?: string[]
          alps_event_id?: string | null
          enabled?: boolean
          event_id?: string
          hotel_capacity?: number | null
          hotel_evidence?: string | null
          native_flow_verified?: boolean
          payment_url?: string | null
          payment_verified?: boolean
          race_capacity?: number | null
          race_evidence?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_booking_openings_alps_event_id_fkey"
            columns: ["alps_event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_booking_openings_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_choice_survey_admin_entries: {
        Row: {
          candidates: string[]
          confirmed_value: string | null
          created_at: string
          created_by: string | null
          id: string
          notes: string
          recorded_by: string
          reservation_id: string
          status: string
          survey_key: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          candidates?: string[]
          confirmed_value?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string
          recorded_by?: string
          reservation_id: string
          status?: string
          survey_key: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          candidates?: string[]
          confirmed_value?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string
          recorded_by?: string
          reservation_id?: string
          status?: string
          survey_key?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_choice_survey_admin_entries_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_choice_survey_admin_entries_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      event_choice_survey_admin_log: {
        Row: {
          action: string
          actor_id: string | null
          after_data: NonNullable<Json>
          before_data: Json | null
          created_at: string
          entry_id: string
          id: string
          recorded_by: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          after_data: NonNullable<Json>
          before_data?: Json | null
          created_at?: string
          entry_id: string
          id?: string
          recorded_by: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          after_data?: NonNullable<Json>
          before_data?: Json | null
          created_at?: string
          entry_id?: string
          id?: string
          recorded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_choice_survey_admin_log_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "event_choice_survey_admin_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      event_consumer_request_history: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
          request_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          request_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_consumer_request_history_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "event_consumer_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      event_consumer_requests: {
        Row: {
          contact_email: string
          created_at: string
          event_id: string
          id: string
          identity_state: string
          kind: string
          message: string
          receipt_hash: string
          reference: string
          reservation_id: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          submission_id: string
        }
        ComputedFields: never
        Insert: {
          contact_email: string
          created_at?: string
          event_id: string
          id?: string
          identity_state?: string
          kind: string
          message?: string
          receipt_hash: string
          reference?: string
          reservation_id?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submission_id: string
        }
        Update: {
          contact_email?: string
          created_at?: string
          event_id?: string
          id?: string
          identity_state?: string
          kind?: string
          message?: string
          receipt_hash?: string
          reference?: string
          reservation_id?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_consumer_requests_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_consumer_requests_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_consumer_requests_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      event_contact_external_confirmations: {
        Row: {
          alias_snapshot: string
          amount: number
          currency: string
          event_id: string
          id: string
          package_name_snapshot: string
          recipient: string
          reference: string | null
          remaining_snapshot: number
          request_id: string
          total_snapshot: number
          verification_note: string
          verified_at: string
          verified_by: string
        }
        ComputedFields: never
        Insert: {
          alias_snapshot: string
          amount: number
          currency: string
          event_id: string
          id?: string
          package_name_snapshot: string
          recipient: string
          reference?: string | null
          remaining_snapshot: number
          request_id: string
          total_snapshot: number
          verification_note: string
          verified_at?: string
          verified_by: string
        }
        Update: {
          alias_snapshot?: string
          amount?: number
          currency?: string
          event_id?: string
          id?: string
          package_name_snapshot?: string
          recipient?: string
          reference?: string | null
          remaining_snapshot?: number
          request_id?: string
          total_snapshot?: number
          verification_note?: string
          verified_at?: string
          verified_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_contact_external_confirmations_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_contact_external_confirmations_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "event_enrollment_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      event_contact_private_costs: {
        Row: {
          event_id: string
          known_costs: NonNullable<Json>
          notes: string
        }
        ComputedFields: never
        Insert: {
          event_id: string
          known_costs: NonNullable<Json>
          notes?: string
        }
        Update: {
          event_id?: string
          known_costs?: NonNullable<Json>
          notes?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_contact_private_costs_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_contract_drafts: {
        Row: {
          content: NonNullable<Json>
          created_at: string
          created_by: string | null
          event_id: string
          id: string
          note: string | null
          status: string
          version: number
        }
        ComputedFields: never
        Insert: {
          content: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          event_id: string
          id?: string
          note?: string | null
          status?: string
          version: number
        }
        Update: {
          content?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          event_id?: string
          id?: string
          note?: string | null
          status?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "event_contract_drafts_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_cost_actuals: {
        Row: {
          categoria: string
          created_at: string
          descripcion: string
          fuente: string
          gasto_id: string | null
          id: string
          moneda: string
          monto_real: number
          notas: string | null
          simulation_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string
          created_at?: string
          descripcion?: string
          fuente?: string
          gasto_id?: string | null
          id?: string
          moneda?: string
          monto_real?: number
          notas?: string | null
          simulation_id: string
          updated_at?: string
        }
        Update: {
          categoria?: string
          created_at?: string
          descripcion?: string
          fuente?: string
          gasto_id?: string | null
          id?: string
          moneda?: string
          monto_real?: number
          notas?: string | null
          simulation_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_cost_actuals_gasto_id_fkey"
            columns: ["gasto_id"]
            isOneToOne: false
            referencedRelation: "gastos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_cost_actuals_simulation_id_fkey"
            columns: ["simulation_id"]
            isOneToOne: false
            referencedRelation: "event_cost_simulations"
            referencedColumns: ["id"]
          },
        ]
      }
      event_cost_items: {
        Row: {
          aplica_a_modalidades: NonNullable<Json>
          cantidad: number
          categoria: string
          created_at: string
          descripcion: string
          detalle: NonNullable<Json>
          es_por_persona: boolean
          grupo_costo: string | null
          id: string
          moneda: string
          orden: number
          precio_unitario: number
          simulation_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aplica_a_modalidades?: NonNullable<Json>
          cantidad?: number
          categoria?: string
          created_at?: string
          descripcion?: string
          detalle?: NonNullable<Json>
          es_por_persona?: boolean
          grupo_costo?: string | null
          id?: string
          moneda?: string
          orden?: number
          precio_unitario?: number
          simulation_id: string
          updated_at?: string
        }
        Update: {
          aplica_a_modalidades?: NonNullable<Json>
          cantidad?: number
          categoria?: string
          created_at?: string
          descripcion?: string
          detalle?: NonNullable<Json>
          es_por_persona?: boolean
          grupo_costo?: string | null
          id?: string
          moneda?: string
          orden?: number
          precio_unitario?: number
          simulation_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_cost_items_simulation_id_fkey"
            columns: ["simulation_id"]
            isOneToOne: false
            referencedRelation: "event_cost_simulations"
            referencedColumns: ["id"]
          },
        ]
      }
      event_cost_simulations: {
        Row: {
          aplicada_a_packages_at: string | null
          cantidades_esperadas: NonNullable<Json>
          capacidad_total: number
          created_at: string
          created_by: string | null
          escenario_activo_id: string | null
          escenarios_inscripcion: NonNullable<Json>
          estado: string
          event_id: string
          honorario_por_participante: number
          id: string
          jornadas: number
          moneda_base: string
          noches: number
          nombre: string | null
          notas: string | null
          paquete_base_id: string | null
          pct_imprevistos: number
          pct_margen_objetivo: number
          rentabilidad_modo: string
          resultados: NonNullable<Json>
          resultados_reales: NonNullable<Json>
          tc_eur: number
          tc_usd: number
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          aplicada_a_packages_at?: string | null
          cantidades_esperadas?: NonNullable<Json>
          capacidad_total?: number
          created_at?: string
          created_by?: string | null
          escenario_activo_id?: string | null
          escenarios_inscripcion?: NonNullable<Json>
          estado?: string
          event_id: string
          honorario_por_participante?: number
          id?: string
          jornadas?: number
          moneda_base?: string
          noches?: number
          nombre?: string | null
          notas?: string | null
          paquete_base_id?: string | null
          pct_imprevistos?: number
          pct_margen_objetivo?: number
          rentabilidad_modo?: string
          resultados?: NonNullable<Json>
          resultados_reales?: NonNullable<Json>
          tc_eur?: number
          tc_usd?: number
          updated_at?: string
          version: number
        }
        Update: {
          aplicada_a_packages_at?: string | null
          cantidades_esperadas?: NonNullable<Json>
          capacidad_total?: number
          created_at?: string
          created_by?: string | null
          escenario_activo_id?: string | null
          escenarios_inscripcion?: NonNullable<Json>
          estado?: string
          event_id?: string
          honorario_por_participante?: number
          id?: string
          jornadas?: number
          moneda_base?: string
          noches?: number
          nombre?: string | null
          notas?: string | null
          paquete_base_id?: string | null
          pct_imprevistos?: number
          pct_margen_objetivo?: number
          rentabilidad_modo?: string
          resultados?: NonNullable<Json>
          resultados_reales?: NonNullable<Json>
          tc_eur?: number
          tc_usd?: number
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "event_cost_simulations_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_cost_simulations_paquete_base_id_fkey"
            columns: ["paquete_base_id"]
            isOneToOne: false
            referencedRelation: "event_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      event_crosssell_links: {
        Row: {
          created_at: string
          created_by: string
          event_id: string
          expires_at: string
          id: string
          revoked_at: string | null
          source_reservation_id: string
          token_hash: string
          used_at: string | null
          used_reservation_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          event_id: string
          expires_at: string
          id?: string
          revoked_at?: string | null
          source_reservation_id: string
          token_hash: string
          used_at?: string | null
          used_reservation_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          event_id?: string
          expires_at?: string
          id?: string
          revoked_at?: string | null
          source_reservation_id?: string
          token_hash?: string
          used_at?: string | null
          used_reservation_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_crosssell_links_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_crosssell_links_source_reservation_id_fkey"
            columns: ["source_reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_crosssell_links_source_reservation_id_fkey"
            columns: ["source_reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
          {
            foreignKeyName: "event_crosssell_links_used_reservation_id_fkey"
            columns: ["used_reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_crosssell_links_used_reservation_id_fkey"
            columns: ["used_reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      event_enrollment_request_history: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          details: NonNullable<Json>
          from_status: string | null
          id: string
          request_id: string
          review_note: string
          to_status: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          from_status?: string | null
          id?: string
          request_id: string
          review_note?: string
          to_status?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          from_status?: string | null
          id?: string
          request_id?: string
          review_note?: string
          to_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_enrollment_request_history_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "event_enrollment_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      event_enrollment_requests: {
        Row: {
          admin_notes: string
          approved_unit_price: number | null
          attendees: NonNullable<Json>
          comment: string
          consent_version: string
          contact_consent: boolean
          contact_terms: Json | null
          created_at: string
          currency: string
          email: string
          estimated_total: number
          estimated_unit_price: number
          event_id: string
          extra_night_interest: boolean
          final_conditions_accepted: boolean
          hotel_validated: boolean
          id: string
          package_id: string
          people_count: number
          phone: string
          preregistration_id: string | null
          reference: string
          requester_alumno_id: string | null
          requester_user_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string
          approved_unit_price?: number | null
          attendees: NonNullable<Json>
          comment?: string
          consent_version: string
          contact_consent: boolean
          contact_terms?: Json | null
          created_at?: string
          currency?: string
          email: string
          estimated_total: number
          estimated_unit_price: number
          event_id: string
          extra_night_interest?: boolean
          final_conditions_accepted: boolean
          hotel_validated?: boolean
          id?: string
          package_id: string
          people_count: number
          phone: string
          preregistration_id?: string | null
          reference: string
          requester_alumno_id?: string | null
          requester_user_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          admin_notes?: string
          approved_unit_price?: number | null
          attendees?: NonNullable<Json>
          comment?: string
          consent_version?: string
          contact_consent?: boolean
          contact_terms?: Json | null
          created_at?: string
          currency?: string
          email?: string
          estimated_total?: number
          estimated_unit_price?: number
          event_id?: string
          extra_night_interest?: boolean
          final_conditions_accepted?: boolean
          hotel_validated?: boolean
          id?: string
          package_id?: string
          people_count?: number
          phone?: string
          preregistration_id?: string | null
          reference?: string
          requester_alumno_id?: string | null
          requester_user_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_enrollment_requests_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_enrollment_requests_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "event_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_enrollment_requests_preregistration_id_fkey"
            columns: ["preregistration_id"]
            isOneToOne: false
            referencedRelation: "event_waitlist_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_enrollment_requests_requester_alumno_id_fkey"
            columns: ["requester_alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_enrollment_requests_requester_alumno_id_fkey"
            columns: ["requester_alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "event_enrollment_requests_requester_alumno_id_fkey"
            columns: ["requester_alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      event_external_participants: {
        Row: {
          access_token: string
          apellido: string | null
          contacto_emergencia_nombre: string | null
          contacto_emergencia_telefono: string | null
          created_at: string
          documento: string | null
          email: string
          estado: string
          fecha_nacimiento: string | null
          id: string
          nombre: string
          notas: string | null
          telefono: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token?: string
          apellido?: string | null
          contacto_emergencia_nombre?: string | null
          contacto_emergencia_telefono?: string | null
          created_at?: string
          documento?: string | null
          email: string
          estado?: string
          fecha_nacimiento?: string | null
          id?: string
          nombre: string
          notas?: string | null
          telefono?: string | null
          updated_at?: string
        }
        Update: {
          access_token?: string
          apellido?: string | null
          contacto_emergencia_nombre?: string | null
          contacto_emergencia_telefono?: string | null
          created_at?: string
          documento?: string | null
          email?: string
          estado?: string
          fecha_nacimiento?: string | null
          id?: string
          nombre?: string
          notas?: string | null
          telefono?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      event_favorites: {
        Row: {
          alumno_id: string
          created_at: string
          event_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          created_at?: string
          event_id: string
          id?: string
        }
        Update: {
          alumno_id?: string
          created_at?: string
          event_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_favorites_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_favorites_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "event_favorites_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "event_favorites_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_installments: {
        Row: {
          active: boolean
          amount: number
          created_at: string
          currency: string
          description: string | null
          due_date: string | null
          event_id: string
          external_payment_url_template: string | null
          id: string
          label: string
          number: number
          payment_method_hint: string | null
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount: number
          created_at?: string
          currency: string
          description?: string | null
          due_date?: string | null
          event_id: string
          external_payment_url_template?: string | null
          id?: string
          label: string
          number: number
          payment_method_hint?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          amount?: number
          created_at?: string
          currency?: string
          description?: string | null
          due_date?: string | null
          event_id?: string
          external_payment_url_template?: string | null
          id?: string
          label?: string
          number?: number
          payment_method_hint?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_installments_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_kit_additional_jerseys: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          event_id: string
          id: string
          quantity: number
          recipient_class: string
          recipient_name: string
          recorded_by: string
          size: string
          staff_key: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          event_id: string
          id?: string
          quantity?: number
          recipient_class?: string
          recipient_name: string
          recorded_by?: string
          size: string
          staff_key: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          event_id?: string
          id?: string
          quantity?: number
          recipient_class?: string
          recipient_name?: string
          recorded_by?: string
          size?: string
          staff_key?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_kit_additional_jerseys_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_kit_additional_jerseys_log: {
        Row: {
          action: string
          actor_id: string | null
          after_data: NonNullable<Json>
          before_data: Json | null
          created_at: string
          entry_id: string
          id: string
          recorded_by: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          after_data: NonNullable<Json>
          before_data?: Json | null
          created_at?: string
          entry_id: string
          id?: string
          recorded_by: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          after_data?: NonNullable<Json>
          before_data?: Json | null
          created_at?: string
          entry_id?: string
          id?: string
          recorded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_kit_additional_jerseys_log_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "event_kit_additional_jerseys"
            referencedColumns: ["id"]
          },
        ]
      }
      event_package_change_requests: {
        Row: {
          alumno_id: string | null
          applied_at: string | null
          created_at: string
          estado: string
          event_id: string
          expires_at: string | null
          id: string
          motivo_alumno: string | null
          nota_admin: string | null
          override_plaza_libre: boolean
          package_actual_id: string | null
          package_nuevo_id: string
          preview_snapshot: Json | null
          requested_by: string | null
          reservation_id: string
          resolved_at: string | null
          resolved_by: string | null
          roommate_propuesto_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          applied_at?: string | null
          created_at?: string
          estado?: string
          event_id: string
          expires_at?: string | null
          id?: string
          motivo_alumno?: string | null
          nota_admin?: string | null
          override_plaza_libre?: boolean
          package_actual_id?: string | null
          package_nuevo_id: string
          preview_snapshot?: Json | null
          requested_by?: string | null
          reservation_id: string
          resolved_at?: string | null
          resolved_by?: string | null
          roommate_propuesto_id?: string | null
          updated_at?: string
        }
        Update: {
          alumno_id?: string | null
          applied_at?: string | null
          created_at?: string
          estado?: string
          event_id?: string
          expires_at?: string | null
          id?: string
          motivo_alumno?: string | null
          nota_admin?: string | null
          override_plaza_libre?: boolean
          package_actual_id?: string | null
          package_nuevo_id?: string
          preview_snapshot?: Json | null
          requested_by?: string | null
          reservation_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          roommate_propuesto_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_package_change_requests_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_package_change_requests_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "event_package_change_requests_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "event_package_change_requests_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_package_change_requests_package_actual_id_fkey"
            columns: ["package_actual_id"]
            isOneToOne: false
            referencedRelation: "event_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_package_change_requests_package_nuevo_id_fkey"
            columns: ["package_nuevo_id"]
            isOneToOne: false
            referencedRelation: "event_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_package_change_requests_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_package_change_requests_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
          {
            foreignKeyName: "event_package_change_requests_roommate_propuesto_id_fkey"
            columns: ["roommate_propuesto_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_package_change_requests_roommate_propuesto_id_fkey"
            columns: ["roommate_propuesto_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "event_package_change_requests_roommate_propuesto_id_fkey"
            columns: ["roommate_propuesto_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      event_package_payment_plan_installments: {
        Row: {
          created_at: string
          descripcion: string | null
          fecha_vencimiento: string | null
          id: string
          monto_tipo: Database["public"]["Enums"]["payment_plan_monto_tipo"]
          monto_valor: number
          numero: number
          plan_id: string
          reminders_config: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          descripcion?: string | null
          fecha_vencimiento?: string | null
          id?: string
          monto_tipo?: Database["public"]["Enums"]["payment_plan_monto_tipo"]
          monto_valor?: number
          numero: number
          plan_id: string
          reminders_config?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          created_at?: string
          descripcion?: string | null
          fecha_vencimiento?: string | null
          id?: string
          monto_tipo?: Database["public"]["Enums"]["payment_plan_monto_tipo"]
          monto_valor?: number
          numero?: number
          plan_id?: string
          reminders_config?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_package_payment_plan_installments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "event_package_payment_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      event_package_payment_plans: {
        Row: {
          activo: boolean
          archived_at: string | null
          cantidad_cuotas: number
          created_at: string
          id: string
          last_installment_absorbs_rounding: boolean
          nombre: string
          package_id: string
          price_stage_id: string | null
          regla_reserva_tardia: Database["public"]["Enums"]["payment_plan_regla_tardia"]
          sena_tipo: Database["public"]["Enums"]["payment_plan_sena_tipo"]
          sena_valor: number
          sena_vence_dias: number
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          archived_at?: string | null
          cantidad_cuotas?: number
          created_at?: string
          id?: string
          last_installment_absorbs_rounding?: boolean
          nombre?: string
          package_id: string
          price_stage_id?: string | null
          regla_reserva_tardia?: Database["public"]["Enums"]["payment_plan_regla_tardia"]
          sena_tipo?: Database["public"]["Enums"]["payment_plan_sena_tipo"]
          sena_valor?: number
          sena_vence_dias?: number
          updated_at?: string
          version?: number
        }
        Update: {
          activo?: boolean
          archived_at?: string | null
          cantidad_cuotas?: number
          created_at?: string
          id?: string
          last_installment_absorbs_rounding?: boolean
          nombre?: string
          package_id?: string
          price_stage_id?: string | null
          regla_reserva_tardia?: Database["public"]["Enums"]["payment_plan_regla_tardia"]
          sena_tipo?: Database["public"]["Enums"]["payment_plan_sena_tipo"]
          sena_valor?: number
          sena_vence_dias?: number
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "event_package_payment_plans_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "event_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_package_payment_plans_price_stage_id_fkey"
            columns: ["price_stage_id"]
            isOneToOne: false
            referencedRelation: "event_package_price_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      event_package_price_stages: {
        Row: {
          activo: boolean
          created_at: string
          currency: string
          id: string
          incremento_pct: number | null
          nombre: string
          package_id: string
          precio: number
          sort_order: number
          updated_at: string
          vigente_desde: string
          vigente_hasta: string | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          currency?: string
          id?: string
          incremento_pct?: number | null
          nombre: string
          package_id: string
          precio: number
          sort_order?: number
          updated_at?: string
          vigente_desde: string
          vigente_hasta?: string | null
        }
        Update: {
          activo?: boolean
          created_at?: string
          currency?: string
          id?: string
          incremento_pct?: number | null
          nombre?: string
          package_id?: string
          precio?: number
          sort_order?: number
          updated_at?: string
          vigente_desde?: string
          vigente_hasta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_package_price_stages_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "event_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      event_packages: {
        Row: {
          activo: boolean
          created_at: string
          cupo: number | null
          cupo_mixto: number | null
          cupo_mujeres: number | null
          cupo_varones: number | null
          currency: string
          descripcion: string | null
          event_id: string
          id: string
          incluye_gastronomia: boolean
          lodging_group_key: string | null
          nombre: string
          permite_mixto: boolean
          personas_por_habitacion: number
          precio: number
          sena: number | null
          sin_alojamiento: boolean
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          cupo?: number | null
          cupo_mixto?: number | null
          cupo_mujeres?: number | null
          cupo_varones?: number | null
          currency?: string
          descripcion?: string | null
          event_id: string
          id?: string
          incluye_gastronomia?: boolean
          lodging_group_key?: string | null
          nombre: string
          permite_mixto?: boolean
          personas_por_habitacion?: number
          precio: number
          sena?: number | null
          sin_alojamiento?: boolean
          sort_order?: number
          updated_at?: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          cupo?: number | null
          cupo_mixto?: number | null
          cupo_mujeres?: number | null
          cupo_varones?: number | null
          currency?: string
          descripcion?: string | null
          event_id?: string
          id?: string
          incluye_gastronomia?: boolean
          lodging_group_key?: string | null
          nombre?: string
          permite_mixto?: boolean
          personas_por_habitacion?: number
          precio?: number
          sena?: number | null
          sin_alojamiento?: boolean
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_packages_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_participants: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          checked_in_at: string | null
          created_at: string
          email: string
          event_id: string | null
          event_reservation_id: string | null
          event_slug: string
          evidence_url: string | null
          first_name: string
          id: string
          last_name: string
          last_request_email_sent_at: string | null
          package_id: string | null
          package_nombre_snapshot: string | null
          participant_comment: string | null
          position: number | null
          public_access_token: string
          rejection_reason: string | null
          request_email_count: number
          results_updated_at: string | null
          score: number | null
          staff_feedback: string | null
          status: string
          team_name: string
          time_result: string | null
          time_value: number | null
          token_expires_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          checked_in_at?: string | null
          created_at?: string
          email: string
          event_id?: string | null
          event_reservation_id?: string | null
          event_slug?: string
          evidence_url?: string | null
          first_name: string
          id?: string
          last_name: string
          last_request_email_sent_at?: string | null
          package_id?: string | null
          package_nombre_snapshot?: string | null
          participant_comment?: string | null
          position?: number | null
          public_access_token?: string
          rejection_reason?: string | null
          request_email_count?: number
          results_updated_at?: string | null
          score?: number | null
          staff_feedback?: string | null
          status?: string
          team_name: string
          time_result?: string | null
          time_value?: number | null
          token_expires_at?: string | null
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          checked_in_at?: string | null
          created_at?: string
          email?: string
          event_id?: string | null
          event_reservation_id?: string | null
          event_slug?: string
          evidence_url?: string | null
          first_name?: string
          id?: string
          last_name?: string
          last_request_email_sent_at?: string | null
          package_id?: string | null
          package_nombre_snapshot?: string | null
          participant_comment?: string | null
          position?: number | null
          public_access_token?: string
          rejection_reason?: string | null
          request_email_count?: number
          results_updated_at?: string | null
          score?: number | null
          staff_feedback?: string | null
          status?: string
          team_name?: string
          time_result?: string | null
          time_value?: number | null
          token_expires_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_participants_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_participants_event_reservation_id_fkey"
            columns: ["event_reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_participants_event_reservation_id_fkey"
            columns: ["event_reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
          {
            foreignKeyName: "event_participants_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "event_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      event_photo_settings: {
        Row: {
          created_at: string
          enabled: boolean
          event_id: string
          max_files_per_submission: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          event_id: string
          max_files_per_submission?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          enabled?: boolean
          event_id?: string
          max_files_per_submission?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_photo_settings_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_photo_submissions: {
        Row: {
          client_fingerprint: string | null
          completed_at: string | null
          created_at: string
          event_id: string
          file_count: number
          finalize_token_hash: string
          id: string
          ownership_accepted_at: string
          ownership_declared: boolean
          ownership_text_version: string
          publication_consent: boolean
          publication_consent_at: string | null
          publication_consent_text_version: string | null
          status: string
          submitter_email: string
          submitter_name: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          client_fingerprint?: string | null
          completed_at?: string | null
          created_at?: string
          event_id: string
          file_count?: number
          finalize_token_hash: string
          id?: string
          ownership_accepted_at: string
          ownership_declared: boolean
          ownership_text_version: string
          publication_consent?: boolean
          publication_consent_at?: string | null
          publication_consent_text_version?: string | null
          status?: string
          submitter_email: string
          submitter_name: string
          user_id?: string | null
        }
        Update: {
          client_fingerprint?: string | null
          completed_at?: string | null
          created_at?: string
          event_id?: string
          file_count?: number
          finalize_token_hash?: string
          id?: string
          ownership_accepted_at?: string
          ownership_declared?: boolean
          ownership_text_version?: string
          publication_consent?: boolean
          publication_consent_at?: string | null
          publication_consent_text_version?: string | null
          status?: string
          submitter_email?: string
          submitter_name?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_photo_submissions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_photos: {
        Row: {
          created_at: string
          event_id: string
          id: string
          mime_type: string
          original_filename: string | null
          review_note: string | null
          review_status: string
          reviewed_at: string | null
          reviewed_by: string | null
          size_bytes: number
          storage_path: string
          submission_id: string
          upload_status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          mime_type: string
          original_filename?: string | null
          review_note?: string | null
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          size_bytes: number
          storage_path: string
          submission_id: string
          upload_status?: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          mime_type?: string
          original_filename?: string | null
          review_note?: string | null
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          size_bytes?: number
          storage_path?: string
          submission_id?: string
          upload_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_photos_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_photos_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "event_photo_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      event_rescheduling_campaigns: {
        Row: {
          consent_text: string
          created_at: string
          event_id: string
          jersey_price: number
          options: NonNullable<Json>
          policy_text: string
          policy_version: string
          proposed_end: string
          proposed_start: string
          public_enabled: boolean
          resale_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          consent_text: string
          created_at?: string
          event_id: string
          jersey_price?: number
          options: NonNullable<Json>
          policy_text: string
          policy_version: string
          proposed_end: string
          proposed_start: string
          public_enabled?: boolean
          resale_enabled?: boolean
        }
        Update: {
          consent_text?: string
          created_at?: string
          event_id?: string
          jersey_price?: number
          options?: NonNullable<Json>
          policy_text?: string
          policy_version?: string
          proposed_end?: string
          proposed_start?: string
          public_enabled?: boolean
          resale_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "event_rescheduling_campaigns_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_reservations: {
        Row: {
          accepted_terms: boolean
          access_token: string
          admin_notes: string | null
          alumno_id: string | null
          amount_paid: number
          amount_total: number | null
          balance_due: number | null
          cancellation_reason: string | null
          cancellation_requested_at: string | null
          cancelled_at: string | null
          checkin_at: string | null
          confirmation_payment_email_attempts: number
          confirmation_payment_email_failed_at: string | null
          confirmation_payment_email_last_error: string | null
          confirmation_payment_email_queued_at: string | null
          confirmation_payment_email_sent_at: string | null
          confirmed_at: string | null
          created_at: string
          created_by: string
          currency_snapshot: string | null
          estado: string
          event_id: string
          event_participant_id: string | null
          external_email: string | null
          external_first_name: string | null
          external_last_name: string | null
          external_participant_id: string | null
          external_team_name: string | null
          genero_habitacion: string | null
          id: string
          metodo_pago: string
          moneda: string
          monto: number | null
          next_due_date: string | null
          notas: string | null
          origin: string | null
          package_id: string | null
          package_nombre_snapshot: string | null
          participant_notes: string | null
          payment_plan_id: string | null
          payment_plan_name_snapshot: string | null
          payment_plan_snapshot: Json | null
          payment_status: string
          prefiere_asignacion: boolean
          price_snapshot: number | null
          reservation_status: string
          rooming_acompanante_nombre: string | null
          rooming_asignacion_consentimiento: Json | null
          rooming_asignacion_estado: string | null
          rooming_asignacion_updated_at: string | null
          terminos_aceptados_at: string | null
          terminos_pendientes: boolean
          terminos_snapshot: Json | null
          terminos_token: string | null
          terminos_token_expires_at: string | null
          terminos_version_aceptada: string | null
          tipo_vinculo: string | null
          updated_at: string
          _trip_camp_token_ok: boolean | null
        }
        ComputedFields: "_trip_camp_token_ok"
        Insert: {
          accepted_terms?: boolean
          access_token?: string
          admin_notes?: string | null
          alumno_id?: string | null
          amount_paid?: number
          amount_total?: number | null
          balance_due?: number | null
          cancellation_reason?: string | null
          cancellation_requested_at?: string | null
          cancelled_at?: string | null
          checkin_at?: string | null
          confirmation_payment_email_attempts?: number
          confirmation_payment_email_failed_at?: string | null
          confirmation_payment_email_last_error?: string | null
          confirmation_payment_email_queued_at?: string | null
          confirmation_payment_email_sent_at?: string | null
          confirmed_at?: string | null
          created_at?: string
          created_by?: string
          currency_snapshot?: string | null
          estado?: string
          event_id: string
          event_participant_id?: string | null
          external_email?: string | null
          external_first_name?: string | null
          external_last_name?: string | null
          external_participant_id?: string | null
          external_team_name?: string | null
          genero_habitacion?: string | null
          id?: string
          metodo_pago?: string
          moneda?: string
          monto?: number | null
          next_due_date?: string | null
          notas?: string | null
          origin?: string | null
          package_id?: string | null
          package_nombre_snapshot?: string | null
          participant_notes?: string | null
          payment_plan_id?: string | null
          payment_plan_name_snapshot?: string | null
          payment_plan_snapshot?: Json | null
          payment_status?: string
          prefiere_asignacion?: boolean
          price_snapshot?: number | null
          reservation_status?: string
          rooming_acompanante_nombre?: string | null
          rooming_asignacion_consentimiento?: Json | null
          rooming_asignacion_estado?: string | null
          rooming_asignacion_updated_at?: string | null
          terminos_aceptados_at?: string | null
          terminos_pendientes?: boolean
          terminos_snapshot?: Json | null
          terminos_token?: string | null
          terminos_token_expires_at?: string | null
          terminos_version_aceptada?: string | null
          tipo_vinculo?: string | null
          updated_at?: string
        }
        Update: {
          accepted_terms?: boolean
          access_token?: string
          admin_notes?: string | null
          alumno_id?: string | null
          amount_paid?: number
          amount_total?: number | null
          balance_due?: number | null
          cancellation_reason?: string | null
          cancellation_requested_at?: string | null
          cancelled_at?: string | null
          checkin_at?: string | null
          confirmation_payment_email_attempts?: number
          confirmation_payment_email_failed_at?: string | null
          confirmation_payment_email_last_error?: string | null
          confirmation_payment_email_queued_at?: string | null
          confirmation_payment_email_sent_at?: string | null
          confirmed_at?: string | null
          created_at?: string
          created_by?: string
          currency_snapshot?: string | null
          estado?: string
          event_id?: string
          event_participant_id?: string | null
          external_email?: string | null
          external_first_name?: string | null
          external_last_name?: string | null
          external_participant_id?: string | null
          external_team_name?: string | null
          genero_habitacion?: string | null
          id?: string
          metodo_pago?: string
          moneda?: string
          monto?: number | null
          next_due_date?: string | null
          notas?: string | null
          origin?: string | null
          package_id?: string | null
          package_nombre_snapshot?: string | null
          participant_notes?: string | null
          payment_plan_id?: string | null
          payment_plan_name_snapshot?: string | null
          payment_plan_snapshot?: Json | null
          payment_status?: string
          prefiere_asignacion?: boolean
          price_snapshot?: number | null
          reservation_status?: string
          rooming_acompanante_nombre?: string | null
          rooming_asignacion_consentimiento?: Json | null
          rooming_asignacion_estado?: string | null
          rooming_asignacion_updated_at?: string | null
          terminos_aceptados_at?: string | null
          terminos_pendientes?: boolean
          terminos_snapshot?: Json | null
          terminos_token?: string | null
          terminos_token_expires_at?: string | null
          terminos_version_aceptada?: string | null
          tipo_vinculo?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_reservations_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_reservations_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "event_reservations_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "event_reservations_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_reservations_event_participant_id_fkey"
            columns: ["event_participant_id"]
            isOneToOne: false
            referencedRelation: "event_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_reservations_event_participant_id_fkey"
            columns: ["event_participant_id"]
            isOneToOne: false
            referencedRelation: "event_participants_ranking"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_reservations_external_participant_id_fkey"
            columns: ["external_participant_id"]
            isOneToOne: false
            referencedRelation: "event_external_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_reservations_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "event_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_reservations_payment_plan_id_fkey"
            columns: ["payment_plan_id"]
            isOneToOne: false
            referencedRelation: "event_package_payment_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      event_results: {
        Row: {
          alumno_id: string
          avg_speed_kmh: number | null
          created_at: string
          distance_km: number | null
          event_id: string
          id: string
          notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          avg_speed_kmh?: number | null
          created_at?: string
          distance_km?: number | null
          event_id: string
          id?: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          alumno_id?: string
          avg_speed_kmh?: number | null
          created_at?: string
          distance_km?: number | null
          event_id?: string
          id?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_results_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_results_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "event_results_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "event_results_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_room_assignments: {
        Row: {
          created_at: string
          id: string
          reservation_id: string
          room_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          reservation_id: string
          room_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          reservation_id?: string
          room_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_room_assignments_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_room_assignments_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
          {
            foreignKeyName: "event_room_assignments_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "event_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      event_rooms: {
        Row: {
          archived_at: string | null
          archived_reason: string | null
          capacidad: number
          created_at: string
          event_id: string
          genero: string | null
          id: string
          internal_provisional: boolean
          nombre: string
          nombre_real: string | null
          notas: string | null
          package_id: string | null
          sort_order: number
          tipo: string | null
          trip_group_key: string | null
          trip_pool_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          archived_reason?: string | null
          capacidad?: number
          created_at?: string
          event_id: string
          genero?: string | null
          id?: string
          internal_provisional?: boolean
          nombre: string
          nombre_real?: string | null
          notas?: string | null
          package_id?: string | null
          sort_order?: number
          tipo?: string | null
          trip_group_key?: string | null
          trip_pool_id?: string | null
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          archived_reason?: string | null
          capacidad?: number
          created_at?: string
          event_id?: string
          genero?: string | null
          id?: string
          internal_provisional?: boolean
          nombre?: string
          nombre_real?: string | null
          notas?: string | null
          package_id?: string | null
          sort_order?: number
          tipo?: string | null
          trip_group_key?: string | null
          trip_pool_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_rooms_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_rooms_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "event_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_rooms_trip_pool_id_fkey"
            columns: ["trip_pool_id"]
            isOneToOne: false
            referencedRelation: "trip_capacity_pools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_trip_group_fk"
            columns: ["trip_pool_id", "trip_group_key"]
            isOneToOne: false
            referencedRelation: "trip_capacity_groups"
            referencedColumns: ["pool_id", "group_key"]
          },
        ]
      }
      event_rsvp_guest_edit_audit: {
        Row: {
          actor_user_id: string
          after_counts: NonNullable<Json>
          after_guests: NonNullable<Json>
          before_counts: NonNullable<Json>
          before_guests: NonNullable<Json>
          created_at: string
          event_id: string
          id: string
          invite_id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id: string
          after_counts: NonNullable<Json>
          after_guests: NonNullable<Json>
          before_counts: NonNullable<Json>
          before_guests: NonNullable<Json>
          created_at?: string
          event_id: string
          id?: string
          invite_id: string
          reason: string
        }
        Update: {
          actor_user_id?: string
          after_counts?: NonNullable<Json>
          after_guests?: NonNullable<Json>
          before_counts?: NonNullable<Json>
          before_guests?: NonNullable<Json>
          created_at?: string
          event_id?: string
          id?: string
          invite_id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_rsvp_guest_edit_audit_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_rsvp_guest_edit_audit_invite_id_fkey"
            columns: ["invite_id"]
            isOneToOne: false
            referencedRelation: "event_rsvp_invites"
            referencedColumns: ["id"]
          },
        ]
      }
      event_rsvp_invites: {
        Row: {
          adults_count: number
          alumno_id: string | null
          children_4_9_count: number
          created_at: string
          cyclist_guests: NonNullable<Json>
          event_id: string
          guests_count: number
          id: string
          is_test: boolean
          last_sent_at: string | null
          lunch_admin_comment: string | null
          lunch_attendees: NonNullable<Json>
          lunch_confirmed_at: string | null
          lunch_status: string
          lunch_status_changed_at: string | null
          lunch_status_changed_by: string | null
          non_cyclist_guests: NonNullable<Json>
          participant_first_name: string | null
          participant_last_name: string | null
          participant_whatsapp: string | null
          participation_mode: string | null
          receipt_reference: string | null
          recipient_email: string
          recipient_name: string | null
          registration_source: string
          responded_at: string | null
          response: string | null
          terms_accepted_at: string | null
          terms_text_snapshot: string | null
          terms_version: string | null
          token: string
          under_4_count: number
          updated_at: string
          _rsvp_lunch_diners: Json | null
        }
        ComputedFields: "_rsvp_lunch_diners"
        Insert: {
          adults_count?: number
          alumno_id?: string | null
          children_4_9_count?: number
          created_at?: string
          cyclist_guests?: NonNullable<Json>
          event_id: string
          guests_count?: number
          id?: string
          is_test?: boolean
          last_sent_at?: string | null
          lunch_admin_comment?: string | null
          lunch_attendees?: NonNullable<Json>
          lunch_confirmed_at?: string | null
          lunch_status?: string
          lunch_status_changed_at?: string | null
          lunch_status_changed_by?: string | null
          non_cyclist_guests?: NonNullable<Json>
          participant_first_name?: string | null
          participant_last_name?: string | null
          participant_whatsapp?: string | null
          participation_mode?: string | null
          receipt_reference?: string | null
          recipient_email: string
          recipient_name?: string | null
          registration_source?: string
          responded_at?: string | null
          response?: string | null
          terms_accepted_at?: string | null
          terms_text_snapshot?: string | null
          terms_version?: string | null
          token?: string
          under_4_count?: number
          updated_at?: string
        }
        Update: {
          adults_count?: number
          alumno_id?: string | null
          children_4_9_count?: number
          created_at?: string
          cyclist_guests?: NonNullable<Json>
          event_id?: string
          guests_count?: number
          id?: string
          is_test?: boolean
          last_sent_at?: string | null
          lunch_admin_comment?: string | null
          lunch_attendees?: NonNullable<Json>
          lunch_confirmed_at?: string | null
          lunch_status?: string
          lunch_status_changed_at?: string | null
          lunch_status_changed_by?: string | null
          non_cyclist_guests?: NonNullable<Json>
          participant_first_name?: string | null
          participant_last_name?: string | null
          participant_whatsapp?: string | null
          participation_mode?: string | null
          receipt_reference?: string | null
          recipient_email?: string
          recipient_name?: string | null
          registration_source?: string
          responded_at?: string | null
          response?: string | null
          terms_accepted_at?: string | null
          terms_text_snapshot?: string | null
          terms_version?: string | null
          token?: string
          under_4_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_rsvp_invites_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_rsvp_invites_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "event_rsvp_invites_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "event_rsvp_invites_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_rsvp_lunch_audit: {
        Row: {
          actor_user_id: string | null
          comment: string
          created_at: string
          event_id: string
          from_status: string | null
          id: string
          invite_id: string
          receipt_reference: string | null
          to_status: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          comment: string
          created_at?: string
          event_id: string
          from_status?: string | null
          id?: string
          invite_id: string
          receipt_reference?: string | null
          to_status: string
        }
        Update: {
          actor_user_id?: string | null
          comment?: string
          created_at?: string
          event_id?: string
          from_status?: string | null
          id?: string
          invite_id?: string
          receipt_reference?: string | null
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_rsvp_lunch_audit_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_rsvp_lunch_audit_invite_id_fkey"
            columns: ["invite_id"]
            isOneToOne: false
            referencedRelation: "event_rsvp_invites"
            referencedColumns: ["id"]
          },
        ]
      }
      event_rsvp_lunch_payments: {
        Row: {
          actor_user_id: string
          amount_ars: number
          bank_reference: string
          comment: string
          covered: NonNullable<Json>
          created_at: string
          event_id: string
          expected_for_covered: number
          id: string
          invite_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          actor_user_id: string
          amount_ars: number
          bank_reference: string
          comment: string
          covered: NonNullable<Json>
          created_at?: string
          event_id: string
          expected_for_covered: number
          id?: string
          invite_id: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          actor_user_id?: string
          amount_ars?: number
          bank_reference?: string
          comment?: string
          covered?: NonNullable<Json>
          created_at?: string
          event_id?: string
          expected_for_covered?: number
          id?: string
          invite_id?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_rsvp_lunch_payments_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_rsvp_lunch_payments_invite_id_fkey"
            columns: ["invite_id"]
            isOneToOne: false
            referencedRelation: "event_rsvp_invites"
            referencedColumns: ["id"]
          },
        ]
      }
      event_rsvp_peloton_audit: {
        Row: {
          actor_user_id: string
          created_at: string
          event_id: string
          from_peloton: string | null
          id: string
          invite_id: string
          reason: string
          to_peloton: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id: string
          created_at?: string
          event_id: string
          from_peloton?: string | null
          id?: string
          invite_id: string
          reason: string
          to_peloton: string
        }
        Update: {
          actor_user_id?: string
          created_at?: string
          event_id?: string
          from_peloton?: string | null
          id?: string
          invite_id?: string
          reason?: string
          to_peloton?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_rsvp_peloton_audit_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_rsvp_peloton_audit_invite_id_fkey"
            columns: ["invite_id"]
            isOneToOne: false
            referencedRelation: "event_rsvp_invites"
            referencedColumns: ["id"]
          },
        ]
      }
      event_rsvp_pelotones: {
        Row: {
          event_id: string
          invite_id: string
          peloton: string
          reason: string
          set_by: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          event_id: string
          invite_id: string
          peloton: string
          reason: string
          set_by: string
          updated_at?: string
        }
        Update: {
          event_id?: string
          invite_id?: string
          peloton?: string
          reason?: string
          set_by?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_rsvp_pelotones_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_rsvp_pelotones_invite_id_fkey"
            columns: ["invite_id"]
            isOneToOne: true
            referencedRelation: "event_rsvp_invites"
            referencedColumns: ["id"]
          },
        ]
      }
      event_rsvp_settings: {
        Row: {
          adult_price: number | null
          child_4_9_price: number | null
          created_at: string
          event_id: string
          prices_confirmed_at: string | null
          prices_confirmed_by: string | null
          prices_note: string | null
          under_4_price: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          adult_price?: number | null
          child_4_9_price?: number | null
          created_at?: string
          event_id: string
          prices_confirmed_at?: string | null
          prices_confirmed_by?: string | null
          prices_note?: string | null
          under_4_price?: number | null
          updated_at?: string
        }
        Update: {
          adult_price?: number | null
          child_4_9_price?: number | null
          created_at?: string
          event_id?: string
          prices_confirmed_at?: string | null
          prices_confirmed_by?: string | null
          prices_note?: string | null
          under_4_price?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_rsvp_settings_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_survey_responses: {
        Row: {
          alumno_id: string | null
          created_at: string
          event_id: string
          external_participant_id: string | null
          id: string
          nps: number | null
          respondent_email: string | null
          respondent_name: string | null
          respuestas: NonNullable<Json>
          survey_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          created_at?: string
          event_id: string
          external_participant_id?: string | null
          id?: string
          nps?: number | null
          respondent_email?: string | null
          respondent_name?: string | null
          respuestas?: NonNullable<Json>
          survey_id: string
          updated_at?: string
        }
        Update: {
          alumno_id?: string | null
          created_at?: string
          event_id?: string
          external_participant_id?: string | null
          id?: string
          nps?: number | null
          respondent_email?: string | null
          respondent_name?: string | null
          respuestas?: NonNullable<Json>
          survey_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_survey_responses_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_survey_responses_survey_id_fkey"
            columns: ["survey_id"]
            isOneToOne: false
            referencedRelation: "event_surveys"
            referencedColumns: ["id"]
          },
        ]
      }
      event_survey_tokens: {
        Row: {
          alumno_id: string | null
          created_at: string
          event_id: string
          external_participant_id: string | null
          id: string
          recipient_email: string
          recipient_name: string | null
          survey_id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          created_at?: string
          event_id: string
          external_participant_id?: string | null
          id?: string
          recipient_email: string
          recipient_name?: string | null
          survey_id: string
          token?: string
          used_at?: string | null
        }
        Update: {
          alumno_id?: string | null
          created_at?: string
          event_id?: string
          external_participant_id?: string | null
          id?: string
          recipient_email?: string
          recipient_name?: string | null
          survey_id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_survey_tokens_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_survey_tokens_survey_id_fkey"
            columns: ["survey_id"]
            isOneToOne: false
            referencedRelation: "event_surveys"
            referencedColumns: ["id"]
          },
        ]
      }
      event_surveys: {
        Row: {
          activa: boolean
          album_cover_image_url: string | null
          album_cta_label: string | null
          album_mensaje: string | null
          album_titulo: string | null
          album_url: string | null
          anonima: boolean
          created_at: string
          descripcion: string | null
          descuento_activo: boolean
          descuento_codigo_id: string | null
          descuento_cta_label: string | null
          descuento_evento_id: string | null
          descuento_mensaje: string | null
          descuento_porcentaje: number | null
          descuento_titulo: string | null
          descuento_url: string | null
          enviada_at: string | null
          enviada_por: string | null
          event_id: string
          fecha_envio_programada: string | null
          fecha_limite_respuesta: string | null
          id: string
          mostrar_album: boolean
          preguntas: NonNullable<Json>
          recipients_count: number | null
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          album_cover_image_url?: string | null
          album_cta_label?: string | null
          album_mensaje?: string | null
          album_titulo?: string | null
          album_url?: string | null
          anonima?: boolean
          created_at?: string
          descripcion?: string | null
          descuento_activo?: boolean
          descuento_codigo_id?: string | null
          descuento_cta_label?: string | null
          descuento_evento_id?: string | null
          descuento_mensaje?: string | null
          descuento_porcentaje?: number | null
          descuento_titulo?: string | null
          descuento_url?: string | null
          enviada_at?: string | null
          enviada_por?: string | null
          event_id: string
          fecha_envio_programada?: string | null
          fecha_limite_respuesta?: string | null
          id?: string
          mostrar_album?: boolean
          preguntas?: NonNullable<Json>
          recipients_count?: number | null
          titulo?: string
          updated_at?: string
        }
        Update: {
          activa?: boolean
          album_cover_image_url?: string | null
          album_cta_label?: string | null
          album_mensaje?: string | null
          album_titulo?: string | null
          album_url?: string | null
          anonima?: boolean
          created_at?: string
          descripcion?: string | null
          descuento_activo?: boolean
          descuento_codigo_id?: string | null
          descuento_cta_label?: string | null
          descuento_evento_id?: string | null
          descuento_mensaje?: string | null
          descuento_porcentaje?: number | null
          descuento_titulo?: string | null
          descuento_url?: string | null
          enviada_at?: string | null
          enviada_por?: string | null
          event_id?: string
          fecha_envio_programada?: string | null
          fecha_limite_respuesta?: string | null
          id?: string
          mostrar_album?: boolean
          preguntas?: NonNullable<Json>
          recipients_count?: number | null
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_surveys_descuento_codigo_id_fkey"
            columns: ["descuento_codigo_id"]
            isOneToOne: false
            referencedRelation: "descuentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_surveys_descuento_evento_id_fkey"
            columns: ["descuento_evento_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_surveys_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_waitlist_entries: {
        Row: {
          admin_notas: string | null
          admin_visto_at: string | null
          alumno_id: string | null
          contactado_at: string | null
          contactado_por: string | null
          converted_at: string | null
          converted_by: string | null
          converted_reservation_id: string | null
          created_at: string
          dni: string | null
          email: string
          estado: string
          event_id: string
          id: string
          nombre: string
          origen: string | null
          respuestas: NonNullable<Json>
          telefono: string | null
          updated_at: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          admin_notas?: string | null
          admin_visto_at?: string | null
          alumno_id?: string | null
          contactado_at?: string | null
          contactado_por?: string | null
          converted_at?: string | null
          converted_by?: string | null
          converted_reservation_id?: string | null
          created_at?: string
          dni?: string | null
          email: string
          estado?: string
          event_id: string
          id?: string
          nombre: string
          origen?: string | null
          respuestas?: NonNullable<Json>
          telefono?: string | null
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          admin_notas?: string | null
          admin_visto_at?: string | null
          alumno_id?: string | null
          contactado_at?: string | null
          contactado_por?: string | null
          converted_at?: string | null
          converted_by?: string | null
          converted_reservation_id?: string | null
          created_at?: string
          dni?: string | null
          email?: string
          estado?: string
          event_id?: string
          id?: string
          nombre?: string
          origen?: string | null
          respuestas?: NonNullable<Json>
          telefono?: string | null
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_waitlist_entries_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_waitlist_entries_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "event_waitlist_entries_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "event_waitlist_entries_converted_reservation_id_fkey"
            columns: ["converted_reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_waitlist_entries_converted_reservation_id_fkey"
            columns: ["converted_reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
          {
            foreignKeyName: "event_waitlist_entries_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          admin_alert_emails: string[]
          bloquear_cambios_despues_de_inicio: boolean
          created_at: string
          credito_valido_solo_en_evento: boolean
          currency: string
          date: string
          description: string | null
          dias_limite_cambio_alumno: number
          duration_days: number | null
          duration_nights: number | null
          end_date: string | null
          end_time: string | null
          estado_publicacion: string
          fecha_lanzamiento_comercial: string | null
          id: string
          image_url: string | null
          incluye: string[]
          is_active: boolean
          is_own_event: boolean
          level: string | null
          location: string | null
          max_capacity: number | null
          metadata: NonNullable<Json>
          no_incluye: string[]
          payment_mode: Database["public"]["Enums"]["event_payment_mode"]
          permite_cambio_paquete_alumno: boolean
          permitir_downgrade: boolean
          politica_precio_cambio: string
          precio_aviso_activo: boolean
          precio_aviso_hasta: string | null
          precio_aviso_texto: string | null
          precio_aviso_tipo: string
          price: number | null
          roadbook: Json | null
          same_day: boolean
          short_description: string | null
          show_public: boolean
          spots_taken: number
          start_time: string | null
          status: string
          title: string
          type: Database["public"]["Enums"]["event_type"]
          updated_at: string
          visible_to_students: boolean
          waitlist_habilitada: boolean
          waitlist_mensaje: string | null
          waitlist_questions: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          admin_alert_emails?: string[]
          bloquear_cambios_despues_de_inicio?: boolean
          created_at?: string
          credito_valido_solo_en_evento?: boolean
          currency?: string
          date: string
          description?: string | null
          dias_limite_cambio_alumno?: number
          duration_days?: number | null
          duration_nights?: number | null
          end_date?: string | null
          end_time?: string | null
          estado_publicacion?: string
          fecha_lanzamiento_comercial?: string | null
          id?: string
          image_url?: string | null
          incluye?: string[]
          is_active?: boolean
          is_own_event?: boolean
          level?: string | null
          location?: string | null
          max_capacity?: number | null
          metadata?: NonNullable<Json>
          no_incluye?: string[]
          payment_mode?: Database["public"]["Enums"]["event_payment_mode"]
          permite_cambio_paquete_alumno?: boolean
          permitir_downgrade?: boolean
          politica_precio_cambio?: string
          precio_aviso_activo?: boolean
          precio_aviso_hasta?: string | null
          precio_aviso_texto?: string | null
          precio_aviso_tipo?: string
          price?: number | null
          roadbook?: Json | null
          same_day?: boolean
          short_description?: string | null
          show_public?: boolean
          spots_taken?: number
          start_time?: string | null
          status?: string
          title: string
          type?: Database["public"]["Enums"]["event_type"]
          updated_at?: string
          visible_to_students?: boolean
          waitlist_habilitada?: boolean
          waitlist_mensaje?: string | null
          waitlist_questions?: NonNullable<Json>
        }
        Update: {
          admin_alert_emails?: string[]
          bloquear_cambios_despues_de_inicio?: boolean
          created_at?: string
          credito_valido_solo_en_evento?: boolean
          currency?: string
          date?: string
          description?: string | null
          dias_limite_cambio_alumno?: number
          duration_days?: number | null
          duration_nights?: number | null
          end_date?: string | null
          end_time?: string | null
          estado_publicacion?: string
          fecha_lanzamiento_comercial?: string | null
          id?: string
          image_url?: string | null
          incluye?: string[]
          is_active?: boolean
          is_own_event?: boolean
          level?: string | null
          location?: string | null
          max_capacity?: number | null
          metadata?: NonNullable<Json>
          no_incluye?: string[]
          payment_mode?: Database["public"]["Enums"]["event_payment_mode"]
          permite_cambio_paquete_alumno?: boolean
          permitir_downgrade?: boolean
          politica_precio_cambio?: string
          precio_aviso_activo?: boolean
          precio_aviso_hasta?: string | null
          precio_aviso_texto?: string | null
          precio_aviso_tipo?: string
          price?: number | null
          roadbook?: Json | null
          same_day?: boolean
          short_description?: string | null
          show_public?: boolean
          spots_taken?: number
          start_time?: string | null
          status?: string
          title?: string
          type?: Database["public"]["Enums"]["event_type"]
          updated_at?: string
          visible_to_students?: boolean
          waitlist_habilitada?: boolean
          waitlist_mensaje?: string | null
          waitlist_questions?: NonNullable<Json>
        }
        Relationships: []
      }
      extra_night_changes: {
        Row: {
          accion: string
          actor_email: string | null
          actor_user_id: string | null
          addon_anterior_id: string | null
          addon_nuevo_id: string | null
          created_at: string
          event_id: string
          id: string
          nota: string | null
          origen: string
          pairing_id: string | null
          partner_reservation_id: string | null
          reservation_id: string
          subtotal_anterior: number | null
          subtotal_nuevo: number | null
          timing_anterior: string | null
          timing_nuevo: string | null
        }
        ComputedFields: never
        Insert: {
          accion: string
          actor_email?: string | null
          actor_user_id?: string | null
          addon_anterior_id?: string | null
          addon_nuevo_id?: string | null
          created_at?: string
          event_id: string
          id?: string
          nota?: string | null
          origen: string
          pairing_id?: string | null
          partner_reservation_id?: string | null
          reservation_id: string
          subtotal_anterior?: number | null
          subtotal_nuevo?: number | null
          timing_anterior?: string | null
          timing_nuevo?: string | null
        }
        Update: {
          accion?: string
          actor_email?: string | null
          actor_user_id?: string | null
          addon_anterior_id?: string | null
          addon_nuevo_id?: string | null
          created_at?: string
          event_id?: string
          id?: string
          nota?: string | null
          origen?: string
          pairing_id?: string | null
          partner_reservation_id?: string | null
          reservation_id?: string
          subtotal_anterior?: number | null
          subtotal_nuevo?: number | null
          timing_anterior?: string | null
          timing_nuevo?: string | null
        }
        Relationships: []
      }
      extra_night_pairings: {
        Row: {
          addon_id: string
          created_at: string
          estado: string
          event_id: string
          id: string
          noche_timing: string
          nota: string | null
          origen: string
          partner_reservation_id: string | null
          requested_by: string | null
          reservation_id: string
          resolved_at: string | null
          resolved_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          addon_id: string
          created_at?: string
          estado: string
          event_id: string
          id?: string
          noche_timing: string
          nota?: string | null
          origen?: string
          partner_reservation_id?: string | null
          requested_by?: string | null
          reservation_id: string
          resolved_at?: string | null
          resolved_by?: string | null
          updated_at?: string
        }
        Update: {
          addon_id?: string
          created_at?: string
          estado?: string
          event_id?: string
          id?: string
          noche_timing?: string
          nota?: string | null
          origen?: string
          partner_reservation_id?: string | null
          requested_by?: string | null
          reservation_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "extra_night_pairings_addon_id_fkey"
            columns: ["addon_id"]
            isOneToOne: false
            referencedRelation: "event_addons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_night_pairings_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_night_pairings_partner_reservation_id_fkey"
            columns: ["partner_reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_night_pairings_partner_reservation_id_fkey"
            columns: ["partner_reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
          {
            foreignKeyName: "extra_night_pairings_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extra_night_pairings_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      factura_refacturaciones: {
        Row: {
          created_at: string
          created_by: string | null
          factura_origen_id: string
          factura_reemplazo_id: string | null
          id: string
          items: NonNullable<Json>
          motivo: string | null
          nc_idempotency_key: string
          nota_credito_id: string | null
          reemplazo_creado_at: string | null
          reemplazo_creado_por: string | null
          total_centavos: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          factura_origen_id: string
          factura_reemplazo_id?: string | null
          id?: string
          items: NonNullable<Json>
          motivo?: string | null
          nc_idempotency_key?: string
          nota_credito_id?: string | null
          reemplazo_creado_at?: string | null
          reemplazo_creado_por?: string | null
          total_centavos: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          factura_origen_id?: string
          factura_reemplazo_id?: string | null
          id?: string
          items?: NonNullable<Json>
          motivo?: string | null
          nc_idempotency_key?: string
          nota_credito_id?: string | null
          reemplazo_creado_at?: string | null
          reemplazo_creado_por?: string | null
          total_centavos?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "factura_refacturaciones_factura_origen_id_fkey"
            columns: ["factura_origen_id"]
            isOneToOne: false
            referencedRelation: "facturas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "factura_refacturaciones_factura_reemplazo_id_fkey"
            columns: ["factura_reemplazo_id"]
            isOneToOne: false
            referencedRelation: "facturas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "factura_refacturaciones_nota_credito_id_fkey"
            columns: ["nota_credito_id"]
            isOneToOne: false
            referencedRelation: "notas_credito"
            referencedColumns: ["id"]
          },
        ]
      }
      facturacion_auto_log: {
        Row: {
          cola_id: string | null
          created_at: string
          detalle: Json | null
          evento: string
          factura_id: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          cola_id?: string | null
          created_at?: string
          detalle?: Json | null
          evento: string
          factura_id?: string | null
          id?: string
        }
        Update: {
          cola_id?: string | null
          created_at?: string
          detalle?: Json | null
          evento?: string
          factura_id?: string | null
          id?: string
        }
        Relationships: []
      }
      facturacion_cola: {
        Row: {
          alumno_id: string | null
          auto_estado: string
          auto_intentos: number
          auto_lock_at: string | null
          auto_motivo: string | null
          auto_proximo_intento_at: string | null
          auto_reevaluar_at: string | null
          auto_ultimo_error: string | null
          auto_ultimo_intento_at: string | null
          circuito: string
          cliente_cuit: string | null
          cliente_nombre: string | null
          concepto: string
          created_at: string
          cuenta_mp_id: string | null
          emisor_id: string | null
          emisor_origen: string | null
          emisor_override_at: string | null
          emisor_override_id: string | null
          emisor_override_motivo: string | null
          emisor_override_por: string | null
          emisor_resuelto_id: string | null
          estado: string
          excluida_facturacion: boolean
          exclusion_at: string | null
          exclusion_por: string | null
          factura_id: string | null
          fecha_comprobante: string | null
          id: string
          ingreso: string
          metodo_pago: string | null
          moneda: string
          monto: number
          motivo_arrastre: string | null
          notas: string | null
          origen_registro: string | null
          pagado_at: string
          pago_id: string
          periodo_operativo: string
          periodo_pago: string
          referencia_id: string
          referencia_tipo: string
          reinclusion_at: string | null
          reinclusion_por: string | null
          segmento: string | null
          servicio_desde: string | null
          servicio_hasta: string | null
          source: string
          updated_at: string
          _fact_cola_evaluar: {
            alumno_id: string | null
            auto_estado: string
            auto_intentos: number
            auto_lock_at: string | null
            auto_motivo: string | null
            auto_proximo_intento_at: string | null
            auto_reevaluar_at: string | null
            auto_ultimo_error: string | null
            auto_ultimo_intento_at: string | null
            circuito: string
            cliente_cuit: string | null
            cliente_nombre: string | null
            concepto: string
            created_at: string
            cuenta_mp_id: string | null
            emisor_id: string | null
            emisor_origen: string | null
            emisor_override_at: string | null
            emisor_override_id: string | null
            emisor_override_motivo: string | null
            emisor_override_por: string | null
            emisor_resuelto_id: string | null
            estado: string
            excluida_facturacion: boolean
            exclusion_at: string | null
            exclusion_por: string | null
            factura_id: string | null
            fecha_comprobante: string | null
            id: string
            ingreso: string
            metodo_pago: string | null
            moneda: string
            monto: number
            motivo_arrastre: string | null
            notas: string | null
            origen_registro: string | null
            pagado_at: string
            pago_id: string
            periodo_operativo: string
            periodo_pago: string
            referencia_id: string
            referencia_tipo: string
            reinclusion_at: string | null
            reinclusion_por: string | null
            segmento: string | null
            servicio_desde: string | null
            servicio_hasta: string | null
            source: string
            updated_at: string
          } | null
        }
        ComputedFields: "_fact_cola_evaluar"
        Insert: {
          alumno_id?: string | null
          auto_estado?: string
          auto_intentos?: number
          auto_lock_at?: string | null
          auto_motivo?: string | null
          auto_proximo_intento_at?: string | null
          auto_reevaluar_at?: string | null
          auto_ultimo_error?: string | null
          auto_ultimo_intento_at?: string | null
          circuito?: string
          cliente_cuit?: string | null
          cliente_nombre?: string | null
          concepto: string
          created_at?: string
          cuenta_mp_id?: string | null
          emisor_id?: string | null
          emisor_origen?: string | null
          emisor_override_at?: string | null
          emisor_override_id?: string | null
          emisor_override_motivo?: string | null
          emisor_override_por?: string | null
          emisor_resuelto_id?: string | null
          estado?: string
          excluida_facturacion?: boolean
          exclusion_at?: string | null
          exclusion_por?: string | null
          factura_id?: string | null
          fecha_comprobante?: string | null
          id?: string
          ingreso?: string
          metodo_pago?: string | null
          moneda?: string
          monto: number
          motivo_arrastre?: string | null
          notas?: string | null
          origen_registro?: string | null
          pagado_at: string
          pago_id: string
          periodo_operativo: string
          periodo_pago: string
          referencia_id: string
          referencia_tipo: string
          reinclusion_at?: string | null
          reinclusion_por?: string | null
          segmento?: string | null
          servicio_desde?: string | null
          servicio_hasta?: string | null
          source: string
          updated_at?: string
        }
        Update: {
          alumno_id?: string | null
          auto_estado?: string
          auto_intentos?: number
          auto_lock_at?: string | null
          auto_motivo?: string | null
          auto_proximo_intento_at?: string | null
          auto_reevaluar_at?: string | null
          auto_ultimo_error?: string | null
          auto_ultimo_intento_at?: string | null
          circuito?: string
          cliente_cuit?: string | null
          cliente_nombre?: string | null
          concepto?: string
          created_at?: string
          cuenta_mp_id?: string | null
          emisor_id?: string | null
          emisor_origen?: string | null
          emisor_override_at?: string | null
          emisor_override_id?: string | null
          emisor_override_motivo?: string | null
          emisor_override_por?: string | null
          emisor_resuelto_id?: string | null
          estado?: string
          excluida_facturacion?: boolean
          exclusion_at?: string | null
          exclusion_por?: string | null
          factura_id?: string | null
          fecha_comprobante?: string | null
          id?: string
          ingreso?: string
          metodo_pago?: string | null
          moneda?: string
          monto?: number
          motivo_arrastre?: string | null
          notas?: string | null
          origen_registro?: string | null
          pagado_at?: string
          pago_id?: string
          periodo_operativo?: string
          periodo_pago?: string
          referencia_id?: string
          referencia_tipo?: string
          reinclusion_at?: string | null
          reinclusion_por?: string | null
          segmento?: string | null
          servicio_desde?: string | null
          servicio_hasta?: string | null
          source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "facturacion_cola_emisor_id_fkey"
            columns: ["emisor_id"]
            isOneToOne: false
            referencedRelation: "emisor_facturado_anual"
            referencedColumns: ["emisor_id"]
          },
          {
            foreignKeyName: "facturacion_cola_emisor_id_fkey"
            columns: ["emisor_id"]
            isOneToOne: false
            referencedRelation: "emisores_fiscales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "facturacion_cola_emisor_override_id_fkey"
            columns: ["emisor_override_id"]
            isOneToOne: false
            referencedRelation: "emisor_facturado_anual"
            referencedColumns: ["emisor_id"]
          },
          {
            foreignKeyName: "facturacion_cola_emisor_override_id_fkey"
            columns: ["emisor_override_id"]
            isOneToOne: false
            referencedRelation: "emisores_fiscales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "facturacion_cola_emisor_resuelto_id_fkey"
            columns: ["emisor_resuelto_id"]
            isOneToOne: false
            referencedRelation: "emisor_facturado_anual"
            referencedColumns: ["emisor_id"]
          },
          {
            foreignKeyName: "facturacion_cola_emisor_resuelto_id_fkey"
            columns: ["emisor_resuelto_id"]
            isOneToOne: false
            referencedRelation: "emisores_fiscales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "facturacion_cola_factura_id_fkey"
            columns: ["factura_id"]
            isOneToOne: false
            referencedRelation: "facturas"
            referencedColumns: ["id"]
          },
        ]
      }
      facturacion_cola_exclusion_log: {
        Row: {
          accion: string
          cola_id: string
          fecha: string
          id: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          accion: string
          cola_id: string
          fecha?: string
          id?: string
          usuario_id: string
        }
        Update: {
          accion?: string
          cola_id?: string
          fecha?: string
          id?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "facturacion_cola_exclusion_log_cola_id_fkey"
            columns: ["cola_id"]
            isOneToOne: false
            referencedRelation: "facturacion_cola"
            referencedColumns: ["id"]
          },
        ]
      }
      facturacion_medio_cuenta: {
        Row: {
          created_at: string
          cuenta_mp_id: string | null
          emisor_fiscal_id: string | null
          metodo_pago: string
          notas: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          cuenta_mp_id?: string | null
          emisor_fiscal_id?: string | null
          metodo_pago: string
          notas?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          cuenta_mp_id?: string | null
          emisor_fiscal_id?: string | null
          metodo_pago?: string
          notas?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "facturacion_medio_cuenta_cuenta_mp_id_fkey"
            columns: ["cuenta_mp_id"]
            isOneToOne: false
            referencedRelation: "cuentas_mp"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "facturacion_medio_cuenta_emisor_fiscal_id_fkey"
            columns: ["emisor_fiscal_id"]
            isOneToOne: false
            referencedRelation: "emisor_facturado_anual"
            referencedColumns: ["emisor_id"]
          },
          {
            foreignKeyName: "facturacion_medio_cuenta_emisor_fiscal_id_fkey"
            columns: ["emisor_fiscal_id"]
            isOneToOne: false
            referencedRelation: "emisores_fiscales"
            referencedColumns: ["id"]
          },
        ]
      }
      facturacion_worker_config: {
        Row: {
          created_at: string
          id: number
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          token?: string
        }
        Update: {
          created_at?: string
          id?: number
          token?: string
        }
        Relationships: []
      }
      facturas: {
        Row: {
          alumno_id: string | null
          cae: string | null
          cae_vencimiento: string | null
          cbte_esperado_nro: number | null
          cbte_esperado_pto: number | null
          cbte_esperado_tipo: number | null
          cliente_cuit: string | null
          cliente_nombre: string
          concepto: string
          condicion_fiscal: string
          created_at: string
          cuenta_mp_id: string | null
          email_enviado_at: string | null
          emision_intentos: number
          emision_lock_at: string | null
          emisor_id: string | null
          error_detalle: string | null
          estado: string
          facturacion_cola_id: string | null
          fecha_comprobante: string | null
          fecha_emision: string | null
          id: string
          letra_comprobante: string | null
          metodo_pago: string | null
          moneda: string
          monto: number
          numero_comprobante: string | null
          origen_registro: string | null
          pdf_generated_at: string | null
          pdf_path: string | null
          recuperacion_estado: string | null
          referencia_id: string | null
          referencia_tipo: string
          segmento: string | null
          servicio_desde: string | null
          servicio_hasta: string | null
          tipo_comprobante: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          cae?: string | null
          cae_vencimiento?: string | null
          cbte_esperado_nro?: number | null
          cbte_esperado_pto?: number | null
          cbte_esperado_tipo?: number | null
          cliente_cuit?: string | null
          cliente_nombre: string
          concepto: string
          condicion_fiscal?: string
          created_at?: string
          cuenta_mp_id?: string | null
          email_enviado_at?: string | null
          emision_intentos?: number
          emision_lock_at?: string | null
          emisor_id?: string | null
          error_detalle?: string | null
          estado?: string
          facturacion_cola_id?: string | null
          fecha_comprobante?: string | null
          fecha_emision?: string | null
          id?: string
          letra_comprobante?: string | null
          metodo_pago?: string | null
          moneda?: string
          monto: number
          numero_comprobante?: string | null
          origen_registro?: string | null
          pdf_generated_at?: string | null
          pdf_path?: string | null
          recuperacion_estado?: string | null
          referencia_id?: string | null
          referencia_tipo?: string
          segmento?: string | null
          servicio_desde?: string | null
          servicio_hasta?: string | null
          tipo_comprobante?: number | null
          updated_at?: string
        }
        Update: {
          alumno_id?: string | null
          cae?: string | null
          cae_vencimiento?: string | null
          cbte_esperado_nro?: number | null
          cbte_esperado_pto?: number | null
          cbte_esperado_tipo?: number | null
          cliente_cuit?: string | null
          cliente_nombre?: string
          concepto?: string
          condicion_fiscal?: string
          created_at?: string
          cuenta_mp_id?: string | null
          email_enviado_at?: string | null
          emision_intentos?: number
          emision_lock_at?: string | null
          emisor_id?: string | null
          error_detalle?: string | null
          estado?: string
          facturacion_cola_id?: string | null
          fecha_comprobante?: string | null
          fecha_emision?: string | null
          id?: string
          letra_comprobante?: string | null
          metodo_pago?: string | null
          moneda?: string
          monto?: number
          numero_comprobante?: string | null
          origen_registro?: string | null
          pdf_generated_at?: string | null
          pdf_path?: string | null
          recuperacion_estado?: string | null
          referencia_id?: string | null
          referencia_tipo?: string
          segmento?: string | null
          servicio_desde?: string | null
          servicio_hasta?: string | null
          tipo_comprobante?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "facturas_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "facturas_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "facturas_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "facturas_cuenta_mp_id_fkey"
            columns: ["cuenta_mp_id"]
            isOneToOne: false
            referencedRelation: "cuentas_mp"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "facturas_emisor_id_fkey"
            columns: ["emisor_id"]
            isOneToOne: false
            referencedRelation: "emisor_facturado_anual"
            referencedColumns: ["emisor_id"]
          },
          {
            foreignKeyName: "facturas_emisor_id_fkey"
            columns: ["emisor_id"]
            isOneToOne: false
            referencedRelation: "emisores_fiscales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "facturas_facturacion_cola_id_fkey"
            columns: ["facturacion_cola_id"]
            isOneToOne: false
            referencedRelation: "facturacion_cola"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback_coach: {
        Row: {
          alumno_id: string
          coach_id: string
          coach_id_secundario: string | null
          comentario: string
          created_at: string
          entrenamiento_id: string | null
          fecha: string
          id: string
          origen: string | null
          origen_nota_id: string | null
          tipo: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          coach_id: string
          coach_id_secundario?: string | null
          comentario: string
          created_at?: string
          entrenamiento_id?: string | null
          fecha?: string
          id?: string
          origen?: string | null
          origen_nota_id?: string | null
          tipo?: string | null
          updated_at?: string
        }
        Update: {
          alumno_id?: string
          coach_id?: string
          coach_id_secundario?: string | null
          comentario?: string
          created_at?: string
          entrenamiento_id?: string | null
          fecha?: string
          id?: string
          origen?: string | null
          origen_nota_id?: string | null
          tipo?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "feedback_coach_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_coach_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "feedback_coach_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "feedback_coach_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_coach_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_coach_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
          {
            foreignKeyName: "feedback_coach_coach_id_secundario_fkey"
            columns: ["coach_id_secundario"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_coach_coach_id_secundario_fkey"
            columns: ["coach_id_secundario"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_coach_coach_id_secundario_fkey"
            columns: ["coach_id_secundario"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
          {
            foreignKeyName: "feedback_coach_entrenamiento_id_fkey"
            columns: ["entrenamiento_id"]
            isOneToOne: false
            referencedRelation: "entrenamientos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_coach_origen_nota_id_fkey"
            columns: ["origen_nota_id"]
            isOneToOne: false
            referencedRelation: "alumno_evaluaciones_coach_notas"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_historical_documents: {
        Row: {
          cae: string | null
          clase: string
          cliente_doc_nro: string | null
          cliente_doc_tipo: string | null
          cliente_nombre: string | null
          created_at: string
          emisor_id: string
          fecha_emision: string
          id: string
          import_batch_id: string
          importe_total: number
          letra: string
          moneda: string
          numero_comprobante: number
          origen: string
          punto_venta: number
          source_row_number: number | null
          tipo_comprobante: number
        }
        ComputedFields: never
        Insert: {
          cae?: string | null
          clase: string
          cliente_doc_nro?: string | null
          cliente_doc_tipo?: string | null
          cliente_nombre?: string | null
          created_at?: string
          emisor_id: string
          fecha_emision: string
          id?: string
          import_batch_id: string
          importe_total: number
          letra: string
          moneda?: string
          numero_comprobante: number
          origen?: string
          punto_venta: number
          source_row_number?: number | null
          tipo_comprobante: number
        }
        Update: {
          cae?: string | null
          clase?: string
          cliente_doc_nro?: string | null
          cliente_doc_tipo?: string | null
          cliente_nombre?: string | null
          created_at?: string
          emisor_id?: string
          fecha_emision?: string
          id?: string
          import_batch_id?: string
          importe_total?: number
          letra?: string
          moneda?: string
          numero_comprobante?: number
          origen?: string
          punto_venta?: number
          source_row_number?: number | null
          tipo_comprobante?: number
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_historical_documents_emisor_id_fkey"
            columns: ["emisor_id"]
            isOneToOne: false
            referencedRelation: "emisor_facturado_anual"
            referencedColumns: ["emisor_id"]
          },
          {
            foreignKeyName: "fiscal_historical_documents_emisor_id_fkey"
            columns: ["emisor_id"]
            isOneToOne: false
            referencedRelation: "emisores_fiscales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_historical_documents_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "fiscal_import_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_import_batches: {
        Row: {
          created_at: string
          created_by: string | null
          emisor_id: string
          id: string
          imported_documents: number
          imported_facturas_total: number
          imported_neto_fiscal: number
          imported_notas_credito_total: number
          skipped_app_documents: number
          skipped_historical_documents: number
          source_cuit: string
          source_facturas_total: number
          source_filename: string
          source_neto_fiscal: number
          source_notas_credito_total: number
          source_total_documents: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          emisor_id: string
          id?: string
          imported_documents?: number
          imported_facturas_total?: number
          imported_neto_fiscal?: number
          imported_notas_credito_total?: number
          skipped_app_documents?: number
          skipped_historical_documents?: number
          source_cuit: string
          source_facturas_total?: number
          source_filename: string
          source_neto_fiscal?: number
          source_notas_credito_total?: number
          source_total_documents?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          emisor_id?: string
          id?: string
          imported_documents?: number
          imported_facturas_total?: number
          imported_neto_fiscal?: number
          imported_notas_credito_total?: number
          skipped_app_documents?: number
          skipped_historical_documents?: number
          source_cuit?: string
          source_facturas_total?: number
          source_filename?: string
          source_neto_fiscal?: number
          source_notas_credito_total?: number
          source_total_documents?: number
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_import_batches_emisor_id_fkey"
            columns: ["emisor_id"]
            isOneToOne: false
            referencedRelation: "emisor_facturado_anual"
            referencedColumns: ["emisor_id"]
          },
          {
            foreignKeyName: "fiscal_import_batches_emisor_id_fkey"
            columns: ["emisor_id"]
            isOneToOne: false
            referencedRelation: "emisores_fiscales"
            referencedColumns: ["id"]
          },
        ]
      }
      gasto_categorias: {
        Row: {
          activa: boolean
          archivada_at: string | null
          created_at: string
          id: string
          nombre: string
          orden: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          archivada_at?: string | null
          created_at?: string
          id?: string
          nombre: string
          orden?: number
          updated_at?: string
        }
        Update: {
          activa?: boolean
          archivada_at?: string | null
          created_at?: string
          id?: string
          nombre?: string
          orden?: number
          updated_at?: string
        }
        Relationships: []
      }
      gasto_reglas_categoria: {
        Row: {
          activa: boolean
          campo: string
          categoria_id: string
          created_at: string
          created_by: string | null
          id: string
          nombre: string | null
          patron: string
          prioridad: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          campo?: string
          categoria_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          nombre?: string | null
          patron: string
          prioridad?: number
          updated_at?: string
        }
        Update: {
          activa?: boolean
          campo?: string
          categoria_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          nombre?: string | null
          patron?: string
          prioridad?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gasto_reglas_categoria_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "gasto_categorias"
            referencedColumns: ["id"]
          },
        ]
      }
      gastos: {
        Row: {
          alumno_id: string | null
          categoria: string
          categoria_asignada_at: string | null
          categoria_asignada_por: string | null
          categoria_id: string | null
          categoria_origen: string
          categoria_regla_id: string | null
          created_at: string
          descripcion: string
          estado_conciliacion: string
          event_id: string | null
          fecha: string
          forma_pago: string
          frecuencia: string | null
          id: string
          liquidacion_id: string | null
          moneda: string
          monto: number
          mp_external_reference: string | null
          mp_payment_id: string | null
          mp_status: string | null
          notas: string | null
          origen_registro: string
          proveedor: string | null
          recurrente: boolean
          registrado_por: string | null
          reservation_id: string | null
          subcategoria: string | null
          tipo_egreso: string
          unidad_negocio: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          categoria?: string
          categoria_asignada_at?: string | null
          categoria_asignada_por?: string | null
          categoria_id?: string | null
          categoria_origen?: string
          categoria_regla_id?: string | null
          created_at?: string
          descripcion: string
          estado_conciliacion?: string
          event_id?: string | null
          fecha?: string
          forma_pago?: string
          frecuencia?: string | null
          id?: string
          liquidacion_id?: string | null
          moneda?: string
          monto: number
          mp_external_reference?: string | null
          mp_payment_id?: string | null
          mp_status?: string | null
          notas?: string | null
          origen_registro?: string
          proveedor?: string | null
          recurrente?: boolean
          registrado_por?: string | null
          reservation_id?: string | null
          subcategoria?: string | null
          tipo_egreso?: string
          unidad_negocio?: string
          updated_at?: string
        }
        Update: {
          alumno_id?: string | null
          categoria?: string
          categoria_asignada_at?: string | null
          categoria_asignada_por?: string | null
          categoria_id?: string | null
          categoria_origen?: string
          categoria_regla_id?: string | null
          created_at?: string
          descripcion?: string
          estado_conciliacion?: string
          event_id?: string | null
          fecha?: string
          forma_pago?: string
          frecuencia?: string | null
          id?: string
          liquidacion_id?: string | null
          moneda?: string
          monto?: number
          mp_external_reference?: string | null
          mp_payment_id?: string | null
          mp_status?: string | null
          notas?: string | null
          origen_registro?: string
          proveedor?: string | null
          recurrente?: boolean
          registrado_por?: string | null
          reservation_id?: string | null
          subcategoria?: string | null
          tipo_egreso?: string
          unidad_negocio?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gastos_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "gastos_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "gastos_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "gasto_categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_categoria_regla_fk"
            columns: ["categoria_regla_id"]
            isOneToOne: false
            referencedRelation: "gasto_reglas_categoria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_liquidacion_id_fkey"
            columns: ["liquidacion_id"]
            isOneToOne: false
            referencedRelation: "liquidaciones_mensuales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      gastos_deuda_movimientos: {
        Row: {
          concepto: string | null
          creado_por: string | null
          created_at: string
          ejecucion_id: string | null
          fecha: string
          forma_pago: string | null
          gasto_id: string | null
          id: string
          moneda: string
          monto: number
          notas: string | null
          recurrente_id: string
          tipo: Database["public"]["Enums"]["gasto_deuda_tipo"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          concepto?: string | null
          creado_por?: string | null
          created_at?: string
          ejecucion_id?: string | null
          fecha?: string
          forma_pago?: string | null
          gasto_id?: string | null
          id?: string
          moneda?: string
          monto: number
          notas?: string | null
          recurrente_id: string
          tipo: Database["public"]["Enums"]["gasto_deuda_tipo"]
          updated_at?: string
        }
        Update: {
          concepto?: string | null
          creado_por?: string | null
          created_at?: string
          ejecucion_id?: string | null
          fecha?: string
          forma_pago?: string | null
          gasto_id?: string | null
          id?: string
          moneda?: string
          monto?: number
          notas?: string | null
          recurrente_id?: string
          tipo?: Database["public"]["Enums"]["gasto_deuda_tipo"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gastos_deuda_movimientos_ejecucion_id_fkey"
            columns: ["ejecucion_id"]
            isOneToOne: false
            referencedRelation: "gastos_ejecuciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_deuda_movimientos_gasto_id_fkey"
            columns: ["gasto_id"]
            isOneToOne: false
            referencedRelation: "gastos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_deuda_movimientos_recurrente_id_fkey"
            columns: ["recurrente_id"]
            isOneToOne: false
            referencedRelation: "gastos_recurrentes"
            referencedColumns: ["id"]
          },
        ]
      }
      gastos_ejecucion_pagos: {
        Row: {
          created_at: string
          ejecucion_id: string
          es_excedente: boolean
          fecha: string
          forma_pago: string
          gasto_id: string | null
          id: string
          monto: number
          motivo_excedente: string | null
          notas: string | null
          pagado_por: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ejecucion_id: string
          es_excedente?: boolean
          fecha: string
          forma_pago: string
          gasto_id?: string | null
          id?: string
          monto: number
          motivo_excedente?: string | null
          notas?: string | null
          pagado_por?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          ejecucion_id?: string
          es_excedente?: boolean
          fecha?: string
          forma_pago?: string
          gasto_id?: string | null
          id?: string
          monto?: number
          motivo_excedente?: string | null
          notas?: string | null
          pagado_por?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gastos_ejecucion_pagos_ejecucion_id_fkey"
            columns: ["ejecucion_id"]
            isOneToOne: false
            referencedRelation: "gastos_ejecuciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_ejecucion_pagos_gasto_id_fkey"
            columns: ["gasto_id"]
            isOneToOne: false
            referencedRelation: "gastos"
            referencedColumns: ["id"]
          },
        ]
      }
      gastos_ejecuciones: {
        Row: {
          created_at: string
          estado: Database["public"]["Enums"]["gasto_ejecucion_estado"]
          event_id: string | null
          fecha_pago: string | null
          fecha_vencimiento: string | null
          forma_pago: string | null
          gasto_id: string | null
          id: string
          mes: string
          moneda: string
          monto_pagado: number | null
          monto_previsto: number
          notas: string | null
          pagado_por: string | null
          recurrente_id: string | null
          unidad_negocio: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          estado?: Database["public"]["Enums"]["gasto_ejecucion_estado"]
          event_id?: string | null
          fecha_pago?: string | null
          fecha_vencimiento?: string | null
          forma_pago?: string | null
          gasto_id?: string | null
          id?: string
          mes: string
          moneda?: string
          monto_pagado?: number | null
          monto_previsto?: number
          notas?: string | null
          pagado_por?: string | null
          recurrente_id?: string | null
          unidad_negocio?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          estado?: Database["public"]["Enums"]["gasto_ejecucion_estado"]
          event_id?: string | null
          fecha_pago?: string | null
          fecha_vencimiento?: string | null
          forma_pago?: string | null
          gasto_id?: string | null
          id?: string
          mes?: string
          moneda?: string
          monto_pagado?: number | null
          monto_previsto?: number
          notas?: string | null
          pagado_por?: string | null
          recurrente_id?: string | null
          unidad_negocio?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gastos_ejecuciones_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_ejecuciones_gasto_id_fkey"
            columns: ["gasto_id"]
            isOneToOne: false
            referencedRelation: "gastos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_ejecuciones_recurrente_id_fkey"
            columns: ["recurrente_id"]
            isOneToOne: false
            referencedRelation: "gastos_recurrentes"
            referencedColumns: ["id"]
          },
        ]
      }
      gastos_mp_webhook_log: {
        Row: {
          created_at: string
          decision: string | null
          error: string | null
          gasto_id: string | null
          http_status: number | null
          id: string
          mp_event_type: string | null
          mp_payment_id: string | null
          mp_payment_raw: Json | null
          raw_body: Json | null
          raw_headers: Json | null
          signature_valid: boolean | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decision?: string | null
          error?: string | null
          gasto_id?: string | null
          http_status?: number | null
          id?: string
          mp_event_type?: string | null
          mp_payment_id?: string | null
          mp_payment_raw?: Json | null
          raw_body?: Json | null
          raw_headers?: Json | null
          signature_valid?: boolean | null
        }
        Update: {
          created_at?: string
          decision?: string | null
          error?: string | null
          gasto_id?: string | null
          http_status?: number | null
          id?: string
          mp_event_type?: string | null
          mp_payment_id?: string | null
          mp_payment_raw?: Json | null
          raw_body?: Json | null
          raw_headers?: Json | null
          signature_valid?: boolean | null
        }
        Relationships: []
      }
      gastos_recurrentes: {
        Row: {
          activo: boolean
          ambito: Database["public"]["Enums"]["gasto_ambito"]
          archivado_at: string | null
          archivado_por: string | null
          categoria: string
          concepto: string
          created_at: string
          dia_vencimiento: number | null
          event_id: string | null
          forma_pago_default: string | null
          frecuencia: Database["public"]["Enums"]["gasto_frecuencia"]
          id: string
          meses_aplicables: number[] | null
          modalidad_pago: string
          moneda: string
          monto_estimado: number
          notas: string | null
          proveedor: string | null
          responsable: string | null
          tipo: string
          unidad_negocio: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          ambito?: Database["public"]["Enums"]["gasto_ambito"]
          archivado_at?: string | null
          archivado_por?: string | null
          categoria: string
          concepto: string
          created_at?: string
          dia_vencimiento?: number | null
          event_id?: string | null
          forma_pago_default?: string | null
          frecuencia?: Database["public"]["Enums"]["gasto_frecuencia"]
          id?: string
          meses_aplicables?: number[] | null
          modalidad_pago?: string
          moneda?: string
          monto_estimado?: number
          notas?: string | null
          proveedor?: string | null
          responsable?: string | null
          tipo?: string
          unidad_negocio?: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          ambito?: Database["public"]["Enums"]["gasto_ambito"]
          archivado_at?: string | null
          archivado_por?: string | null
          categoria?: string
          concepto?: string
          created_at?: string
          dia_vencimiento?: number | null
          event_id?: string | null
          forma_pago_default?: string | null
          frecuencia?: Database["public"]["Enums"]["gasto_frecuencia"]
          id?: string
          meses_aplicables?: number[] | null
          modalidad_pago?: string
          moneda?: string
          monto_estimado?: number
          notas?: string | null
          proveedor?: string | null
          responsable?: string | null
          tipo?: string
          unidad_negocio?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gastos_recurrentes_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      grupo_familiar: {
        Row: {
          created_at: string
          id: string
          nombre: string
          notas: string | null
          titular_alumno_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          nombre: string
          notas?: string | null
          titular_alumno_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          nombre?: string
          notas?: string | null
          titular_alumno_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "grupo_familiar_titular_alumno_id_fkey"
            columns: ["titular_alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grupo_familiar_titular_alumno_id_fkey"
            columns: ["titular_alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "grupo_familiar_titular_alumno_id_fkey"
            columns: ["titular_alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      grupo_familiar_miembros: {
        Row: {
          alumno_id: string
          created_at: string
          grupo_id: string
          id: string
          recibe_descuento: boolean
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          created_at?: string
          grupo_id: string
          id?: string
          recibe_descuento?: boolean
        }
        Update: {
          alumno_id?: string
          created_at?: string
          grupo_id?: string
          id?: string
          recibe_descuento?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "grupo_familiar_miembros_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grupo_familiar_miembros_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "grupo_familiar_miembros_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "grupo_familiar_miembros_grupo_id_fkey"
            columns: ["grupo_id"]
            isOneToOne: false
            referencedRelation: "grupo_familiar"
            referencedColumns: ["id"]
          },
        ]
      }
      honorarios: {
        Row: {
          activo: boolean
          categoria: string
          coach_id: string | null
          created_at: string
          id: string
          nombre_concepto: string
          updated_at: string
          valor: number
          vigencia_desde: string
          vigencia_hasta: string | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          categoria?: string
          coach_id?: string | null
          created_at?: string
          id?: string
          nombre_concepto: string
          updated_at?: string
          valor?: number
          vigencia_desde?: string
          vigencia_hasta?: string | null
        }
        Update: {
          activo?: boolean
          categoria?: string
          coach_id?: string | null
          created_at?: string
          id?: string
          nombre_concepto?: string
          updated_at?: string
          valor?: number
          vigencia_desde?: string
          vigencia_hasta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "honorarios_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "honorarios_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "honorarios_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
        ]
      }
      importaciones_usuarios: {
        Row: {
          archivo_original_url: string | null
          cantidad_error: number
          cantidad_ok: number
          cargado_por: string | null
          created_at: string
          fecha_carga: string
          id: string
          log_errores: string | null
        }
        ComputedFields: never
        Insert: {
          archivo_original_url?: string | null
          cantidad_error?: number
          cantidad_ok?: number
          cargado_por?: string | null
          created_at?: string
          fecha_carga?: string
          id?: string
          log_errores?: string | null
        }
        Update: {
          archivo_original_url?: string | null
          cantidad_error?: number
          cantidad_ok?: number
          cargado_por?: string | null
          created_at?: string
          fecha_carga?: string
          id?: string
          log_errores?: string | null
        }
        Relationships: []
      }
      liquidacion_links: {
        Row: {
          activo: boolean
          coach_id: string
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          last_opened_at: string | null
          mes: string
          submitted_at: string | null
          token: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          coach_id: string
          created_at?: string
          created_by?: string | null
          expires_at: string
          id?: string
          last_opened_at?: string | null
          mes: string
          submitted_at?: string | null
          token?: string
        }
        Update: {
          activo?: boolean
          coach_id?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          last_opened_at?: string | null
          mes?: string
          submitted_at?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "liquidacion_links_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liquidacion_links_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liquidacion_links_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
        ]
      }
      liquidacion_reminder_log: {
        Row: {
          coach_id: string
          created_at: string
          email: string
          error: string | null
          id: string
          mes: string
          message_id: string | null
          status: string
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          coach_id: string
          created_at?: string
          email: string
          error?: string | null
          id?: string
          mes: string
          message_id?: string | null
          status?: string
          tipo: string
          updated_at?: string
        }
        Update: {
          coach_id?: string
          created_at?: string
          email?: string
          error?: string | null
          id?: string
          mes?: string
          message_id?: string | null
          status?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "liquidacion_reminder_log_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liquidacion_reminder_log_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liquidacion_reminder_log_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
        ]
      }
      liquidacion_submissions: {
        Row: {
          coach_id: string
          id: string
          items_count: number
          link_id: string | null
          mes: string
          observaciones: string | null
          submitted_at: string
          submitted_by: string
          submitted_by_user: string | null
        }
        ComputedFields: never
        Insert: {
          coach_id: string
          id?: string
          items_count?: number
          link_id?: string | null
          mes: string
          observaciones?: string | null
          submitted_at?: string
          submitted_by: string
          submitted_by_user?: string | null
        }
        Update: {
          coach_id?: string
          id?: string
          items_count?: number
          link_id?: string | null
          mes?: string
          observaciones?: string | null
          submitted_at?: string
          submitted_by?: string
          submitted_by_user?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "liquidacion_submissions_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liquidacion_submissions_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liquidacion_submissions_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
          {
            foreignKeyName: "liquidacion_submissions_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "liquidacion_links"
            referencedColumns: ["id"]
          },
        ]
      }
      liquidaciones_mensuales: {
        Row: {
          coach_id: string
          created_at: string
          estado: string
          fecha_envio: string | null
          fecha_pago: string | null
          id: string
          mes: string
          observaciones_admin: string | null
          total_confirmado: number
          total_estimado: number
          total_pagado: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          coach_id: string
          created_at?: string
          estado?: string
          fecha_envio?: string | null
          fecha_pago?: string | null
          id?: string
          mes: string
          observaciones_admin?: string | null
          total_confirmado?: number
          total_estimado?: number
          total_pagado?: number
          updated_at?: string
        }
        Update: {
          coach_id?: string
          created_at?: string
          estado?: string
          fecha_envio?: string | null
          fecha_pago?: string | null
          id?: string
          mes?: string
          observaciones_admin?: string | null
          total_confirmado?: number
          total_estimado?: number
          total_pagado?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "liquidaciones_mensuales_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liquidaciones_mensuales_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liquidaciones_mensuales_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
        ]
      }
      marketing_contacts: {
        Row: {
          agenda_estado: string | null
          alumno_id: string | null
          apellido: string | null
          capturado_por_email: string | null
          capturado_por_id: string | null
          created_at: string
          created_by: string | null
          email: string | null
          es_email_secundario: boolean
          google_etag: string | null
          google_resource_name: string | null
          google_sync_error: string | null
          google_sync_pending: boolean
          google_synced_at: string | null
          id: string
          last_campaign_sent_at: string | null
          nombre: string | null
          notas: string | null
          opt_in_marketing: boolean
          opt_out_at: string | null
          opt_out_reason: string | null
          origen: string | null
          source_alumno_id: string | null
          source_event_participant_id: string | null
          tags: string[]
          telefono: string | null
          telefono_normalizado: string | null
          tipo: Database["public"]["Enums"]["marketing_contact_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agenda_estado?: string | null
          alumno_id?: string | null
          apellido?: string | null
          capturado_por_email?: string | null
          capturado_por_id?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          es_email_secundario?: boolean
          google_etag?: string | null
          google_resource_name?: string | null
          google_sync_error?: string | null
          google_sync_pending?: boolean
          google_synced_at?: string | null
          id?: string
          last_campaign_sent_at?: string | null
          nombre?: string | null
          notas?: string | null
          opt_in_marketing?: boolean
          opt_out_at?: string | null
          opt_out_reason?: string | null
          origen?: string | null
          source_alumno_id?: string | null
          source_event_participant_id?: string | null
          tags?: string[]
          telefono?: string | null
          telefono_normalizado?: string | null
          tipo?: Database["public"]["Enums"]["marketing_contact_type"]
          updated_at?: string
        }
        Update: {
          agenda_estado?: string | null
          alumno_id?: string | null
          apellido?: string | null
          capturado_por_email?: string | null
          capturado_por_id?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          es_email_secundario?: boolean
          google_etag?: string | null
          google_resource_name?: string | null
          google_sync_error?: string | null
          google_sync_pending?: boolean
          google_synced_at?: string | null
          id?: string
          last_campaign_sent_at?: string | null
          nombre?: string | null
          notas?: string | null
          opt_in_marketing?: boolean
          opt_out_at?: string | null
          opt_out_reason?: string | null
          origen?: string | null
          source_alumno_id?: string | null
          source_event_participant_id?: string | null
          tags?: string[]
          telefono?: string | null
          telefono_normalizado?: string | null
          tipo?: Database["public"]["Enums"]["marketing_contact_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_contacts_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_contacts_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "marketing_contacts_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "marketing_contacts_source_alumno_id_fkey"
            columns: ["source_alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_contacts_source_alumno_id_fkey"
            columns: ["source_alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "marketing_contacts_source_alumno_id_fkey"
            columns: ["source_alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "marketing_contacts_source_event_participant_id_fkey"
            columns: ["source_event_participant_id"]
            isOneToOne: false
            referencedRelation: "event_external_participants"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_signup_events: {
        Row: {
          consent_at: string
          consent_text: string
          consent_version: string
          contact_id: string | null
          created_at: string
          email: string
          id: string
          outcome: string
          signup_day: string
          source: string
          user_agent: string | null
          utm: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          consent_at?: string
          consent_text: string
          consent_version: string
          contact_id?: string | null
          created_at?: string
          email: string
          id?: string
          outcome: string
          signup_day?: string
          source: string
          user_agent?: string | null
          utm?: NonNullable<Json>
        }
        Update: {
          consent_at?: string
          consent_text?: string
          consent_version?: string
          contact_id?: string | null
          created_at?: string
          email?: string
          id?: string
          outcome?: string
          signup_day?: string
          source?: string
          user_agent?: string | null
          utm?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "marketing_signup_events_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "marketing_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      mejoras_sugeridas: {
        Row: {
          autor_email: string
          autor_nombre: string
          created_at: string
          id: string
          leido: boolean
          mensaje: string
        }
        ComputedFields: never
        Insert: {
          autor_email: string
          autor_nombre: string
          created_at?: string
          id?: string
          leido?: boolean
          mensaje: string
        }
        Update: {
          autor_email?: string
          autor_nombre?: string
          created_at?: string
          id?: string
          leido?: boolean
          mensaje?: string
        }
        Relationships: []
      }
      monotributo_categoria_parametros: {
        Row: {
          categoria: string
          created_at: string
          fuente: string | null
          ingresos_brutos_limite: number
          vigencia_desde: string
        }
        ComputedFields: never
        Insert: {
          categoria: string
          created_at?: string
          fuente?: string | null
          ingresos_brutos_limite: number
          vigencia_desde: string
        }
        Update: {
          categoria?: string
          created_at?: string
          fuente?: string | null
          ingresos_brutos_limite?: number
          vigencia_desde?: string
        }
        Relationships: []
      }
      movimientos_liquidacion: {
        Row: {
          alumno_id: string | null
          coach_id: string
          created_at: string
          duracion: number | null
          entrada: number
          entrenamiento_id: string | null
          estacionamiento: number
          estado_economico: string
          estado_operativo: string
          evento: string | null
          extras: number
          fecha: string
          grupo: string | null
          id: string
          liquidacion_mensual_id: string | null
          nombre_externo: string | null
          observaciones: string | null
          origen: string
          reserva_turnera_id: string | null
          sede_id: string | null
          tipo_actividad: string
          total: number
          updated_at: string
          valor_base: number
          viaticos: number
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          coach_id: string
          created_at?: string
          duracion?: number | null
          entrada?: number
          entrenamiento_id?: string | null
          estacionamiento?: number
          estado_economico?: string
          estado_operativo?: string
          evento?: string | null
          extras?: number
          fecha: string
          grupo?: string | null
          id?: string
          liquidacion_mensual_id?: string | null
          nombre_externo?: string | null
          observaciones?: string | null
          origen?: string
          reserva_turnera_id?: string | null
          sede_id?: string | null
          tipo_actividad: string
          total?: number
          updated_at?: string
          valor_base?: number
          viaticos?: number
        }
        Update: {
          alumno_id?: string | null
          coach_id?: string
          created_at?: string
          duracion?: number | null
          entrada?: number
          entrenamiento_id?: string | null
          estacionamiento?: number
          estado_economico?: string
          estado_operativo?: string
          evento?: string | null
          extras?: number
          fecha?: string
          grupo?: string | null
          id?: string
          liquidacion_mensual_id?: string | null
          nombre_externo?: string | null
          observaciones?: string | null
          origen?: string
          reserva_turnera_id?: string | null
          sede_id?: string | null
          tipo_actividad?: string
          total?: number
          updated_at?: string
          valor_base?: number
          viaticos?: number
        }
        Relationships: [
          {
            foreignKeyName: "movimientos_liquidacion_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_liquidacion_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "movimientos_liquidacion_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "movimientos_liquidacion_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_liquidacion_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_liquidacion_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
          {
            foreignKeyName: "movimientos_liquidacion_entrenamiento_id_fkey"
            columns: ["entrenamiento_id"]
            isOneToOne: false
            referencedRelation: "entrenamientos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_liquidacion_liquidacion_mensual_id_fkey"
            columns: ["liquidacion_mensual_id"]
            isOneToOne: false
            referencedRelation: "liquidaciones_mensuales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_liquidacion_reserva_turnera_id_fkey"
            columns: ["reserva_turnera_id"]
            isOneToOne: false
            referencedRelation: "reservas_turnera"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_liquidacion_reserva_turnera_id_fkey"
            columns: ["reserva_turnera_id"]
            isOneToOne: false
            referencedRelation: "vw_turnera_sede_backfill"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_liquidacion_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
        ]
      }
      mp_account_movements: {
        Row: {
          alumno_id: string | null
          amount: number
          assign_notes: string | null
          assigned_at: string | null
          assigned_by: string | null
          assigned_manually: boolean
          categorizado_at: string | null
          categorizado_por: string | null
          coach_id: string | null
          coach_match_confirmado_at: string | null
          coach_match_confirmado_por: string | null
          coach_match_estado: string | null
          created_at: string
          cuenta_mp_id: string
          currency: string
          description: string | null
          direccion: string
          external_reference: string | null
          fecha_movimiento: string
          fee_amount: number | null
          gasto_id: string | null
          id: string
          liquidacion_id: string | null
          mp_payment_id: string
          net_received: number | null
          payer_document: string | null
          payer_email: string | null
          payer_name: string | null
          payment_method: string | null
          payment_type: string | null
          raw: Json | null
          reservation_payment_id: string | null
          status: string | null
          status_detail: string | null
          suscripcion_id: string | null
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          amount: number
          assign_notes?: string | null
          assigned_at?: string | null
          assigned_by?: string | null
          assigned_manually?: boolean
          categorizado_at?: string | null
          categorizado_por?: string | null
          coach_id?: string | null
          coach_match_confirmado_at?: string | null
          coach_match_confirmado_por?: string | null
          coach_match_estado?: string | null
          created_at?: string
          cuenta_mp_id: string
          currency?: string
          description?: string | null
          direccion?: string
          external_reference?: string | null
          fecha_movimiento: string
          fee_amount?: number | null
          gasto_id?: string | null
          id?: string
          liquidacion_id?: string | null
          mp_payment_id: string
          net_received?: number | null
          payer_document?: string | null
          payer_email?: string | null
          payer_name?: string | null
          payment_method?: string | null
          payment_type?: string | null
          raw?: Json | null
          reservation_payment_id?: string | null
          status?: string | null
          status_detail?: string | null
          suscripcion_id?: string | null
          tipo?: string
          updated_at?: string
        }
        Update: {
          alumno_id?: string | null
          amount?: number
          assign_notes?: string | null
          assigned_at?: string | null
          assigned_by?: string | null
          assigned_manually?: boolean
          categorizado_at?: string | null
          categorizado_por?: string | null
          coach_id?: string | null
          coach_match_confirmado_at?: string | null
          coach_match_confirmado_por?: string | null
          coach_match_estado?: string | null
          created_at?: string
          cuenta_mp_id?: string
          currency?: string
          description?: string | null
          direccion?: string
          external_reference?: string | null
          fecha_movimiento?: string
          fee_amount?: number | null
          gasto_id?: string | null
          id?: string
          liquidacion_id?: string | null
          mp_payment_id?: string
          net_received?: number | null
          payer_document?: string | null
          payer_email?: string | null
          payer_name?: string | null
          payment_method?: string | null
          payment_type?: string | null
          raw?: Json | null
          reservation_payment_id?: string | null
          status?: string | null
          status_detail?: string | null
          suscripcion_id?: string | null
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_account_movements_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_account_movements_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "mp_account_movements_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "mp_account_movements_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_account_movements_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_account_movements_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
          {
            foreignKeyName: "mp_account_movements_cuenta_mp_id_fkey"
            columns: ["cuenta_mp_id"]
            isOneToOne: false
            referencedRelation: "cuentas_mp"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_account_movements_gasto_id_fkey"
            columns: ["gasto_id"]
            isOneToOne: false
            referencedRelation: "gastos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_account_movements_liquidacion_id_fkey"
            columns: ["liquidacion_id"]
            isOneToOne: false
            referencedRelation: "liquidaciones_mensuales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_account_movements_reservation_payment_id_fkey"
            columns: ["reservation_payment_id"]
            isOneToOne: false
            referencedRelation: "reservation_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_account_movements_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "suscripciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_account_movements_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_inconsistencias_early_renewal"
            referencedColumns: ["obligacion_id"]
          },
          {
            foreignKeyName: "mp_account_movements_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_inconsistencias_early_renewal"
            referencedColumns: ["pago_id"]
          },
          {
            foreignKeyName: "mp_account_movements_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_posibles_duplicados"
            referencedColumns: ["suscripcion_1_id"]
          },
          {
            foreignKeyName: "mp_account_movements_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_posibles_duplicados"
            referencedColumns: ["suscripcion_2_id"]
          },
        ]
      }
      mp_preapprovals: {
        Row: {
          alumno_id: string | null
          confirmado_at: string | null
          confirmado_por: string | null
          created_at: string
          cuenta_mp_id: string | null
          descripcion_mp: string | null
          estado: string
          first_seen_at: string
          importe_referencia: number | null
          last_seen_at: string
          moneda: string | null
          mp_plan_id: string | null
          notas: string | null
          origen_alumno: string | null
          payer_email: string | null
          plan_id: string | null
          preapproval_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          confirmado_at?: string | null
          confirmado_por?: string | null
          created_at?: string
          cuenta_mp_id?: string | null
          descripcion_mp?: string | null
          estado?: string
          first_seen_at?: string
          importe_referencia?: number | null
          last_seen_at?: string
          moneda?: string | null
          mp_plan_id?: string | null
          notas?: string | null
          origen_alumno?: string | null
          payer_email?: string | null
          plan_id?: string | null
          preapproval_id: string
          updated_at?: string
        }
        Update: {
          alumno_id?: string | null
          confirmado_at?: string | null
          confirmado_por?: string | null
          created_at?: string
          cuenta_mp_id?: string | null
          descripcion_mp?: string | null
          estado?: string
          first_seen_at?: string
          importe_referencia?: number | null
          last_seen_at?: string
          moneda?: string | null
          mp_plan_id?: string | null
          notas?: string | null
          origen_alumno?: string | null
          payer_email?: string | null
          plan_id?: string | null
          preapproval_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_preapprovals_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_preapprovals_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "mp_preapprovals_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "mp_preapprovals_cuenta_mp_id_fkey"
            columns: ["cuenta_mp_id"]
            isOneToOne: false
            referencedRelation: "cuentas_mp"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_preapprovals_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_preapprovals_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes_con_inscriptos"
            referencedColumns: ["id"]
          },
        ]
      }
      mundial_news: {
        Row: {
          body: string | null
          category: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          featured: boolean
          id: string
          image_credit: string | null
          image_url: string | null
          published_on: string
          source_name: string | null
          source_url: string | null
          status: string
          summary: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          category: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          featured?: boolean
          id?: string
          image_credit?: string | null
          image_url?: string | null
          published_on: string
          source_name?: string | null
          source_url?: string | null
          status?: string
          summary: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          featured?: boolean
          id?: string
          image_credit?: string | null
          image_url?: string | null
          published_on?: string
          source_name?: string | null
          source_url?: string | null
          status?: string
          summary?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      notas_credito: {
        Row: {
          alumno_id: string | null
          cae: string | null
          cae_vencimiento: string | null
          cliente_cuit: string | null
          cliente_nombre: string
          concepto: string
          condicion_fiscal: string
          created_at: string
          created_by: string | null
          emisor_id: string
          error_detalle: string | null
          estado: string
          factura_origen_id: string
          fecha_emision: string | null
          id: string
          idempotency_key: string
          letra_comprobante: string
          moneda: string
          monto: number
          motivo: string | null
          numero_comprobante: string | null
          tipo_comprobante: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          cae?: string | null
          cae_vencimiento?: string | null
          cliente_cuit?: string | null
          cliente_nombre: string
          concepto: string
          condicion_fiscal?: string
          created_at?: string
          created_by?: string | null
          emisor_id: string
          error_detalle?: string | null
          estado?: string
          factura_origen_id: string
          fecha_emision?: string | null
          id?: string
          idempotency_key: string
          letra_comprobante: string
          moneda?: string
          monto: number
          motivo?: string | null
          numero_comprobante?: string | null
          tipo_comprobante: number
          updated_at?: string
        }
        Update: {
          alumno_id?: string | null
          cae?: string | null
          cae_vencimiento?: string | null
          cliente_cuit?: string | null
          cliente_nombre?: string
          concepto?: string
          condicion_fiscal?: string
          created_at?: string
          created_by?: string | null
          emisor_id?: string
          error_detalle?: string | null
          estado?: string
          factura_origen_id?: string
          fecha_emision?: string | null
          id?: string
          idempotency_key?: string
          letra_comprobante?: string
          moneda?: string
          monto?: number
          motivo?: string | null
          numero_comprobante?: string | null
          tipo_comprobante?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notas_credito_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notas_credito_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "notas_credito_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "notas_credito_emisor_id_fkey"
            columns: ["emisor_id"]
            isOneToOne: false
            referencedRelation: "emisor_facturado_anual"
            referencedColumns: ["emisor_id"]
          },
          {
            foreignKeyName: "notas_credito_emisor_id_fkey"
            columns: ["emisor_id"]
            isOneToOne: false
            referencedRelation: "emisores_fiscales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notas_credito_factura_origen_id_fkey"
            columns: ["factura_origen_id"]
            isOneToOne: false
            referencedRelation: "facturas"
            referencedColumns: ["id"]
          },
        ]
      }
      objetivos_alumno: {
        Row: {
          activo: boolean
          alumno_id: string
          created_at: string
          fecha_fin: string | null
          fecha_inicio: string | null
          id: string
          nombre: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          alumno_id: string
          created_at?: string
          fecha_fin?: string | null
          fecha_inicio?: string | null
          id?: string
          nombre: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          alumno_id?: string
          created_at?: string
          fecha_fin?: string | null
          fecha_inicio?: string | null
          id?: string
          nombre?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "objetivos_alumno_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "objetivos_alumno_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "objetivos_alumno_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      pagos_imputaciones: {
        Row: {
          alumno_id: string
          anulado_at: string | null
          anulado_por: string | null
          created_at: string
          created_by: string | null
          id: string
          metadata: NonNullable<Json>
          moneda: string
          monto: number
          motivo_anulacion: string | null
          obligacion_id: string
          obligacion_tipo: string
          pago_origen_id: string
          pago_origen_tipo: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          anulado_at?: string | null
          anulado_por?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          metadata?: NonNullable<Json>
          moneda?: string
          monto: number
          motivo_anulacion?: string | null
          obligacion_id: string
          obligacion_tipo: string
          pago_origen_id: string
          pago_origen_tipo: string
        }
        Update: {
          alumno_id?: string
          anulado_at?: string | null
          anulado_por?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          metadata?: NonNullable<Json>
          moneda?: string
          monto?: number
          motivo_anulacion?: string | null
          obligacion_id?: string
          obligacion_tipo?: string
          pago_origen_id?: string
          pago_origen_tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "pagos_imputaciones_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_imputaciones_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "pagos_imputaciones_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      pedidos_externos: {
        Row: {
          cantidad: number
          cliente_email: string | null
          cliente_nombre: string
          cliente_telefono: string | null
          created_at: string
          created_by: string | null
          estado: string
          externo_ref: string | null
          foto_path: string | null
          foto_url: string | null
          id: string
          notas: string | null
          ocr_raw: Json | null
          origen: string
          producto: string | null
          sede_id: string | null
          ubicacion: string | null
          updated_at: string
          variante: string | null
        }
        ComputedFields: never
        Insert: {
          cantidad?: number
          cliente_email?: string | null
          cliente_nombre: string
          cliente_telefono?: string | null
          created_at?: string
          created_by?: string | null
          estado?: string
          externo_ref?: string | null
          foto_path?: string | null
          foto_url?: string | null
          id?: string
          notas?: string | null
          ocr_raw?: Json | null
          origen?: string
          producto?: string | null
          sede_id?: string | null
          ubicacion?: string | null
          updated_at?: string
          variante?: string | null
        }
        Update: {
          cantidad?: number
          cliente_email?: string | null
          cliente_nombre?: string
          cliente_telefono?: string | null
          created_at?: string
          created_by?: string | null
          estado?: string
          externo_ref?: string | null
          foto_path?: string | null
          foto_url?: string | null
          id?: string
          notas?: string | null
          ocr_raw?: Json | null
          origen?: string
          producto?: string | null
          sede_id?: string | null
          ubicacion?: string | null
          updated_at?: string
          variante?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pedidos_externos_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_mensual: {
        Row: {
          archivo_original_url: string | null
          cargado_por: string | null
          created_at: string
          estado: Database["public"]["Enums"]["estado_plan"]
          fecha_carga: string
          id: string
          mes: string
        }
        ComputedFields: never
        Insert: {
          archivo_original_url?: string | null
          cargado_por?: string | null
          created_at?: string
          estado?: Database["public"]["Enums"]["estado_plan"]
          fecha_carga?: string
          id?: string
          mes: string
        }
        Update: {
          archivo_original_url?: string | null
          cargado_por?: string | null
          created_at?: string
          estado?: Database["public"]["Enums"]["estado_plan"]
          fecha_carga?: string
          id?: string
          mes?: string
        }
        Relationships: []
      }
      plan_price_stages: {
        Row: {
          activo: boolean
          created_at: string
          cuotas_cantidad: number | null
          fecha_desde: string
          fecha_hasta: string
          id: string
          nombre: string
          orden: number
          plan_id: string
          precio: number
          precio_cuota: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          cuotas_cantidad?: number | null
          fecha_desde: string
          fecha_hasta: string
          id?: string
          nombre: string
          orden?: number
          plan_id: string
          precio: number
          precio_cuota?: number | null
          updated_at?: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          cuotas_cantidad?: number | null
          fecha_desde?: string
          fecha_hasta?: string
          id?: string
          nombre?: string
          orden?: number
          plan_id?: string
          precio?: number
          precio_cuota?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_price_stages_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_price_stages_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes_con_inscriptos"
            referencedColumns: ["id"]
          },
        ]
      }
      planes: {
        Row: {
          acceso_beneficios: boolean
          acceso_entrenamientos: boolean
          acceso_eventos: boolean
          acceso_whatsapp: boolean
          activo: boolean
          categoria: string
          clases_incluidas: number | null
          clases_por_semana: number | null
          cohort_slug: string | null
          created_at: string
          cuota_valor: number | null
          cuotas_cantidad: number | null
          descripcion: string | null
          descripcion_corta: string | null
          es_programa_cerrado: boolean
          features: NonNullable<Json>
          fecha_cierre_inscripcion: string | null
          fecha_fin_inscripcion: string | null
          fecha_fin_preinscripcion: string | null
          fecha_fin_programa: string | null
          fecha_inicio_inscripcion: string | null
          fecha_inicio_preinscripcion: string | null
          fecha_inicio_programa: string | null
          frecuencia: string
          id: string
          imagen_url: string | null
          inscripciones_actuales: number
          landing_public: boolean
          max_inscripciones: number | null
          moneda: string
          nombre: string
          permite_auto_cobro: boolean
          precio: number
          precio_promocional: number | null
          preinscripcion_slug: string | null
          renovacion_auto_permitida: boolean
          tipo: string
          tipo_consumo: string
          updated_at: string
          vigencia_dias: number | null
          visibilidad: string
          whatsapp_url: string | null
        }
        ComputedFields: never
        Insert: {
          acceso_beneficios?: boolean
          acceso_entrenamientos?: boolean
          acceso_eventos?: boolean
          acceso_whatsapp?: boolean
          activo?: boolean
          categoria?: string
          clases_incluidas?: number | null
          clases_por_semana?: number | null
          cohort_slug?: string | null
          created_at?: string
          cuota_valor?: number | null
          cuotas_cantidad?: number | null
          descripcion?: string | null
          descripcion_corta?: string | null
          es_programa_cerrado?: boolean
          features?: NonNullable<Json>
          fecha_cierre_inscripcion?: string | null
          fecha_fin_inscripcion?: string | null
          fecha_fin_preinscripcion?: string | null
          fecha_fin_programa?: string | null
          fecha_inicio_inscripcion?: string | null
          fecha_inicio_preinscripcion?: string | null
          fecha_inicio_programa?: string | null
          frecuencia: string
          id?: string
          imagen_url?: string | null
          inscripciones_actuales?: number
          landing_public?: boolean
          max_inscripciones?: number | null
          moneda?: string
          nombre: string
          permite_auto_cobro?: boolean
          precio: number
          precio_promocional?: number | null
          preinscripcion_slug?: string | null
          renovacion_auto_permitida?: boolean
          tipo?: string
          tipo_consumo?: string
          updated_at?: string
          vigencia_dias?: number | null
          visibilidad?: string
          whatsapp_url?: string | null
        }
        Update: {
          acceso_beneficios?: boolean
          acceso_entrenamientos?: boolean
          acceso_eventos?: boolean
          acceso_whatsapp?: boolean
          activo?: boolean
          categoria?: string
          clases_incluidas?: number | null
          clases_por_semana?: number | null
          cohort_slug?: string | null
          created_at?: string
          cuota_valor?: number | null
          cuotas_cantidad?: number | null
          descripcion?: string | null
          descripcion_corta?: string | null
          es_programa_cerrado?: boolean
          features?: NonNullable<Json>
          fecha_cierre_inscripcion?: string | null
          fecha_fin_inscripcion?: string | null
          fecha_fin_preinscripcion?: string | null
          fecha_fin_programa?: string | null
          fecha_inicio_inscripcion?: string | null
          fecha_inicio_preinscripcion?: string | null
          fecha_inicio_programa?: string | null
          frecuencia?: string
          id?: string
          imagen_url?: string | null
          inscripciones_actuales?: number
          landing_public?: boolean
          max_inscripciones?: number | null
          moneda?: string
          nombre?: string
          permite_auto_cobro?: boolean
          precio?: number
          precio_promocional?: number | null
          preinscripcion_slug?: string | null
          renovacion_auto_permitida?: boolean
          tipo?: string
          tipo_consumo?: string
          updated_at?: string
          vigencia_dias?: number | null
          visibilidad?: string
          whatsapp_url?: string | null
        }
        Relationships: []
      }
      planes_sedes: {
        Row: {
          activa: boolean
          cupo_maximo: number | null
          dia_semana: number | null
          hora_fin: string | null
          hora_inicio: string | null
          id: string
          plan_id: string
          sede_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          cupo_maximo?: number | null
          dia_semana?: number | null
          hora_fin?: string | null
          hora_inicio?: string | null
          id?: string
          plan_id: string
          sede_id: string
          updated_at?: string
        }
        Update: {
          activa?: boolean
          cupo_maximo?: number | null
          dia_semana?: number | null
          hora_fin?: string | null
          hora_inicio?: string | null
          id?: string
          plan_id?: string
          sede_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "planes_sedes_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planes_sedes_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes_con_inscriptos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planes_sedes_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
        ]
      }
      postulaciones_asesoria: {
        Row: {
          created_at: string
          descripcion: string | null
          email: string
          estado: string
          fecha_nacimiento: string | null
          id: string
          nombre_completo: string
          tipo_asesoria: string
          whatsapp: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          descripcion?: string | null
          email: string
          estado?: string
          fecha_nacimiento?: string | null
          id?: string
          nombre_completo: string
          tipo_asesoria: string
          whatsapp: string
        }
        Update: {
          created_at?: string
          descripcion?: string | null
          email?: string
          estado?: string
          fecha_nacimiento?: string | null
          id?: string
          nombre_completo?: string
          tipo_asesoria?: string
          whatsapp?: string
        }
        Relationships: []
      }
      precio_historial: {
        Row: {
          aplicado_at: string | null
          aplicar_a: string
          created_at: string
          fecha_cambio: string
          fecha_vigencia: string | null
          id: string
          modificado_por: string | null
          notas: string | null
          plan_id: string
          precio_anterior: number
          precio_nuevo: number
          programado: boolean
          suscripciones_actualizadas: number
        }
        ComputedFields: never
        Insert: {
          aplicado_at?: string | null
          aplicar_a?: string
          created_at?: string
          fecha_cambio?: string
          fecha_vigencia?: string | null
          id?: string
          modificado_por?: string | null
          notas?: string | null
          plan_id: string
          precio_anterior: number
          precio_nuevo: number
          programado?: boolean
          suscripciones_actualizadas?: number
        }
        Update: {
          aplicado_at?: string | null
          aplicar_a?: string
          created_at?: string
          fecha_cambio?: string
          fecha_vigencia?: string | null
          id?: string
          modificado_por?: string | null
          notas?: string | null
          plan_id?: string
          precio_anterior?: number
          precio_nuevo?: number
          programado?: boolean
          suscripciones_actualizadas?: number
        }
        Relationships: [
          {
            foreignKeyName: "precio_historial_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "precio_historial_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes_con_inscriptos"
            referencedColumns: ["id"]
          },
        ]
      }
      process_instance_stages: {
        Row: {
          completed_at: string | null
          completed_by: string | null
          created_at: string
          entidad_ref_id: string | null
          entidad_ref_texto: string | null
          estado: Database["public"]["Enums"]["process_stage_estado"]
          foto_url: string | null
          id: string
          instance_id: string
          nota: string | null
          orden: number
          subtasks_state: NonNullable<Json>
          template_stage_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          entidad_ref_id?: string | null
          entidad_ref_texto?: string | null
          estado?: Database["public"]["Enums"]["process_stage_estado"]
          foto_url?: string | null
          id?: string
          instance_id: string
          nota?: string | null
          orden: number
          subtasks_state?: NonNullable<Json>
          template_stage_id: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          entidad_ref_id?: string | null
          entidad_ref_texto?: string | null
          estado?: Database["public"]["Enums"]["process_stage_estado"]
          foto_url?: string | null
          id?: string
          instance_id?: string
          nota?: string | null
          orden?: number
          subtasks_state?: NonNullable<Json>
          template_stage_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "process_instance_stages_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "process_instances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "process_instance_stages_template_stage_id_fkey"
            columns: ["template_stage_id"]
            isOneToOne: false
            referencedRelation: "process_template_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      process_instances: {
        Row: {
          asignado_a: string | null
          completed_at: string | null
          created_at: string
          destinatario_reporte_email: string | null
          estado: Database["public"]["Enums"]["process_instance_estado"]
          id: string
          iniciado_por: string
          metadata: NonNullable<Json>
          plan_id: string | null
          started_at: string
          template_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          asignado_a?: string | null
          completed_at?: string | null
          created_at?: string
          destinatario_reporte_email?: string | null
          estado?: Database["public"]["Enums"]["process_instance_estado"]
          id?: string
          iniciado_por: string
          metadata?: NonNullable<Json>
          plan_id?: string | null
          started_at?: string
          template_id: string
          updated_at?: string
        }
        Update: {
          asignado_a?: string | null
          completed_at?: string | null
          created_at?: string
          destinatario_reporte_email?: string | null
          estado?: Database["public"]["Enums"]["process_instance_estado"]
          id?: string
          iniciado_por?: string
          metadata?: NonNullable<Json>
          plan_id?: string | null
          started_at?: string
          template_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "process_instances_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "process_instances_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes_con_inscriptos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "process_instances_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "process_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      process_template_stages: {
        Row: {
          accion_final: Database["public"]["Enums"]["process_accion_final"]
          created_at: string
          entidad_control: Database["public"]["Enums"]["process_entidad_control"]
          id: string
          instrucciones: string | null
          orden: number
          requiere_foto: boolean
          requiere_nota: boolean
          subtasks: NonNullable<Json>
          template_id: string
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accion_final?: Database["public"]["Enums"]["process_accion_final"]
          created_at?: string
          entidad_control?: Database["public"]["Enums"]["process_entidad_control"]
          id?: string
          instrucciones?: string | null
          orden: number
          requiere_foto?: boolean
          requiere_nota?: boolean
          subtasks?: NonNullable<Json>
          template_id: string
          titulo: string
          updated_at?: string
        }
        Update: {
          accion_final?: Database["public"]["Enums"]["process_accion_final"]
          created_at?: string
          entidad_control?: Database["public"]["Enums"]["process_entidad_control"]
          id?: string
          instrucciones?: string | null
          orden?: number
          requiere_foto?: boolean
          requiere_nota?: boolean
          subtasks?: NonNullable<Json>
          template_id?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "process_template_stages_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "process_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      process_templates: {
        Row: {
          activo: boolean
          created_at: string
          created_by: string | null
          descripcion: string | null
          icono: string | null
          id: string
          nombre: string
          plan_id: string | null
          rol_destino: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          created_by?: string | null
          descripcion?: string | null
          icono?: string | null
          id?: string
          nombre: string
          plan_id?: string | null
          rol_destino?: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          created_by?: string | null
          descripcion?: string | null
          icono?: string | null
          id?: string
          nombre?: string
          plan_id?: string | null
          rol_destino?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "process_templates_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "process_templates_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes_con_inscriptos"
            referencedColumns: ["id"]
          },
        ]
      }
      product_barcodes: {
        Row: {
          codigo: string
          created_at: string
          created_by: string | null
          id: string
          origen: string
          proveedor: string | null
          store_product_id: string
          updated_at: string
          variante: Json | null
        }
        ComputedFields: never
        Insert: {
          codigo: string
          created_at?: string
          created_by?: string | null
          id?: string
          origen?: string
          proveedor?: string | null
          store_product_id: string
          updated_at?: string
          variante?: Json | null
        }
        Update: {
          codigo?: string
          created_at?: string
          created_by?: string | null
          id?: string
          origen?: string
          proveedor?: string | null
          store_product_id?: string
          updated_at?: string
          variante?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "product_barcodes_store_product_id_fkey"
            columns: ["store_product_id"]
            isOneToOne: false
            referencedRelation: "store_products"
            referencedColumns: ["id"]
          },
        ]
      }
      program_budget_items: {
        Row: {
          budget_id: string
          cantidad: number
          categoria: string
          concepto: string
          costo_real: number | null
          costo_unitario: number
          created_at: string
          id: string
          orden: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          budget_id: string
          cantidad?: number
          categoria?: string
          concepto?: string
          costo_real?: number | null
          costo_unitario?: number
          created_at?: string
          id?: string
          orden?: number
          updated_at?: string
        }
        Update: {
          budget_id?: string
          cantidad?: number
          categoria?: string
          concepto?: string
          costo_real?: number | null
          costo_unitario?: number
          created_at?: string
          id?: string
          orden?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "program_budget_items_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "program_budgets"
            referencedColumns: ["id"]
          },
        ]
      }
      program_budgets: {
        Row: {
          created_at: string
          id: string
          moneda: string
          participantes_base: number
          plan_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          moneda?: string
          participantes_base?: number
          plan_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          moneda?: string
          participantes_base?: number
          plan_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "program_budgets_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: true
            referencedRelation: "planes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_budgets_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: true
            referencedRelation: "planes_con_inscriptos"
            referencedColumns: ["id"]
          },
        ]
      }
      program_preinscripcion_benefits: {
        Row: {
          activo: boolean
          created_at: string
          cuotas_cantidad: number
          email: string
          email_message_id: string | null
          email_sent_at: string | null
          email_status: string | null
          es_prueba: boolean
          id: string
          nombre: string | null
          open_count: number
          opened_at: string | null
          plan_id: string
          precio_cuota: number | null
          precio_total: number
          suscripcion_id: string | null
          token: string
          updated_at: string
          used_at: string | null
          valid_until: string
          waitlist_entry_id: string | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          cuotas_cantidad?: number
          email: string
          email_message_id?: string | null
          email_sent_at?: string | null
          email_status?: string | null
          es_prueba?: boolean
          id?: string
          nombre?: string | null
          open_count?: number
          opened_at?: string | null
          plan_id: string
          precio_cuota?: number | null
          precio_total: number
          suscripcion_id?: string | null
          token?: string
          updated_at?: string
          used_at?: string | null
          valid_until: string
          waitlist_entry_id?: string | null
        }
        Update: {
          activo?: boolean
          created_at?: string
          cuotas_cantidad?: number
          email?: string
          email_message_id?: string | null
          email_sent_at?: string | null
          email_status?: string | null
          es_prueba?: boolean
          id?: string
          nombre?: string | null
          open_count?: number
          opened_at?: string | null
          plan_id?: string
          precio_cuota?: number | null
          precio_total?: number
          suscripcion_id?: string | null
          token?: string
          updated_at?: string
          used_at?: string | null
          valid_until?: string
          waitlist_entry_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "program_preinscripcion_benefits_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_preinscripcion_benefits_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes_con_inscriptos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_preinscripcion_benefits_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "suscripciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_preinscripcion_benefits_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_inconsistencias_early_renewal"
            referencedColumns: ["obligacion_id"]
          },
          {
            foreignKeyName: "program_preinscripcion_benefits_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_inconsistencias_early_renewal"
            referencedColumns: ["pago_id"]
          },
          {
            foreignKeyName: "program_preinscripcion_benefits_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_posibles_duplicados"
            referencedColumns: ["suscripcion_1_id"]
          },
          {
            foreignKeyName: "program_preinscripcion_benefits_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_posibles_duplicados"
            referencedColumns: ["suscripcion_2_id"]
          },
          {
            foreignKeyName: "program_preinscripcion_benefits_waitlist_entry_id_fkey"
            columns: ["waitlist_entry_id"]
            isOneToOne: false
            referencedRelation: "waitlist_template_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      program_waitlist_entries: {
        Row: {
          created_at: string
          email: string
          estado: string
          id: string
          nombre: string
          notas: string | null
          origen: string
          plan_id: string
          sede_id: string | null
          telefono: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          estado?: string
          id?: string
          nombre: string
          notas?: string | null
          origen?: string
          plan_id: string
          sede_id?: string | null
          telefono?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          estado?: string
          id?: string
          nombre?: string
          notas?: string | null
          origen?: string
          plan_id?: string
          sede_id?: string | null
          telefono?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "program_waitlist_entries_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_waitlist_entries_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes_con_inscriptos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_waitlist_entries_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
        ]
      }
      programa_clase_docentes: {
        Row: {
          clase_id: string
          coach_id: string | null
          confirmacion: string
          confirmado_at: string | null
          created_at: string
          id: string
          motivo: string | null
          nombre_planificado: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          clase_id: string
          coach_id?: string | null
          confirmacion?: string
          confirmado_at?: string | null
          created_at?: string
          id?: string
          motivo?: string | null
          nombre_planificado: string
          updated_at?: string
        }
        Update: {
          clase_id?: string
          coach_id?: string | null
          confirmacion?: string
          confirmado_at?: string | null
          created_at?: string
          id?: string
          motivo?: string | null
          nombre_planificado?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "programa_clase_docentes_clase_id_fkey"
            columns: ["clase_id"]
            isOneToOne: false
            referencedRelation: "programa_clases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programa_clase_docentes_clase_id_fkey"
            columns: ["clase_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programa_clase_docentes_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programa_clase_docentes_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programa_clase_docentes_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
        ]
      }
      programa_clase_historial: {
        Row: {
          accion: string
          actor_nombre: string | null
          actor_user_id: string | null
          clase_id: string
          created_at: string
          detalle: string | null
          docente_id: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          accion: string
          actor_nombre?: string | null
          actor_user_id?: string | null
          clase_id: string
          created_at?: string
          detalle?: string | null
          docente_id?: string | null
          id?: string
        }
        Update: {
          accion?: string
          actor_nombre?: string | null
          actor_user_id?: string | null
          clase_id?: string
          created_at?: string
          detalle?: string | null
          docente_id?: string | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "programa_clase_historial_clase_id_fkey"
            columns: ["clase_id"]
            isOneToOne: false
            referencedRelation: "programa_clases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programa_clase_historial_clase_id_fkey"
            columns: ["clase_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programa_clase_historial_docente_id_fkey"
            columns: ["docente_id"]
            isOneToOne: false
            referencedRelation: "programa_clase_docentes"
            referencedColumns: ["id"]
          },
        ]
      }
      programa_clases: {
        Row: {
          admin_actor: string | null
          admin_at: string | null
          admin_estado: string
          admin_nota: string | null
          agenda_fecha: string | null
          agenda_grupal_id: string | null
          created_at: string
          duracion_min: number
          excepcion_nota: string | null
          id: string
          orden: number
          plan_id: string
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_actor?: string | null
          admin_at?: string | null
          admin_estado?: string
          admin_nota?: string | null
          agenda_fecha?: string | null
          agenda_grupal_id?: string | null
          created_at?: string
          duracion_min?: number
          excepcion_nota?: string | null
          id?: string
          orden: number
          plan_id: string
          titulo: string
          updated_at?: string
        }
        Update: {
          admin_actor?: string | null
          admin_at?: string | null
          admin_estado?: string
          admin_nota?: string | null
          agenda_fecha?: string | null
          agenda_grupal_id?: string | null
          created_at?: string
          duracion_min?: number
          excepcion_nota?: string | null
          id?: string
          orden?: number
          plan_id?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "programa_clases_agenda_grupal_id_fkey"
            columns: ["agenda_grupal_id"]
            isOneToOne: false
            referencedRelation: "agenda_grupal"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programa_clases_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programa_clases_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes_con_inscriptos"
            referencedColumns: ["id"]
          },
        ]
      }
      public_jornada_attendees: {
        Row: {
          alumno_id: string | null
          arrival_mode: string | null
          created_at: string
          device: string | null
          first_name: string
          id: string
          jornada_id: string
          last_name: string
          phone: string
          response: string
          sensors: string | null
          setup_goal: string | null
          token_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          arrival_mode?: string | null
          created_at?: string
          device?: string | null
          first_name: string
          id?: string
          jornada_id: string
          last_name: string
          phone: string
          response: string
          sensors?: string | null
          setup_goal?: string | null
          token_hash: string
          updated_at?: string
        }
        Update: {
          alumno_id?: string | null
          arrival_mode?: string | null
          created_at?: string
          device?: string | null
          first_name?: string
          id?: string
          jornada_id?: string
          last_name?: string
          phone?: string
          response?: string
          sensors?: string | null
          setup_goal?: string | null
          token_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "public_jornada_attendees_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "public_jornada_attendees_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "public_jornada_attendees_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "public_jornada_attendees_jornada_id_fkey"
            columns: ["jornada_id"]
            isOneToOne: false
            referencedRelation: "public_jornadas"
            referencedColumns: ["id"]
          },
        ]
      }
      public_jornadas: {
        Row: {
          activity_date: string
          capacity: number
          created_at: string
          id: string
          is_open: boolean
          requires_arrival: boolean
          slug: string
          title: string
        }
        ComputedFields: never
        Insert: {
          activity_date: string
          capacity?: number
          created_at?: string
          id?: string
          is_open?: boolean
          requires_arrival?: boolean
          slug: string
          title: string
        }
        Update: {
          activity_date?: string
          capacity?: number
          created_at?: string
          id?: string
          is_open?: boolean
          requires_arrival?: boolean
          slug?: string
          title?: string
        }
        Relationships: []
      }
      qa_backfill_test_results: {
        Row: {
          detalle: string | null
          estado: string
          id: number
          nombre: string | null
          run_at: string
          test: number
        }
        ComputedFields: never
        Insert: {
          detalle?: string | null
          estado: string
          id?: number
          nombre?: string | null
          run_at?: string
          test: number
        }
        Update: {
          detalle?: string | null
          estado?: string
          id?: number
          nombre?: string | null
          run_at?: string
          test?: number
        }
        Relationships: []
      }
      qa_stock_test_results: {
        Row: {
          detalle: string | null
          estado: string
          id: number
          nombre: string | null
          run_at: string
          test: number
        }
        ComputedFields: never
        Insert: {
          detalle?: string | null
          estado: string
          id?: number
          nombre?: string | null
          run_at?: string
          test: number
        }
        Update: {
          detalle?: string | null
          estado?: string
          id?: number
          nombre?: string | null
          run_at?: string
          test?: number
        }
        Relationships: []
      }
      race_benefit_codes: {
        Row: {
          benefit_id: string
          code: string
          created_at: string
          distance_label: string | null
          id: string
          position: number
        }
        ComputedFields: never
        Insert: {
          benefit_id: string
          code: string
          created_at?: string
          distance_label?: string | null
          id?: string
          position?: number
        }
        Update: {
          benefit_id?: string
          code?: string
          created_at?: string
          distance_label?: string | null
          id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "race_benefit_codes_benefit_id_fkey"
            columns: ["benefit_id"]
            isOneToOne: false
            referencedRelation: "race_benefits"
            referencedColumns: ["id"]
          },
        ]
      }
      race_benefits: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          discount_label: string
          event_id: string | null
          id: string
          image_url: string | null
          race_name: string
          registration_url: string | null
          status: string
          updated_at: string
          updated_by: string | null
          valid_from: string
          valid_until: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          discount_label: string
          event_id?: string | null
          id?: string
          image_url?: string | null
          race_name: string
          registration_url?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          valid_from: string
          valid_until: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          discount_label?: string
          event_id?: string | null
          id?: string
          image_url?: string | null
          race_name?: string
          registration_url?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          valid_from?: string
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "race_benefits_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      redes_sociales_tareas: {
        Row: {
          clase_dictada_id: string | null
          coach_id: string | null
          created_at: string
          estado: string
          fecha_clase: string | null
          foto_url: string | null
          id: string
          link_publicacion: string | null
          notas: string | null
          publicado_at: string | null
          publicado_por: string | null
          red_social: string | null
          sede_id: string | null
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          clase_dictada_id?: string | null
          coach_id?: string | null
          created_at?: string
          estado?: string
          fecha_clase?: string | null
          foto_url?: string | null
          id?: string
          link_publicacion?: string | null
          notas?: string | null
          publicado_at?: string | null
          publicado_por?: string | null
          red_social?: string | null
          sede_id?: string | null
          tipo?: string
          updated_at?: string
        }
        Update: {
          clase_dictada_id?: string | null
          coach_id?: string | null
          created_at?: string
          estado?: string
          fecha_clase?: string | null
          foto_url?: string | null
          id?: string
          link_publicacion?: string | null
          notas?: string | null
          publicado_at?: string | null
          publicado_por?: string | null
          red_social?: string | null
          sede_id?: string | null
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "redes_sociales_tareas_clase_dictada_id_fkey"
            columns: ["clase_dictada_id"]
            isOneToOne: false
            referencedRelation: "clases_dictadas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "redes_sociales_tareas_clase_dictada_id_fkey"
            columns: ["clase_dictada_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["clase_dictada_id"]
          },
          {
            foreignKeyName: "redes_sociales_tareas_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "redes_sociales_tareas_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "redes_sociales_tareas_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
          {
            foreignKeyName: "redes_sociales_tareas_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
        ]
      }
      registro_sesiones: {
        Row: {
          alumno_id: string
          created_at: string
          entrenamiento_id: string
          estado: string
          fecha_registro: string
          id: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          created_at?: string
          entrenamiento_id: string
          estado?: string
          fecha_registro?: string
          id?: string
        }
        Update: {
          alumno_id?: string
          created_at?: string
          entrenamiento_id?: string
          estado?: string
          fecha_registro?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "registro_sesiones_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registro_sesiones_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "registro_sesiones_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "registro_sesiones_entrenamiento_id_fkey"
            columns: ["entrenamiento_id"]
            isOneToOne: false
            referencedRelation: "entrenamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      reglas_liquidacion: {
        Row: {
          created_at: string
          estado_operativo: string
          id: string
          liquida: boolean
          observacion: string | null
          porcentaje_pago: number
          tipo_actividad: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          estado_operativo: string
          id?: string
          liquida?: boolean
          observacion?: string | null
          porcentaje_pago?: number
          tipo_actividad: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          estado_operativo?: string
          id?: string
          liquida?: boolean
          observacion?: string | null
          porcentaje_pago?: number
          tipo_actividad?: string
          updated_at?: string
        }
        Relationships: []
      }
      reingreso_selecciones: {
        Row: {
          alumno_id: string
          created_at: string
          created_by: string | null
          id: string
          motivo: string | null
          mp_payment_id: string | null
          origen: string
          periodo_fin: string
          periodo_inicio: string
          plan_id: string | null
          suscripcion_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          motivo?: string | null
          mp_payment_id?: string | null
          origen?: string
          periodo_fin: string
          periodo_inicio: string
          plan_id?: string | null
          suscripcion_id?: string | null
          updated_at?: string
        }
        Update: {
          alumno_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          motivo?: string | null
          mp_payment_id?: string | null
          origen?: string
          periodo_fin?: string
          periodo_inicio?: string
          plan_id?: string | null
          suscripcion_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      rescheduling_communication_log: {
        Row: {
          actor_id: string
          channel: string
          command_id: string
          created_at: string
          id: string
          note: string
          reservation_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          channel: string
          command_id: string
          created_at?: string
          id?: string
          note: string
          reservation_id: string
          status: string
        }
        Update: {
          actor_id?: string
          channel?: string
          command_id?: string
          created_at?: string
          id?: string
          note?: string
          reservation_id?: string
          status?: string
        }
        Relationships: []
      }
      rescheduling_communications: {
        Row: {
          actor_id: string
          channel: string
          event_id: string
          note: string
          reservation_id: string
          status: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          channel: string
          event_id: string
          note?: string
          reservation_id: string
          status: string
          updated_at?: string
          version?: number
        }
        Update: {
          actor_id?: string
          channel?: string
          event_id?: string
          note?: string
          reservation_id?: string
          status?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "rescheduling_communications_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rescheduling_communications_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      rescheduling_email_authorizations: {
        Row: {
          actor_id: string
          audience: string[]
          checks: NonNullable<Json>
          created_at: string
          event_id: string
          id: string
          note: string
          revoked_at: string | null
          revoked_by: string | null
          template_version: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          audience: string[]
          checks: NonNullable<Json>
          created_at?: string
          event_id: string
          id?: string
          note: string
          revoked_at?: string | null
          revoked_by?: string | null
          template_version: string
        }
        Update: {
          actor_id?: string
          audience?: string[]
          checks?: NonNullable<Json>
          created_at?: string
          event_id?: string
          id?: string
          note?: string
          revoked_at?: string | null
          revoked_by?: string | null
          template_version?: string
        }
        Relationships: []
      }
      rescheduling_email_test_log: {
        Row: {
          actor_id: string
          created_at: string
          event_id: string
          id: string
          recipient: string
          result: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          event_id: string
          id?: string
          recipient: string
          result: string
        }
        Update: {
          actor_id?: string
          created_at?: string
          event_id?: string
          id?: string
          recipient?: string
          result?: string
        }
        Relationships: []
      }
      rescheduling_guest_sessions: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          reservation_id: string
          session_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          reservation_id: string
          session_hash: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          reservation_id?: string
          session_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "rescheduling_guest_sessions_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rescheduling_guest_sessions_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      rescheduling_identity_attempts: {
        Row: {
          created_at: string
          event_id: string
          id: string
          reservation_id: string | null
          success: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          reservation_id?: string | null
          success: boolean
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          reservation_id?: string | null
          success?: boolean
        }
        Relationships: []
      }
      rescheduling_seat_history: {
        Row: {
          action: string
          actor_id: string
          after_data: NonNullable<Json>
          before_data: Json | null
          command_id: string
          created_at: string
          id: string
          reason: string
          release_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          after_data: NonNullable<Json>
          before_data?: Json | null
          command_id: string
          created_at?: string
          id?: string
          reason: string
          release_id: string
        }
        Update: {
          action?: string
          actor_id?: string
          after_data?: NonNullable<Json>
          before_data?: Json | null
          command_id?: string
          created_at?: string
          id?: string
          reason?: string
          release_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rescheduling_seat_history_release_id_fkey"
            columns: ["release_id"]
            isOneToOne: false
            referencedRelation: "rescheduling_seat_releases"
            referencedColumns: ["id"]
          },
        ]
      }
      rescheduling_seat_occupancies: {
        Row: {
          created_at: string
          created_by: string
          id: string
          nights: unknown
          release_id: string
          replacement_reservation_id: string
          window_choice: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          nights: unknown
          release_id: string
          replacement_reservation_id: string
          window_choice: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          nights?: unknown
          release_id?: string
          replacement_reservation_id?: string
          window_choice?: string
        }
        Relationships: [
          {
            foreignKeyName: "rescheduling_seat_occupancies_release_id_fkey"
            columns: ["release_id"]
            isOneToOne: false
            referencedRelation: "rescheduling_seat_releases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rescheduling_seat_occupancies_replacement_reservation_id_fkey"
            columns: ["replacement_reservation_id"]
            isOneToOne: true
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rescheduling_seat_occupancies_replacement_reservation_id_fkey"
            columns: ["replacement_reservation_id"]
            isOneToOne: true
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      rescheduling_seat_releases: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          event_id: string
          id: string
          kind: string
          offered_at: string | null
          offered_by: string | null
          package_id: string | null
          reason: string
          request_revision: number
          revoke_reason: string | null
          revoked_at: string | null
          revoked_by: string | null
          source_reservation_id: string
          state: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          event_id: string
          id?: string
          kind: string
          offered_at?: string | null
          offered_by?: string | null
          package_id?: string | null
          reason: string
          request_revision: number
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          source_reservation_id: string
          state: string
          updated_at?: string
          version?: number
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          event_id?: string
          id?: string
          kind?: string
          offered_at?: string | null
          offered_by?: string | null
          package_id?: string | null
          reason?: string
          request_revision?: number
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          source_reservation_id?: string
          state?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "rescheduling_seat_releases_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "event_rescheduling_campaigns"
            referencedColumns: ["event_id"]
          },
          {
            foreignKeyName: "rescheduling_seat_releases_source_reservation_id_fkey"
            columns: ["source_reservation_id"]
            isOneToOne: true
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rescheduling_seat_releases_source_reservation_id_fkey"
            columns: ["source_reservation_id"]
            isOneToOne: true
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      rescheduling_settlement_proposals: {
        Row: {
          actor_id: string
          authorized_amount: number | null
          calculated_amount: number
          checks: NonNullable<Json>
          command_id: string
          command_payload: NonNullable<Json>
          created_at: string
          id: string
          jersey_amount: number
          note: string
          reservation_id: string
          source_hash: string
          state: string
          version: number
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          authorized_amount?: number | null
          calculated_amount: number
          checks: NonNullable<Json>
          command_id: string
          command_payload: NonNullable<Json>
          created_at?: string
          id?: string
          jersey_amount?: number
          note: string
          reservation_id: string
          source_hash: string
          state: string
          version: number
        }
        Update: {
          actor_id?: string
          authorized_amount?: number | null
          calculated_amount?: number
          checks?: NonNullable<Json>
          command_id?: string
          command_payload?: NonNullable<Json>
          created_at?: string
          id?: string
          jersey_amount?: number
          note?: string
          reservation_id?: string
          source_hash?: string
          state?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "rescheduling_settlement_proposals_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rescheduling_settlement_proposals_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      reservas_turnera: {
        Row: {
          acepto_politica: boolean
          admin_visto_at: string | null
          alumno_id: string | null
          apellido: string
          celular: string | null
          coach_aviso_enviado_at: string | null
          coach_id: string
          coach_recordatorio_enviado_at: string | null
          comprobante_subido_at: string | null
          comprobante_url: string | null
          confirmacion_enviado_at: string | null
          created_at: string
          documento: string | null
          email: string
          email_expiracion_enviado_at: string | null
          email_instrucciones_enviado_at: string | null
          estado_economico: string
          estado_operativo: string
          fecha: string
          fecha_nacimiento: string | null
          form_responses: NonNullable<Json>
          google_event_id: string | null
          google_sync_error: string | null
          google_sync_status: string | null
          google_synced_at: string | null
          hold_expira_at: string | null
          hora_fin: string
          hora_inicio: string
          id: string
          metodo_pago: string | null
          moneda_snapshot: string | null
          motivo_rechazo: string | null
          nombre: string
          nota: string | null
          origen_link: string | null
          pago_estado: string | null
          pago_monto: number | null
          pago_mp_payment_id: string | null
          pago_mp_preference_id: string | null
          precio_snapshot: number | null
          recordatorio_15min_enviado_at: string | null
          recordatorio_enviado_at: string | null
          sede_id: string | null
          servicio_id: string
          updated_at: string
          upload_token: string | null
          verificado_at: string | null
          verificado_por: string | null
        }
        ComputedFields: never
        Insert: {
          acepto_politica?: boolean
          admin_visto_at?: string | null
          alumno_id?: string | null
          apellido: string
          celular?: string | null
          coach_aviso_enviado_at?: string | null
          coach_id: string
          coach_recordatorio_enviado_at?: string | null
          comprobante_subido_at?: string | null
          comprobante_url?: string | null
          confirmacion_enviado_at?: string | null
          created_at?: string
          documento?: string | null
          email: string
          email_expiracion_enviado_at?: string | null
          email_instrucciones_enviado_at?: string | null
          estado_economico?: string
          estado_operativo?: string
          fecha: string
          fecha_nacimiento?: string | null
          form_responses?: NonNullable<Json>
          google_event_id?: string | null
          google_sync_error?: string | null
          google_sync_status?: string | null
          google_synced_at?: string | null
          hold_expira_at?: string | null
          hora_fin: string
          hora_inicio: string
          id?: string
          metodo_pago?: string | null
          moneda_snapshot?: string | null
          motivo_rechazo?: string | null
          nombre: string
          nota?: string | null
          origen_link?: string | null
          pago_estado?: string | null
          pago_monto?: number | null
          pago_mp_payment_id?: string | null
          pago_mp_preference_id?: string | null
          precio_snapshot?: number | null
          recordatorio_15min_enviado_at?: string | null
          recordatorio_enviado_at?: string | null
          sede_id?: string | null
          servicio_id: string
          updated_at?: string
          upload_token?: string | null
          verificado_at?: string | null
          verificado_por?: string | null
        }
        Update: {
          acepto_politica?: boolean
          admin_visto_at?: string | null
          alumno_id?: string | null
          apellido?: string
          celular?: string | null
          coach_aviso_enviado_at?: string | null
          coach_id?: string
          coach_recordatorio_enviado_at?: string | null
          comprobante_subido_at?: string | null
          comprobante_url?: string | null
          confirmacion_enviado_at?: string | null
          created_at?: string
          documento?: string | null
          email?: string
          email_expiracion_enviado_at?: string | null
          email_instrucciones_enviado_at?: string | null
          estado_economico?: string
          estado_operativo?: string
          fecha?: string
          fecha_nacimiento?: string | null
          form_responses?: NonNullable<Json>
          google_event_id?: string | null
          google_sync_error?: string | null
          google_sync_status?: string | null
          google_synced_at?: string | null
          hold_expira_at?: string | null
          hora_fin?: string
          hora_inicio?: string
          id?: string
          metodo_pago?: string | null
          moneda_snapshot?: string | null
          motivo_rechazo?: string | null
          nombre?: string
          nota?: string | null
          origen_link?: string | null
          pago_estado?: string | null
          pago_monto?: number | null
          pago_mp_payment_id?: string | null
          pago_mp_preference_id?: string | null
          precio_snapshot?: number | null
          recordatorio_15min_enviado_at?: string | null
          recordatorio_enviado_at?: string | null
          sede_id?: string | null
          servicio_id?: string
          updated_at?: string
          upload_token?: string | null
          verificado_at?: string | null
          verificado_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reservas_turnera_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservas_turnera_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "reservas_turnera_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "reservas_turnera_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservas_turnera_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservas_turnera_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
          {
            foreignKeyName: "reservas_turnera_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservas_turnera_servicio_id_fkey"
            columns: ["servicio_id"]
            isOneToOne: false
            referencedRelation: "servicios_turnera"
            referencedColumns: ["id"]
          },
        ]
      }
      reservation_addons: {
        Row: {
          added_by: string | null
          addon_id: string
          cantidad: number
          created_at: string
          currency: string
          id: string
          noche_timing: string | null
          notas: string | null
          precio_unitario: number
          reservation_id: string
          subtotal: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          addon_id: string
          cantidad?: number
          created_at?: string
          currency?: string
          id?: string
          noche_timing?: string | null
          notas?: string | null
          precio_unitario?: number
          reservation_id: string
          subtotal?: number
          updated_at?: string
        }
        Update: {
          added_by?: string | null
          addon_id?: string
          cantidad?: number
          created_at?: string
          currency?: string
          id?: string
          noche_timing?: string | null
          notas?: string | null
          precio_unitario?: number
          reservation_id?: string
          subtotal?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_addons_addon_id_fkey"
            columns: ["addon_id"]
            isOneToOne: false
            referencedRelation: "event_addons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_addons_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_addons_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      reservation_cash_announcements: {
        Row: {
          actor_type: string | null
          alumno_id: string | null
          amount: number
          concepto: string
          created_at: string
          created_by: string | null
          currency: string
          external_participant_id: string | null
          fecha_limite: string | null
          id: string
          installment_number: number | null
          lugar_previsto: string | null
          nota_libre: string | null
          payment_id: string | null
          reservation_id: string
          resolved_at: string | null
          resolved_by: string | null
          resolved_motivo: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actor_type?: string | null
          alumno_id?: string | null
          amount: number
          concepto: string
          created_at?: string
          created_by?: string | null
          currency: string
          external_participant_id?: string | null
          fecha_limite?: string | null
          id?: string
          installment_number?: number | null
          lugar_previsto?: string | null
          nota_libre?: string | null
          payment_id?: string | null
          reservation_id: string
          resolved_at?: string | null
          resolved_by?: string | null
          resolved_motivo?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          actor_type?: string | null
          alumno_id?: string | null
          amount?: number
          concepto?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          external_participant_id?: string | null
          fecha_limite?: string | null
          id?: string
          installment_number?: number | null
          lugar_previsto?: string | null
          nota_libre?: string | null
          payment_id?: string | null
          reservation_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          resolved_motivo?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_cash_announcements_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_cash_announcements_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      reservation_checklist_data: {
        Row: {
          alumno_id: string | null
          completed: boolean
          created_at: string
          data: NonNullable<Json>
          file_url: string | null
          id: string
          needs_advice: boolean
          reservation_id: string
          step_key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          completed?: boolean
          created_at?: string
          data?: NonNullable<Json>
          file_url?: string | null
          id?: string
          needs_advice?: boolean
          reservation_id: string
          step_key: string
          updated_at?: string
        }
        Update: {
          alumno_id?: string | null
          completed?: boolean
          created_at?: string
          data?: NonNullable<Json>
          file_url?: string | null
          id?: string
          needs_advice?: boolean
          reservation_id?: string
          step_key?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_checklist_data_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_checklist_data_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "reservation_checklist_data_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "reservation_checklist_data_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_checklist_data_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      reservation_financial_adjustments: {
        Row: {
          alumno_id: string | null
          created_at: string
          created_by: string | null
          estado: string
          event_id: string
          id: string
          moneda: string
          monto_disponible: number
          monto_original: number
          motivo: string | null
          origen_cambio_id: string | null
          reservation_id: string
          tipo: string
          updated_at: string
          vence_el: string | null
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          created_at?: string
          created_by?: string | null
          estado?: string
          event_id: string
          id?: string
          moneda?: string
          monto_disponible?: number
          monto_original: number
          motivo?: string | null
          origen_cambio_id?: string | null
          reservation_id: string
          tipo: string
          updated_at?: string
          vence_el?: string | null
        }
        Update: {
          alumno_id?: string | null
          created_at?: string
          created_by?: string | null
          estado?: string
          event_id?: string
          id?: string
          moneda?: string
          monto_disponible?: number
          monto_original?: number
          motivo?: string | null
          origen_cambio_id?: string | null
          reservation_id?: string
          tipo?: string
          updated_at?: string
          vence_el?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reservation_financial_adjustments_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_financial_adjustments_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "reservation_financial_adjustments_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "reservation_financial_adjustments_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_financial_adjustments_origen_cambio_id_fkey"
            columns: ["origen_cambio_id"]
            isOneToOne: false
            referencedRelation: "event_package_change_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_financial_adjustments_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_financial_adjustments_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      reservation_installment_history: {
        Row: {
          action: string
          after: Json | null
          before: Json | null
          changed_at: string
          changed_by: string | null
          id: string
          new_installment_id: string | null
          payment_id: string | null
          previous_installment_id: string | null
          reason: string
          reservation_id: string
          reservation_installment_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          after?: Json | null
          before?: Json | null
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_installment_id?: string | null
          payment_id?: string | null
          previous_installment_id?: string | null
          reason: string
          reservation_id: string
          reservation_installment_id?: string | null
        }
        Update: {
          action?: string
          after?: Json | null
          before?: Json | null
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_installment_id?: string | null
          payment_id?: string | null
          previous_installment_id?: string | null
          reason?: string
          reservation_id?: string
          reservation_installment_id?: string | null
        }
        Relationships: []
      }
      reservation_installment_reminders: {
        Row: {
          channel: Database["public"]["Enums"]["installment_reminder_channel"]
          created_at: string
          error_message: string | null
          id: string
          idempotency_key: string
          offset_days: number
          recipient_email: string | null
          recipient_type: Database["public"]["Enums"]["installment_reminder_recipient"]
          reservation_installment_id: string
          sent_at: string | null
          status: Database["public"]["Enums"]["installment_reminder_status"]
        }
        ComputedFields: never
        Insert: {
          channel: Database["public"]["Enums"]["installment_reminder_channel"]
          created_at?: string
          error_message?: string | null
          id?: string
          idempotency_key: string
          offset_days: number
          recipient_email?: string | null
          recipient_type: Database["public"]["Enums"]["installment_reminder_recipient"]
          reservation_installment_id: string
          sent_at?: string | null
          status?: Database["public"]["Enums"]["installment_reminder_status"]
        }
        Update: {
          channel?: Database["public"]["Enums"]["installment_reminder_channel"]
          created_at?: string
          error_message?: string | null
          id?: string
          idempotency_key?: string
          offset_days?: number
          recipient_email?: string | null
          recipient_type?: Database["public"]["Enums"]["installment_reminder_recipient"]
          reservation_installment_id?: string
          sent_at?: string | null
          status?: Database["public"]["Enums"]["installment_reminder_status"]
        }
        Relationships: [
          {
            foreignKeyName: "reservation_installment_reminde_reservation_installment_id_fkey"
            columns: ["reservation_installment_id"]
            isOneToOne: false
            referencedRelation: "reservation_installments"
            referencedColumns: ["id"]
          },
        ]
      }
      reservation_installments: {
        Row: {
          amount: number
          balance_due: number
          condoned_amount: number
          condoned_at: string | null
          condoned_by: string | null
          created_at: string
          currency: string
          due_date: string | null
          due_date_original: string | null
          event_installment_id: string | null
          external_payment_url: string | null
          id: string
          installment_number: number
          installment_type: Database["public"]["Enums"]["installment_type_enum"]
          label: string
          monto_original: number | null
          monto_pagado: number
          notas: string | null
          original_due_date: string | null
          paid_amount: number
          reprogramada_at: string | null
          reprogramada_por: string | null
          rescheduled_at: string | null
          rescheduled_by: string | null
          rescheduled_from_due_date: string | null
          reservation_id: string
          saldo_pendiente: number | null
          sort_order: number
          status: string
          status_reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance_due?: number
          condoned_amount?: number
          condoned_at?: string | null
          condoned_by?: string | null
          created_at?: string
          currency: string
          due_date?: string | null
          due_date_original?: string | null
          event_installment_id?: string | null
          external_payment_url?: string | null
          id?: string
          installment_number: number
          installment_type?: Database["public"]["Enums"]["installment_type_enum"]
          label: string
          monto_original?: number | null
          monto_pagado?: number
          notas?: string | null
          original_due_date?: string | null
          paid_amount?: number
          reprogramada_at?: string | null
          reprogramada_por?: string | null
          rescheduled_at?: string | null
          rescheduled_by?: string | null
          rescheduled_from_due_date?: string | null
          reservation_id: string
          saldo_pendiente?: number | null
          sort_order?: number
          status?: string
          status_reason?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          balance_due?: number
          condoned_amount?: number
          condoned_at?: string | null
          condoned_by?: string | null
          created_at?: string
          currency?: string
          due_date?: string | null
          due_date_original?: string | null
          event_installment_id?: string | null
          external_payment_url?: string | null
          id?: string
          installment_number?: number
          installment_type?: Database["public"]["Enums"]["installment_type_enum"]
          label?: string
          monto_original?: number | null
          monto_pagado?: number
          notas?: string | null
          original_due_date?: string | null
          paid_amount?: number
          reprogramada_at?: string | null
          reprogramada_por?: string | null
          rescheduled_at?: string | null
          rescheduled_by?: string | null
          rescheduled_from_due_date?: string | null
          reservation_id?: string
          saldo_pendiente?: number | null
          sort_order?: number
          status?: string
          status_reason?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_installments_event_installment_id_fkey"
            columns: ["event_installment_id"]
            isOneToOne: false
            referencedRelation: "event_installments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_installments_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_installments_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      reservation_notifications: {
        Row: {
          alumno_id: string | null
          asunto: string
          canal: string
          contenido: string
          created_at: string
          enviado_por: string | null
          enviado_por_email: string | null
          id: string
          idempotency_key: string | null
          metadata: Json | null
          reservation_id: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          asunto: string
          canal?: string
          contenido: string
          created_at?: string
          enviado_por?: string | null
          enviado_por_email?: string | null
          id?: string
          idempotency_key?: string | null
          metadata?: Json | null
          reservation_id: string
          tipo?: string
        }
        Update: {
          alumno_id?: string | null
          asunto?: string
          canal?: string
          contenido?: string
          created_at?: string
          enviado_por?: string | null
          enviado_por_email?: string | null
          id?: string
          idempotency_key?: string | null
          metadata?: Json | null
          reservation_id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_notifications_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_notifications_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "reservation_notifications_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "reservation_notifications_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_notifications_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      reservation_payment_changes: {
        Row: {
          action: string
          changed_by: string | null
          changed_by_email: string | null
          created_at: string
          field_changed: string | null
          id: string
          new_value: string | null
          old_value: string | null
          payment_id: string
          reason: string | null
          reservation_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          changed_by?: string | null
          changed_by_email?: string | null
          created_at?: string
          field_changed?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
          payment_id: string
          reason?: string | null
          reservation_id: string
        }
        Update: {
          action?: string
          changed_by?: string | null
          changed_by_email?: string | null
          created_at?: string
          field_changed?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
          payment_id?: string
          reason?: string | null
          reservation_id?: string
        }
        Relationships: []
      }
      reservation_payment_intents: {
        Row: {
          actor_type: string | null
          amount: number
          concepto: string
          created_at: string
          created_by: string | null
          currency: string
          expires_at: string
          id: string
          init_point: string | null
          installment_number: number | null
          payload: Json | null
          preference_id: string | null
          reservation_id: string
          resolved_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actor_type?: string | null
          amount: number
          concepto: string
          created_at?: string
          created_by?: string | null
          currency: string
          expires_at?: string
          id?: string
          init_point?: string | null
          installment_number?: number | null
          payload?: Json | null
          preference_id?: string | null
          reservation_id: string
          resolved_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          actor_type?: string | null
          amount?: number
          concepto?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          expires_at?: string
          id?: string
          init_point?: string | null
          installment_number?: number | null
          payload?: Json | null
          preference_id?: string | null
          reservation_id?: string
          resolved_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_payment_intents_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_payment_intents_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      reservation_payments: {
        Row: {
          alumno_id: string | null
          amount: number
          anulado_at: string | null
          anulado_motivo: string | null
          anulado_por: string | null
          comision_mp: number | null
          created_at: string
          cuenta_mp_id: string | null
          currency: string
          equivalent_amount_event_currency: number | null
          event_currency: string | null
          exchange_rate_to_event_currency: number | null
          fees_synced_at: string | null
          fx_base_amount: number | null
          fx_reference_rate: number | null
          fx_surcharge_amount: number | null
          fx_surcharge_pct: number | null
          id: string
          iibb: number | null
          installment_id: string | null
          installment_number: number | null
          manual_override: boolean
          mp_explicit_installment: boolean
          mp_payment_id: string | null
          neto_recibido: number | null
          notes: string | null
          obligation_amount_contract: number | null
          original_amount: number | null
          original_currency: string | null
          otros_fees: number | null
          payment_date: string
          payment_method: string
          payment_policy_snapshot: Json | null
          payment_reference: string | null
          proof_url: string | null
          reservation_id: string
          review_action: string | null
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          amount: number
          anulado_at?: string | null
          anulado_motivo?: string | null
          anulado_por?: string | null
          comision_mp?: number | null
          created_at?: string
          cuenta_mp_id?: string | null
          currency?: string
          equivalent_amount_event_currency?: number | null
          event_currency?: string | null
          exchange_rate_to_event_currency?: number | null
          fees_synced_at?: string | null
          fx_base_amount?: number | null
          fx_reference_rate?: number | null
          fx_surcharge_amount?: number | null
          fx_surcharge_pct?: number | null
          id?: string
          iibb?: number | null
          installment_id?: string | null
          installment_number?: number | null
          manual_override?: boolean
          mp_explicit_installment?: boolean
          mp_payment_id?: string | null
          neto_recibido?: number | null
          notes?: string | null
          obligation_amount_contract?: number | null
          original_amount?: number | null
          original_currency?: string | null
          otros_fees?: number | null
          payment_date?: string
          payment_method?: string
          payment_policy_snapshot?: Json | null
          payment_reference?: string | null
          proof_url?: string | null
          reservation_id: string
          review_action?: string | null
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Update: {
          alumno_id?: string | null
          amount?: number
          anulado_at?: string | null
          anulado_motivo?: string | null
          anulado_por?: string | null
          comision_mp?: number | null
          created_at?: string
          cuenta_mp_id?: string | null
          currency?: string
          equivalent_amount_event_currency?: number | null
          event_currency?: string | null
          exchange_rate_to_event_currency?: number | null
          fees_synced_at?: string | null
          fx_base_amount?: number | null
          fx_reference_rate?: number | null
          fx_surcharge_amount?: number | null
          fx_surcharge_pct?: number | null
          id?: string
          iibb?: number | null
          installment_id?: string | null
          installment_number?: number | null
          manual_override?: boolean
          mp_explicit_installment?: boolean
          mp_payment_id?: string | null
          neto_recibido?: number | null
          notes?: string | null
          obligation_amount_contract?: number | null
          original_amount?: number | null
          original_currency?: string | null
          otros_fees?: number | null
          payment_date?: string
          payment_method?: string
          payment_policy_snapshot?: Json | null
          payment_reference?: string | null
          proof_url?: string | null
          reservation_id?: string
          review_action?: string | null
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_payments_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_payments_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "reservation_payments_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "reservation_payments_cuenta_mp_id_fkey"
            columns: ["cuenta_mp_id"]
            isOneToOne: false
            referencedRelation: "cuentas_mp"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_payments_installment_id_fkey"
            columns: ["installment_id"]
            isOneToOne: false
            referencedRelation: "reservation_installments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_payments_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_payments_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      reservation_refund_obligations: {
        Row: {
          ajustado_manual: boolean
          created_at: string
          created_by: string | null
          estado: string
          fuente: string | null
          id: string
          moneda: string
          monto_bruto: number
          monto_devuelto: number
          monto_retenido: number
          monto_sugerido: number
          politica_texto: string | null
          regla_aplicada: string | null
          reservation_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ajustado_manual?: boolean
          created_at?: string
          created_by?: string | null
          estado: string
          fuente?: string | null
          id?: string
          moneda?: string
          monto_bruto?: number
          monto_devuelto?: number
          monto_retenido?: number
          monto_sugerido?: number
          politica_texto?: string | null
          regla_aplicada?: string | null
          reservation_id: string
          updated_at?: string
        }
        Update: {
          ajustado_manual?: boolean
          created_at?: string
          created_by?: string | null
          estado?: string
          fuente?: string | null
          id?: string
          moneda?: string
          monto_bruto?: number
          monto_devuelto?: number
          monto_retenido?: number
          monto_sugerido?: number
          politica_texto?: string | null
          regla_aplicada?: string | null
          reservation_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_refund_obligations_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_refund_obligations_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      reservation_rescheduling_history: {
        Row: {
          actor_id: string | null
          after_data: NonNullable<Json>
          before_data: Json | null
          command_id: string
          created_at: string
          id: string
          origin: string
          reservation_id: string
          revision: number
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          after_data: NonNullable<Json>
          before_data?: Json | null
          command_id: string
          created_at?: string
          id?: string
          origin: string
          reservation_id: string
          revision: number
        }
        Update: {
          actor_id?: string | null
          after_data?: NonNullable<Json>
          before_data?: Json | null
          command_id?: string
          created_at?: string
          id?: string
          origin?: string
          reservation_id?: string
          revision?: number
        }
        Relationships: [
          {
            foreignKeyName: "reservation_rescheduling_history_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_rescheduling_history_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      reservation_rescheduling_requests: {
        Row: {
          actor_id: string | null
          admin_note: string
          choice: string
          command_id: string
          consent_at: string
          consent_text: string
          created_at: string
          delivery: string | null
          event_id: string
          jersey_consent: boolean
          jersey_requested: boolean | null
          jersey_size: string | null
          note: string
          origin: string
          policy_version: string
          reservation_id: string
          review_status: string
          reviewed_at: string | null
          reviewed_by: string | null
          revision: number
          snapshot: NonNullable<Json>
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          admin_note?: string
          choice: string
          command_id: string
          consent_at: string
          consent_text: string
          created_at?: string
          delivery?: string | null
          event_id: string
          jersey_consent?: boolean
          jersey_requested?: boolean | null
          jersey_size?: string | null
          note?: string
          origin: string
          policy_version: string
          reservation_id: string
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          revision?: number
          snapshot: NonNullable<Json>
          source: string
          updated_at?: string
        }
        Update: {
          actor_id?: string | null
          admin_note?: string
          choice?: string
          command_id?: string
          consent_at?: string
          consent_text?: string
          created_at?: string
          delivery?: string | null
          event_id?: string
          jersey_consent?: boolean
          jersey_requested?: boolean | null
          jersey_size?: string | null
          note?: string
          origin?: string
          policy_version?: string
          reservation_id?: string
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          revision?: number
          snapshot?: NonNullable<Json>
          source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_rescheduling_requests_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "event_rescheduling_campaigns"
            referencedColumns: ["event_id"]
          },
          {
            foreignKeyName: "reservation_rescheduling_requests_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_rescheduling_requests_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      reservation_roommates: {
        Row: {
          alumno_id: string | null
          confirmado: boolean
          created_at: string
          email: string | null
          event_id: string | null
          id: string
          invited_by_alumno_id: string | null
          nombre: string
          posicion: number
          reservation_id: string
          status: string
          telefono: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          confirmado?: boolean
          created_at?: string
          email?: string | null
          event_id?: string | null
          id?: string
          invited_by_alumno_id?: string | null
          nombre: string
          posicion: number
          reservation_id: string
          status?: string
          telefono?: string | null
          updated_at?: string
        }
        Update: {
          alumno_id?: string | null
          confirmado?: boolean
          created_at?: string
          email?: string | null
          event_id?: string | null
          id?: string
          invited_by_alumno_id?: string | null
          nombre?: string
          posicion?: number
          reservation_id?: string
          status?: string
          telefono?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_roommates_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_roommates_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "reservation_roommates_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "reservation_roommates_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_roommates_invited_by_alumno_id_fkey"
            columns: ["invited_by_alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_roommates_invited_by_alumno_id_fkey"
            columns: ["invited_by_alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "reservation_roommates_invited_by_alumno_id_fkey"
            columns: ["invited_by_alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "reservation_roommates_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_roommates_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      reservation_status_history: {
        Row: {
          changed_by: string | null
          changed_by_role: string | null
          created_at: string
          id: string
          new_payment_status: string | null
          new_reservation_status: string | null
          note: string | null
          old_payment_status: string | null
          old_reservation_status: string | null
          reservation_id: string
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          changed_by_role?: string | null
          created_at?: string
          id?: string
          new_payment_status?: string | null
          new_reservation_status?: string | null
          note?: string | null
          old_payment_status?: string | null
          old_reservation_status?: string | null
          reservation_id: string
        }
        Update: {
          changed_by?: string | null
          changed_by_role?: string | null
          created_at?: string
          id?: string
          new_payment_status?: string | null
          new_reservation_status?: string | null
          note?: string | null
          old_payment_status?: string | null
          old_reservation_status?: string | null
          reservation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_status_history_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_status_history_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      reservation_terms_reminders: {
        Row: {
          attempts: number
          created_at: string
          id: string
          kind: string
          last_error: string | null
          recipient: string | null
          reservation_id: string
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          id?: string
          kind: string
          last_error?: string | null
          recipient?: string | null
          reservation_id: string
          sent_at?: string | null
          status?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          id?: string
          kind?: string
          last_error?: string | null
          recipient?: string | null
          reservation_id?: string
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_terms_reminders_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_terms_reminders_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      reservation_transfer_direct_payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          currency: string | null
          id: string
          notes: string | null
          original_reservation_id: string
          paid_at: string
          proof_path: string | null
          replacement_reservation_id: string
          status: string
          transfer_id: string
          updated_at: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          currency?: string | null
          id?: string
          notes?: string | null
          original_reservation_id: string
          paid_at: string
          proof_path?: string | null
          replacement_reservation_id: string
          status?: string
          transfer_id: string
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          currency?: string | null
          id?: string
          notes?: string | null
          original_reservation_id?: string
          paid_at?: string
          proof_path?: string | null
          replacement_reservation_id?: string
          status?: string
          transfer_id?: string
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reservation_transfer_direct_payments_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "reservation_transfers"
            referencedColumns: ["id"]
          },
        ]
      }
      reservation_transfers: {
        Row: {
          admin_contacted_at: string | null
          agreement_defined_at: string | null
          amount_to_original: number
          amount_to_reybaud: number
          completed_at: string | null
          created_at: string
          created_by: string | null
          deposit_amount: number
          deposit_paid_at: string | null
          direct_payment_amount: number
          event_id: string
          id: string
          notes: string | null
          original_paid_amount: number
          original_previous_status: string | null
          original_reservation_id: string
          package_id: string | null
          payment_mode: string | null
          replacement_reservation_id: string | null
          reybaud_refund_amount: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_contacted_at?: string | null
          agreement_defined_at?: string | null
          amount_to_original?: number
          amount_to_reybaud?: number
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          deposit_amount?: number
          deposit_paid_at?: string | null
          direct_payment_amount?: number
          event_id: string
          id?: string
          notes?: string | null
          original_paid_amount?: number
          original_previous_status?: string | null
          original_reservation_id: string
          package_id?: string | null
          payment_mode?: string | null
          replacement_reservation_id?: string | null
          reybaud_refund_amount?: number
          status?: string
          updated_at?: string
        }
        Update: {
          admin_contacted_at?: string | null
          agreement_defined_at?: string | null
          amount_to_original?: number
          amount_to_reybaud?: number
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          deposit_amount?: number
          deposit_paid_at?: string | null
          direct_payment_amount?: number
          event_id?: string
          id?: string
          notes?: string | null
          original_paid_amount?: number
          original_previous_status?: string | null
          original_reservation_id?: string
          package_id?: string | null
          payment_mode?: string | null
          replacement_reservation_id?: string | null
          reybaud_refund_amount?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_transfers_original_reservation_id_fkey"
            columns: ["original_reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_transfers_original_reservation_id_fkey"
            columns: ["original_reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
          {
            foreignKeyName: "reservation_transfers_replacement_reservation_id_fkey"
            columns: ["replacement_reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_transfers_replacement_reservation_id_fkey"
            columns: ["replacement_reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      roadbook_prospect_links: {
        Row: {
          apellido: string
          created_at: string
          created_by: string | null
          email: string
          event_id: string
          expires_at: string
          id: string
          nombre: string
          open_count: number
          opened_at: string | null
          token: string
        }
        ComputedFields: never
        Insert: {
          apellido: string
          created_at?: string
          created_by?: string | null
          email: string
          event_id: string
          expires_at: string
          id?: string
          nombre: string
          open_count?: number
          opened_at?: string | null
          token: string
        }
        Update: {
          apellido?: string
          created_at?: string
          created_by?: string | null
          email?: string
          event_id?: string
          expires_at?: string
          id?: string
          nombre?: string
          open_count?: number
          opened_at?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "roadbook_prospect_links_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      roadbook_templates: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          nombre: string
          roadbook: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          nombre: string
          roadbook: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          nombre?: string
          roadbook?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      scan_incidents: {
        Row: {
          accion_resolucion: string | null
          codigo: string
          created_at: string
          detalle: string | null
          estado: string
          id: string
          motivo: string
          resolved_at: string | null
          resolved_barcode_id: string | null
          resolved_by: string | null
          scanned_by: string | null
          supplier_order_id: string | null
          supplier_order_item_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accion_resolucion?: string | null
          codigo: string
          created_at?: string
          detalle?: string | null
          estado?: string
          id?: string
          motivo: string
          resolved_at?: string | null
          resolved_barcode_id?: string | null
          resolved_by?: string | null
          scanned_by?: string | null
          supplier_order_id?: string | null
          supplier_order_item_id?: string | null
          updated_at?: string
        }
        Update: {
          accion_resolucion?: string | null
          codigo?: string
          created_at?: string
          detalle?: string | null
          estado?: string
          id?: string
          motivo?: string
          resolved_at?: string | null
          resolved_barcode_id?: string | null
          resolved_by?: string | null
          scanned_by?: string | null
          supplier_order_id?: string | null
          supplier_order_item_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "scan_incidents_resolved_barcode_id_fkey"
            columns: ["resolved_barcode_id"]
            isOneToOne: false
            referencedRelation: "product_barcodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scan_incidents_supplier_order_id_fkey"
            columns: ["supplier_order_id"]
            isOneToOne: false
            referencedRelation: "supplier_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scan_incidents_supplier_order_item_id_fkey"
            columns: ["supplier_order_item_id"]
            isOneToOne: false
            referencedRelation: "supplier_order_items"
            referencedColumns: ["id"]
          },
        ]
      }
      sedes: {
        Row: {
          activa: boolean
          ciudad: string | null
          created_at: string
          direccion: string | null
          id: string
          nombre: string
          provincia: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          ciudad?: string | null
          created_at?: string
          direccion?: string | null
          id?: string
          nombre: string
          provincia?: string | null
          updated_at?: string
        }
        Update: {
          activa?: boolean
          ciudad?: string | null
          created_at?: string
          direccion?: string | null
          id?: string
          nombre?: string
          provincia?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      servicio_turnera_precio_programado: {
        Row: {
          aplicado_at: string | null
          created_at: string
          fecha_vigencia: string
          id: string
          notas: string | null
          precio_anterior: number
          precio_nuevo: number
          servicio_id: string
        }
        ComputedFields: never
        Insert: {
          aplicado_at?: string | null
          created_at?: string
          fecha_vigencia: string
          id?: string
          notas?: string | null
          precio_anterior: number
          precio_nuevo: number
          servicio_id: string
        }
        Update: {
          aplicado_at?: string | null
          created_at?: string
          fecha_vigencia?: string
          id?: string
          notas?: string | null
          precio_anterior?: number
          precio_nuevo?: number
          servicio_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "servicio_turnera_precio_programado_servicio_id_fkey"
            columns: ["servicio_id"]
            isOneToOne: false
            referencedRelation: "servicios_turnera"
            referencedColumns: ["id"]
          },
        ]
      }
      servicios_turnera: {
        Row: {
          activo: boolean
          anticipacion_horas_minima: number
          archivado: boolean
          coach_recordatorio_horas_antes: number
          created_at: string
          descripcion: string | null
          duracion_minutos: number
          email_coach_enabled: boolean
          email_coach_recordatorio_enabled: boolean
          email_confirmacion_enabled: boolean
          email_recordatorio_enabled: boolean
          form_fields: NonNullable<Json>
          honorario_id: string | null
          ics_adjunto: boolean
          id: string
          modalidad: string | null
          moneda: string
          nombre: string
          pago_modo: string
          pago_monto_sena: number | null
          politica_cancelacion: string | null
          precio: number | null
          recordatorio_horas_antes: number
          sede_id: string | null
          slug: string
          tipo_actividad: string
          updated_at: string
          whatsapp_coach_recordatorio_enabled: boolean
          whatsapp_recordatorio_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          anticipacion_horas_minima?: number
          archivado?: boolean
          coach_recordatorio_horas_antes?: number
          created_at?: string
          descripcion?: string | null
          duracion_minutos?: number
          email_coach_enabled?: boolean
          email_coach_recordatorio_enabled?: boolean
          email_confirmacion_enabled?: boolean
          email_recordatorio_enabled?: boolean
          form_fields?: NonNullable<Json>
          honorario_id?: string | null
          ics_adjunto?: boolean
          id?: string
          modalidad?: string | null
          moneda?: string
          nombre: string
          pago_modo?: string
          pago_monto_sena?: number | null
          politica_cancelacion?: string | null
          precio?: number | null
          recordatorio_horas_antes?: number
          sede_id?: string | null
          slug: string
          tipo_actividad?: string
          updated_at?: string
          whatsapp_coach_recordatorio_enabled?: boolean
          whatsapp_recordatorio_enabled?: boolean
        }
        Update: {
          activo?: boolean
          anticipacion_horas_minima?: number
          archivado?: boolean
          coach_recordatorio_horas_antes?: number
          created_at?: string
          descripcion?: string | null
          duracion_minutos?: number
          email_coach_enabled?: boolean
          email_coach_recordatorio_enabled?: boolean
          email_confirmacion_enabled?: boolean
          email_recordatorio_enabled?: boolean
          form_fields?: NonNullable<Json>
          honorario_id?: string | null
          ics_adjunto?: boolean
          id?: string
          modalidad?: string | null
          moneda?: string
          nombre?: string
          pago_modo?: string
          pago_monto_sena?: number | null
          politica_cancelacion?: string | null
          precio?: number | null
          recordatorio_horas_antes?: number
          sede_id?: string | null
          slug?: string
          tipo_actividad?: string
          updated_at?: string
          whatsapp_coach_recordatorio_enabled?: boolean
          whatsapp_recordatorio_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "servicios_turnera_honorario_id_fkey"
            columns: ["honorario_id"]
            isOneToOne: false
            referencedRelation: "honorarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "servicios_turnera_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
        ]
      }
      sesiones_extra: {
        Row: {
          alumno_id: string
          comentario: string | null
          created_at: string
          duracion_minutos: number | null
          fecha: string
          id: string
          nombre: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          comentario?: string | null
          created_at?: string
          duracion_minutos?: number | null
          fecha: string
          id?: string
          nombre?: string | null
          tipo?: string
        }
        Update: {
          alumno_id?: string
          comentario?: string | null
          created_at?: string
          duracion_minutos?: number | null
          fecha?: string
          id?: string
          nombre?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "sesiones_extra_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sesiones_extra_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "sesiones_extra_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      solicitudes_cambio_plan: {
        Row: {
          alumno_id: string
          created_at: string
          diferencia: number | null
          estado: string
          id: string
          nota: string | null
          plan_actual_id: string | null
          plan_actual_nombre: string | null
          plan_nuevo_id: string | null
          plan_nuevo_nombre: string | null
          resuelto_at: string | null
          resuelto_por: string | null
          scope: string
          sub_actual_id: string | null
          sub_nueva_id: string | null
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          created_at?: string
          diferencia?: number | null
          estado?: string
          id?: string
          nota?: string | null
          plan_actual_id?: string | null
          plan_actual_nombre?: string | null
          plan_nuevo_id?: string | null
          plan_nuevo_nombre?: string | null
          resuelto_at?: string | null
          resuelto_por?: string | null
          scope?: string
          sub_actual_id?: string | null
          sub_nueva_id?: string | null
        }
        Update: {
          alumno_id?: string
          created_at?: string
          diferencia?: number | null
          estado?: string
          id?: string
          nota?: string | null
          plan_actual_id?: string | null
          plan_actual_nombre?: string | null
          plan_nuevo_id?: string | null
          plan_nuevo_nombre?: string | null
          resuelto_at?: string | null
          resuelto_por?: string | null
          scope?: string
          sub_actual_id?: string | null
          sub_nueva_id?: string | null
        }
        Relationships: []
      }
      stock_count_items: {
        Row: {
          contado: number | null
          count_id: string
          created_at: string
          diferencia: number | null
          esperado: number | null
          id: string
          movement_id: string | null
          product_id: string | null
          product_name: string | null
          variante: string | null
        }
        ComputedFields: never
        Insert: {
          contado?: number | null
          count_id: string
          created_at?: string
          diferencia?: number | null
          esperado?: number | null
          id?: string
          movement_id?: string | null
          product_id?: string | null
          product_name?: string | null
          variante?: string | null
        }
        Update: {
          contado?: number | null
          count_id?: string
          created_at?: string
          diferencia?: number | null
          esperado?: number | null
          id?: string
          movement_id?: string | null
          product_id?: string | null
          product_name?: string | null
          variante?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_count_items_count_id_fkey"
            columns: ["count_id"]
            isOneToOne: false
            referencedRelation: "stock_counts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_count_items_movement_id_fkey"
            columns: ["movement_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_count_items_movement_id_fkey"
            columns: ["movement_id"]
            isOneToOne: false
            referencedRelation: "vw_stock_negativo"
            referencedColumns: ["movimiento_id"]
          },
          {
            foreignKeyName: "stock_count_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_products"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_counts: {
        Row: {
          categoria: string | null
          confirmado_por: string | null
          confirmado_por_nombre: string | null
          created_at: string
          estado: string
          finalizado_at: string | null
          id: string
          items_coinciden: number
          items_diferencia: number
          items_sin_contar: number
          movimientos_generados: number
          observaciones: string | null
          reporte: string | null
          total_items: number
          unidades_faltantes: number
          unidades_sobrantes: number
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          confirmado_por?: string | null
          confirmado_por_nombre?: string | null
          created_at?: string
          estado?: string
          finalizado_at?: string | null
          id?: string
          items_coinciden?: number
          items_diferencia?: number
          items_sin_contar?: number
          movimientos_generados?: number
          observaciones?: string | null
          reporte?: string | null
          total_items?: number
          unidades_faltantes?: number
          unidades_sobrantes?: number
        }
        Update: {
          categoria?: string | null
          confirmado_por?: string | null
          confirmado_por_nombre?: string | null
          created_at?: string
          estado?: string
          finalizado_at?: string | null
          id?: string
          items_coinciden?: number
          items_diferencia?: number
          items_sin_contar?: number
          movimientos_generados?: number
          observaciones?: string | null
          reporte?: string | null
          total_items?: number
          unidades_faltantes?: number
          unidades_sobrantes?: number
        }
        Relationships: []
      }
      stock_movements: {
        Row: {
          cambio_id: string | null
          cantidad: number
          created_at: string
          id: string
          metodo: Database["public"]["Enums"]["cambio_metodo"] | null
          motivo: string | null
          order_id: string | null
          order_item_id: string | null
          product_id: string
          registrado_por: string | null
          reversa_de_movimiento_id: string | null
          stock_anterior: number
          stock_nuevo: number
          tipo: string
          variante: string | null
        }
        ComputedFields: never
        Insert: {
          cambio_id?: string | null
          cantidad: number
          created_at?: string
          id?: string
          metodo?: Database["public"]["Enums"]["cambio_metodo"] | null
          motivo?: string | null
          order_id?: string | null
          order_item_id?: string | null
          product_id: string
          registrado_por?: string | null
          reversa_de_movimiento_id?: string | null
          stock_anterior: number
          stock_nuevo: number
          tipo?: string
          variante?: string | null
        }
        Update: {
          cambio_id?: string | null
          cantidad?: number
          created_at?: string
          id?: string
          metodo?: Database["public"]["Enums"]["cambio_metodo"] | null
          motivo?: string | null
          order_id?: string | null
          order_item_id?: string | null
          product_id?: string
          registrado_por?: string | null
          reversa_de_movimiento_id?: string | null
          stock_anterior?: number
          stock_nuevo?: number
          tipo?: string
          variante?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_cambio_id_fkey"
            columns: ["cambio_id"]
            isOneToOne: false
            referencedRelation: "store_cambios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_reversa_fk"
            columns: ["reversa_de_movimiento_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_reversa_fk"
            columns: ["reversa_de_movimiento_id"]
            isOneToOne: false
            referencedRelation: "vw_stock_negativo"
            referencedColumns: ["movimiento_id"]
          },
        ]
      }
      store_banners: {
        Row: {
          active: boolean
          button_text: string | null
          created_at: string
          end_date: string | null
          id: string
          image_url: string | null
          link_url: string | null
          sort_order: number
          start_date: string | null
          subtitle: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          button_text?: string | null
          created_at?: string
          end_date?: string | null
          id?: string
          image_url?: string | null
          link_url?: string | null
          sort_order?: number
          start_date?: string | null
          subtitle?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          button_text?: string | null
          created_at?: string
          end_date?: string | null
          id?: string
          image_url?: string | null
          link_url?: string | null
          sort_order?: number
          start_date?: string | null
          subtitle?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      store_cambio_corrections: {
        Row: {
          actor_id: string
          actor_label: string
          after_data: NonNullable<Json>
          before_data: NonNullable<Json>
          cambio_id: string
          created_at: string
          id: string
          kind: string
          operational_snapshot: NonNullable<Json>
          reason: string
          replacement_movement_id: string | null
          request_id: string
          reverse_movement_id: string | null
          revision: number | null
          source_movement_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          actor_label: string
          after_data: NonNullable<Json>
          before_data: NonNullable<Json>
          cambio_id: string
          created_at?: string
          id?: string
          kind: string
          operational_snapshot: NonNullable<Json>
          reason: string
          replacement_movement_id?: string | null
          request_id: string
          reverse_movement_id?: string | null
          revision?: number | null
          source_movement_id?: string | null
        }
        Update: {
          actor_id?: string
          actor_label?: string
          after_data?: NonNullable<Json>
          before_data?: NonNullable<Json>
          cambio_id?: string
          created_at?: string
          id?: string
          kind?: string
          operational_snapshot?: NonNullable<Json>
          reason?: string
          replacement_movement_id?: string | null
          request_id?: string
          reverse_movement_id?: string | null
          revision?: number | null
          source_movement_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "store_cambio_corrections_cambio_id_fkey"
            columns: ["cambio_id"]
            isOneToOne: false
            referencedRelation: "store_cambios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_cambio_corrections_replacement_movement_id_fkey"
            columns: ["replacement_movement_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_cambio_corrections_replacement_movement_id_fkey"
            columns: ["replacement_movement_id"]
            isOneToOne: false
            referencedRelation: "vw_stock_negativo"
            referencedColumns: ["movimiento_id"]
          },
          {
            foreignKeyName: "store_cambio_corrections_reverse_movement_id_fkey"
            columns: ["reverse_movement_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_cambio_corrections_reverse_movement_id_fkey"
            columns: ["reverse_movement_id"]
            isOneToOne: false
            referencedRelation: "vw_stock_negativo"
            referencedColumns: ["movimiento_id"]
          },
          {
            foreignKeyName: "store_cambio_corrections_source_movement_id_fkey"
            columns: ["source_movement_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_cambio_corrections_source_movement_id_fkey"
            columns: ["source_movement_id"]
            isOneToOne: false
            referencedRelation: "vw_stock_negativo"
            referencedColumns: ["movimiento_id"]
          },
        ]
      }
      store_cambios: {
        Row: {
          admin_iniciador_id: string | null
          alumno_id: string
          aprobado_at: string | null
          cerrado_at: string | null
          comentario: string | null
          compra_id: string | null
          correccion_administrativa: NonNullable<Json>
          correccion_revision: number
          created_at: string
          cuenta_ajuste_id: string | null
          devolucion_id: string | null
          diferencia_precio: number
          egreso_reemplazo_movimiento_id: string | null
          en_deposito_at: string | null
          entregado_at: string | null
          estado: Database["public"]["Enums"]["cambio_estado"]
          estado_pago_diferencia: string
          fotos: string[]
          historial: NonNullable<Json>
          id: string
          iniciado_por: Database["public"]["Enums"]["cambio_iniciador"]
          listo_retiro_at: string | null
          metodo_entrega_reemplazo:
            | Database["public"]["Enums"]["cambio_metodo"]
            | null
          metodo_preparacion:
            | Database["public"]["Enums"]["cambio_metodo"]
            | null
          metodo_recepcion: Database["public"]["Enums"]["cambio_metodo"] | null
          moneda: string
          monto_absorbido: number | null
          motivo: Database["public"]["Enums"]["cambio_motivo"]
          motivo_admin: string | null
          mp_payment_id: string | null
          notificar_alumno: boolean
          order_id: string | null
          order_item_id: string | null
          origen_solicitud: Database["public"]["Enums"]["cambio_origen"]
          origen_tipo: string
          precio_cobrado_original: number | null
          precio_reemplazo: number | null
          preorder_id: string | null
          preparado_at: string | null
          preparado_por: string | null
          producto_id: string
          producto_recibido_id: string | null
          producto_reemplazo_id: string | null
          prueba_cierre_at: string | null
          prueba_idempotency_key: string | null
          prueba_order_item_id: string | null
          prueba_origen_id: string | null
          prueba_resultado: string | null
          prueba_salida_at: string | null
          recibido_en: string | null
          recibido_por: string | null
          reemplazo_canal_entrega: string | null
          reemplazo_despachado_at: string | null
          reemplazo_entrega_nota: string | null
          reemplazo_entregado_at: string | null
          reemplazo_entregado_por: string | null
          reemplazo_estado: Database["public"]["Enums"]["cambio_reemplazo_estado"]
          resolucion_economica: string | null
          responsable_admin_id: string | null
          responsable_deposito_id: string | null
          reversa_movimiento_id: string | null
          stock_descontado_at: string | null
          stock_devuelto_at: string | null
          tipo: string
          updated_at: string
          variante_destino: Json | null
          variante_origen: NonNullable<Json>
          variante_recibida: Json | null
        }
        ComputedFields: never
        Insert: {
          admin_iniciador_id?: string | null
          alumno_id: string
          aprobado_at?: string | null
          cerrado_at?: string | null
          comentario?: string | null
          compra_id?: string | null
          correccion_administrativa?: NonNullable<Json>
          correccion_revision?: number
          created_at?: string
          cuenta_ajuste_id?: string | null
          devolucion_id?: string | null
          diferencia_precio?: number
          egreso_reemplazo_movimiento_id?: string | null
          en_deposito_at?: string | null
          entregado_at?: string | null
          estado?: Database["public"]["Enums"]["cambio_estado"]
          estado_pago_diferencia?: string
          fotos?: string[]
          historial?: NonNullable<Json>
          id?: string
          iniciado_por?: Database["public"]["Enums"]["cambio_iniciador"]
          listo_retiro_at?: string | null
          metodo_entrega_reemplazo?:
            | Database["public"]["Enums"]["cambio_metodo"]
            | null
          metodo_preparacion?:
            | Database["public"]["Enums"]["cambio_metodo"]
            | null
          metodo_recepcion?: Database["public"]["Enums"]["cambio_metodo"] | null
          moneda?: string
          monto_absorbido?: number | null
          motivo: Database["public"]["Enums"]["cambio_motivo"]
          motivo_admin?: string | null
          mp_payment_id?: string | null
          notificar_alumno?: boolean
          order_id?: string | null
          order_item_id?: string | null
          origen_solicitud?: Database["public"]["Enums"]["cambio_origen"]
          origen_tipo: string
          precio_cobrado_original?: number | null
          precio_reemplazo?: number | null
          preorder_id?: string | null
          preparado_at?: string | null
          preparado_por?: string | null
          producto_id: string
          producto_recibido_id?: string | null
          producto_reemplazo_id?: string | null
          prueba_cierre_at?: string | null
          prueba_idempotency_key?: string | null
          prueba_order_item_id?: string | null
          prueba_origen_id?: string | null
          prueba_resultado?: string | null
          prueba_salida_at?: string | null
          recibido_en?: string | null
          recibido_por?: string | null
          reemplazo_canal_entrega?: string | null
          reemplazo_despachado_at?: string | null
          reemplazo_entrega_nota?: string | null
          reemplazo_entregado_at?: string | null
          reemplazo_entregado_por?: string | null
          reemplazo_estado?: Database["public"]["Enums"]["cambio_reemplazo_estado"]
          resolucion_economica?: string | null
          responsable_admin_id?: string | null
          responsable_deposito_id?: string | null
          reversa_movimiento_id?: string | null
          stock_descontado_at?: string | null
          stock_devuelto_at?: string | null
          tipo?: string
          updated_at?: string
          variante_destino?: Json | null
          variante_origen?: NonNullable<Json>
          variante_recibida?: Json | null
        }
        Update: {
          admin_iniciador_id?: string | null
          alumno_id?: string
          aprobado_at?: string | null
          cerrado_at?: string | null
          comentario?: string | null
          compra_id?: string | null
          correccion_administrativa?: NonNullable<Json>
          correccion_revision?: number
          created_at?: string
          cuenta_ajuste_id?: string | null
          devolucion_id?: string | null
          diferencia_precio?: number
          egreso_reemplazo_movimiento_id?: string | null
          en_deposito_at?: string | null
          entregado_at?: string | null
          estado?: Database["public"]["Enums"]["cambio_estado"]
          estado_pago_diferencia?: string
          fotos?: string[]
          historial?: NonNullable<Json>
          id?: string
          iniciado_por?: Database["public"]["Enums"]["cambio_iniciador"]
          listo_retiro_at?: string | null
          metodo_entrega_reemplazo?:
            | Database["public"]["Enums"]["cambio_metodo"]
            | null
          metodo_preparacion?:
            | Database["public"]["Enums"]["cambio_metodo"]
            | null
          metodo_recepcion?: Database["public"]["Enums"]["cambio_metodo"] | null
          moneda?: string
          monto_absorbido?: number | null
          motivo?: Database["public"]["Enums"]["cambio_motivo"]
          motivo_admin?: string | null
          mp_payment_id?: string | null
          notificar_alumno?: boolean
          order_id?: string | null
          order_item_id?: string | null
          origen_solicitud?: Database["public"]["Enums"]["cambio_origen"]
          origen_tipo?: string
          precio_cobrado_original?: number | null
          precio_reemplazo?: number | null
          preorder_id?: string | null
          preparado_at?: string | null
          preparado_por?: string | null
          producto_id?: string
          producto_recibido_id?: string | null
          producto_reemplazo_id?: string | null
          prueba_cierre_at?: string | null
          prueba_idempotency_key?: string | null
          prueba_order_item_id?: string | null
          prueba_origen_id?: string | null
          prueba_resultado?: string | null
          prueba_salida_at?: string | null
          recibido_en?: string | null
          recibido_por?: string | null
          reemplazo_canal_entrega?: string | null
          reemplazo_despachado_at?: string | null
          reemplazo_entrega_nota?: string | null
          reemplazo_entregado_at?: string | null
          reemplazo_entregado_por?: string | null
          reemplazo_estado?: Database["public"]["Enums"]["cambio_reemplazo_estado"]
          resolucion_economica?: string | null
          responsable_admin_id?: string | null
          responsable_deposito_id?: string | null
          reversa_movimiento_id?: string | null
          stock_descontado_at?: string | null
          stock_devuelto_at?: string | null
          tipo?: string
          updated_at?: string
          variante_destino?: Json | null
          variante_origen?: NonNullable<Json>
          variante_recibida?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "store_cambios_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_cambios_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "store_cambios_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "store_cambios_cuenta_ajuste_id_fkey"
            columns: ["cuenta_ajuste_id"]
            isOneToOne: false
            referencedRelation: "cuenta_ajustes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_cambios_devolucion_id_fkey"
            columns: ["devolucion_id"]
            isOneToOne: false
            referencedRelation: "devoluciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_cambios_egreso_reemplazo_movimiento_id_fkey"
            columns: ["egreso_reemplazo_movimiento_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_cambios_egreso_reemplazo_movimiento_id_fkey"
            columns: ["egreso_reemplazo_movimiento_id"]
            isOneToOne: false
            referencedRelation: "vw_stock_negativo"
            referencedColumns: ["movimiento_id"]
          },
          {
            foreignKeyName: "store_cambios_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_cambios_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "store_order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_cambios_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "store_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_cambios_producto_recibido_id_fkey"
            columns: ["producto_recibido_id"]
            isOneToOne: false
            referencedRelation: "store_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_cambios_producto_reemplazo_id_fkey"
            columns: ["producto_reemplazo_id"]
            isOneToOne: false
            referencedRelation: "store_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_cambios_prueba_origen_fk"
            columns: ["prueba_origen_id"]
            isOneToOne: false
            referencedRelation: "store_cambios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_cambios_reversa_movimiento_id_fkey"
            columns: ["reversa_movimiento_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_cambios_reversa_movimiento_id_fkey"
            columns: ["reversa_movimiento_id"]
            isOneToOne: false
            referencedRelation: "vw_stock_negativo"
            referencedColumns: ["movimiento_id"]
          },
        ]
      }
      store_campaign_items: {
        Row: {
          activo: boolean
          campaign_id: string
          created_at: string
          id: string
          product_id: string
          tipo: string
          updated_at: string
          valor: number
          variant_keys: string[] | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          campaign_id: string
          created_at?: string
          id?: string
          product_id: string
          tipo: string
          updated_at?: string
          valor: number
          variant_keys?: string[] | null
        }
        Update: {
          activo?: boolean
          campaign_id?: string
          created_at?: string
          id?: string
          product_id?: string
          tipo?: string
          updated_at?: string
          valor?: number
          variant_keys?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "store_campaign_items_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "store_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_campaign_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_products"
            referencedColumns: ["id"]
          },
        ]
      }
      store_campaigns: {
        Row: {
          activa: boolean
          badge_texto: string | null
          created_at: string
          descripcion: string | null
          fecha_fin: string
          fecha_inicio: string
          id: string
          medios_pago: string[]
          mostrar_urgencia: boolean
          nombre: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          badge_texto?: string | null
          created_at?: string
          descripcion?: string | null
          fecha_fin: string
          fecha_inicio: string
          id?: string
          medios_pago?: string[]
          mostrar_urgencia?: boolean
          nombre: string
          slug: string
          updated_at?: string
        }
        Update: {
          activa?: boolean
          badge_texto?: string | null
          created_at?: string
          descripcion?: string | null
          fecha_fin?: string
          fecha_inicio?: string
          id?: string
          medios_pago?: string[]
          mostrar_urgencia?: boolean
          nombre?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      store_categories: {
        Row: {
          active: boolean
          created_at: string
          icon: string
          id: string
          name: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          icon?: string
          id?: string
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          icon?: string
          id?: string
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      store_combo_items: {
        Row: {
          combo_id: string
          component_product_id: string | null
          created_at: string
          id: string
          internal_name: string | null
          internal_price: number | null
          internal_stock: NonNullable<Json>
          internal_variants: NonNullable<Json>
          obligatorio: boolean
          precio_individual: number | null
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          combo_id: string
          component_product_id?: string | null
          created_at?: string
          id?: string
          internal_name?: string | null
          internal_price?: number | null
          internal_stock?: NonNullable<Json>
          internal_variants?: NonNullable<Json>
          obligatorio?: boolean
          precio_individual?: number | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          combo_id?: string
          component_product_id?: string | null
          created_at?: string
          id?: string
          internal_name?: string | null
          internal_price?: number | null
          internal_stock?: NonNullable<Json>
          internal_variants?: NonNullable<Json>
          obligatorio?: boolean
          precio_individual?: number | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_combo_items_combo_id_fkey"
            columns: ["combo_id"]
            isOneToOne: false
            referencedRelation: "store_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_combo_items_component_product_id_fkey"
            columns: ["component_product_id"]
            isOneToOne: false
            referencedRelation: "store_products"
            referencedColumns: ["id"]
          },
        ]
      }
      store_delivery_cases: {
        Row: {
          actor: string
          created_at: string
          id: string
          item_id: string
          kind: string
          note: string | null
          order_id: string
          original: NonNullable<Json>
          outcome: string | null
          quantity: number
          replacement_movement: string | null
          request_id: string
          requested: Json | null
          resolved_at: string | null
          resolved_by: string | null
          source_exchange: string | null
        }
        ComputedFields: never
        Insert: {
          actor: string
          created_at?: string
          id?: string
          item_id: string
          kind: string
          note?: string | null
          order_id: string
          original: NonNullable<Json>
          outcome?: string | null
          quantity: number
          replacement_movement?: string | null
          request_id: string
          requested?: Json | null
          resolved_at?: string | null
          resolved_by?: string | null
          source_exchange?: string | null
        }
        Update: {
          actor?: string
          created_at?: string
          id?: string
          item_id?: string
          kind?: string
          note?: string | null
          order_id?: string
          original?: NonNullable<Json>
          outcome?: string | null
          quantity?: number
          replacement_movement?: string | null
          request_id?: string
          requested?: Json | null
          resolved_at?: string | null
          resolved_by?: string | null
          source_exchange?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "store_delivery_cases_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "store_order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_delivery_cases_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_delivery_cases_replacement_movement_fkey"
            columns: ["replacement_movement"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_delivery_cases_replacement_movement_fkey"
            columns: ["replacement_movement"]
            isOneToOne: false
            referencedRelation: "vw_stock_negativo"
            referencedColumns: ["movimiento_id"]
          },
          {
            foreignKeyName: "store_delivery_cases_source_exchange_fkey"
            columns: ["source_exchange"]
            isOneToOne: true
            referencedRelation: "store_cambios"
            referencedColumns: ["id"]
          },
        ]
      }
      store_order_items: {
        Row: {
          campaign_id: string | null
          campaign_nombre: string | null
          combo_item_id: string | null
          created_at: string
          discount_pct: number | null
          id: string
          internal_component_idx: number | null
          order_id: string
          precio_cobrado: number | null
          precio_lista: number | null
          product_id: string | null
          product_name: string
          quantity: number
          supplier_order_item_id: string | null
          supplier_ordered_at: string | null
          unit_price: number
          variant_selection: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          campaign_id?: string | null
          campaign_nombre?: string | null
          combo_item_id?: string | null
          created_at?: string
          discount_pct?: number | null
          id?: string
          internal_component_idx?: number | null
          order_id: string
          precio_cobrado?: number | null
          precio_lista?: number | null
          product_id?: string | null
          product_name: string
          quantity?: number
          supplier_order_item_id?: string | null
          supplier_ordered_at?: string | null
          unit_price: number
          variant_selection?: NonNullable<Json>
        }
        Update: {
          campaign_id?: string | null
          campaign_nombre?: string | null
          combo_item_id?: string | null
          created_at?: string
          discount_pct?: number | null
          id?: string
          internal_component_idx?: number | null
          order_id?: string
          precio_cobrado?: number | null
          precio_lista?: number | null
          product_id?: string | null
          product_name?: string
          quantity?: number
          supplier_order_item_id?: string | null
          supplier_ordered_at?: string | null
          unit_price?: number
          variant_selection?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "store_order_items_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "store_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_order_items_supplier_order_item_id_fkey"
            columns: ["supplier_order_item_id"]
            isOneToOne: false
            referencedRelation: "supplier_order_items"
            referencedColumns: ["id"]
          },
        ]
      }
      store_orders: {
        Row: {
          alumno_id: string | null
          aviso_camioneta_enviado_at: string | null
          aviso_camioneta_enviado_por: string | null
          aviso_camioneta_enviado_por_email: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          comision_mp: number | null
          created_at: string
          cuenta_mp_id: string | null
          currency: string
          customer_email: string | null
          customer_name: string
          customer_phone: string | null
          delivered_at: string | null
          entrega_metodo: string | null
          envio_contacto: string | null
          envio_costo: number | null
          envio_direccion: string | null
          envio_estado: string | null
          envio_notas: string | null
          es_externo: boolean
          fees_synced_at: string | null
          id: string
          iibb: number | null
          metodo_pago: string | null
          mp_external_reference: string | null
          mp_payment_id: string | null
          mp_preference_id: string | null
          mp_status: string | null
          neto_recibido: number | null
          notes: string | null
          order_number: number
          origen_registro: string | null
          otros_fees: number | null
          pagado_at: string | null
          sede_retiro_id: string | null
          shipping_tracking: string | null
          status: string
          stock_restored_at: string | null
          supplier_notified_at: string | null
          supplier_notified_by: string | null
          supplier_order_ref: string | null
          tienda_emisor_id: string | null
          total: number
          updated_at: string
          verificado_admin: boolean
          verificado_admin_at: string | null
          verificado_admin_by: string | null
          verificado_nota: string | null
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          aviso_camioneta_enviado_at?: string | null
          aviso_camioneta_enviado_por?: string | null
          aviso_camioneta_enviado_por_email?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          comision_mp?: number | null
          created_at?: string
          cuenta_mp_id?: string | null
          currency?: string
          customer_email?: string | null
          customer_name: string
          customer_phone?: string | null
          delivered_at?: string | null
          entrega_metodo?: string | null
          envio_contacto?: string | null
          envio_costo?: number | null
          envio_direccion?: string | null
          envio_estado?: string | null
          envio_notas?: string | null
          es_externo?: boolean
          fees_synced_at?: string | null
          id?: string
          iibb?: number | null
          metodo_pago?: string | null
          mp_external_reference?: string | null
          mp_payment_id?: string | null
          mp_preference_id?: string | null
          mp_status?: string | null
          neto_recibido?: number | null
          notes?: string | null
          order_number?: number
          origen_registro?: string | null
          otros_fees?: number | null
          pagado_at?: string | null
          sede_retiro_id?: string | null
          shipping_tracking?: string | null
          status?: string
          stock_restored_at?: string | null
          supplier_notified_at?: string | null
          supplier_notified_by?: string | null
          supplier_order_ref?: string | null
          tienda_emisor_id?: string | null
          total?: number
          updated_at?: string
          verificado_admin?: boolean
          verificado_admin_at?: string | null
          verificado_admin_by?: string | null
          verificado_nota?: string | null
        }
        Update: {
          alumno_id?: string | null
          aviso_camioneta_enviado_at?: string | null
          aviso_camioneta_enviado_por?: string | null
          aviso_camioneta_enviado_por_email?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          comision_mp?: number | null
          created_at?: string
          cuenta_mp_id?: string | null
          currency?: string
          customer_email?: string | null
          customer_name?: string
          customer_phone?: string | null
          delivered_at?: string | null
          entrega_metodo?: string | null
          envio_contacto?: string | null
          envio_costo?: number | null
          envio_direccion?: string | null
          envio_estado?: string | null
          envio_notas?: string | null
          es_externo?: boolean
          fees_synced_at?: string | null
          id?: string
          iibb?: number | null
          metodo_pago?: string | null
          mp_external_reference?: string | null
          mp_payment_id?: string | null
          mp_preference_id?: string | null
          mp_status?: string | null
          neto_recibido?: number | null
          notes?: string | null
          order_number?: number
          origen_registro?: string | null
          otros_fees?: number | null
          pagado_at?: string | null
          sede_retiro_id?: string | null
          shipping_tracking?: string | null
          status?: string
          stock_restored_at?: string | null
          supplier_notified_at?: string | null
          supplier_notified_by?: string | null
          supplier_order_ref?: string | null
          tienda_emisor_id?: string | null
          total?: number
          updated_at?: string
          verificado_admin?: boolean
          verificado_admin_at?: string | null
          verificado_admin_by?: string | null
          verificado_nota?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "store_orders_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_orders_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "store_orders_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "store_orders_cuenta_mp_id_fkey"
            columns: ["cuenta_mp_id"]
            isOneToOne: false
            referencedRelation: "cuentas_mp"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_orders_sede_retiro_id_fkey"
            columns: ["sede_retiro_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_orders_tienda_emisor_fkey"
            columns: ["tienda_emisor_id"]
            isOneToOne: false
            referencedRelation: "emisor_facturado_anual"
            referencedColumns: ["emisor_id"]
          },
          {
            foreignKeyName: "store_orders_tienda_emisor_fkey"
            columns: ["tienda_emisor_id"]
            isOneToOne: false
            referencedRelation: "emisores_fiscales"
            referencedColumns: ["id"]
          },
        ]
      }
      store_preorders: {
        Row: {
          alumno_dni: string | null
          alumno_email: string | null
          alumno_id: string
          alumno_nombre: string | null
          alumno_telefono: string | null
          cancelada_at: string | null
          cancelada_motivo: string | null
          cantidad: number
          created_at: string
          cuenta_mp_id: string | null
          delivered_at: string | null
          entrega_metodo: string | null
          entregada_at: string | null
          envio_contacto: string | null
          envio_costo: number | null
          envio_direccion: string | null
          envio_estado: string | null
          envio_notas: string | null
          estado: string
          estado_pago_sena: string
          forma_pago_sena: string | null
          id: string
          items: NonNullable<Json>
          modalidad: string
          moneda: string
          mp_external_reference: string | null
          mp_payment_id: string | null
          mp_preference_id: string | null
          notas: string | null
          precio_total: number
          precio_unitario: number
          product_id: string
          producto_nombre: string
          saldo_pendiente: number
          sede_retiro_id: string | null
          sena_last_reminder_at: string | null
          sena_monto: number
          sena_pagada_at: string | null
          sena_reminder_count: number
          updated_at: string
          variante: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          alumno_dni?: string | null
          alumno_email?: string | null
          alumno_id: string
          alumno_nombre?: string | null
          alumno_telefono?: string | null
          cancelada_at?: string | null
          cancelada_motivo?: string | null
          cantidad?: number
          created_at?: string
          cuenta_mp_id?: string | null
          delivered_at?: string | null
          entrega_metodo?: string | null
          entregada_at?: string | null
          envio_contacto?: string | null
          envio_costo?: number | null
          envio_direccion?: string | null
          envio_estado?: string | null
          envio_notas?: string | null
          estado?: string
          estado_pago_sena?: string
          forma_pago_sena?: string | null
          id?: string
          items?: NonNullable<Json>
          modalidad?: string
          moneda?: string
          mp_external_reference?: string | null
          mp_payment_id?: string | null
          mp_preference_id?: string | null
          notas?: string | null
          precio_total: number
          precio_unitario: number
          product_id: string
          producto_nombre: string
          saldo_pendiente: number
          sede_retiro_id?: string | null
          sena_last_reminder_at?: string | null
          sena_monto: number
          sena_pagada_at?: string | null
          sena_reminder_count?: number
          updated_at?: string
          variante?: NonNullable<Json>
        }
        Update: {
          alumno_dni?: string | null
          alumno_email?: string | null
          alumno_id?: string
          alumno_nombre?: string | null
          alumno_telefono?: string | null
          cancelada_at?: string | null
          cancelada_motivo?: string | null
          cantidad?: number
          created_at?: string
          cuenta_mp_id?: string | null
          delivered_at?: string | null
          entrega_metodo?: string | null
          entregada_at?: string | null
          envio_contacto?: string | null
          envio_costo?: number | null
          envio_direccion?: string | null
          envio_estado?: string | null
          envio_notas?: string | null
          estado?: string
          estado_pago_sena?: string
          forma_pago_sena?: string | null
          id?: string
          items?: NonNullable<Json>
          modalidad?: string
          moneda?: string
          mp_external_reference?: string | null
          mp_payment_id?: string | null
          mp_preference_id?: string | null
          notas?: string | null
          precio_total?: number
          precio_unitario?: number
          product_id?: string
          producto_nombre?: string
          saldo_pendiente?: number
          sede_retiro_id?: string | null
          sena_last_reminder_at?: string | null
          sena_monto?: number
          sena_pagada_at?: string | null
          sena_reminder_count?: number
          updated_at?: string
          variante?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "store_preorders_cuenta_mp_id_fkey"
            columns: ["cuenta_mp_id"]
            isOneToOne: false
            referencedRelation: "cuentas_mp"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_preorders_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_preorders_sede_retiro_id_fkey"
            columns: ["sede_retiro_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
        ]
      }
      store_products: {
        Row: {
          category_id: string | null
          checkout_mode: string
          combo_price: number | null
          combo_pricing_mode: string
          costo: number | null
          costo_moneda: string | null
          created_at: string
          currency: string
          delivery_methods: NonNullable<Json>
          description: string | null
          descuento_pct: number | null
          discount: number | null
          entrega_estimada_dias: number | null
          es_externo: boolean
          external_url: string | null
          featured: boolean
          featured_order: number | null
          id: string
          image_url: string | null
          is_combo: boolean
          is_preorder: boolean
          marca: string | null
          min_stock: number
          name: string
          no_admite_cambio: boolean
          old_price: number | null
          pickup_sede_ids: string[]
          precio_oficial: number | null
          preorder_deadline: string | null
          preorder_deposit_amount: number | null
          preorder_deposit_percent: number | null
          preorder_description: string | null
          preorder_estimated_delivery: string | null
          preorder_status: string
          preorder_total_units: number | null
          preorder_variants: NonNullable<Json>
          price: number
          promo_activa: boolean
          proveedor: string | null
          sena_mode: string | null
          sena_valor: number | null
          sku_base: string | null
          source_url: string | null
          status: string
          stock: number
          supplier_id: string | null
          tag: string | null
          tienda_emisor_id: string | null
          updated_at: string
          variant_stock: NonNullable<Json>
          variants: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          checkout_mode?: string
          combo_price?: number | null
          combo_pricing_mode?: string
          costo?: number | null
          costo_moneda?: string | null
          created_at?: string
          currency?: string
          delivery_methods?: NonNullable<Json>
          description?: string | null
          descuento_pct?: number | null
          discount?: number | null
          entrega_estimada_dias?: number | null
          es_externo?: boolean
          external_url?: string | null
          featured?: boolean
          featured_order?: number | null
          id?: string
          image_url?: string | null
          is_combo?: boolean
          is_preorder?: boolean
          marca?: string | null
          min_stock?: number
          name: string
          no_admite_cambio?: boolean
          old_price?: number | null
          pickup_sede_ids?: string[]
          precio_oficial?: number | null
          preorder_deadline?: string | null
          preorder_deposit_amount?: number | null
          preorder_deposit_percent?: number | null
          preorder_description?: string | null
          preorder_estimated_delivery?: string | null
          preorder_status?: string
          preorder_total_units?: number | null
          preorder_variants?: NonNullable<Json>
          price: number
          promo_activa?: boolean
          proveedor?: string | null
          sena_mode?: string | null
          sena_valor?: number | null
          sku_base?: string | null
          source_url?: string | null
          status?: string
          stock?: number
          supplier_id?: string | null
          tag?: string | null
          tienda_emisor_id?: string | null
          updated_at?: string
          variant_stock?: NonNullable<Json>
          variants?: NonNullable<Json>
        }
        Update: {
          category_id?: string | null
          checkout_mode?: string
          combo_price?: number | null
          combo_pricing_mode?: string
          costo?: number | null
          costo_moneda?: string | null
          created_at?: string
          currency?: string
          delivery_methods?: NonNullable<Json>
          description?: string | null
          descuento_pct?: number | null
          discount?: number | null
          entrega_estimada_dias?: number | null
          es_externo?: boolean
          external_url?: string | null
          featured?: boolean
          featured_order?: number | null
          id?: string
          image_url?: string | null
          is_combo?: boolean
          is_preorder?: boolean
          marca?: string | null
          min_stock?: number
          name?: string
          no_admite_cambio?: boolean
          old_price?: number | null
          pickup_sede_ids?: string[]
          precio_oficial?: number | null
          preorder_deadline?: string | null
          preorder_deposit_amount?: number | null
          preorder_deposit_percent?: number | null
          preorder_description?: string | null
          preorder_estimated_delivery?: string | null
          preorder_status?: string
          preorder_total_units?: number | null
          preorder_variants?: NonNullable<Json>
          price?: number
          promo_activa?: boolean
          proveedor?: string | null
          sena_mode?: string | null
          sena_valor?: number | null
          sku_base?: string | null
          source_url?: string | null
          status?: string
          stock?: number
          supplier_id?: string | null
          tag?: string | null
          tienda_emisor_id?: string | null
          updated_at?: string
          variant_stock?: NonNullable<Json>
          variants?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "store_products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "store_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_products_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "store_suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_products_tienda_emisor_fkey"
            columns: ["tienda_emisor_id"]
            isOneToOne: false
            referencedRelation: "emisor_facturado_anual"
            referencedColumns: ["emisor_id"]
          },
          {
            foreignKeyName: "store_products_tienda_emisor_fkey"
            columns: ["tienda_emisor_id"]
            isOneToOne: false
            referencedRelation: "emisores_fiscales"
            referencedColumns: ["id"]
          },
        ]
      }
      store_quick_access: {
        Row: {
          active: boolean
          created_at: string
          filter_tag: string | null
          icon: string
          id: string
          name: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          filter_tag?: string | null
          icon?: string
          id?: string
          name: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          filter_tag?: string | null
          icon?: string
          id?: string
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      store_suppliers: {
        Row: {
          activo: boolean
          created_at: string
          email: string | null
          email_cc: string | null
          id: string
          nombre: string
          notas: string | null
          sitio_web: string | null
          telefono: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          email?: string | null
          email_cc?: string | null
          id?: string
          nombre: string
          notas?: string | null
          sitio_web?: string | null
          telefono?: string | null
          updated_at?: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          email?: string | null
          email_cc?: string | null
          id?: string
          nombre?: string
          notas?: string | null
          sitio_web?: string | null
          telefono?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      student_activity_log: {
        Row: {
          actor_email: string | null
          actor_id: string | null
          actor_role: string
          alumno_id: string
          created_at: string
          description: string | null
          event_type: string
          id: string
          reference_id: string | null
          reference_label: string | null
          reference_type: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          actor_email?: string | null
          actor_id?: string | null
          actor_role?: string
          alumno_id: string
          created_at?: string
          description?: string | null
          event_type: string
          id?: string
          reference_id?: string | null
          reference_label?: string | null
          reference_type?: string | null
          title: string
        }
        Update: {
          actor_email?: string | null
          actor_id?: string | null
          actor_role?: string
          alumno_id?: string
          created_at?: string
          description?: string | null
          event_type?: string
          id?: string
          reference_id?: string | null
          reference_label?: string | null
          reference_type?: string | null
          title?: string
        }
        Relationships: []
      }
      student_benefit_tokens: {
        Row: {
          alumno_id: string
          benefit_id: string
          created_at: string
          expires_at: string
          id: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          benefit_id: string
          created_at?: string
          expires_at: string
          id?: string
          token_hash: string
        }
        Update: {
          alumno_id?: string
          benefit_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_benefit_tokens_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_benefit_tokens_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "student_benefit_tokens_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "student_benefit_tokens_benefit_id_fkey"
            columns: ["benefit_id"]
            isOneToOne: false
            referencedRelation: "event_benefits"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_order_items: {
        Row: {
          cantidad_pedida: number
          cantidad_recibida: number
          created_at: string
          id: string
          notas: string | null
          precio_unitario: number | null
          product_id: string | null
          producto_nombre: string
          supplier_order_id: string
          updated_at: string
          variante: Json | null
        }
        ComputedFields: never
        Insert: {
          cantidad_pedida?: number
          cantidad_recibida?: number
          created_at?: string
          id?: string
          notas?: string | null
          precio_unitario?: number | null
          product_id?: string | null
          producto_nombre: string
          supplier_order_id: string
          updated_at?: string
          variante?: Json | null
        }
        Update: {
          cantidad_pedida?: number
          cantidad_recibida?: number
          created_at?: string
          id?: string
          notas?: string | null
          precio_unitario?: number | null
          product_id?: string | null
          producto_nombre?: string
          supplier_order_id?: string
          updated_at?: string
          variante?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "store_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_order_items_supplier_order_id_fkey"
            columns: ["supplier_order_id"]
            isOneToOne: false
            referencedRelation: "supplier_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_orders: {
        Row: {
          created_at: string
          created_by: string | null
          estado: string
          fecha_estimada_entrega: string | null
          fecha_pedido: string
          id: string
          moneda: string
          notas: string | null
          numero: string
          proveedor_contacto: string | null
          proveedor_email: string | null
          proveedor_nombre: string
          supplier_id: string | null
          total_estimado: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          estado?: string
          fecha_estimada_entrega?: string | null
          fecha_pedido?: string
          id?: string
          moneda?: string
          notas?: string | null
          numero?: string
          proveedor_contacto?: string | null
          proveedor_email?: string | null
          proveedor_nombre: string
          supplier_id?: string | null
          total_estimado?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          estado?: string
          fecha_estimada_entrega?: string | null
          fecha_pedido?: string
          id?: string
          moneda?: string
          notas?: string | null
          numero?: string
          proveedor_contacto?: string | null
          proveedor_email?: string | null
          proveedor_nombre?: string
          supplier_id?: string | null
          total_estimado?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_orders_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "store_suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      suscripcion_imputacion_estado_log: {
        Row: {
          accion: string
          actor: string | null
          created_at: string
          detalle: string | null
          estado_anterior: string
          estado_nuevo: string
          id: string
          imputacion_id: string | null
          imputado: number
          saldo_pendiente: number
          suscripcion_id: string
        }
        ComputedFields: never
        Insert: {
          accion: string
          actor?: string | null
          created_at?: string
          detalle?: string | null
          estado_anterior: string
          estado_nuevo: string
          id?: string
          imputacion_id?: string | null
          imputado?: number
          saldo_pendiente?: number
          suscripcion_id: string
        }
        Update: {
          accion?: string
          actor?: string | null
          created_at?: string
          detalle?: string | null
          estado_anterior?: string
          estado_nuevo?: string
          id?: string
          imputacion_id?: string | null
          imputado?: number
          saldo_pendiente?: number
          suscripcion_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "suscripcion_imputacion_estado_log_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "suscripciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suscripcion_imputacion_estado_log_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_inconsistencias_early_renewal"
            referencedColumns: ["obligacion_id"]
          },
          {
            foreignKeyName: "suscripcion_imputacion_estado_log_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_inconsistencias_early_renewal"
            referencedColumns: ["pago_id"]
          },
          {
            foreignKeyName: "suscripcion_imputacion_estado_log_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_posibles_duplicados"
            referencedColumns: ["suscripcion_1_id"]
          },
          {
            foreignKeyName: "suscripcion_imputacion_estado_log_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_posibles_duplicados"
            referencedColumns: ["suscripcion_2_id"]
          },
        ]
      }
      suscripciones: {
        Row: {
          alumno_id: string
          auto_cobro_activo: boolean
          auto_renovacion: boolean
          baja_chequeada: boolean
          baja_chequeada_at: string | null
          baja_chequeada_by: string | null
          baja_nota: string | null
          cancelada_at: string | null
          cancelada_motivo: string | null
          chequeado_admin: boolean
          chequeado_admin_at: string | null
          chequeado_admin_by: string | null
          clases_consumidas: number
          clases_totales: number | null
          clases_vencimiento: string | null
          comision_mp: number | null
          created_at: string
          cuenta_mp_id: string | null
          descuento_id: string | null
          estado: string
          fecha_fin: string | null
          fecha_inicio: string | null
          fees_synced_at: string | null
          id: string
          iibb: number | null
          intentos_cobro_fallidos: number
          metodo_pago: string
          mp_error_code: string | null
          mp_error_message: string | null
          mp_payment_id: string | null
          mp_preapproval_id: string | null
          mp_preapproval_status: string | null
          mp_preference_id: string | null
          mp_status: string | null
          mp_status_detail: string | null
          neto_recibido: number | null
          notas: string | null
          origen_registro: string
          otros_fees: number | null
          pago_confirmado_at: string | null
          pago_confirmado_por: string | null
          plan_id: string
          precio_base: number | null
          precio_excepcion_at: string | null
          precio_excepcion_autorizado_por: string | null
          precio_excepcion_motivo: string | null
          precio_excepcion_tipo: string | null
          precio_excepcion_valor: number | null
          precio_excepcion_vigencia_hasta: string | null
          precio_final: number | null
          programa_sede_id: string | null
          ultimo_intento_cobro_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          auto_cobro_activo?: boolean
          auto_renovacion?: boolean
          baja_chequeada?: boolean
          baja_chequeada_at?: string | null
          baja_chequeada_by?: string | null
          baja_nota?: string | null
          cancelada_at?: string | null
          cancelada_motivo?: string | null
          chequeado_admin?: boolean
          chequeado_admin_at?: string | null
          chequeado_admin_by?: string | null
          clases_consumidas?: number
          clases_totales?: number | null
          clases_vencimiento?: string | null
          comision_mp?: number | null
          created_at?: string
          cuenta_mp_id?: string | null
          descuento_id?: string | null
          estado?: string
          fecha_fin?: string | null
          fecha_inicio?: string | null
          fees_synced_at?: string | null
          id?: string
          iibb?: number | null
          intentos_cobro_fallidos?: number
          metodo_pago?: string
          mp_error_code?: string | null
          mp_error_message?: string | null
          mp_payment_id?: string | null
          mp_preapproval_id?: string | null
          mp_preapproval_status?: string | null
          mp_preference_id?: string | null
          mp_status?: string | null
          mp_status_detail?: string | null
          neto_recibido?: number | null
          notas?: string | null
          origen_registro?: string
          otros_fees?: number | null
          pago_confirmado_at?: string | null
          pago_confirmado_por?: string | null
          plan_id: string
          precio_base?: number | null
          precio_excepcion_at?: string | null
          precio_excepcion_autorizado_por?: string | null
          precio_excepcion_motivo?: string | null
          precio_excepcion_tipo?: string | null
          precio_excepcion_valor?: number | null
          precio_excepcion_vigencia_hasta?: string | null
          precio_final?: number | null
          programa_sede_id?: string | null
          ultimo_intento_cobro_at?: string | null
          updated_at?: string
        }
        Update: {
          alumno_id?: string
          auto_cobro_activo?: boolean
          auto_renovacion?: boolean
          baja_chequeada?: boolean
          baja_chequeada_at?: string | null
          baja_chequeada_by?: string | null
          baja_nota?: string | null
          cancelada_at?: string | null
          cancelada_motivo?: string | null
          chequeado_admin?: boolean
          chequeado_admin_at?: string | null
          chequeado_admin_by?: string | null
          clases_consumidas?: number
          clases_totales?: number | null
          clases_vencimiento?: string | null
          comision_mp?: number | null
          created_at?: string
          cuenta_mp_id?: string | null
          descuento_id?: string | null
          estado?: string
          fecha_fin?: string | null
          fecha_inicio?: string | null
          fees_synced_at?: string | null
          id?: string
          iibb?: number | null
          intentos_cobro_fallidos?: number
          metodo_pago?: string
          mp_error_code?: string | null
          mp_error_message?: string | null
          mp_payment_id?: string | null
          mp_preapproval_id?: string | null
          mp_preapproval_status?: string | null
          mp_preference_id?: string | null
          mp_status?: string | null
          mp_status_detail?: string | null
          neto_recibido?: number | null
          notas?: string | null
          origen_registro?: string
          otros_fees?: number | null
          pago_confirmado_at?: string | null
          pago_confirmado_por?: string | null
          plan_id?: string
          precio_base?: number | null
          precio_excepcion_at?: string | null
          precio_excepcion_autorizado_por?: string | null
          precio_excepcion_motivo?: string | null
          precio_excepcion_tipo?: string | null
          precio_excepcion_valor?: number | null
          precio_excepcion_vigencia_hasta?: string | null
          precio_final?: number | null
          programa_sede_id?: string | null
          ultimo_intento_cobro_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "suscripciones_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suscripciones_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "suscripciones_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "suscripciones_cuenta_mp_id_fkey"
            columns: ["cuenta_mp_id"]
            isOneToOne: false
            referencedRelation: "cuentas_mp"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suscripciones_descuento_id_fkey"
            columns: ["descuento_id"]
            isOneToOne: false
            referencedRelation: "descuentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suscripciones_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suscripciones_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes_con_inscriptos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suscripciones_programa_sede_id_fkey"
            columns: ["programa_sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
        ]
      }
      tareas: {
        Row: {
          asignado_user_id: string | null
          cerrada_at: string | null
          cerrada_por: string | null
          created_at: string
          created_by: string | null
          dedupe_key: string | null
          descripcion: string | null
          entidad_id: string | null
          entidad_tipo: string | null
          estado: Database["public"]["Enums"]["tarea_estado"]
          fecha_vencimiento: string | null
          id: string
          metadata: NonNullable<Json>
          nota_cierre: string | null
          origen: string
          pospuesta_hasta: string | null
          prioridad: Database["public"]["Enums"]["tarea_prioridad"]
          rol_destino: Database["public"]["Enums"]["tarea_rol"]
          tipo: Database["public"]["Enums"]["tarea_tipo"]
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          asignado_user_id?: string | null
          cerrada_at?: string | null
          cerrada_por?: string | null
          created_at?: string
          created_by?: string | null
          dedupe_key?: string | null
          descripcion?: string | null
          entidad_id?: string | null
          entidad_tipo?: string | null
          estado?: Database["public"]["Enums"]["tarea_estado"]
          fecha_vencimiento?: string | null
          id?: string
          metadata?: NonNullable<Json>
          nota_cierre?: string | null
          origen?: string
          pospuesta_hasta?: string | null
          prioridad?: Database["public"]["Enums"]["tarea_prioridad"]
          rol_destino: Database["public"]["Enums"]["tarea_rol"]
          tipo?: Database["public"]["Enums"]["tarea_tipo"]
          titulo: string
          updated_at?: string
        }
        Update: {
          asignado_user_id?: string | null
          cerrada_at?: string | null
          cerrada_por?: string | null
          created_at?: string
          created_by?: string | null
          dedupe_key?: string | null
          descripcion?: string | null
          entidad_id?: string | null
          entidad_tipo?: string | null
          estado?: Database["public"]["Enums"]["tarea_estado"]
          fecha_vencimiento?: string | null
          id?: string
          metadata?: NonNullable<Json>
          nota_cierre?: string | null
          origen?: string
          pospuesta_hasta?: string | null
          prioridad?: Database["public"]["Enums"]["tarea_prioridad"]
          rol_destino?: Database["public"]["Enums"]["tarea_rol"]
          tipo?: Database["public"]["Enums"]["tarea_tipo"]
          titulo?: string
          updated_at?: string
        }
        Relationships: []
      }
      tareas_historial: {
        Row: {
          accion: string
          cambio: Json | null
          changed_by: string | null
          created_at: string
          estado_anterior: Database["public"]["Enums"]["tarea_estado"] | null
          estado_nuevo: Database["public"]["Enums"]["tarea_estado"] | null
          id: string
          nota: string | null
          tarea_id: string
        }
        ComputedFields: never
        Insert: {
          accion: string
          cambio?: Json | null
          changed_by?: string | null
          created_at?: string
          estado_anterior?: Database["public"]["Enums"]["tarea_estado"] | null
          estado_nuevo?: Database["public"]["Enums"]["tarea_estado"] | null
          id?: string
          nota?: string | null
          tarea_id: string
        }
        Update: {
          accion?: string
          cambio?: Json | null
          changed_by?: string | null
          created_at?: string
          estado_anterior?: Database["public"]["Enums"]["tarea_estado"] | null
          estado_nuevo?: Database["public"]["Enums"]["tarea_estado"] | null
          id?: string
          nota?: string | null
          tarea_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tareas_historial_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas"
            referencedColumns: ["id"]
          },
        ]
      }
      training_camp_credit_accounts: {
        Row: {
          balance: number
          beneficiary_alumno_id: string | null
          beneficiary_external_id: string | null
          created_at: string
          currency: string
          id: string
          source_reservation_id: string
        }
        ComputedFields: never
        Insert: {
          balance?: number
          beneficiary_alumno_id?: string | null
          beneficiary_external_id?: string | null
          created_at?: string
          currency?: string
          id?: string
          source_reservation_id: string
        }
        Update: {
          balance?: number
          beneficiary_alumno_id?: string | null
          beneficiary_external_id?: string | null
          created_at?: string
          currency?: string
          id?: string
          source_reservation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_camp_credit_accounts_source_reservation_id_fkey"
            columns: ["source_reservation_id"]
            isOneToOne: true
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_camp_credit_accounts_source_reservation_id_fkey"
            columns: ["source_reservation_id"]
            isOneToOne: true
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      training_camp_credit_conciliation_sources: {
        Row: {
          amount_ars: number
          conciliation_id: string
          holder_alumno_id: string
          id: string
          is_cession: boolean
          note: string | null
          source_reservation_id: string
        }
        ComputedFields: never
        Insert: {
          amount_ars: number
          conciliation_id: string
          holder_alumno_id: string
          id?: string
          is_cession?: boolean
          note?: string | null
          source_reservation_id: string
        }
        Update: {
          amount_ars?: number
          conciliation_id?: string
          holder_alumno_id?: string
          id?: string
          is_cession?: boolean
          note?: string | null
          source_reservation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_camp_credit_conciliation_so_source_reservation_id_fkey"
            columns: ["source_reservation_id"]
            isOneToOne: true
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_camp_credit_conciliation_so_source_reservation_id_fkey"
            columns: ["source_reservation_id"]
            isOneToOne: true
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
          {
            foreignKeyName: "training_camp_credit_conciliation_sources_conciliation_id_fkey"
            columns: ["conciliation_id"]
            isOneToOne: false
            referencedRelation: "training_camp_credit_conciliations"
            referencedColumns: ["id"]
          },
        ]
      }
      training_camp_credit_conciliations: {
        Row: {
          authorization_note: string
          authorized_by: string
          created_at: string
          executed_at: string | null
          executed_by: string | null
          expected_target_paid_before: number
          expected_target_total: number
          fx_ars_per_unit: number
          id: string
          kind: string
          payment_id: string | null
          recognized_amount: number
          recognized_currency: string
          reference: string
          status: string
          target_reservation_id: string
          total_ars: number
        }
        ComputedFields: never
        Insert: {
          authorization_note: string
          authorized_by: string
          created_at?: string
          executed_at?: string | null
          executed_by?: string | null
          expected_target_paid_before: number
          expected_target_total: number
          fx_ars_per_unit: number
          id?: string
          kind?: string
          payment_id?: string | null
          recognized_amount: number
          recognized_currency: string
          reference: string
          status?: string
          target_reservation_id: string
          total_ars: number
        }
        Update: {
          authorization_note?: string
          authorized_by?: string
          created_at?: string
          executed_at?: string | null
          executed_by?: string | null
          expected_target_paid_before?: number
          expected_target_total?: number
          fx_ars_per_unit?: number
          id?: string
          kind?: string
          payment_id?: string | null
          recognized_amount?: number
          recognized_currency?: string
          reference?: string
          status?: string
          target_reservation_id?: string
          total_ars?: number
        }
        Relationships: [
          {
            foreignKeyName: "training_camp_credit_conciliations_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "reservation_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_camp_credit_conciliations_target_reservation_id_fkey"
            columns: ["target_reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_camp_credit_conciliations_target_reservation_id_fkey"
            columns: ["target_reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      training_camp_credit_ledger: {
        Row: {
          account_id: string
          actor_id: string
          amount: number
          conciliation_id: string | null
          created_at: string
          id: string
          idempotency_key: string
          kind: string
          reverses_id: string | null
          target_reservation_id: string | null
        }
        ComputedFields: never
        Insert: {
          account_id: string
          actor_id: string
          amount: number
          conciliation_id?: string | null
          created_at?: string
          id?: string
          idempotency_key: string
          kind: string
          reverses_id?: string | null
          target_reservation_id?: string | null
        }
        Update: {
          account_id?: string
          actor_id?: string
          amount?: number
          conciliation_id?: string | null
          created_at?: string
          id?: string
          idempotency_key?: string
          kind?: string
          reverses_id?: string | null
          target_reservation_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "training_camp_credit_ledger_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "training_camp_credit_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_camp_credit_ledger_conciliation_id_fkey"
            columns: ["conciliation_id"]
            isOneToOne: false
            referencedRelation: "training_camp_credit_conciliations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_camp_credit_ledger_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: true
            referencedRelation: "training_camp_credit_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_camp_credit_ledger_target_reservation_id_fkey"
            columns: ["target_reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_camp_credit_ledger_target_reservation_id_fkey"
            columns: ["target_reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      training_camp_credit_regularization_allocations: {
        Row: {
          amount_ars: number
          conciliation_id: string
          created_at: string
          id: string
          is_cession: boolean
          payment_id: string
          receipt_id: string
          source_holder_alumno_id: string
          source_reservation_id: string
          target_holder_alumno_id: string
          target_reservation_id: string
        }
        ComputedFields: never
        Insert: {
          amount_ars: number
          conciliation_id: string
          created_at?: string
          id?: string
          is_cession?: boolean
          payment_id: string
          receipt_id: string
          source_holder_alumno_id: string
          source_reservation_id: string
          target_holder_alumno_id: string
          target_reservation_id: string
        }
        Update: {
          amount_ars?: number
          conciliation_id?: string
          created_at?: string
          id?: string
          is_cession?: boolean
          payment_id?: string
          receipt_id?: string
          source_holder_alumno_id?: string
          source_reservation_id?: string
          target_holder_alumno_id?: string
          target_reservation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_camp_credit_regularization__source_reservation_id_fkey"
            columns: ["source_reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_camp_credit_regularization__source_reservation_id_fkey"
            columns: ["source_reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
          {
            foreignKeyName: "training_camp_credit_regularization__target_reservation_id_fkey"
            columns: ["target_reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_camp_credit_regularization__target_reservation_id_fkey"
            columns: ["target_reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
          {
            foreignKeyName: "training_camp_credit_regularization_alloca_conciliation_id_fkey"
            columns: ["conciliation_id"]
            isOneToOne: false
            referencedRelation: "training_camp_credit_conciliations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_camp_credit_regularization_allocations_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "reservation_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      training_templates: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          entries: NonNullable<Json>
          id: string
          name: string
          template_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          entries?: NonNullable<Json>
          id?: string
          name: string
          template_type?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          entries?: NonNullable<Json>
          id?: string
          name?: string
          template_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      trip_ad_conversions: {
        Row: {
          attribution: NonNullable<Json>
          booking_id: string | null
          capi_attempts: number
          capi_last_error: string | null
          capi_sent_at: string | null
          capi_status: string
          consent: string
          consent_at: string | null
          created_at: string
          currency: string | null
          event_id: string
          event_name: string
          id: string
          meta_event_id: string
          modality: string | null
          occurred_at: string
          public_url: string | null
          reservation_id: string | null
          source: string
          value: number | null
        }
        ComputedFields: never
        Insert: {
          attribution?: NonNullable<Json>
          booking_id?: string | null
          capi_attempts?: number
          capi_last_error?: string | null
          capi_sent_at?: string | null
          capi_status?: string
          consent?: string
          consent_at?: string | null
          created_at?: string
          currency?: string | null
          event_id: string
          event_name: string
          id?: string
          meta_event_id: string
          modality?: string | null
          occurred_at?: string
          public_url?: string | null
          reservation_id?: string | null
          source: string
          value?: number | null
        }
        Update: {
          attribution?: NonNullable<Json>
          booking_id?: string | null
          capi_attempts?: number
          capi_last_error?: string | null
          capi_sent_at?: string | null
          capi_status?: string
          consent?: string
          consent_at?: string | null
          created_at?: string
          currency?: string | null
          event_id?: string
          event_name?: string
          id?: string
          meta_event_id?: string
          modality?: string | null
          occurred_at?: string
          public_url?: string | null
          reservation_id?: string | null
          source?: string
          value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "trip_ad_conversions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_additional_day_config: {
        Row: {
          addon_id: string
          event_id: string
          extra_nights: number
          original_nights: number
          package_id: string
          required_choice: string
        }
        ComputedFields: never
        Insert: {
          addon_id: string
          event_id: string
          extra_nights?: number
          original_nights: number
          package_id: string
          required_choice: string
        }
        Update: {
          addon_id?: string
          event_id?: string
          extra_nights?: number
          original_nights?: number
          package_id?: string
          required_choice?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_additional_day_config_addon_id_fkey"
            columns: ["addon_id"]
            isOneToOne: false
            referencedRelation: "event_addons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_additional_day_config_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_additional_day_config_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "event_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_additional_day_history: {
        Row: {
          actor_id: string | null
          after_data: NonNullable<Json>
          before_data: Json | null
          created_at: string
          event_id: string
          id: string
          reservation_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          after_data: NonNullable<Json>
          before_data?: Json | null
          created_at?: string
          event_id: string
          id?: string
          reservation_id: string
          source: string
        }
        Update: {
          actor_id?: string | null
          after_data?: NonNullable<Json>
          before_data?: Json | null
          created_at?: string
          event_id?: string
          id?: string
          reservation_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_additional_day_history_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_additional_day_history_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_additional_day_history_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      trip_additional_day_qa: {
        Row: {
          answer: string | null
          case_key: string
          companions_answer: string | null
          event_id: string
          owner_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          answer?: string | null
          case_key: string
          companions_answer?: string | null
          event_id: string
          owner_id: string
          updated_at?: string | null
        }
        Update: {
          answer?: string | null
          case_key?: string
          companions_answer?: string | null
          event_id?: string
          owner_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trip_additional_day_qa_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_additional_day_responses: {
        Row: {
          actor_id: string | null
          answer: string
          companions_answer: string | null
          created_at: string
          eligibility_snapshot: NonNullable<Json>
          event_id: string
          reservation_id: string
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          revision: number
          source: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          answer: string
          companions_answer?: string | null
          created_at?: string
          eligibility_snapshot: NonNullable<Json>
          event_id: string
          reservation_id: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          revision?: number
          source: string
          status?: string
          updated_at?: string
        }
        Update: {
          actor_id?: string | null
          answer?: string
          companions_answer?: string | null
          created_at?: string
          eligibility_snapshot?: NonNullable<Json>
          event_id?: string
          reservation_id?: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          revision?: number
          source?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_additional_day_responses_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_additional_day_responses_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_additional_day_responses_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      trip_assisted_bookings: {
        Row: {
          accepted_at: string
          accepted_by: string | null
          attendees: NonNullable<Json>
          comment: string
          created_at: string
          email: string
          event_id: string
          expires_at: string
          extra_night_interest: boolean
          id: string
          package_id: string
          phone: string
          pool_id: string
          receipt_hash: string
          reference: string
          request_hash: string
          terms_snapshot: NonNullable<Json>
          validated_at: string | null
          validated_by: string | null
          validation_note: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string
          accepted_by?: string | null
          attendees: NonNullable<Json>
          comment?: string
          created_at?: string
          email: string
          event_id: string
          expires_at: string
          extra_night_interest?: boolean
          id: string
          package_id: string
          phone: string
          pool_id: string
          receipt_hash: string
          reference: string
          request_hash: string
          terms_snapshot: NonNullable<Json>
          validated_at?: string | null
          validated_by?: string | null
          validation_note?: string | null
        }
        Update: {
          accepted_at?: string
          accepted_by?: string | null
          attendees?: NonNullable<Json>
          comment?: string
          created_at?: string
          email?: string
          event_id?: string
          expires_at?: string
          extra_night_interest?: boolean
          id?: string
          package_id?: string
          phone?: string
          pool_id?: string
          receipt_hash?: string
          reference?: string
          request_hash?: string
          terms_snapshot?: NonNullable<Json>
          validated_at?: string | null
          validated_by?: string | null
          validation_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trip_assisted_bookings_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_assisted_bookings_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "event_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_assisted_bookings_pool_id_fkey"
            columns: ["pool_id"]
            isOneToOne: false
            referencedRelation: "trip_capacity_pools"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_assisted_history: {
        Row: {
          action: string
          actor: string | null
          booking_id: string
          created_at: string
          details: NonNullable<Json>
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          booking_id: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
        }
        Update: {
          action?: string
          actor?: string | null
          booking_id?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_assisted_history_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "trip_assisted_bookings"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_assisted_receipt_allocations: {
        Row: {
          amount: number
          payment_id: string
          receipt_id: string
          reservation_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          payment_id: string
          receipt_id: string
          reservation_id: string
        }
        Update: {
          amount?: number
          payment_id?: string
          receipt_id?: string
          reservation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_assisted_receipt_allocations_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: true
            referencedRelation: "reservation_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_assisted_receipt_allocations_receipt_id_fkey"
            columns: ["receipt_id"]
            isOneToOne: false
            referencedRelation: "trip_assisted_receipts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_assisted_receipt_allocations_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_assisted_receipt_allocations_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      trip_assisted_receipts: {
        Row: {
          account_id: string
          actor: string
          amount: number
          booking_id: string
          created_at: string
          id: string
          method: string
          note: string
          payment_date: string
          reference: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          actor: string
          amount: number
          booking_id: string
          created_at?: string
          id: string
          method: string
          note: string
          payment_date: string
          reference: string
        }
        Update: {
          account_id?: string
          actor?: string
          amount?: number
          booking_id?: string
          created_at?: string
          id?: string
          method?: string
          note?: string
          payment_date?: string
          reference?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_assisted_receipts_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "cuentas_mp"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_assisted_receipts_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "trip_assisted_bookings"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_assisted_reopen_authorizations: {
        Row: {
          audit: Json | null
          authority: string
          authorized_at: string
          booking_id: string
          new_expires_at: string | null
          previous_cancelled_at: string | null
          previous_expires_at: string | null
          reason: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          audit?: Json | null
          authority: string
          authorized_at?: string
          booking_id: string
          new_expires_at?: string | null
          previous_cancelled_at?: string | null
          previous_expires_at?: string | null
          reason: string
          used_at?: string | null
        }
        Update: {
          audit?: Json | null
          authority?: string
          authorized_at?: string
          booking_id?: string
          new_expires_at?: string | null
          previous_cancelled_at?: string | null
          previous_expires_at?: string | null
          reason?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trip_assisted_reopen_authorizations_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: true
            referencedRelation: "trip_assisted_bookings"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_assisted_reservations: {
        Row: {
          attendee_index: number
          booking_id: string
          recovery_expires_at: string | null
          recovery_hash: string | null
          reservation_id: string
        }
        ComputedFields: never
        Insert: {
          attendee_index: number
          booking_id: string
          recovery_expires_at?: string | null
          recovery_hash?: string | null
          reservation_id: string
        }
        Update: {
          attendee_index?: number
          booking_id?: string
          recovery_expires_at?: string | null
          recovery_hash?: string | null
          reservation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_assisted_reservations_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "trip_assisted_bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_assisted_reservations_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_assisted_reservations_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      trip_camp_extra_request_log: {
        Row: {
          action: string
          actor: string | null
          created_at: string
          id: number
          note: string | null
          request_id: string
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          created_at?: string
          id?: never
          note?: string | null
          request_id: string
          snapshot: NonNullable<Json>
        }
        Update: {
          action?: string
          actor?: string | null
          created_at?: string
          id?: never
          note?: string | null
          request_id?: string
          snapshot?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "trip_camp_extra_request_log_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "trip_camp_extra_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_camp_extra_requests: {
        Row: {
          addon_id: string
          addon_nombre: string
          alumno_id: string | null
          cantidad: number
          charged_at: string | null
          charged_by: string | null
          created_at: string
          currency: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          event_id: string
          id: string
          meal_slot: string | null
          requested_by: string | null
          reservation_addon_id: string | null
          reservation_id: string
          service_date: string | null
          status: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          addon_id: string
          addon_nombre: string
          alumno_id?: string | null
          cantidad: number
          charged_at?: string | null
          charged_by?: string | null
          created_at?: string
          currency: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          event_id: string
          id?: string
          meal_slot?: string | null
          requested_by?: string | null
          reservation_addon_id?: string | null
          reservation_id: string
          service_date?: string | null
          status?: string
          unit_price: number
        }
        Update: {
          addon_id?: string
          addon_nombre?: string
          alumno_id?: string | null
          cantidad?: number
          charged_at?: string | null
          charged_by?: string | null
          created_at?: string
          currency?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          event_id?: string
          id?: string
          meal_slot?: string | null
          requested_by?: string | null
          reservation_addon_id?: string | null
          reservation_id?: string
          service_date?: string | null
          status?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "trip_camp_extra_requests_addon_id_fkey"
            columns: ["addon_id"]
            isOneToOne: false
            referencedRelation: "event_addons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_camp_extra_requests_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_camp_extra_requests_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_camp_extra_requests_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      trip_camp_extra_rules: {
        Row: {
          addon_id: string
          fixed_date: string | null
          kind: string
          meal_slot: string | null
          nota: string | null
          per_date: boolean
          stock_key: string | null
          stock_total: number | null
        }
        ComputedFields: never
        Insert: {
          addon_id: string
          fixed_date?: string | null
          kind: string
          meal_slot?: string | null
          nota?: string | null
          per_date?: boolean
          stock_key?: string | null
          stock_total?: number | null
        }
        Update: {
          addon_id?: string
          fixed_date?: string | null
          kind?: string
          meal_slot?: string | null
          nota?: string | null
          per_date?: boolean
          stock_key?: string | null
          stock_total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "trip_camp_extra_rules_addon_id_fkey"
            columns: ["addon_id"]
            isOneToOne: true
            referencedRelation: "event_addons"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_camp_prep_events: {
        Row: {
          created_at: string
          event_id: string
          extra_night_date: string | null
          financial_confirmation_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          extra_night_date?: string | null
          financial_confirmation_enabled?: boolean
        }
        Update: {
          created_at?: string
          event_id?: string
          extra_night_date?: string | null
          financial_confirmation_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "trip_camp_prep_events_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_capacity_events: {
        Row: {
          check_in: string
          check_out: string
          commercial_cap: number
          event_id: string
          pool_id: string
        }
        ComputedFields: never
        Insert: {
          check_in: string
          check_out: string
          commercial_cap: number
          event_id: string
          pool_id: string
        }
        Update: {
          check_in?: string
          check_out?: string
          commercial_cap?: number
          event_id?: string
          pool_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_capacity_events_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_capacity_events_pool_id_fkey"
            columns: ["pool_id"]
            isOneToOne: false
            referencedRelation: "trip_capacity_pools"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_capacity_groups: {
        Row: {
          group_key: string
          max_extra_place_units: number
          places_per_room: number
          pool_id: string
          room_count: number
        }
        ComputedFields: never
        Insert: {
          group_key: string
          max_extra_place_units?: number
          places_per_room: number
          pool_id: string
          room_count: number
        }
        Update: {
          group_key?: string
          max_extra_place_units?: number
          places_per_room?: number
          pool_id?: string
          room_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "trip_capacity_groups_pool_id_fkey"
            columns: ["pool_id"]
            isOneToOne: false
            referencedRelation: "trip_capacity_pools"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_capacity_holds: {
        Row: {
          approved_unit_price: number
          group_key: string
          held_at: string
          held_by: string
          hold_note: string
          people_count: number
          pool_id: string
          release_note: string | null
          released_at: string | null
          released_by: string | null
          request_id: string
        }
        ComputedFields: never
        Insert: {
          approved_unit_price: number
          group_key: string
          held_at?: string
          held_by: string
          hold_note: string
          people_count: number
          pool_id: string
          release_note?: string | null
          released_at?: string | null
          released_by?: string | null
          request_id: string
        }
        Update: {
          approved_unit_price?: number
          group_key?: string
          held_at?: string
          held_by?: string
          hold_note?: string
          people_count?: number
          pool_id?: string
          release_note?: string | null
          released_at?: string | null
          released_by?: string | null
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_capacity_holds_pool_id_group_key_fkey"
            columns: ["pool_id", "group_key"]
            isOneToOne: false
            referencedRelation: "trip_capacity_groups"
            referencedColumns: ["pool_id", "group_key"]
          },
          {
            foreignKeyName: "trip_capacity_holds_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "event_enrollment_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_capacity_packages: {
        Row: {
          group_key: string
          native_payment_plan_id: string | null
          package_id: string
          pool_id: string
        }
        ComputedFields: never
        Insert: {
          group_key: string
          native_payment_plan_id?: string | null
          package_id: string
          pool_id: string
        }
        Update: {
          group_key?: string
          native_payment_plan_id?: string | null
          package_id?: string
          pool_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_capacity_packages_native_payment_plan_id_fkey"
            columns: ["native_payment_plan_id"]
            isOneToOne: false
            referencedRelation: "event_package_payment_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_capacity_packages_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: true
            referencedRelation: "event_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_capacity_packages_pool_id_group_key_fkey"
            columns: ["pool_id", "group_key"]
            isOneToOne: false
            referencedRelation: "trip_capacity_groups"
            referencedColumns: ["pool_id", "group_key"]
          },
        ]
      }
      trip_capacity_pools: {
        Row: {
          assisted_manual_payment_enabled: boolean
          assisted_sale_enabled: boolean
          assisted_validity_hours: number
          id: string
          name: string
          native_flow_enabled: boolean
          native_mp_enabled: boolean
          native_payment_schedule: Json | null
          native_preparation_enabled: boolean
          payment_handoff_enabled: boolean
          total_capacity: number
        }
        ComputedFields: never
        Insert: {
          assisted_manual_payment_enabled?: boolean
          assisted_sale_enabled?: boolean
          assisted_validity_hours?: number
          id?: string
          name: string
          native_flow_enabled?: boolean
          native_mp_enabled?: boolean
          native_payment_schedule?: Json | null
          native_preparation_enabled?: boolean
          payment_handoff_enabled?: boolean
          total_capacity: number
        }
        Update: {
          assisted_manual_payment_enabled?: boolean
          assisted_sale_enabled?: boolean
          assisted_validity_hours?: number
          id?: string
          name?: string
          native_flow_enabled?: boolean
          native_mp_enabled?: boolean
          native_payment_schedule?: Json | null
          native_preparation_enabled?: boolean
          payment_handoff_enabled?: boolean
          total_capacity?: number
        }
        Relationships: []
      }
      trip_capacity_reservation_links: {
        Row: {
          attendee_index: number
          created_at: string
          created_by: string
          request_id: string
          reservation_id: string
        }
        ComputedFields: never
        Insert: {
          attendee_index: number
          created_at?: string
          created_by: string
          request_id: string
          reservation_id: string
        }
        Update: {
          attendee_index?: number
          created_at?: string
          created_by?: string
          request_id?: string
          reservation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_capacity_reservation_links_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "event_enrollment_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_capacity_reservation_links_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "event_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_capacity_reservation_links_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "v_reservation_account"
            referencedColumns: ["reservation_id"]
          },
        ]
      }
      trip_food_survey_qa: {
        Row: {
          active: boolean
          case_key: string
          event_id: string
          id: string
          owner_id: string
          response: Json | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          case_key: string
          event_id: string
          id?: string
          owner_id: string
          response?: Json | null
          updated_at?: string | null
        }
        Update: {
          active?: boolean
          case_key?: string
          event_id?: string
          id?: string
          owner_id?: string
          response?: Json | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trip_food_survey_qa_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_food_survey_qa_access: {
        Row: {
          active: boolean
          event_id: string
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          event_id: string
          owner_id: string
        }
        Update: {
          active?: boolean
          event_id?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_food_survey_qa_access_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      turnera_notificaciones: {
        Row: {
          canal: string
          created_at: string
          destinatario: string
          error_code: string | null
          error_message: string | null
          estado: string
          failed_at: string | null
          id: string
          idempotency_key: string
          metadata: NonNullable<Json>
          provider: string | null
          provider_message_id: string | null
          queued_at: string | null
          reserva_id: string
          scheduled_for: string | null
          sent_at: string | null
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          canal: string
          created_at?: string
          destinatario?: string
          error_code?: string | null
          error_message?: string | null
          estado?: string
          failed_at?: string | null
          id?: string
          idempotency_key: string
          metadata?: NonNullable<Json>
          provider?: string | null
          provider_message_id?: string | null
          queued_at?: string | null
          reserva_id: string
          scheduled_for?: string | null
          sent_at?: string | null
          tipo: string
          updated_at?: string
        }
        Update: {
          canal?: string
          created_at?: string
          destinatario?: string
          error_code?: string | null
          error_message?: string | null
          estado?: string
          failed_at?: string | null
          id?: string
          idempotency_key?: string
          metadata?: NonNullable<Json>
          provider?: string | null
          provider_message_id?: string | null
          queued_at?: string | null
          reserva_id?: string
          scheduled_for?: string | null
          sent_at?: string | null
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "turnera_notificaciones_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "reservas_turnera"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "turnera_notificaciones_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "vw_turnera_sede_backfill"
            referencedColumns: ["id"]
          },
        ]
      }
      turnera_vinculos_alumno: {
        Row: {
          alumno_id: string | null
          cc_liberada_at: string | null
          created_at: string
          estado: string
          reserva_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          cc_liberada_at?: string | null
          created_at?: string
          estado: string
          reserva_id: string
          updated_at?: string
        }
        Update: {
          alumno_id?: string | null
          cc_liberada_at?: string | null
          created_at?: string
          estado?: string
          reserva_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "turnera_vinculos_alumno_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "turnera_vinculos_alumno_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "turnera_vinculos_alumno_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "turnera_vinculos_alumno_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: true
            referencedRelation: "reservas_turnera"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "turnera_vinculos_alumno_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: true
            referencedRelation: "vw_turnera_sede_backfill"
            referencedColumns: ["id"]
          },
        ]
      }
      unidad_routing: {
        Row: {
          activa: boolean
          cambiado_at: string
          cambiado_por: string | null
          cambiado_por_email: string | null
          cuenta_mp_id: string | null
          emisor_fiscal_id: string | null
          unidad: Database["public"]["Enums"]["unidad_negocio_mp"]
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          cambiado_at?: string
          cambiado_por?: string | null
          cambiado_por_email?: string | null
          cuenta_mp_id?: string | null
          emisor_fiscal_id?: string | null
          unidad: Database["public"]["Enums"]["unidad_negocio_mp"]
        }
        Update: {
          activa?: boolean
          cambiado_at?: string
          cambiado_por?: string | null
          cambiado_por_email?: string | null
          cuenta_mp_id?: string | null
          emisor_fiscal_id?: string | null
          unidad?: Database["public"]["Enums"]["unidad_negocio_mp"]
        }
        Relationships: [
          {
            foreignKeyName: "unidad_routing_cuenta_mp_id_fkey"
            columns: ["cuenta_mp_id"]
            isOneToOne: false
            referencedRelation: "cuentas_mp"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unidad_routing_emisor_fiscal_id_fkey"
            columns: ["emisor_fiscal_id"]
            isOneToOne: false
            referencedRelation: "emisor_facturado_anual"
            referencedColumns: ["emisor_id"]
          },
          {
            foreignKeyName: "unidad_routing_emisor_fiscal_id_fkey"
            columns: ["emisor_fiscal_id"]
            isOneToOne: false
            referencedRelation: "emisores_fiscales"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      vehiculo_carga_items: {
        Row: {
          alumno_id: string | null
          cantidad: number
          carga_id: string
          chequeado_at: string | null
          chequeado_by: string | null
          cliente_nombre: string
          created_at: string
          entregado_at: string | null
          estado: string
          id: string
          notas: string | null
          producto: string | null
          source_id: string
          source_table: string
          updated_at: string
          variante: string | null
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          cantidad?: number
          carga_id: string
          chequeado_at?: string | null
          chequeado_by?: string | null
          cliente_nombre: string
          created_at?: string
          entregado_at?: string | null
          estado?: string
          id?: string
          notas?: string | null
          producto?: string | null
          source_id: string
          source_table: string
          updated_at?: string
          variante?: string | null
        }
        Update: {
          alumno_id?: string | null
          cantidad?: number
          carga_id?: string
          chequeado_at?: string | null
          chequeado_by?: string | null
          cliente_nombre?: string
          created_at?: string
          entregado_at?: string | null
          estado?: string
          id?: string
          notas?: string | null
          producto?: string | null
          source_id?: string
          source_table?: string
          updated_at?: string
          variante?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vehiculo_carga_items_carga_id_fkey"
            columns: ["carga_id"]
            isOneToOne: false
            referencedRelation: "vehiculo_cargas"
            referencedColumns: ["id"]
          },
        ]
      }
      vehiculo_cargas: {
        Row: {
          closed_at: string | null
          created_at: string
          created_by: string | null
          entregador_nombre: string | null
          entregador_user_id: string | null
          estado: string
          fecha_salida: string
          id: string
          km_retorno: number | null
          km_salida: number | null
          notas: string | null
          sede_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          entregador_nombre?: string | null
          entregador_user_id?: string | null
          estado?: string
          fecha_salida?: string
          id?: string
          km_retorno?: number | null
          km_salida?: number | null
          notas?: string | null
          sede_id: string
          updated_at?: string
        }
        Update: {
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          entregador_nombre?: string | null
          entregador_user_id?: string | null
          estado?: string
          fecha_salida?: string
          id?: string
          km_retorno?: number | null
          km_salida?: number | null
          notas?: string | null
          sede_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehiculo_cargas_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
        ]
      }
      vehiculo_chequeo_scans: {
        Row: {
          cantidad_vista: number
          chequeo_id: string
          created_at: string
          id: string
          item_id: string
          scanned_at: string
          scanned_by: string | null
        }
        ComputedFields: never
        Insert: {
          cantidad_vista?: number
          chequeo_id: string
          created_at?: string
          id?: string
          item_id: string
          scanned_at?: string
          scanned_by?: string | null
        }
        Update: {
          cantidad_vista?: number
          chequeo_id?: string
          created_at?: string
          id?: string
          item_id?: string
          scanned_at?: string
          scanned_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vehiculo_chequeo_scans_chequeo_id_fkey"
            columns: ["chequeo_id"]
            isOneToOne: false
            referencedRelation: "vehiculo_chequeos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehiculo_chequeo_scans_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "vehiculo_carga_items"
            referencedColumns: ["id"]
          },
        ]
      }
      vehiculo_chequeos: {
        Row: {
          carga_id: string
          closed_at: string | null
          created_at: string
          estado: string
          id: string
          notas: string | null
          responsable_nombre: string | null
          responsable_user_id: string | null
          resumen: Json | null
          ronda: number
          started_at: string
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          carga_id: string
          closed_at?: string | null
          created_at?: string
          estado?: string
          id?: string
          notas?: string | null
          responsable_nombre?: string | null
          responsable_user_id?: string | null
          resumen?: Json | null
          ronda: number
          started_at?: string
          tipo: string
          updated_at?: string
        }
        Update: {
          carga_id?: string
          closed_at?: string | null
          created_at?: string
          estado?: string
          id?: string
          notas?: string | null
          responsable_nombre?: string | null
          responsable_user_id?: string | null
          resumen?: Json | null
          ronda?: number
          started_at?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehiculo_chequeos_carga_id_fkey"
            columns: ["carga_id"]
            isOneToOne: false
            referencedRelation: "vehiculo_cargas"
            referencedColumns: ["id"]
          },
        ]
      }
      vehiculo_entrega_consultas: {
        Row: {
          canal: string
          comentario: string | null
          consultado_at: string
          consultado_por: string | null
          gusto: string | null
          id: string
          item_id: string
          mensaje: string
          respondido_at: string | null
          respondido_por: string | null
          respuesta: string
        }
        ComputedFields: never
        Insert: {
          canal?: string
          comentario?: string | null
          consultado_at?: string
          consultado_por?: string | null
          gusto?: string | null
          id?: string
          item_id: string
          mensaje: string
          respondido_at?: string | null
          respondido_por?: string | null
          respuesta?: string
        }
        Update: {
          canal?: string
          comentario?: string | null
          consultado_at?: string
          consultado_por?: string | null
          gusto?: string | null
          id?: string
          item_id?: string
          mensaje?: string
          respondido_at?: string | null
          respondido_por?: string | null
          respuesta?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehiculo_entrega_consultas_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "vehiculo_carga_items"
            referencedColumns: ["id"]
          },
        ]
      }
      waitlist_question_templates: {
        Row: {
          activa: boolean
          created_at: string
          created_by: string | null
          cupos_informados: number | null
          descripcion: string | null
          descripcion_publica: string | null
          id: string
          mensaje_confirmacion: string | null
          nombre: string
          preguntas: NonNullable<Json>
          publicada: boolean
          slug: string
          titulo_publico: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          created_at?: string
          created_by?: string | null
          cupos_informados?: number | null
          descripcion?: string | null
          descripcion_publica?: string | null
          id?: string
          mensaje_confirmacion?: string | null
          nombre: string
          preguntas?: NonNullable<Json>
          publicada?: boolean
          slug: string
          titulo_publico?: string | null
          updated_at?: string
        }
        Update: {
          activa?: boolean
          created_at?: string
          created_by?: string | null
          cupos_informados?: number | null
          descripcion?: string | null
          descripcion_publica?: string | null
          id?: string
          mensaje_confirmacion?: string | null
          nombre?: string
          preguntas?: NonNullable<Json>
          publicada?: boolean
          slug?: string
          titulo_publico?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      waitlist_template_entries: {
        Row: {
          admin_visto_at: string | null
          created_at: string
          email: string
          estado: string
          id: string
          nombre: string
          respuestas: NonNullable<Json>
          telefono: string | null
          template_id: string
          updated_at: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          admin_visto_at?: string | null
          created_at?: string
          email: string
          estado?: string
          id?: string
          nombre: string
          respuestas?: NonNullable<Json>
          telefono?: string | null
          template_id: string
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          admin_visto_at?: string | null
          created_at?: string
          email?: string
          estado?: string
          id?: string
          nombre?: string
          respuestas?: NonNullable<Json>
          telefono?: string | null
          template_id?: string
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "waitlist_template_entries_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "waitlist_question_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_training_email_sends: {
        Row: {
          alumno_id: string
          created_at: string
          entrenamientos_count: number
          enviado_por: string | null
          error_message: string | null
          grupo: string | null
          id: string
          message_id: string | null
          modo: string
          recipient_email: string | null
          semana_fin: string
          semana_inicio: string
          status: string
          subject: string | null
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          created_at?: string
          entrenamientos_count?: number
          enviado_por?: string | null
          error_message?: string | null
          grupo?: string | null
          id?: string
          message_id?: string | null
          modo: string
          recipient_email?: string | null
          semana_fin: string
          semana_inicio: string
          status?: string
          subject?: string | null
        }
        Update: {
          alumno_id?: string
          created_at?: string
          entrenamientos_count?: number
          enviado_por?: string | null
          error_message?: string | null
          grupo?: string | null
          id?: string
          message_id?: string | null
          modo?: string
          recipient_email?: string | null
          semana_fin?: string
          semana_inicio?: string
          status?: string
          subject?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "weekly_training_email_sends_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_training_email_sends_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "weekly_training_email_sends_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      whatsapp_check_extras: {
        Row: {
          alumno_id: string | null
          created_at: string
          id: string
          motivo: string | null
          nombre: string
          nota: string | null
          reasignado_at: string | null
          reasignar_a_grupo: string | null
          run_id: string
          telefono: string | null
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          created_at?: string
          id?: string
          motivo?: string | null
          nombre: string
          nota?: string | null
          reasignado_at?: string | null
          reasignar_a_grupo?: string | null
          run_id: string
          telefono?: string | null
        }
        Update: {
          alumno_id?: string | null
          created_at?: string
          id?: string
          motivo?: string | null
          nombre?: string
          nota?: string | null
          reasignado_at?: string | null
          reasignar_a_grupo?: string | null
          run_id?: string
          telefono?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_check_extras_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_check_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_check_items: {
        Row: {
          alumno_id: string
          checked_at: string | null
          created_at: string
          grupo_incorrecto: boolean
          grupo_real_sugerido: string | null
          id: string
          nombre_snapshot: string
          nota: string | null
          plan_inconsistente: boolean
          resultado: string
          run_id: string
        }
        ComputedFields: never
        Insert: {
          alumno_id: string
          checked_at?: string | null
          created_at?: string
          grupo_incorrecto?: boolean
          grupo_real_sugerido?: string | null
          id?: string
          nombre_snapshot: string
          nota?: string | null
          plan_inconsistente?: boolean
          resultado?: string
          run_id: string
        }
        Update: {
          alumno_id?: string
          checked_at?: string | null
          created_at?: string
          grupo_incorrecto?: boolean
          grupo_real_sugerido?: string | null
          id?: string
          nombre_snapshot?: string
          nota?: string | null
          plan_inconsistente?: boolean
          resultado?: string
          run_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_check_items_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_check_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_check_runs: {
        Row: {
          admin_id: string | null
          cerrado_at: string | null
          cerrado_por: string | null
          coaches_participantes: string[]
          confirmados: number
          created_at: string
          desconocidos_en_grupo: number
          estado: string
          faltantes: number
          fecha_objetivo: string
          grupo: string
          grupo_mal_asignado: number
          id: string
          notas: string | null
          notas_cierre: string | null
          plan_revision: number
          plan_vencido_en_grupo: number
          saltados: number
          total_esperados: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_id?: string | null
          cerrado_at?: string | null
          cerrado_por?: string | null
          coaches_participantes?: string[]
          confirmados?: number
          created_at?: string
          desconocidos_en_grupo?: number
          estado?: string
          faltantes?: number
          fecha_objetivo: string
          grupo: string
          grupo_mal_asignado?: number
          id?: string
          notas?: string | null
          notas_cierre?: string | null
          plan_revision?: number
          plan_vencido_en_grupo?: number
          saltados?: number
          total_esperados?: number
          updated_at?: string
        }
        Update: {
          admin_id?: string | null
          cerrado_at?: string | null
          cerrado_por?: string | null
          coaches_participantes?: string[]
          confirmados?: number
          created_at?: string
          desconocidos_en_grupo?: number
          estado?: string
          faltantes?: number
          fecha_objetivo?: string
          grupo?: string
          grupo_mal_asignado?: number
          id?: string
          notas?: string | null
          notas_cierre?: string | null
          plan_revision?: number
          plan_vencido_en_grupo?: number
          saltados?: number
          total_esperados?: number
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_conversations: {
        Row: {
          alumno_id: string | null
          contact_name: string | null
          created_at: string
          id: string
          labels: string[]
          last_inbound_at: string | null
          last_message_at: string | null
          last_message_direction: string | null
          last_message_preview: string | null
          last_outbound_at: string | null
          metadata: NonNullable<Json>
          needs_reply: boolean
          phone_display: string | null
          status: string
          unread_count: number
          updated_at: string
          wa_id: string
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          contact_name?: string | null
          created_at?: string
          id?: string
          labels?: string[]
          last_inbound_at?: string | null
          last_message_at?: string | null
          last_message_direction?: string | null
          last_message_preview?: string | null
          last_outbound_at?: string | null
          metadata?: NonNullable<Json>
          needs_reply?: boolean
          phone_display?: string | null
          status?: string
          unread_count?: number
          updated_at?: string
          wa_id: string
        }
        Update: {
          alumno_id?: string | null
          contact_name?: string | null
          created_at?: string
          id?: string
          labels?: string[]
          last_inbound_at?: string | null
          last_message_at?: string | null
          last_message_direction?: string | null
          last_message_preview?: string | null
          last_outbound_at?: string | null
          metadata?: NonNullable<Json>
          needs_reply?: boolean
          phone_display?: string | null
          status?: string
          unread_count?: number
          updated_at?: string
          wa_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_conversations_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_conversations_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "whatsapp_conversations_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      whatsapp_messages: {
        Row: {
          body: string | null
          conversation_id: string
          created_at: string
          direction: string
          error_code: string | null
          error_message: string | null
          id: string
          media: NonNullable<Json>
          message_type: string
          meta_message_id: string | null
          meta_timestamp: string | null
          raw_payload: NonNullable<Json>
          reply_to_meta_message_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          conversation_id: string
          created_at?: string
          direction: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          media?: NonNullable<Json>
          message_type?: string
          meta_message_id?: string | null
          meta_timestamp?: string | null
          raw_payload?: NonNullable<Json>
          reply_to_meta_message_id?: string | null
          status?: string
        }
        Update: {
          body?: string | null
          conversation_id?: string
          created_at?: string
          direction?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          media?: NonNullable<Json>
          message_type?: string
          meta_message_id?: string | null
          meta_timestamp?: string | null
          raw_payload?: NonNullable<Json>
          reply_to_meta_message_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "vw_whatsapp_inbox"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_pending_tasks: {
        Row: {
          alumno_id: string | null
          assigned_to: string | null
          completed_at: string | null
          conversation_id: string
          created_at: string
          details: string | null
          due_at: string | null
          id: string
          metadata: NonNullable<Json>
          priority: string
          source_message_id: string | null
          status: string
          summary: string
          task_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          assigned_to?: string | null
          completed_at?: string | null
          conversation_id: string
          created_at?: string
          details?: string | null
          due_at?: string | null
          id?: string
          metadata?: NonNullable<Json>
          priority?: string
          source_message_id?: string | null
          status?: string
          summary: string
          task_type?: string
          updated_at?: string
        }
        Update: {
          alumno_id?: string | null
          assigned_to?: string | null
          completed_at?: string | null
          conversation_id?: string
          created_at?: string
          details?: string | null
          due_at?: string | null
          id?: string
          metadata?: NonNullable<Json>
          priority?: string
          source_message_id?: string | null
          status?: string
          summary?: string
          task_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_pending_tasks_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_pending_tasks_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "whatsapp_pending_tasks_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "whatsapp_pending_tasks_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "vw_whatsapp_inbox"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_pending_tasks_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_pending_tasks_source_message_id_fkey"
            columns: ["source_message_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_messages"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      coaches_public: {
        Row: {
          estado: string | null
          grupos: Database["public"]["Enums"]["grupo_ciclismo"][] | null
          id: string | null
          nombre: string | null
          sede_id: string | null
        }
        ComputedFields: never
        Insert: {
          estado?: string | null
          grupos?: Database["public"]["Enums"]["grupo_ciclismo"][] | null
          id?: string | null
          nombre?: string | null
          sede_id?: string | null
        }
        Update: {
          estado?: string | null
          grupos?: Database["public"]["Enums"]["grupo_ciclismo"][] | null
          id?: string | null
          nombre?: string | null
          sede_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "coaches_sede_id_fkey"
            columns: ["sede_id"]
            isOneToOne: false
            referencedRelation: "sedes"
            referencedColumns: ["id"]
          },
        ]
      }
      emisor_facturado_anual: {
        Row: {
          calendario_desde: string | null
          categoria_monotributo: string | null
          categoria_por_ingresos: string | null
          cuit: string | null
          cupo_disponible: number | null
          disponible_hasta_max_regimen: number | null
          emisor_id: string | null
          exceso_categoria: number | null
          facturado_anual: number | null
          facturado_app_12m: number | null
          facturado_app_calendario: number | null
          facturado_calendario: number | null
          facturado_historico_12m: number | null
          facturado_historico_calendario: number | null
          limite_anual_ars: number | null
          limite_max_regimen: number | null
          limite_vigencia_desde: string | null
          nombre_fiscal: string | null
          notas_credito_app_12m: number | null
          notas_credito_app_calendario: number | null
          periodo_12m_desde: string | null
          periodo_hasta: string | null
          porcentaje_uso: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      event_participants_ranking: {
        Row: {
          event_id: string | null
          first_name: string | null
          id: string | null
          last_name: string | null
          position: number | null
          results_updated_at: string | null
          status: string | null
          team_name: string | null
          time_value: number | null
        }
        ComputedFields: never
        Insert: {
          event_id?: string | null
          first_name?: string | null
          id?: string | null
          last_name?: string | null
          position?: number | null
          results_updated_at?: string | null
          status?: string | null
          team_name?: string | null
          time_value?: number | null
        }
        Update: {
          event_id?: string | null
          first_name?: string | null
          id?: string | null
          last_name?: string | null
          position?: number | null
          results_updated_at?: string | null
          status?: string | null
          team_name?: string | null
          time_value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "event_participants_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      mv_backfill_candidatos: {
        Row: {
          candidatos_del_pago: number | null
          criterio_match: string | null
          mejor_prioridad_del_pago: number | null
          meta: Json | null
          obligacion_id: string | null
          obligacion_tipo: string | null
          pago_origen_id: string | null
          pago_origen_tipo: string | null
          prioridad: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      mv_backfill_ingresos: {
        Row: {
          alumno_id: string | null
          evidencia: Json | null
          fecha_pago: string | null
          moneda_pago: string | null
          monto_pago: number | null
          mp_payment_id: string | null
          pago_origen_id: string | null
          pago_origen_tipo: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      mv_backfill_obligaciones: {
        Row: {
          alumno_id: string | null
          evidencia: Json | null
          fecha_obligacion: string | null
          moneda: string | null
          monto_obligacion: number | null
          obligacion_id: string | null
          obligacion_tipo: string | null
          pagado_legacy: number | null
          periodo: string | null
          saldo_legacy: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      mv_backfill_preview: {
        Row: {
          alumno_id: string | null
          alumno_nombre: string | null
          capacidad_obligacion: number | null
          criterio_match: string | null
          fecha_pago: string | null
          metadata: Json | null
          moneda_pago: string | null
          monto_obligacion: number | null
          monto_pago: number | null
          monto_propuesto_imputar: number | null
          motivo_revision: string | null
          mp_payment_id: string | null
          nivel_confianza: string | null
          obligacion_id: string | null
          obligacion_tipo: string | null
          pagado_legacy: number | null
          pago_origen_id: string | null
          pago_origen_tipo: string | null
          periodo_obligacion: string | null
          requiere_revision: boolean | null
          saldo_legacy: number | null
          saldo_obligacion_antes: number | null
          saldo_obligacion_despues: number | null
          saldo_pago_antes: number | null
          saldo_pago_despues: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      planes_con_inscriptos: {
        Row: {
          acceso_beneficios: boolean | null
          acceso_entrenamientos: boolean | null
          acceso_eventos: boolean | null
          acceso_whatsapp: boolean | null
          activo: boolean | null
          categoria: string | null
          clases_incluidas: number | null
          clases_por_semana: number | null
          cohort_slug: string | null
          created_at: string | null
          cuota_valor: number | null
          cuotas_cantidad: number | null
          descripcion: string | null
          descripcion_corta: string | null
          es_programa_cerrado: boolean | null
          features: Json | null
          fecha_cierre_inscripcion: string | null
          fecha_fin_programa: string | null
          fecha_inicio_programa: string | null
          frecuencia: string | null
          id: string | null
          imagen_url: string | null
          inscripciones_actuales: number | null
          inscriptos_reales: number | null
          landing_public: boolean | null
          max_inscripciones: number | null
          moneda: string | null
          nombre: string | null
          permite_auto_cobro: boolean | null
          precio: number | null
          precio_promocional: number | null
          renovacion_auto_permitida: boolean | null
          tipo: string | null
          tipo_consumo: string | null
          updated_at: string | null
          vigencia_dias: number | null
          visibilidad: string | null
          whatsapp_url: string | null
        }
        ComputedFields: never
        Insert: {
          acceso_beneficios?: boolean | null
          acceso_entrenamientos?: boolean | null
          acceso_eventos?: boolean | null
          acceso_whatsapp?: boolean | null
          activo?: boolean | null
          categoria?: string | null
          clases_incluidas?: number | null
          clases_por_semana?: number | null
          cohort_slug?: string | null
          created_at?: string | null
          cuota_valor?: number | null
          cuotas_cantidad?: number | null
          descripcion?: string | null
          descripcion_corta?: string | null
          es_programa_cerrado?: boolean | null
          features?: Json | null
          fecha_cierre_inscripcion?: string | null
          fecha_fin_programa?: string | null
          fecha_inicio_programa?: string | null
          frecuencia?: string | null
          id?: string | null
          imagen_url?: string | null
          inscripciones_actuales?: number | null
          inscriptos_reales?: never
          landing_public?: boolean | null
          max_inscripciones?: number | null
          moneda?: string | null
          nombre?: string | null
          permite_auto_cobro?: boolean | null
          precio?: number | null
          precio_promocional?: number | null
          renovacion_auto_permitida?: boolean | null
          tipo?: string | null
          tipo_consumo?: string | null
          updated_at?: string | null
          vigencia_dias?: number | null
          visibilidad?: string | null
          whatsapp_url?: string | null
        }
        Update: {
          acceso_beneficios?: boolean | null
          acceso_entrenamientos?: boolean | null
          acceso_eventos?: boolean | null
          acceso_whatsapp?: boolean | null
          activo?: boolean | null
          categoria?: string | null
          clases_incluidas?: number | null
          clases_por_semana?: number | null
          cohort_slug?: string | null
          created_at?: string | null
          cuota_valor?: number | null
          cuotas_cantidad?: number | null
          descripcion?: string | null
          descripcion_corta?: string | null
          es_programa_cerrado?: boolean | null
          features?: Json | null
          fecha_cierre_inscripcion?: string | null
          fecha_fin_programa?: string | null
          fecha_inicio_programa?: string | null
          frecuencia?: string | null
          id?: string | null
          imagen_url?: string | null
          inscripciones_actuales?: number | null
          inscriptos_reales?: never
          landing_public?: boolean | null
          max_inscripciones?: number | null
          moneda?: string | null
          nombre?: string | null
          permite_auto_cobro?: boolean | null
          precio?: number | null
          precio_promocional?: number | null
          renovacion_auto_permitida?: boolean | null
          tipo?: string | null
          tipo_consumo?: string | null
          updated_at?: string | null
          vigencia_dias?: number | null
          visibilidad?: string | null
          whatsapp_url?: string | null
        }
        Relationships: []
      }
      v_ingresos_netos: {
        Row: {
          alumno_id: string | null
          bruto: number | null
          comision_total: number | null
          estado: string | null
          event_id: string | null
          fecha: string | null
          fees_synced_at: string | null
          metodo: string | null
          moneda: string | null
          mp_payment_id: string | null
          neto: number | null
          origen: string | null
          ref_padre_id: string | null
          referencia_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_reservation_account: {
        Row: {
          alumno_id: string | null
          amount_paid: number | null
          amount_total: number | null
          balance_due: number | null
          credito_disponible: number | null
          debitos_pendientes: number | null
          event_id: string | null
          moneda: string | null
          reembolsado: number | null
          reservation_id: string | null
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          amount_paid?: number | null
          amount_total?: number | null
          balance_due?: number | null
          credito_disponible?: never
          debitos_pendientes?: never
          event_id?: string | null
          moneda?: string | null
          reembolsado?: never
          reservation_id?: string | null
        }
        Update: {
          alumno_id?: string | null
          amount_paid?: number | null
          amount_total?: number | null
          balance_due?: number | null
          credito_disponible?: never
          debitos_pendientes?: never
          event_id?: string | null
          moneda?: string | null
          reembolsado?: never
          reservation_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_reservations_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_reservations_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "event_reservations_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "event_reservations_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      vw_backfill_candidatos: {
        Row: {
          candidatos_del_pago: number | null
          criterio_match: string | null
          mejor_prioridad_del_pago: number | null
          meta: Json | null
          obligacion_id: string | null
          obligacion_tipo: string | null
          pago_origen_id: string | null
          pago_origen_tipo: string | null
          prioridad: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_backfill_identidad_sugerida: {
        Row: {
          alumno_sugerido: string | null
          alumno_sugerido_id: string | null
          confianza_identidad: string | null
          evidencia: Json | null
          fecha_pago: string | null
          moneda_pago: string | null
          monto_pago: number | null
          mp_payment_id: string | null
          pago_origen_id: string | null
          pago_origen_tipo: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_backfill_ingresos: {
        Row: {
          alumno_id: string | null
          evidencia: Json | null
          fecha_pago: string | null
          moneda_pago: string | null
          monto_pago: number | null
          mp_payment_id: string | null
          pago_origen_id: string | null
          pago_origen_tipo: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_backfill_obligaciones: {
        Row: {
          alumno_id: string | null
          evidencia: Json | null
          fecha_obligacion: string | null
          moneda: string | null
          monto_obligacion: number | null
          obligacion_id: string | null
          obligacion_tipo: string | null
          pagado_legacy: number | null
          periodo: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_backfill_resumen: {
        Row: {
          alumnos: number | null
          imputaciones_propuestas: number | null
          monto_propuesto: number | null
          nivel_confianza: string | null
          pagos: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_backfill_saldos_comparacion: {
        Row: {
          alumno_id: string | null
          alumno_nombre: string | null
          cargos_legacy: number | null
          clasificacion_diferencia: string | null
          creditos_legacy: number | null
          diferencia: number | null
          imputaciones_simuladas: number | null
          obligaciones_modelo_nuevo: number | null
          pagos_legacy: number | null
          saldo_disponible_pagos: number | null
          saldo_legacy: number | null
          saldo_modelo_nuevo_simulado: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_backfill_sobreimputacion: {
        Row: {
          entidad_id: string | null
          entidad_tipo: string | null
          exceso: number | null
          propuesto: number | null
          severidad: string | null
          tipo: string | null
          tope: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_bajas_metricas_mensuales: {
        Row: {
          antiguedad_promedio_dias: number | null
          canceladas_por_alumno: number | null
          con_auto_renovacion: number | null
          con_deuda: number | null
          confirmadas: number | null
          evitadas: number | null
          mes: string | null
          pendientes: number | null
          por_motivo: Json | null
          solicitadas: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_conciliacion_pagos: {
        Row: {
          alumno_id: string | null
          alumno_nombre: string | null
          descripcion: string | null
          estado_conciliacion: string | null
          estado_origen: string | null
          fecha: string | null
          fuente: string | null
          metodo_pago: string | null
          moneda: string | null
          monto: number | null
          mp_payment_id: string | null
          origen: string | null
          registro_id: string | null
          verificado: boolean | null
          verificado_at: string | null
          verificado_by: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_cuenta_corriente_movimientos: {
        Row: {
          alumno_id: string | null
          concepto: string | null
          debe: number | null
          estado: string | null
          fecha: string | null
          fuente_id: string | null
          fuente_tabla: string | null
          haber: number | null
          moneda: string | null
          referencia_extra: Json | null
          tipo: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_inconsistencias_early_renewal: {
        Row: {
          alumno_id: string | null
          alumno_nombre: string | null
          descripcion: string | null
          diferencia: number | null
          fecha: string | null
          metadata: Json | null
          moneda: string | null
          monto_obligacion: number | null
          monto_pago: number | null
          mp_payment_id: string | null
          obligacion_id: string | null
          obligacion_tipo: string | null
          pagado: number | null
          pago_id: string | null
          pago_origen: string | null
          saldo: number | null
          severidad: string | null
          tipo: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "suscripciones_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suscripciones_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "suscripciones_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      vw_mp_preapproval_movimientos: {
        Row: {
          alumno_id: string | null
          amount: number | null
          assigned_at: string | null
          assigned_manually: boolean | null
          currency: string | null
          description: string | null
          fecha_movimiento: string | null
          imputado: boolean | null
          movimiento_id: string | null
          mp_payment_id: string | null
          payer_email: string | null
          preapproval_id: string | null
          status: string | null
          status_detail: string | null
          suscripcion_id: string | null
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          amount?: number | null
          assigned_at?: string | null
          assigned_manually?: boolean | null
          currency?: string | null
          description?: string | null
          fecha_movimiento?: string | null
          imputado?: never
          movimiento_id?: string | null
          mp_payment_id?: string | null
          payer_email?: string | null
          preapproval_id?: never
          status?: string | null
          status_detail?: string | null
          suscripcion_id?: string | null
        }
        Update: {
          alumno_id?: string | null
          amount?: number | null
          assigned_at?: string | null
          assigned_manually?: boolean | null
          currency?: string | null
          description?: string | null
          fecha_movimiento?: string | null
          imputado?: never
          movimiento_id?: string | null
          mp_payment_id?: string | null
          payer_email?: string | null
          preapproval_id?: never
          status?: string | null
          status_detail?: string | null
          suscripcion_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mp_account_movements_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_account_movements_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "mp_account_movements_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "mp_account_movements_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "suscripciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_account_movements_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_inconsistencias_early_renewal"
            referencedColumns: ["obligacion_id"]
          },
          {
            foreignKeyName: "mp_account_movements_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_inconsistencias_early_renewal"
            referencedColumns: ["pago_id"]
          },
          {
            foreignKeyName: "mp_account_movements_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_posibles_duplicados"
            referencedColumns: ["suscripcion_1_id"]
          },
          {
            foreignKeyName: "mp_account_movements_suscripcion_id_fkey"
            columns: ["suscripcion_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_posibles_duplicados"
            referencedColumns: ["suscripcion_2_id"]
          },
        ]
      }
      vw_mp_preapprovals_admin: {
        Row: {
          alumno_emails: string | null
          alumno_id: string | null
          alumno_nombre: string | null
          confirmado_at: string | null
          confirmado_por: string | null
          confirmado_por_email: string | null
          created_at: string | null
          cuenta_mp_id: string | null
          descripcion_mp: string | null
          estado: string | null
          importe_referencia: number | null
          moneda: string | null
          movimientos_sin_imputar: number | null
          movimientos_vistos: number | null
          mp_plan_id: string | null
          notas: string | null
          origen_alumno: string | null
          payer_email: string | null
          plan_id: string | null
          plan_nombre: string | null
          preapproval_id: string | null
          primera_fecha: string | null
          ultima_fecha: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "mp_preapprovals_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_preapprovals_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "mp_preapprovals_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "mp_preapprovals_cuenta_mp_id_fkey"
            columns: ["cuenta_mp_id"]
            isOneToOne: false
            referencedRelation: "cuentas_mp"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_preapprovals_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_preapprovals_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes_con_inscriptos"
            referencedColumns: ["id"]
          },
        ]
      }
      vw_obligaciones_modelo_nuevo: {
        Row: {
          alumno_id: string | null
          imputado: number | null
          moneda: string | null
          monto: number | null
          obligacion_id: string | null
          obligacion_tipo: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_pagos_disponibles: {
        Row: {
          alumno_id: string | null
          concepto: string | null
          consumido_legacy: boolean | null
          disponible: number | null
          fecha: string | null
          moneda: string | null
          monto_bruto: number | null
          monto_imputado: number | null
          mp_payment_id: string | null
          pago_origen_id: string | null
          pago_origen_tipo: string | null
        }
        ComputedFields: never
        Insert: {
          alumno_id?: string | null
          concepto?: never
          consumido_legacy?: never
          disponible?: never
          fecha?: string | null
          moneda?: string | null
          monto_bruto?: number | null
          monto_imputado?: never
          mp_payment_id?: string | null
          pago_origen_id?: string | null
          pago_origen_tipo?: never
        }
        Update: {
          alumno_id?: string | null
          concepto?: never
          consumido_legacy?: never
          disponible?: never
          fecha?: string | null
          moneda?: string | null
          monto_bruto?: number | null
          monto_imputado?: never
          mp_payment_id?: string | null
          pago_origen_id?: string | null
          pago_origen_tipo?: never
        }
        Relationships: [
          {
            foreignKeyName: "mp_account_movements_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_account_movements_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "mp_account_movements_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      vw_pagos_imputaciones_backfill_preview: {
        Row: {
          alumno_id: string | null
          alumno_nombre: string | null
          capacidad_obligacion: number | null
          criterio_match: string | null
          fecha_pago: string | null
          metadata: Json | null
          moneda_pago: string | null
          monto_obligacion: number | null
          monto_pago: number | null
          monto_propuesto_imputar: number | null
          motivo_revision: string | null
          mp_payment_id: string | null
          nivel_confianza: string | null
          obligacion_id: string | null
          obligacion_tipo: string | null
          pagado_legacy: number | null
          pago_origen_id: string | null
          pago_origen_tipo: string | null
          periodo_obligacion: string | null
          requiere_revision: boolean | null
          saldo_legacy: number | null
          saldo_obligacion_antes: number | null
          saldo_obligacion_despues: number | null
          saldo_pago_antes: number | null
          saldo_pago_despues: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_pagos_inconsistencias: {
        Row: {
          alumno_id: string | null
          alumno_nombre: string | null
          descripcion: string | null
          diferencia: number | null
          fecha: string | null
          metadata: Json | null
          moneda: string | null
          monto_obligacion: number | null
          monto_pago: number | null
          mp_payment_id: string | null
          obligacion_id: string | null
          obligacion_tipo: string | null
          pagado: number | null
          pago_id: string | null
          pago_origen: string | null
          saldo: number | null
          severidad: string | null
          tipo: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_pagos_por_cobrar: {
        Row: {
          alumno_id: string | null
          alumno_nombre: string | null
          alumno_telefono: string | null
          amount: number | null
          concepto: string | null
          created_at: string | null
          currency: string | null
          due_date: string | null
          effective_status: string | null
          item_id: string | null
          source: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_posibles_pagos_profesor: {
        Row: {
          amount: number | null
          coach_match_estado: string | null
          coach_sugerido: string | null
          coach_sugerido_nombre: string | null
          coach_vinculado: string | null
          currency: string | null
          description: string | null
          fecha_movimiento: string | null
          gasto_id: string | null
          movement_id: string | null
          mp_payment_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "coach_mp_contrapartes_coach_id_fkey"
            columns: ["coach_sugerido"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_mp_contrapartes_coach_id_fkey"
            columns: ["coach_sugerido"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_mp_contrapartes_coach_id_fkey"
            columns: ["coach_sugerido"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
          {
            foreignKeyName: "mp_account_movements_coach_id_fkey"
            columns: ["coach_vinculado"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_account_movements_coach_id_fkey"
            columns: ["coach_vinculado"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mp_account_movements_coach_id_fkey"
            columns: ["coach_vinculado"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
          {
            foreignKeyName: "mp_account_movements_gasto_id_fkey"
            columns: ["gasto_id"]
            isOneToOne: false
            referencedRelation: "gastos"
            referencedColumns: ["id"]
          },
        ]
      }
      vw_programa_clases_estado: {
        Row: {
          admin_estado: string | null
          admin_nota: string | null
          agenda_activo: boolean | null
          agenda_coach_id: string | null
          agenda_coach_nombre: string | null
          agenda_dia_semana: number | null
          agenda_fecha: string | null
          agenda_fecha_puntual: string | null
          agenda_grupal_id: string | null
          agenda_grupo: string | null
          agenda_hora_fin: string | null
          agenda_hora_inicio: string | null
          agenda_sede: string | null
          agenda_tipo_clase: string | null
          clase_dictada_fecha: string | null
          clase_dictada_id: string | null
          duracion_min: number | null
          excepcion_nota: string | null
          id: string | null
          liquidacion_estado: string | null
          liquidacion_mensual_id: string | null
          orden: number | null
          plan_id: string | null
          titulo: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "movimientos_liquidacion_liquidacion_mensual_id_fkey"
            columns: ["liquidacion_mensual_id"]
            isOneToOne: false
            referencedRelation: "liquidaciones_mensuales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programa_clases_agenda_grupal_id_fkey"
            columns: ["agenda_grupal_id"]
            isOneToOne: false
            referencedRelation: "agenda_grupal"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programa_clases_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programa_clases_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes_con_inscriptos"
            referencedColumns: ["id"]
          },
        ]
      }
      vw_programa_posibles_duplicados: {
        Row: {
          alumno_1_email: string | null
          alumno_1_id: string | null
          alumno_1_nombre: string | null
          alumno_2_email: string | null
          alumno_2_id: string | null
          alumno_2_nombre: string | null
          estado_1: string | null
          estado_2: string | null
          motivo_match: string | null
          nivel_confianza: string | null
          plan_id: string | null
          plan_nombre: string | null
          suscripcion_1_id: string | null
          suscripcion_2_id: string | null
          telefono_normalizado: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "suscripciones_alumno_id_fkey"
            columns: ["alumno_1_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suscripciones_alumno_id_fkey"
            columns: ["alumno_2_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suscripciones_alumno_id_fkey"
            columns: ["alumno_1_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "suscripciones_alumno_id_fkey"
            columns: ["alumno_2_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "suscripciones_alumno_id_fkey"
            columns: ["alumno_1_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "suscripciones_alumno_id_fkey"
            columns: ["alumno_2_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
          {
            foreignKeyName: "suscripciones_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suscripciones_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "planes_con_inscriptos"
            referencedColumns: ["id"]
          },
        ]
      }
      vw_saldo_comparacion: {
        Row: {
          alumno_id: string | null
          alumno_nombre: string | null
          cargos_legacy: number | null
          cargos_nuevo: number | null
          diferencia: number | null
          imputado_nuevo: number | null
          moneda: string | null
          pagos_legacy: number | null
          saldo_legacy: number | null
          saldo_nuevo: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_saldo_imputaciones: {
        Row: {
          alumno_id: string | null
          cargos_nuevo: number | null
          imputado_nuevo: number | null
          moneda: string | null
          saldo_nuevo: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_saldo_legacy: {
        Row: {
          alumno_id: string | null
          cargos_legacy: number | null
          moneda: string | null
          pagos_legacy: number | null
          saldo_legacy: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_stock_inconsistencias: {
        Row: {
          detalle: string | null
          order_id: string | null
          order_number: number | null
          product_id: string | null
          severidad: string | null
          tipo: string | null
          variante: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_stock_negativo: {
        Row: {
          accion_sugerida: string | null
          alumno_id: string | null
          fecha: string | null
          motivo: string | null
          movimiento_id: string | null
          order_id: string | null
          order_item_id: string | null
          order_number: number | null
          order_status: string | null
          product_id: string | null
          producto: string | null
          stock: number | null
          variante: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "stock_movements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "store_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_orders_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_orders_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "store_orders_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
      vw_turnera_sede_backfill: {
        Row: {
          apellido: string | null
          clasificacion: string | null
          coach_id: string | null
          estado_operativo: string | null
          fecha: string | null
          hora_inicio: string | null
          id: string | null
          n_sedes: number | null
          nombre: string | null
          sede_sugerida: string | null
          servicio_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "reservas_turnera_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservas_turnera_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservas_turnera_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "vw_programa_clases_estado"
            referencedColumns: ["agenda_coach_id"]
          },
          {
            foreignKeyName: "reservas_turnera_servicio_id_fkey"
            columns: ["servicio_id"]
            isOneToOne: false
            referencedRelation: "servicios_turnera"
            referencedColumns: ["id"]
          },
        ]
      }
      vw_whatsapp_inbox: {
        Row: {
          alumno_apellido: string | null
          alumno_email: string | null
          alumno_estado: string | null
          alumno_id: string | null
          alumno_nombre: string | null
          alumno_telefono: string | null
          contact_name: string | null
          created_at: string | null
          id: string | null
          labels: string[] | null
          last_inbound_at: string | null
          last_message_at: string | null
          last_message_direction: string | null
          last_message_preview: string | null
          last_outbound_at: string | null
          metadata: Json | null
          needs_reply: boolean | null
          phone_display: string | null
          status: string | null
          unread_count: number | null
          updated_at: string | null
          wa_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "whatsapp_conversations_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "alumnos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_conversations_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_identidad_sugerida"
            referencedColumns: ["alumno_sugerido_id"]
          },
          {
            foreignKeyName: "whatsapp_conversations_alumno_id_fkey"
            columns: ["alumno_id"]
            isOneToOne: false
            referencedRelation: "vw_backfill_saldos_comparacion"
            referencedColumns: ["alumno_id"]
          },
        ]
      }
    }
    Functions: {
      _accept_reservation_terms: {
        Args: { p_canal: string; p_reservation_id: string; p_version: string }
        Returns: Json
      }
      _adjust_product_stock: {
        Args: {
          p_cambio_id: string
          p_delta: number
          p_metodo: Database["public"]["Enums"]["cambio_metodo"]
          p_motivo: string
          p_order_id: string
          p_product_id: string
          p_user_id: string
          p_variante: Json
        }
        Returns: undefined
      }
      _adjust_stock_by_key: {
        Args: {
          p_delta: number
          p_key: string
          p_motivo: string
          p_order_id: string
          p_product_id: string
          p_user_id: string
        }
        Returns: undefined
      }
      _baja_aplicar_efectiva: {
        Args: {
          p_actor: string
          p_fecha: string
          p_rol: string
          p_solicitud_id: string
        }
        Returns: undefined
      }
      _baja_cobertura_hasta: {
        Args: { p_alumno_id: string; p_hoy: string }
        Returns: string
      }
      _baja_hoy: { Args: Record<PropertyKey, never>; Returns: string }
      _booking_alps_eligible: {
        Args: {
          p_alumno_id: string
          p_email: string
          p_event_id: string
          p_package_id: string
        }
        Returns: boolean
      }
      _build_variant_key: {
        Args: { p_product_id: string; p_variante: Json }
        Returns: string
      }
      _camp_credit_group_plan: {
        Args: { p_receipt_id: string; p_sources: string[] }
        Returns: Json
      }
      _camp_credit_group_snapshot: {
        Args: { p_reservations: string[] }
        Returns: Json
      }
      _camp_credit_same_holder: {
        Args: { p_alumno_id: string; p_target_reservation_id: string }
        Returns: boolean
      }
      _camp_credit_source_available: {
        Args: { p_source_reservation_id: string }
        Returns: number
      }
      _cancel_store_order_core: {
        Args: { p_order_id: string; p_reason: string; p_user_id: string }
        Returns: Json
      }
      _claim_reservation_transfer_core: {
        Args: { p_actor: string; p_new_reservation_id: string }
        Returns: string
      }
      _crosssell_source: {
        Args: { p_event_id: string; p_token: string }
        Returns: string
      }
      _cuenta_publica_cargos_pendientes: {
        Args: { p_alumno_id: string }
        Returns: {
          concepto: string
          fecha: string
          id: string
          moneda: string
          pagado: number
          por_pagar: number
          total: number
        }[]
      }
      _delivery_variant_norm: { Args: { v: string }; Returns: string }
      _event_benefit_is_live: {
        Args: { p_benefit_id: string }
        Returns: boolean
      }
      _event_benefit_registration_url: {
        Args: { _metadata: Json; _override: string }
        Returns: string
      }
      _execute_camp_credit_conciliation: {
        Args: { p_actor: string; p_id: string }
        Returns: string
      }
      _extra_meal_compute: { Args: { p: Json }; Returns: Json }
      _extra_meal_slots: { Args: { p_reservation_id: string }; Returns: Json }
      _extra_night_apply: {
        Args: { p_addon: string; p_res: string; p_timing: string }
        Returns: undefined
      }
      _extra_night_confirm_pair: {
        Args: {
          p_addon: string
          p_event: string
          p_nota: string
          p_origen: string
          p_pairing?: string
          p_partner: string
          p_res: string
          p_timing: string
        }
        Returns: string
      }
      _extra_night_current: {
        Args: { p_res: string }
        Returns: {
          addon_id: string
          noche_timing: string
          nombre: string
          subtotal: number
        }[]
      }
      _extra_night_eligible: {
        Args: { p_event: string; p_res: string }
        Returns: boolean
      }
      _extra_night_is_night: { Args: { p_nombre: string }; Returns: boolean }
      _extra_night_is_shared: { Args: { p_nombre: string }; Returns: boolean }
      _extra_night_log: {
        Args: {
          p_accion: string
          p_addon: string
          p_before: Json
          p_event: string
          p_nota: string
          p_origen: string
          p_pairing: string
          p_partner: string
          p_res: string
          p_timing: string
        }
        Returns: undefined
      }
      _extra_night_preview_row: {
        Args: { p_addon: string; p_res: string; p_timing: string }
        Returns: Json
      }
      _extra_night_res_name: {
        Args: { p_res: string; p_short?: boolean }
        Returns: string
      }
      _fact_cola_circuito: {
        Args: {
          p_moneda: string
          p_referencia_id: string
          p_referencia_tipo: string
          p_source: string
        }
        Returns: string
      }
      _fact_cola_evaluar: {
        Args: {
          r: Omit<
            Database["public"]["Tables"]["facturacion_cola"]["Row"],
            Database["public"]["Tables"]["facturacion_cola"]["ComputedFields"]
          >
        }
        Returns: {
          alumno_id: string | null
          auto_estado: string
          auto_intentos: number
          auto_lock_at: string | null
          auto_motivo: string | null
          auto_proximo_intento_at: string | null
          auto_reevaluar_at: string | null
          auto_ultimo_error: string | null
          auto_ultimo_intento_at: string | null
          circuito: string
          cliente_cuit: string | null
          cliente_nombre: string | null
          concepto: string
          created_at: string
          cuenta_mp_id: string | null
          emisor_id: string | null
          emisor_origen: string | null
          emisor_override_at: string | null
          emisor_override_id: string | null
          emisor_override_motivo: string | null
          emisor_override_por: string | null
          emisor_resuelto_id: string | null
          estado: string
          excluida_facturacion: boolean
          exclusion_at: string | null
          exclusion_por: string | null
          factura_id: string | null
          fecha_comprobante: string | null
          id: string
          ingreso: string
          metodo_pago: string | null
          moneda: string
          monto: number
          motivo_arrastre: string | null
          notas: string | null
          origen_registro: string | null
          pagado_at: string
          pago_id: string
          periodo_operativo: string
          periodo_pago: string
          referencia_id: string
          referencia_tipo: string
          reinclusion_at: string | null
          reinclusion_por: string | null
          segmento: string | null
          servicio_desde: string | null
          servicio_hasta: string | null
          source: string
          updated_at: string
        }
        SetofOptions: {
          from: "facturacion_cola"
          to: "facturacion_cola"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      _fact_cola_sync_reservation_payment: {
        Args: {
          p_origen?: string
          p_payment_id: string
          p_sync_concepto?: boolean
        }
        Returns: number
      }
      _fact_segmento_norm: { Args: { p: string }; Returns: string }
      _fact_unidades: { Args: { p_seg: string }; Returns: string[] }
      _food_program_bounds: { Args: { p_event: string }; Returns: Json }
      _liq_context: {
        Args: { p_coach_id: string; p_mes: string }
        Returns: Json
      }
      _liq_derivar_tipo: { Args: { p_nombre: string }; Returns: string }
      _liq_insert_items: {
        Args: {
          p_coach_id: string
          p_items: Json
          p_mes: string
          p_origen_obs: string
        }
        Returns: number
      }
      _liq_link_get_or_create: {
        Args: { p_coach_id: string; p_mes: string; p_user?: string }
        Returns: string
      }
      _liq_mes_ok: { Args: { p_mes: string }; Returns: boolean }
      _pausa_alternativa_contexto: {
        Args: { p_alumno_id: string }
        Returns: Json
      }
      _pausa_alumno_propio: { Args: { p_alumno_id: string }; Returns: boolean }
      _pausa_aplicar_efectos: {
        Args: {
          p_alumno_id: string
          p_fin: string
          p_ini: string
          p_origen: string
          p_sub_id: string
        }
        Returns: undefined
      }
      _pausa_baja_sustituible: {
        Args: { p_alumno_id: string; p_baja_id: string; p_ini: string }
        Returns: string
      }
      _pausa_hoy: { Args: Record<PropertyKey, never>; Returns: string }
      _pausa_oferta_aceptar: {
        Args: {
          p_baja_id: string
          p_consiente: boolean
          p_oferta_id: string
          p_periodo: string
          p_precio: number
        }
        Returns: Json
      }
      _pausa_oferta_baja: { Args: { p_oferta_id: string }; Returns: Json }
      _pausa_oferta_estado:
        | { Args: { p_alumno_id: string; p_ini: string }; Returns: Json }
        | {
            Args: { p_alumno_id: string; p_ini: string; p_omitir_baja: string }
            Returns: Json
          }
      _pausa_oferta_propia: { Args: { p_token: string }; Returns: string }
      _portal_access_review_snapshot: {
        Args: { p_alumno_id: string }
        Returns: Json
      }
      _programa_admin_ok: { Args: Record<PropertyKey, never>; Returns: boolean }
      _refacturacion_items_validos: {
        Args: { p_items: Json; p_total_centavos: number }
        Returns: Json
      }
      _refund_estado: {
        Args: { p_actual: string; p_devuelto: number; p_sugerido: number }
        Returns: string
      }
      _rescheduling_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      _rescheduling_email_claim: {
        Args: {
          p_actor: string
          p_event_id: string
          p_reservation_ids: string[]
        }
        Returns: {
          email: string
          first_name: string
          reservation_id: string
          token: string
        }[]
      }
      _rescheduling_email_eligible: {
        Args: { p_event_id: string }
        Returns: {
          comm_status: string
          email: string
          first_name: string
          reservation_id: string
          token: string
        }[]
      }
      _rescheduling_email_finish: {
        Args: {
          p_actor: string
          p_note: string
          p_ok: boolean
          p_reservation_id: string
        }
        Returns: undefined
      }
      _rescheduling_financial: { Args: { p_id: string }; Returns: Json }
      _rescheduling_guest_ok: {
        Args: { p_reservation_id: string; p_session: string }
        Returns: boolean
      }
      _rescheduling_settlement_sources: {
        Args: { p_id: string }
        Returns: Json
      }
      _rescheduling_settlement_totals: { Args: { p: Json }; Returns: Json }
      _rescheduling_size: { Args: { p_id: string }; Returns: Json }
      _rescheduling_verified_email: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      _reservation_confirm_on_deposit_terms: {
        Args: { p_reservation_id: string }
        Returns: boolean
      }
      _rs_name_ok: { Args: { given: string; stored: string }; Returns: boolean }
      _rs_norm: { Args: { t: string }; Returns: string }
      _rsvp_lunch_diners: {
        Args: {
          p_invite: Omit<
            Database["public"]["Tables"]["event_rsvp_invites"]["Row"],
            Database["public"]["Tables"]["event_rsvp_invites"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      _rsvp_name_key: { Args: { p_name: string }; Returns: string }
      _rsvp_price_of: {
        Args: {
          p_category: string
          p_settings: Omit<
            Database["public"]["Tables"]["event_rsvp_settings"]["Row"],
            Database["public"]["Tables"]["event_rsvp_settings"]["ComputedFields"]
          >
        }
        Returns: number
      }
      _ruteo_grupo: { Args: { p_unidad: string }; Returns: string }
      _shared_trip_assignment_check: {
        Args: { p_assignment: string; p_reservation: string; p_room: string }
        Returns: undefined
      }
      _stock_disponible: {
        Args: { p_key: string; p_product_id: string }
        Returns: number
      }
      _student_benefits_alumno_reason: {
        Args: { p_alumno: string }
        Returns: string
      }
      _subscription_period_quote: { Args: { p_sub_id: string }; Returns: Json }
      _supplier_variant_norm: { Args: { v: Json }; Returns: string }
      _trip_ad_clean_attribution: { Args: { p: Json }; Returns: Json }
      _trip_ad_config: { Args: { p_event_id: string }; Returns: Json }
      _trip_ad_record_purchase: {
        Args: { p_reservation_id: string }
        Returns: boolean
      }
      _trip_assisted_accept_terms: {
        Args: { p_canal: string; p_reservation_id: string; p_version: string }
        Returns: Json
      }
      _trip_assisted_identity_link_allowed: {
        Args: {
          n: Omit<
            Database["public"]["Tables"]["event_reservations"]["Row"],
            Database["public"]["Tables"]["event_reservations"]["ComputedFields"]
          >
          o: Omit<
            Database["public"]["Tables"]["event_reservations"]["Row"],
            Database["public"]["Tables"]["event_reservations"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      _trip_assisted_receipt: { Args: { p_booking_id: string }; Returns: Json }
      _trip_assisted_reopen_allowed: {
        Args: {
          n: Omit<
            Database["public"]["Tables"]["event_reservations"]["Row"],
            Database["public"]["Tables"]["event_reservations"]["ComputedFields"]
          >
          o: Omit<
            Database["public"]["Tables"]["event_reservations"]["Row"],
            Database["public"]["Tables"]["event_reservations"]["ComputedFields"]
          >
          p_booking_id: string
          p_paid: number
        }
        Returns: boolean
      }
      _trip_assisted_reopen_expired: {
        Args: { p_booking_id: string }
        Returns: Json
      }
      _trip_assisted_reopen_paid: {
        Args: { p_booking_id: string }
        Returns: Json
      }
      _trip_assisted_reservation_row: {
        Args: {
          n: Omit<
            Database["public"]["Tables"]["event_reservations"]["Row"],
            Database["public"]["Tables"]["event_reservations"]["ComputedFields"]
          >
          o: Omit<
            Database["public"]["Tables"]["event_reservations"]["Row"],
            Database["public"]["Tables"]["event_reservations"]["ComputedFields"]
          >
          op: string
        }
        Returns: {
          accepted_terms: boolean
          access_token: string
          admin_notes: string | null
          alumno_id: string | null
          amount_paid: number
          amount_total: number | null
          balance_due: number | null
          cancellation_reason: string | null
          cancellation_requested_at: string | null
          cancelled_at: string | null
          checkin_at: string | null
          confirmation_payment_email_attempts: number
          confirmation_payment_email_failed_at: string | null
          confirmation_payment_email_last_error: string | null
          confirmation_payment_email_queued_at: string | null
          confirmation_payment_email_sent_at: string | null
          confirmed_at: string | null
          created_at: string
          created_by: string
          currency_snapshot: string | null
          estado: string
          event_id: string
          event_participant_id: string | null
          external_email: string | null
          external_first_name: string | null
          external_last_name: string | null
          external_participant_id: string | null
          external_team_name: string | null
          genero_habitacion: string | null
          id: string
          metodo_pago: string
          moneda: string
          monto: number | null
          next_due_date: string | null
          notas: string | null
          origin: string | null
          package_id: string | null
          package_nombre_snapshot: string | null
          participant_notes: string | null
          payment_plan_id: string | null
          payment_plan_name_snapshot: string | null
          payment_plan_snapshot: Json | null
          payment_status: string
          prefiere_asignacion: boolean
          price_snapshot: number | null
          reservation_status: string
          rooming_acompanante_nombre: string | null
          rooming_asignacion_consentimiento: Json | null
          rooming_asignacion_estado: string | null
          rooming_asignacion_updated_at: string | null
          terminos_aceptados_at: string | null
          terminos_pendientes: boolean
          terminos_snapshot: Json | null
          terminos_token: string | null
          terminos_token_expires_at: string | null
          terminos_version_aceptada: string | null
          tipo_vinculo: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "event_reservations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      _trip_assisted_terms: { Args: { p_event_id: string }; Returns: Json }
      _trip_assisted_terms_view: {
        Args: { p_reservation_id: string }
        Returns: Json
      }
      _trip_assisted_verified_holder: {
        Args: { p_email: string; p_index: number }
        Returns: string
      }
      _trip_camp_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      _trip_camp_extra_remaining: {
        Args: { p_addon_id: string }
        Returns: number
      }
      _trip_camp_extra_state: {
        Args: {
          a: Omit<
            Database["public"]["Tables"]["event_addons"]["Row"],
            Database["public"]["Tables"]["event_addons"]["ComputedFields"]
          >
          r: Omit<
            Database["public"]["Tables"]["event_reservations"]["Row"],
            Database["public"]["Tables"]["event_reservations"]["ComputedFields"]
          >
        }
        Returns: string
      }
      _trip_camp_internal: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      _trip_camp_prep_res: {
        Args: { p_reservation_id: string; p_write: boolean }
        Returns: {
          accepted_terms: boolean
          access_token: string
          admin_notes: string | null
          alumno_id: string | null
          amount_paid: number
          amount_total: number | null
          balance_due: number | null
          cancellation_reason: string | null
          cancellation_requested_at: string | null
          cancelled_at: string | null
          checkin_at: string | null
          confirmation_payment_email_attempts: number
          confirmation_payment_email_failed_at: string | null
          confirmation_payment_email_last_error: string | null
          confirmation_payment_email_queued_at: string | null
          confirmation_payment_email_sent_at: string | null
          confirmed_at: string | null
          created_at: string
          created_by: string
          currency_snapshot: string | null
          estado: string
          event_id: string
          event_participant_id: string | null
          external_email: string | null
          external_first_name: string | null
          external_last_name: string | null
          external_participant_id: string | null
          external_team_name: string | null
          genero_habitacion: string | null
          id: string
          metodo_pago: string
          moneda: string
          monto: number | null
          next_due_date: string | null
          notas: string | null
          origin: string | null
          package_id: string | null
          package_nombre_snapshot: string | null
          participant_notes: string | null
          payment_plan_id: string | null
          payment_plan_name_snapshot: string | null
          payment_plan_snapshot: Json | null
          payment_status: string
          prefiere_asignacion: boolean
          price_snapshot: number | null
          reservation_status: string
          rooming_acompanante_nombre: string | null
          rooming_asignacion_consentimiento: Json | null
          rooming_asignacion_estado: string | null
          rooming_asignacion_updated_at: string | null
          terminos_aceptados_at: string | null
          terminos_pendientes: boolean
          terminos_snapshot: Json | null
          terminos_token: string | null
          terminos_token_expires_at: string | null
          terminos_version_aceptada: string | null
          tipo_vinculo: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "event_reservations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      _trip_camp_token_ok: {
        Args: {
          r: Omit<
            Database["public"]["Tables"]["event_reservations"]["Row"],
            Database["public"]["Tables"]["event_reservations"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      _trip_day_access: {
        Args: { p_reservation_id: string; p_token?: string }
        Returns: boolean
      }
      _trip_day_context: { Args: { p_reservation_id: string }; Returns: Json }
      _trip_day_roommate_mismatch: {
        Args: { p_reservation_id: string }
        Returns: boolean
      }
      _trip_day_shared: { Args: { p_reservation_id: string }; Returns: boolean }
      _trip_extras_summary: {
        Args: { p_reservation_id: string }
        Returns: Json
      }
      _trip_food_stay: { Args: { p_reservation_id: string }; Returns: Json }
      _trip_native_checkout_ready: {
        Args: { p_event_id: string }
        Returns: boolean
      }
      _trip_native_confirm_on_deposit: {
        Args: { p_reservation_id: string }
        Returns: boolean
      }
      _trip_native_contract_summary: {
        Args: { p_reservation_id: string }
        Returns: Json
      }
      _trip_native_due_amount: {
        Args: { p_date: string; p_reservation_id: string }
        Returns: number
      }
      _trip_native_flow_assisted: {
        Args: { p_event_id: string; p_reservation_id: string }
        Returns: boolean
      }
      _trip_native_flow_event: {
        Args: { p_event_id: string }
        Returns: boolean
      }
      _trip_native_flow_reservation: {
        Args: { p_reservation_id: string }
        Returns: boolean
      }
      _trip_native_terms_ready: {
        Args: { p_event_id: string }
        Returns: boolean
      }
      _trip_request_capacity: {
        Args: { p_event_id: string; p_exclude: string; p_package_id: string }
        Returns: Json
      }
      _turnera_calcular_movimiento: {
        Args: { p_servicio_id: string }
        Returns: Record<string, unknown>
      }
      _turnera_doc_nucleo: { Args: { p_doc: string }; Returns: string }
      _turnera_nombre_clave: {
        Args: { p_apellido: string; p_nombre: string }
        Returns: string
      }
      _turnera_reconciliar_alta: {
        Args: { p_alumno_id: string }
        Returns: string
      }
      accept_my_pausa_alternativa_baja: {
        Args: {
          p_alumno_id: string
          p_baja_solicitud_id: string
          p_consiente: boolean
          p_periodo: string
          p_precio: number
        }
        Returns: Json
      }
      accept_my_pausa_oferta: {
        Args: { p_periodo: string; p_precio: number; p_token: string }
        Returns: Json
      }
      accept_my_pausa_oferta_baja: {
        Args: {
          p_baja_solicitud_id: string
          p_consiente: boolean
          p_periodo: string
          p_precio: number
          p_token: string
        }
        Returns: Json
      }
      accept_my_reservation_terms: {
        Args: { p_reservation_id: string; p_version: string }
        Returns: Json
      }
      accept_reservation_terms_by_token: {
        Args: { p_token: string; p_version: string }
        Returns: Json
      }
      accept_roommate_invitation: {
        Args: { _roommate_id: string }
        Returns: Json
      }
      adjust_ejec_previsto_range:
        | {
            Args: {
              p_mes_desde: string
              p_mes_hasta: string
              p_motivo?: string
              p_nuevo_previsto: number
              p_rec_id: string
            }
            Returns: number
          }
        | {
            Args: {
              p_mes_desde: string
              p_mes_hasta: string
              p_motivo?: string
              p_nuevo_previsto: number
              p_rec_id: string
              p_sync_catalogo?: boolean
            }
            Returns: number
          }
      adjust_store_stock: {
        Args: {
          p_cambio_id?: string
          p_delta: number
          p_key: string
          p_metodo?: Database["public"]["Enums"]["cambio_metodo"]
          p_motivo: string
          p_order_id?: string
          p_order_item_id?: string
          p_product_id: string
          p_reversa_de?: string
          p_strict?: boolean
          p_user_id?: string
        }
        Returns: string
      }
      admin_add_trip_camp_extra: {
        Args: {
          p_addon_id: string
          p_cantidad: number
          p_consent?: boolean
          p_expected_price: number
          p_note?: string
          p_reservation_id: string
          p_service_date?: string
        }
        Returns: Json
      }
      admin_applied_camp_credit_group_preview: {
        Args: { p_source_reservation_id: string }
        Returns: Json
      }
      admin_applied_camp_credit_preview: {
        Args: { p_source_reservation_id: string }
        Returns: Json
      }
      admin_assign_shared_trip_room: {
        Args: { p_note: string; p_reservation_id: string; p_room_id: string }
        Returns: undefined
      }
      admin_booking_crosssell_audience: {
        Args: { p_event_id: string; p_source_event_id: string }
        Returns: {
          alps_rate_eligible: boolean
          already_requested: boolean
          already_reserved: boolean
          email: string
          invite: boolean
          marketing_opt_out: boolean
          nombre: string
          roommate: string
          source_reservation_id: string
          source_status: string
        }[]
      }
      admin_cancel_trip_assisted_booking: {
        Args: { p_booking_id: string; p_note: string }
        Returns: Json
      }
      admin_cargar_liquidacion: {
        Args: {
          p_coach_id: string
          p_confirmar?: boolean
          p_items: Json
          p_mes: string
          p_observaciones?: string
        }
        Returns: Json
      }
      admin_charge_trip_camp_extra: {
        Args: { p_request_id: string }
        Returns: Json
      }
      admin_compensate_store_cambio: {
        Args: {
          p_cambio_id: string
          p_confirm: boolean
          p_expected_updated_at: string
          p_product_id: string
          p_reason: string
          p_request_id: string
          p_source_id: string
          p_variant: Json
        }
        Returns: Json
      }
      admin_confirm_charge_trip_camp_extra: {
        Args: { p_note?: string; p_request_id: string; p_service_date?: string }
        Returns: Json
      }
      admin_confirm_contact_external_deposit: {
        Args: {
          p_currency: string
          p_note: string
          p_received_amount: number
          p_recipient: string
          p_reference?: string
          p_request_id: string
        }
        Returns: Json
      }
      admin_continue_booking_request: {
        Args: { p_confirm?: boolean; p_entry_id: string }
        Returns: Json
      }
      admin_correct_store_cambio: {
        Args: {
          p_cambio_id: string
          p_confirm: boolean
          p_expected_updated_at: string
          p_patch: Json
          p_reason: string
          p_request_id: string
        }
        Returns: Json
      }
      admin_crear_cambio_desde_venta: {
        Args: {
          p_comentario: string
          p_motivo: Database["public"]["Enums"]["cambio_motivo"]
          p_motivo_admin: string
          p_order_item_id: string
          p_origen_tipo: string
          p_preorder_id: string
          p_producto_reemplazo_id: string
          p_variante_destino: Json
        }
        Returns: string
      }
      admin_crear_factura_reemplazo: {
        Args: { p_refacturacion_id: string }
        Returns: Json
      }
      admin_create_cambio_indumentaria: {
        Args: {
          p_alumno_id: string
          p_comentario: string
          p_compra_id: string
          p_motivo: Database["public"]["Enums"]["cambio_motivo"]
          p_motivo_admin: string
          p_origen_tipo: string
          p_preorder_id: string
          p_producto_id: string
          p_variante_destino: Json
          p_variante_origen: Json
        }
        Returns: string
      }
      admin_create_cuenta_token: {
        Args: { p_alumno_id: string; p_expires_days?: number }
        Returns: {
          expires_at: string
          id: string
          token: string
        }[]
      }
      admin_create_event_reservation: {
        Args: {
          p_alumno_id?: string
          p_event_id: string
          p_external?: Json
          p_note?: string
          p_package_id?: string
        }
        Returns: Json
      }
      admin_create_turnera_reservation: {
        Args: {
          p_alumno_id?: string
          p_apellido: string
          p_celular?: string
          p_coach_id: string
          p_documento?: string
          p_email: string
          p_estado_economico?: string
          p_fecha: string
          p_hora_fin: string
          p_hora_inicio: string
          p_nombre: string
          p_nota?: string
          p_precio?: number
          p_sede_id: string
          p_servicio_id: string
        }
        Returns: string
      }
      admin_crosssell_mailing_audience: {
        Args: { p_event_id: string }
        Returns: {
          cohort: string
          email: string
          nombre: string
          reason: string
          roommate: string
          source_reservation_id: string
        }[]
      }
      admin_decide_trip_camp_extra: {
        Args: {
          p_action: string
          p_note?: string
          p_request_id: string
          p_service_date?: string
        }
        Returns: Json
      }
      admin_edit_event_rsvp_lunch_guests: {
        Args: { p_invite_id: string; p_non_cyclists: Json; p_reason: string }
        Returns: Json
      }
      admin_enable_food_meals: { Args: { p_event: string }; Returns: Json }
      admin_execute_camp_credit_conciliation: {
        Args: { p_id: string }
        Returns: string
      }
      admin_extra_meal_survey_report: {
        Args: { p_event_id: string }
        Returns: Json
      }
      admin_extra_night_preview: {
        Args: {
          p_addon_id: string
          p_partner_reservation_id?: string
          p_reservation_id: string
          p_timing: string
        }
        Returns: Json
      }
      admin_food_program_ensure_addons: {
        Args: { p_event: string; p_precio: number }
        Returns: Json
      }
      admin_food_program_status: { Args: { p_event: string }; Returns: Json }
      admin_get_liquidacion_context: {
        Args: { p_coach_id: string; p_mes: string }
        Returns: Json
      }
      admin_get_liquidacion_link: {
        Args: { p_coach_id: string; p_mes: string }
        Returns: string
      }
      admin_get_or_create_cuenta_token: {
        Args: { p_alumno_id: string }
        Returns: {
          access_count: number
          created_at: string
          id: string
          last_accessed_at: string
          last_ip: string
          last_user_agent: string
          revoked_at: string
          token: string
        }[]
      }
      admin_get_portal_access_review: {
        Args: { p_alumno_id: string }
        Returns: Json
      }
      admin_get_trip_assisted_booking: {
        Args: { p_booking_id: string }
        Returns: Json
      }
      admin_get_trip_extras_summary: {
        Args: { p_reservation_id: string }
        Returns: Json
      }
      admin_group_benefit: {
        Args: { p_event_id: string; p_input?: Json }
        Returns: Json
      }
      admin_hold_trip_request_capacity: {
        Args: { p_note: string; p_release: boolean; p_request_id: string }
        Returns: Json
      }
      admin_issue_crosssell_link: {
        Args: { p_event_id: string; p_source_reservation_id: string }
        Returns: Json
      }
      admin_link_trip_verified_student: {
        Args: {
          p_alumno_id: string
          p_document: string
          p_note: string
          p_reservation_id: string
        }
        Returns: undefined
      }
      admin_list_portal_access_reviews: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_list_trip_camp_extras: {
        Args: { p_event_id: string }
        Returns: Json
      }
      admin_pausa_oferta_baja_enlace: {
        Args: { p_solicitud_id: string }
        Returns: Json
      }
      admin_pausa_oferta_enlace: {
        Args: { p_alumno_id: string }
        Returns: Json
      }
      admin_prepare_refacturacion: {
        Args: { p_factura_id: string; p_items: Json; p_motivo?: string }
        Returns: Json
      }
      admin_prepare_shared_trip_rooms: {
        Args: { p_event_id: string }
        Returns: undefined
      }
      admin_prepare_trip_native_reservations: {
        Args: {
          p_note: string
          p_participant_emails: string[]
          p_request_id: string
        }
        Returns: Json
      }
      admin_programar_pausa_mensual: {
        Args: {
          p_alumno_id: string
          p_confirmar?: boolean
          p_periodo?: string
          p_precio_esperado?: number
        }
        Returns: Json
      }
      admin_public_jornada_report: { Args: { p_slug: string }; Returns: Json }
      admin_purge_test_reservation: {
        Args: { p_confirm: string; p_reason: string; p_reservation_id: string }
        Returns: Json
      }
      admin_register_event_rsvp_lunch_payment: {
        Args: {
          p_amount: number
          p_bank_reference: string
          p_comment: string
          p_covered_keys: string[]
          p_invite_id: string
          p_mark_verified?: boolean
        }
        Returns: Json
      }
      admin_register_trip_assisted_payment: {
        Args: {
          p_amount: number
          p_booking_id: string
          p_date: string
          p_method: string
          p_note: string
          p_receipt_id: string
          p_reference: string
        }
        Returns: Json
      }
      admin_register_turnera_payment: {
        Args: {
          _alumno_id?: string
          _metodo: string
          _moneda: string
          _monto: number
          _mp_movement_id?: string
          _reserva_id: string
        }
        Returns: Json
      }
      admin_regularize_applied_camp_credit: {
        Args: {
          p_note: string
          p_payment_id: string
          p_source_reservation_id: string
        }
        Returns: Json
      }
      admin_regularize_applied_camp_credit_group: {
        Args: {
          p_confirm_cession?: boolean
          p_note: string
          p_receipt_id: string
          p_source_reservation_ids: string[]
        }
        Returns: Json
      }
      admin_reissue_trip_participant_access: {
        Args: { p_hash: string; p_note: string; p_reservation_id: string }
        Returns: undefined
      }
      admin_release_portal_access: {
        Args: {
          p_alumno_id: string
          p_confirm: boolean
          p_ledger_reviewed: boolean
          p_note: string
          p_revision: string
          p_snapshot_hash: string
          p_subscription_reviewed: boolean
        }
        Returns: boolean
      }
      admin_remove_trip_camp_extra: {
        Args: { p_note: string; p_request_id: string }
        Returns: Json
      }
      admin_rename_shared_trip_room: {
        Args: { p_name: string; p_room_id: string }
        Returns: undefined
      }
      admin_renew_reservation_terms_link: {
        Args: { p_reservation_id: string }
        Returns: Json
      }
      admin_reopen_trip_assisted_reservation: {
        Args: { p_reason: string; p_reservation_id: string }
        Returns: Json
      }
      admin_request_trip_assisted_terms: {
        Args: { p_reason: string; p_reservation_id: string }
        Returns: Json
      }
      admin_rescheduling_comm_list: {
        Args: { p_event_id: string }
        Returns: Json
      }
      admin_rescheduling_comm_mark: {
        Args: {
          p_channel: string
          p_command_id: string
          p_expected_version: number
          p_note: string
          p_reservation_id: string
          p_status: string
        }
        Returns: Json
      }
      admin_rescheduling_email_authorize: {
        Args: {
          p_audience_count: number
          p_checks: Json
          p_event_id: string
          p_note: string
          p_template_version: string
        }
        Returns: Json
      }
      admin_rescheduling_email_gate_status: {
        Args: { p_event_id: string }
        Returns: Json
      }
      admin_rescheduling_email_revoke: {
        Args: { p_event_id: string }
        Returns: undefined
      }
      admin_rescheduling_inventory: {
        Args: { p_event_id: string }
        Returns: Json
      }
      admin_rescheduling_report: { Args: { p_event_id: string }; Returns: Json }
      admin_rescheduling_seat_action: {
        Args: {
          p_action: string
          p_command_id: string
          p_expected_version: number
          p_reason: string
          p_replacement_reservation_id?: string
          p_reservation_id: string
          p_window?: string
        }
        Returns: Json
      }
      admin_rescheduling_settlement_preview: {
        Args: { p_reservation_id: string }
        Returns: Json
      }
      admin_rescheduling_settlement_report: {
        Args: { p_event_id: string }
        Returns: Json
      }
      admin_resolve_trip_additional_day: {
        Args: { p_note: string; p_reservation_id: string }
        Returns: undefined
      }
      admin_review_contact_event_request: {
        Args: { p_note: string; p_request_id: string; p_status: string }
        Returns: Json
      }
      admin_review_event_consumer_request: {
        Args: {
          p_note: string
          p_request_id: string
          p_reservation_id?: string
          p_status: string
        }
        Returns: Json
      }
      admin_review_event_enrollment_request: {
        Args: {
          p_admin_notes: string
          p_approved_unit_price: number
          p_hotel_validated: boolean
          p_request_id: string
          p_review_note: string
          p_status: string
        }
        Returns: Json
      }
      admin_review_event_photos: {
        Args: { p_note?: string; p_photo_ids: string[]; p_status: string }
        Returns: Json
      }
      admin_review_rescheduling: {
        Args: {
          p_command_id: string
          p_note: string
          p_reservation_id: string
          p_revision: number
          p_status: string
        }
        Returns: undefined
      }
      admin_revoke_cuenta_token: {
        Args: { p_token_id: string }
        Returns: undefined
      }
      admin_save_booking_opening: {
        Args: { p_enable?: boolean; p_event_id: string; p_input: Json }
        Returns: Json
      }
      admin_save_event_benefit: {
        Args: { p_codes: Json; p_data: Json; p_event_id: string }
        Returns: string
      }
      admin_save_food_program: {
        Args: { p_calendar: Json; p_event: string }
        Returns: Json
      }
      admin_save_rescheduling_settlement: {
        Args: {
          p_command_id: string
          p_input: Json
          p_reservation_id: string
          p_source_hash: string
          p_version: number
        }
        Returns: Json
      }
      admin_set_event_photo_reception: {
        Args: { p_enabled: boolean; p_event_id: string }
        Returns: Json
      }
      admin_set_event_rsvp_lunch_status: {
        Args: {
          p_comment: string
          p_invite_id: string
          p_receipt_reference?: string
          p_status: string
        }
        Returns: undefined
      }
      admin_set_event_rsvp_peloton: {
        Args: { p_invite_id: string; p_peloton: string; p_reason: string }
        Returns: undefined
      }
      admin_set_event_rsvp_prices: {
        Args: {
          p_adult: number
          p_child_4_9: number
          p_event_id: string
          p_note?: string
          p_under_4: number
        }
        Returns: undefined
      }
      admin_set_extra_night: {
        Args: {
          p_addon_id: string
          p_nota?: string
          p_partner_reservation_id?: string
          p_reservation_id: string
          p_timing: string
        }
        Returns: Json
      }
      admin_set_facturacion_exclusion: {
        Args: { p_excluir: boolean; p_ids: string[] }
        Returns: number
      }
      admin_set_food_survey_enabled: {
        Args: { p_enabled: boolean; p_event: string }
        Returns: Json
      }
      admin_set_reservation_price_snapshot: {
        Args: { p_note?: string; p_price?: number; p_reservation_id: string }
        Returns: Json
      }
      admin_set_rooming_asignacion: {
        Args: {
          p_acompanante?: string
          p_estado: string
          p_nota?: string
          p_reservation_id: string
        }
        Returns: Json
      }
      admin_set_shared_trip_room_extra_place: {
        Args: {
          p_enable: boolean
          p_hotel_authorized?: boolean
          p_participants_agree?: boolean
          p_reason: string
          p_room_id: string
        }
        Returns: undefined
      }
      admin_set_trip_native_flow: {
        Args: { p_enabled: boolean; p_note: string; p_pool_id: string }
        Returns: Json
      }
      admin_shared_trip_rooming: { Args: { p_event_id: string }; Returns: Json }
      admin_trip_additional_day_link: {
        Args: { p_reservation_id: string }
        Returns: string
      }
      admin_trip_additional_day_report: {
        Args: { p_event_id: string }
        Returns: Json
      }
      admin_trip_native_preflight: {
        Args: { p_request_id: string }
        Returns: Json
      }
      admin_update_turnera_reservation: {
        Args: {
          p_coach_id: string
          p_fecha: string
          p_hora_fin: string
          p_hora_inicio: string
          p_motivo: string
          p_nota: string
          p_reservation_id: string
          p_sede_id: string
        }
        Returns: Json
      }
      admin_upsert_public_jornada: {
        Args: {
          p_activity_date: string
          p_capacity: number
          p_is_open?: boolean
          p_slug: string
          p_title: string
        }
        Returns: Json
      }
      admin_validate_trip_assisted_booking: {
        Args: { p_booking_id: string; p_note: string }
        Returns: Json
      }
      admin_verify_event_rsvp_lunch_payments: {
        Args: { p_comment: string; p_invite_id: string }
        Returns: Json
      }
      admin_void_event_rsvp_lunch_payment: {
        Args: { p_payment_id: string; p_reason: string }
        Returns: undefined
      }
      agenda_grupal_conflicto: {
        Args: {
          p_coach_id: string
          p_fecha: string
          p_hora_fin: string
          p_hora_inicio: string
        }
        Returns: {
          grupo: string
          hora_fin: string
          hora_inicio: string
        }[]
      }
      agenda_grupal_ocurre: {
        Args: {
          p_activo: boolean
          p_dia_semana: number
          p_excluidas: string[]
          p_fecha: string
          p_fecha_puntual: string
          p_tipo_clase: string
          p_vigente_desde: string
          p_vigente_hasta: string
        }
        Returns: boolean
      }
      ajustar_obligacion_devolucion: {
        Args: { p_monto: number; p_motivo: string; p_reservation_id: string }
        Returns: Json
      }
      alumno_mensualidades_pendientes: {
        Args: { p_alumno_id: string }
        Returns: {
          es_historica: boolean
          estado: string
          importe: number
          moneda: string
          periodo_fin: string
          periodo_inicio: string
          plan_id: string
          plan_nombre: string
          saldo: number
          suscripcion_id: string
        }[]
      }
      alumno_puede_ver_entrenamientos: {
        Args: { _alumno_id: string }
        Returns: boolean
      }
      announce_cash_payment: {
        Args: {
          _fecha_limite: string
          _lugar: string
          _nota: string
          _reservation_id: string
        }
        Returns: Json
      }
      anular_imputacion: {
        Args: { _id: string; _motivo?: string }
        Returns: boolean
      }
      aplicar_cambio_serie_grupal: {
        Args: {
          p_alcance: string
          p_fecha_efectiva: string
          p_payload: Json
          p_serie_id: string
        }
        Returns: string
      }
      aplicar_pausas_iniciadas: {
        Args: Record<PropertyKey, never>
        Returns: {
          alu_id: string
          sub_id: string
        }[]
      }
      aplicar_regla_liquidacion: {
        Args: {
          p_estado_operativo: string
          p_tipo_actividad: string
          p_valor_base: number
        }
        Returns: {
          estado_economico: string
          nota: string
          total: number
        }[]
      }
      aplicar_saldo_disponible: {
        Args: {
          _monto: number
          _obligacion_id: string
          _obligacion_tipo: string
          _pago_origen_id: string
          _pago_origen_tipo: string
        }
        Returns: Json
      }
      apply_credit_ajuste_to_suscripcion: {
        Args: { _ajuste_id: string; _suscripcion_id: string }
        Returns: Json
      }
      apply_credit_ajuste_to_target: {
        Args: { _ajuste_id: string; _target_id: string; _target_type: string }
        Returns: Json
      }
      apply_mp_payment_to_gasto: {
        Args: {
          p_external_reference: string
          p_fecha: string
          p_gasto_id: string
          p_monto: number
          p_mp_payment_id: string
          p_mp_status: string
        }
        Returns: undefined
      }
      apply_package_change: {
        Args: {
          p_admin_note?: string
          p_override_plaza_libre?: boolean
          p_package_nuevo_id: string
          p_price_override?: number
          p_request_id?: string
          p_reservation_id: string
          p_revalidation_token: string
        }
        Returns: Json
      }
      apply_pending_price_changes: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      apply_price_change_to_subscriptions: {
        Args: { _historial_id: string }
        Returns: number
      }
      apply_stock_count_adjustments:
        | { Args: { p_items: Json }; Returns: Json }
        | {
            Args: {
              p_categoria?: string
              p_items: Json
              p_observaciones?: string
              p_reporte?: string
            }
            Returns: Json
          }
      apply_stock_count_product: {
        Args: { p_count_id: string; p_items: Json }
        Returns: Json
      }
      apply_supplier_shortage_to_delivery: {
        Args: { _list_id: string; _order_id: string }
        Returns: {
          items_borrados: number
          items_reducidos: number
          producto: string
          removido: number
          variante: string
        }[]
      }
      assign_mp_movement_to_alumno: {
        Args: { _alumno_id: string; _movement_id: string; _notes?: string }
        Returns: Json
      }
      assign_mp_movement_to_new_suscripcion: {
        Args: {
          _alumno_id: string
          _fecha_inicio?: string
          _movement_id: string
          _notes?: string
          _plan_id: string
          _precio?: number
        }
        Returns: Json
      }
      assign_mp_movement_to_target: {
        Args: {
          _alumno_id: string
          _movement_id: string
          _notes?: string
          _target_id?: string
          _target_type: string
        }
        Returns: Json
      }
      assign_program_preinscripcion_benefits: {
        Args: {
          p_cuotas: number
          p_entry_id?: string
          p_plan_id: string
          p_precio_cuota: number
          p_precio_total: number
          p_valid_until: string
        }
        Returns: Json
      }
      audit_alumno_precios: {
        Args: { _alumno_id: string }
        Returns: {
          aplicado_antes_de_vigencia: boolean
          desalineada: boolean
          diagnostico: string
          diferencia: number
          estado: string
          fecha_fin: string
          fecha_inicio: string
          moneda: string
          origen_aplicado_at: string
          origen_aplicar_a: string
          origen_fecha_cambio: string
          origen_fecha_vigencia: string
          origen_historial_id: string
          origen_modificado_por: string
          plan_id: string
          plan_nombre: string
          precio_base: number
          precio_esperado: number
          precio_final: number
          precio_plan_actual: number
          reproceso_fuera_de_orden: boolean
          sub_updated_at: string
          suscripcion_id: string
          ultimo_job_aplicado_at: string
          ultimo_job_vigencia: string
        }[]
      }
      auto_resolve_tareas_automaticas: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      backfill_turnera_sede: { Args: { p_dry_run?: boolean }; Returns: Json }
      build_baja_snapshot: { Args: { p_alumno_id: string }; Returns: Json }
      build_payment_plan_snapshot: {
        Args: {
          p_fecha_reserva?: string
          p_plan_id: string
          p_precio_final: number
        }
        Returns: Json
      }
      buscar_alumnos_mp: {
        Args: { _limit?: number; _q: string }
        Returns: {
          apellido: string
          email: string
          emails_adicionales: string[]
          estado: string
          id: string
          nombre: string
        }[]
      }
      cambiar_plan_suscripcion: {
        Args: {
          _excepcion_motivo?: string
          _motivo: string
          _nuevo_plan_id: string
          _precio_excepcion?: number
          _suscripcion_id: string
          _usar_precio_del_nuevo_plan?: boolean
        }
        Returns: Json
      }
      cambiar_sede_retiro_store_order: {
        Args: { _order_id: string; _sede_id: string }
        Returns: Json
      }
      can_access_trip_food_survey_qa: {
        Args: { p_event_id: string }
        Returns: boolean
      }
      can_correct_store_cambio: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_view_event_catalog: { Args: { _event_id: string }; Returns: boolean }
      can_view_plan_catalog: { Args: { _plan_id: string }; Returns: boolean }
      cancel_store_order:
        | { Args: { _order_id: string; _reason: string }; Returns: Json }
        | { Args: { p_order_id: string }; Returns: Json }
      cancelar_solicitud_baja: {
        Args: { p_solicitud_id: string }
        Returns: undefined
      }
      cargar_clase_manual_coach: {
        Args: {
          p_fecha: string
          p_grupo?: string
          p_honorario_id?: string
          p_nombre_externo?: string
          p_observaciones?: string
          p_tipo_actividad: string
        }
        Returns: string
      }
      cerrar_vehiculo_carga: { Args: { _carga_id: string }; Returns: undefined }
      check_admin_or_coach_email: { Args: { _email: string }; Returns: boolean }
      check_programa_enrollment: {
        Args: { _alumno_id: string; _plan_id: string }
        Returns: Json
      }
      check_student_portal_request: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      claim_broadcast_recipient: {
        Args: { p_broadcast: string; p_email: string }
        Returns: boolean
      }
      claim_broadcast_send: {
        Args: {
          p_actor: string
          p_audience: string
          p_guard: string
          p_payload: string
        }
        Returns: string
      }
      claim_facturacion_auto: {
        Args: { p_limit?: number }
        Returns: {
          alumno_id: string | null
          auto_estado: string
          auto_intentos: number
          auto_lock_at: string | null
          auto_motivo: string | null
          auto_proximo_intento_at: string | null
          auto_reevaluar_at: string | null
          auto_ultimo_error: string | null
          auto_ultimo_intento_at: string | null
          circuito: string
          cliente_cuit: string | null
          cliente_nombre: string | null
          concepto: string
          created_at: string
          cuenta_mp_id: string | null
          emisor_id: string | null
          emisor_origen: string | null
          emisor_override_at: string | null
          emisor_override_id: string | null
          emisor_override_motivo: string | null
          emisor_override_por: string | null
          emisor_resuelto_id: string | null
          estado: string
          excluida_facturacion: boolean
          exclusion_at: string | null
          exclusion_por: string | null
          factura_id: string | null
          fecha_comprobante: string | null
          id: string
          ingreso: string
          metodo_pago: string | null
          moneda: string
          monto: number
          motivo_arrastre: string | null
          notas: string | null
          origen_registro: string | null
          pagado_at: string
          pago_id: string
          periodo_operativo: string
          periodo_pago: string
          referencia_id: string
          referencia_tipo: string
          reinclusion_at: string | null
          reinclusion_por: string | null
          segmento: string | null
          servicio_desde: string | null
          servicio_hasta: string | null
          source: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "facturacion_cola"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_reservation_transfer: {
        Args: { p_new_reservation_id: string }
        Returns: string
      }
      claim_reservation_transfer_explicit: {
        Args: { p_new_reservation_id: string; p_transfer_id: string }
        Returns: Json
      }
      clasificar_documento_fiscal: {
        Args: { p_doc: string; p_tipo_documento?: string }
        Returns: Json
      }
      classify_package_change: {
        Args: {
          p_package_nuevo_id: string
          p_reservation_id: string
          p_room_impact: Json
        }
        Returns: string
      }
      close_delivery_cash: {
        Args: { p_list_id: string; p_notas?: string }
        Returns: undefined
      }
      close_vehiculo_chequeo: {
        Args: { _chequeo_id: string; _notas?: string }
        Returns: Json
      }
      close_vehiculo_chequeo_observacional: {
        Args: { _chequeo_id: string; _notas?: string }
        Returns: Json
      }
      completar_seleccion_reingreso: {
        Args: {
          p_id: string
          p_mp_payment_id?: string
          p_suscripcion_id?: string
        }
        Returns: boolean
      }
      complete_reservation_transfer: {
        Args: { p_transfer_id: string }
        Returns: Json
      }
      condone_installment: {
        Args: { p_amount: number; p_installment_id: string; p_reason: string }
        Returns: undefined
      }
      confirm_alumno_email_link: {
        Args: { p_token: string }
        Returns: {
          email_principal: string
          email_vinculado: string
          mensaje: string
          nombre_completo: string
          ok: boolean
        }[]
      }
      confirm_baja_alumno: {
        Args: {
          p_email_notificar?: boolean
          p_notas?: string
          p_solicitud_id: string
        }
        Returns: {
          alumno_id: string
          mp_preapproval_ids: string[]
        }[]
      }
      confirm_cancelled_store_order_return: {
        Args: { _order_id: string }
        Returns: Json
      }
      confirm_event_rsvp_lunch: {
        Args: {
          p_adults: number
          p_children_4_9: number
          p_token: string
          p_under_4: number
        }
        Returns: undefined
      }
      confirm_event_rsvp_lunch_named: {
        Args: { p_guests: Json; p_token: string }
        Returns: undefined
      }
      confirm_mp_preapproval_mapping: {
        Args: {
          _alumno_id?: string
          _estado?: string
          _notas?: string
          _plan_id?: string
          _preapproval_id: string
        }
        Returns: Json
      }
      confirm_reservation: { Args: { _reservation_id: string }; Returns: Json }
      confirm_waitlist_request: {
        Args: {
          p_new_room_capacidad: number
          p_new_room_genero: string
          p_new_room_nombre: string
          p_new_room_tipo: string
          p_nota_admin: string
          p_request_id: string
          p_room_id: string
        }
        Returns: Json
      }
      confirmar_clase_grupal: {
        Args: {
          p_agenda_id: string
          p_fecha: string
          p_foto_url?: string
          p_notas?: string
        }
        Returns: string
      }
      confirmar_entrega_reemplazo: {
        Args: { p_cambio_id: string; p_canal?: string; p_nota?: string }
        Returns: Json
      }
      confirmar_pago_mensualidad_manual: {
        Args: { p_pagado_at: string; p_suscripcion_id: string }
        Returns: Json
      }
      consume_survey_token: { Args: { _token: string }; Returns: boolean }
      consumir_clase_bono: {
        Args: {
          p_coach_id?: string
          p_fecha?: string
          p_notas?: string
          p_suscripcion_id: string
        }
        Returns: string
      }
      count_admin_novedades: { Args: Record<PropertyKey, never>; Returns: Json }
      count_new_turnera_reservations: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      count_new_waitlist_entries: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      count_pending_waitlist_requests: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      crear_pedido_tienda_alumno: {
        Args: {
          p_alumno_id: string
          p_cantidad: number
          p_customer_email?: string
          p_customer_name?: string
          p_metodo?: string
          p_product_id: string
          p_variante?: Json
        }
        Returns: {
          campaign_id: string
          order_id: string
          order_number: number
          total: number
          unit_price: number
        }[]
      }
      crear_prenda_prueba: {
        Args: {
          p_alumno_id?: string
          p_comentario?: string
          p_idempotency_key?: string
          p_metodo?: Database["public"]["Enums"]["cambio_metodo"]
          p_order_id?: string
          p_producto_id: string
          p_variante?: Json
        }
        Returns: string
      }
      crear_suscripcion_para_imputar: {
        Args: {
          _alumno_id: string
          _fecha_inicio: string
          _plan_id: string
          _precio?: number
        }
        Returns: string
      }
      create_gasto_from_mp: {
        Args: {
          p_descripcion: string
          p_fecha: string
          p_moneda: string
          p_monto: number
          p_mp_payment_id: string
          p_mp_status: string
          p_proveedor: string
        }
        Returns: string
      }
      create_or_resume_public_rsvp: {
        Args: {
          p_event_id: string
          p_first_name: string
          p_last_name: string
          p_whatsapp: string
        }
        Returns: string
      }
      create_supplier_order_from_sales: {
        Args: {
          p_fecha_estimada_entrega: string
          p_groups: Json
          p_moneda: string
          p_notas: string
          p_proveedor_email: string
          p_proveedor_nombre: string
          p_supplier_id: string
        }
        Returns: {
          numero: string
          order_id: string
        }[]
      }
      create_turnera_reservation: {
        Args: {
          p_acepto_politica: boolean
          p_alumno_id?: string
          p_apellido: string
          p_celular: string
          p_coach_id: string
          p_documento: string
          p_email: string
          p_fecha: string
          p_fecha_nacimiento: string
          p_form_responses?: Json
          p_hora_fin: string
          p_hora_inicio: string
          p_nombre: string
          p_nota: string
          p_origen_link: string
          p_reservation_id: string
          p_sede_id: string
          p_servicio_id: string
        }
        Returns: string
      }
      crosssell_book: {
        Args: {
          p_companion_name?: string
          p_event_id: string
          p_metodo_pago?: string
          p_package_id: string
          p_room_choice?: string
          p_terms_version: string
          p_token: string
        }
        Returns: Json
      }
      cuenta_publica_consume_credit: {
        Args: { p_fuente_id: string; p_fuente_tabla: string; p_token: string }
        Returns: Json
      }
      current_alumno_id: { Args: Record<PropertyKey, never>; Returns: string }
      dar_baja_directa: {
        Args: {
          p_alumno_id: string
          p_comentario?: string
          p_email_notificar?: boolean
          p_motivo: string
          p_motivo_otro_detalle?: string
          p_notas?: string
        }
        Returns: {
          alumno_id: string
          mp_preapproval_ids: string[]
          solicitud_id: string
        }[]
      }
      dar_de_baja_programa: {
        Args: {
          _motivo: string
          _suscripcion_id: string
          _tratamiento_pago?: string
        }
        Returns: Json
      }
      define_reservation_transfer_payment_agreement: {
        Args: {
          p_admin_contacted?: boolean
          p_amount_to_reybaud: number
          p_direct_payment_amount: number
          p_notes?: string
          p_payment_mode: string
          p_reybaud_refund_amount: number
          p_transfer_id: string
        }
        Returns: Json
      }
      delete_gasto_deuda_mov: { Args: { p_id: string }; Returns: undefined }
      delete_gasto_pago: { Args: { p_pago_id: string }; Returns: undefined }
      delete_liquidacion_mensual: {
        Args: { p_liquidacion_id: string }
        Returns: undefined
      }
      delivery_add_payment_by_token: {
        Args: {
          p_cargado_por_nombre?: string
          p_cliente_nombre: string
          p_comprobante_path?: string
          p_forma_pago: string
          p_moneda: string
          p_monto: number
          p_notas?: string
          p_token: string
        }
        Returns: string
      }
      delivery_get_by_token: { Args: { _token: string }; Returns: Json }
      delivery_list_accepts_uploads: {
        Args: { _list_id: string }
        Returns: boolean
      }
      delivery_list_summary_row: {
        Args: { p_list_id: string }
        Returns: {
          caja_estado: string
          cobros_sin_validar: number
          costo_desde_items: boolean
          costo_total_mercaderia: number
          costo_total_nativo: number
          esperado_cobrar: number
          esperado_cobrar_nativo: number
          items_entregados: number
          items_pendientes: number
          items_total: number
          list_id: string
          margen_bruto: number
          moneda_items: string
          otras_salidas: number
          pagado_a_proveedor: number
          saldo_a_proveedor: number
          salidas_totales: number
          tc_usd: number
          titulo: string
          total_cobrado: number
          total_cobrado_validado: number
          total_pendiente: number
        }[]
      }
      delivery_payment_cc_equivalence: {
        Args: {
          p_moneda: string
          p_monto: number
          p_ob_monedas: string[]
          p_ob_total: number
          p_pg_monedas: string[]
          p_pg_total: number
          p_tc_usd: number
        }
        Returns: Json
      }
      delivery_toggle_item_by_token: {
        Args: { _item_id: string; _preparado: boolean; _token: string }
        Returns: boolean
      }
      deposito_confirmar_devolucion: {
        Args: {
          p_cambio_id: string
          p_confirmacion_fisica: boolean
          p_metodo: Database["public"]["Enums"]["cambio_metodo"]
          p_motivo_discrepancia?: string
          p_producto_id: string
          p_variante: Json
        }
        Returns: Json
      }
      deposito_definir_reemplazo: {
        Args: {
          p_cambio_id: string
          p_marcar_listo: boolean
          p_metodo: Database["public"]["Enums"]["cambio_metodo"]
          p_producto_id: string
          p_variante: Json
        }
        Returns: undefined
      }
      deposito_preparar_reemplazo: {
        Args: {
          p_cambio_id: string
          p_metodo: Database["public"]["Enums"]["cambio_metodo"]
          p_producto_id: string
          p_variante: Json
        }
        Returns: Json
      }
      deposito_pruebas_activas_nombres: {
        Args: Record<PropertyKey, never>
        Returns: {
          apellido: string
          nombre: string
          prueba_id: string
        }[]
      }
      deposito_recibir_cambio: {
        Args: {
          p_cambio_id: string
          p_entregar_reemplazo: boolean
          p_metodo: Database["public"]["Enums"]["cambio_metodo"]
          p_qr_devuelto_pid: string
          p_qr_devuelto_variante: Json
          p_qr_recibido_pid: string
          p_qr_recibido_variante: Json
        }
        Returns: undefined
      }
      deposito_recibir_devolucion: {
        Args: {
          p_cambio_id: string
          p_metodo: Database["public"]["Enums"]["cambio_metodo"]
          p_producto_id: string
          p_variante: Json
        }
        Returns: Json
      }
      deposito_registrar_cambio_presencial: {
        Args: {
          p_alumno_id: string
          p_comentario: string
          p_entregar_reemplazo: boolean
          p_metodo: Database["public"]["Enums"]["cambio_metodo"]
          p_motivo: Database["public"]["Enums"]["cambio_motivo"]
          p_order_id: string
          p_qr_devuelto_pid: string
          p_qr_devuelto_variante: Json
          p_qr_recibido_pid: string
          p_qr_recibido_variante: Json
        }
        Returns: string
      }
      desvincular_gasto_devolucion: {
        Args: { p_gasto_id: string }
        Returns: boolean
      }
      direct_confirmed_for_replacement: {
        Args: { p_reservation_id: string }
        Returns: number
      }
      eliminar_gasto_categoria: {
        Args: { _categoria_id: string }
        Returns: string
      }
      evaluate_room_impact: {
        Args: {
          p_package_nuevo_id: string
          p_reservation_id: string
          p_roommate_propuesto_id?: string
        }
        Returns: Json
      }
      event_booking_opening_status: {
        Args: { p_event_id: string }
        Returns: Json
      }
      event_booking_request_options: {
        Args: { p_event_id: string }
        Returns: Json
      }
      event_kit_staff_key: { Args: { p_name: string }; Returns: string }
      event_terms_snapshot: { Args: { p_event_id: string }; Returns: Json }
      expire_descuentos_alumno: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      expire_overdue_pausas: {
        Args: Record<PropertyKey, never>
        Returns: {
          alumno_email: string
          alumno_id: string
          alumno_nombre: string
          fecha_fin: string
          suscripcion_id: string
        }[]
      }
      expire_stale_subscriptions_for_alumno: {
        Args: { p_alumno_id: string; p_plan_id?: string }
        Returns: number
      }
      finalizar_bajas_programadas: { Args: { p_hoy?: string }; Returns: number }
      finalizar_control_camioneta_total: {
        Args: { p_chequeo_ids: string[] }
        Returns: Json
      }
      finalize_stock_count:
        | {
            Args: {
              p_count_id: string
              p_observaciones?: string
              p_reporte?: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_count_id: string
              p_observaciones?: string
              p_reporte?: string
              p_zero_uncounted?: boolean
            }
            Returns: Json
          }
      finalize_supplier_order_entry: {
        Args: { _order_id: string }
        Returns: Json
      }
      find_alumno_for_turnera: {
        Args: { p_documento: string; p_email: string }
        Returns: {
          alumno_id: string
          apellido_inicial: string
          celular: string
          documento: string
          email: string
          fecha_nacimiento: string
          nombre: string
        }[]
      }
      finish_facturacion_auto: {
        Args: {
          p_cola_id: string
          p_error?: string
          p_factura_id?: string
          p_resultado: string
          p_retryable?: boolean
        }
        Returns: string
      }
      fiscal_cuit_valido: { Args: { p_doc: string }; Returns: boolean }
      fiscal_doc_digits: { Args: { p_doc: string }; Returns: string }
      fn_imputar_credito_a_suscripcion: {
        Args: { _ajuste_id: string; _suscripcion_id: string }
        Returns: undefined
      }
      fn_mp_pago_ya_registrado: {
        Args: { _alumno_id: string; _mp_payment_id: string }
        Returns: boolean
      }
      generate_gastos_ejecuciones_month: {
        Args: { p_mes: string }
        Returns: number
      }
      generate_tareas_automaticas: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      generate_tareas_gastos_pendientes: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_active_price_stage: {
        Args: { _at?: string; _package_id: string }
        Returns: {
          activo: boolean
          created_at: string
          currency: string
          id: string
          incremento_pct: number | null
          nombre: string
          package_id: string
          precio: number
          sort_order: number
          updated_at: string
          vigente_desde: string
          vigente_hasta: string | null
        }
        SetofOptions: {
          from: "*"
          to: "event_package_price_stages"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      get_admin_notification_emails_masked: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_all_gastos_saldo_deuda: {
        Args: Record<PropertyKey, never>
        Returns: {
          moneda: string
          recurrente_id: string
          saldo_total: number
        }[]
      }
      get_alumno_payment_targets: {
        Args: { _alumno_id: string }
        Returns: Json
      }
      get_alumno_store_order_targets: {
        Args: { _alumno_id: string }
        Returns: Json
      }
      get_alumno_turnera_debts: {
        Args: { _alumno_id: string }
        Returns: {
          amount: number
          currency: string
          fecha: string
          hora_inicio: string
          id: string
          label: string
          pago_estado: string
        }[]
      }
      get_billing_dashboard: { Args: Record<PropertyKey, never>; Returns: Json }
      get_cash_box_balance: {
        Args: { p_hasta?: string }
        Returns: {
          baseline_amount: number
          baseline_date: string
          egresos: number
          expected_amount: number
          ingresos: number
          movements_count: number
          other_currencies: Json
          review_amount: number
          review_count: number
        }[]
      }
      get_cash_box_movements: {
        Args: { p_hasta?: string }
        Returns: {
          amount: number
          currency: string
          description: string
          direction: string
          movement_date: string
          needs_review: boolean
          note: string
          occurred_at: string
          origin: string
          person: string
          ref_id: string
          unit: string
        }[]
      }
      get_coaches_public: {
        Args: Record<PropertyKey, never>
        Returns: {
          estado: string
          grupos: string[]
          id: string
          nombre: string
          sede_id: string
        }[]
      }
      get_combo_available_stock: {
        Args: { p_combo_id: string; p_selection?: Json }
        Returns: number
      }
      get_conciliacion_del_dia: {
        Args: { p_fecha: string }
        Returns: {
          egresos_app_count: number
          egresos_app_total: number
          egresos_banco_count: number
          egresos_banco_total: number
          huerfanos_count: number
          huerfanos_total: number
          mp_app_count: number
          mp_app_total: number
          mp_banco_count: number
          mp_banco_total: number
          transfer_app_count: number
          transfer_app_total: number
        }[]
      }
      get_conciliacion_por_cuenta_del_dia: {
        Args: { p_fecha: string }
        Returns: {
          cuenta_id: string
          cuenta_nombre: string
          diferencia: number
          egresos_app_count: number
          egresos_app_total: number
          egresos_banco_count: number
          egresos_banco_total: number
          mp_app_count: number
          mp_app_total: number
          mp_banco_count: number
          mp_banco_total: number
        }[]
      }
      get_contact_event_offer: { Args: { p_event_id: string }; Returns: Json }
      get_crosssell_context: {
        Args: { p_event_id: string; p_token?: string }
        Returns: Json
      }
      get_cuenta_publica: {
        Args: { p_ip?: string; p_token: string; p_user_agent?: string }
        Returns: Json
      }
      get_cuenta_publica_deudas_raw: {
        Args: { p_alumno_id: string }
        Returns: {
          moneda: string
          por_pagar: number
        }[]
      }
      get_cuenta_publica_legacy: {
        Args: { p_ip?: string; p_token: string; p_user_agent?: string }
        Returns: Json
      }
      get_date_poll_by_token: { Args: { p_token: string }; Returns: Json }
      get_deudores_cobranzas: {
        Args: Record<PropertyKey, never>
        Returns: {
          alumno_id: string
          apellido: string
          concepto: string
          credito_disponible: number
          dias_mora: number
          email: string
          estado_alumno: string
          fecha: string
          fuente_id: string
          fuente_tabla: string
          grupo: string
          moneda: string
          nombre: string
          saldo_item: number
          sede_id: string
          telefono: string
        }[]
      }
      get_disponibilidad_ajustada_publica: {
        Args: { p_desde: string; p_hasta: string }
        Returns: {
          coach_id: string
          fecha: string
          hora_fin: string
          hora_inicio: string
          id: string
          tipo: string
        }[]
      }
      get_efectivo_del_dia: {
        Args: { p_fecha: string }
        Returns: {
          escuela: number
          escuela_count: number
          tienda: number
          tienda_count: number
          viajes: number
          viajes_count: number
        }[]
      }
      get_efectivo_detalle_del_dia: {
        Args: { p_fecha: string; p_unidad: string }
        Returns: {
          alumno_nombre: string
          descripcion: string
          hora: string
          moneda: string
          monto: number
          ref_id: string
        }[]
      }
      get_entrenamientos_semana_alumno: {
        Args: { _alumno_id: string; _desde: string; _hasta: string }
        Returns: {
          descripcion: string
          fecha: string
          grupo: Database["public"]["Enums"]["grupo_ciclismo"]
          id: string
          intensidad: string
          link_archivo: string
          resistencia: string
          tecnica: string
          tipo: Database["public"]["Enums"]["tipo_entrenamiento"]
          titulo: string
        }[]
      }
      get_event_consumer_receipt: {
        Args: { p_receipt_code: string; p_receipt_secret: string }
        Returns: Json
      }
      get_event_mp_viajes_outflows: {
        Args: { p_event_id: string }
        Returns: {
          amount: number
          cuenta_mp_id: string
          cuenta_nombre: string
          currency: string
          description: string
          estado_asociacion: string
          external_reference: string
          fecha_movimiento: string
          gasto_event_id: string
          gasto_id: string
          movement_id: string
          mp_payment_id: string
        }[]
      }
      get_event_pnl: {
        Args: { p_event_id: string }
        Returns: {
          comision_mp_total: number
          gastos_directos: number
          honorarios_coaches: number
          ingresos_brutos: number
          ingresos_netos: number
          moneda: string
          pagos_count: number
          pagos_sin_fees: number
          resultado: number
        }[]
      }
      get_event_rsvp_by_token: { Args: { p_token: string }; Returns: Json }
      get_event_rsvp_guest_names_admin: {
        Args: { p_event_id: string }
        Returns: Json
      }
      get_event_rsvp_guest_types_admin: {
        Args: { p_event_id: string }
        Returns: Json
      }
      get_event_rsvp_lunch_payments_admin: {
        Args: { p_event_id: string }
        Returns: Json
      }
      get_event_rsvp_test_rows_admin: {
        Args: { p_event_id: string }
        Returns: Json
      }
      get_event_waitlist_meta: { Args: { p_event_id: string }; Returns: Json }
      get_extra_meal_survey: {
        Args: { p_reservation_id: string; p_token?: string }
        Returns: Json
      }
      get_facturacion_metrics: {
        Args: { _desde?: string }
        Returns: {
          antiguedad_mas_viejo_horas: number
          errores: number
          facturados: number
          monto_pendiente: number
          pendientes: number
          tasa_exito: number
        }[]
      }
      get_gasto_recurrente_saldo_deuda: {
        Args: { p_rec_id: string }
        Returns: {
          ajustes: number
          cargos_manuales: number
          deuda_automatica: number
          moneda: string
          pagos_deuda: number
          recurrente_id: string
          saldo_total: number
        }[]
      }
      get_guest_reservation_by_token: {
        Args: { _token: string }
        Returns: Json
      }
      get_liquidacion_by_token: { Args: { p_token: string }; Returns: Json }
      get_liquidaciones_alertas: {
        Args: Record<PropertyKey, never>
        Returns: {
          pendientes_carga_coach: number
          pendientes_count: number
          pendientes_monto: number
          pendientes_sin_honorario: number
          turnera_sin_movimiento: number
        }[]
      }
      get_my_event_benefits: { Args: { p_event_id?: string }; Returns: Json }
      get_my_pausa_alternativa_baja: {
        Args: { p_alumno_id: string }
        Returns: Json
      }
      get_my_pausa_oferta: { Args: { p_token: string }; Returns: Json }
      get_my_reservation: {
        Args: { _external_token?: string; _reservation_id: string }
        Returns: Json
      }
      get_my_reservation_lodging: {
        Args: { _reservation_id: string }
        Returns: {
          package_nombre: string
          room_capacidad: number
          room_genero: string
          room_id: string
          room_nombre: string
          room_tipo: string
          roommates: string[]
        }[]
      }
      get_my_trip_assisted_reservation: {
        Args: { p_reservation_id: string }
        Returns: Json
      }
      get_my_trip_camp_prep: {
        Args: { p_reservation_id: string }
        Returns: Json
      }
      get_my_trip_food_survey: { Args: { p_event: string }; Returns: Json }
      get_package_active_price: {
        Args: { p_now?: string; p_package_id: string }
        Returns: {
          currency: string
          precio: number
          stage_id: string
          stage_nombre: string
        }[]
      }
      get_package_availability_breakdown: {
        Args: { p_package_id: string }
        Returns: {
          available: number
          capacity: number
          genero: string
          taken: number
          tipo: string
        }[]
      }
      get_package_available_spots: {
        Args: { p_package_id: string }
        Returns: number
      }
      get_pagos_inconsistencias: {
        Args: Record<PropertyKey, never>
        Returns: {
          alumno_id: string | null
          alumno_nombre: string | null
          descripcion: string | null
          diferencia: number | null
          fecha: string | null
          metadata: Json | null
          moneda: string | null
          monto_obligacion: number | null
          monto_pago: number | null
          mp_payment_id: string | null
          obligacion_id: string | null
          obligacion_tipo: string | null
          pagado: number | null
          pago_id: string | null
          pago_origen: string | null
          saldo: number | null
          severidad: string | null
          tipo: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "vw_pagos_inconsistencias"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_pending_event_promo: {
        Args: { _alumno_id: string; _evento_id: string }
        Returns: Json
      }
      get_pending_subscription_checkout: {
        Args: {
          p_alumno_id: string
          p_fecha_inicio?: string
          p_plan_id: string
          p_sub_id?: string
        }
        Returns: Json
      }
      get_plan_current_price: {
        Args: { _plan_id: string }
        Returns: {
          cuotas_cantidad: number
          fecha_desde: string
          fecha_hasta: string
          precio: number
          precio_cuota: number
          stage_id: string
          stage_nombre: string
        }[]
      }
      get_preorder_reserved_units: {
        Args: { p_product_id: string }
        Returns: number
      }
      get_program_benefit: { Args: { _token: string }; Returns: Json }
      get_program_inscriptions_count: {
        Args: { p_plan_ids: string[] }
        Returns: {
          count: number
          plan_id: string
        }[]
      }
      get_program_preinscriptos: {
        Args: { p_plan_id: string }
        Returns: {
          alumno_ids: string[]
          benefit_cuotas: number
          benefit_email_sent_at: string
          benefit_email_status: string
          benefit_id: string
          benefit_precio_cuota: number
          benefit_precio_total: number
          benefit_suscripcion_id: string
          benefit_valid_until: string
          created_at: string
          email: string
          entry_estado: string
          entry_id: string
          nombre: string
          preguntas: Json
          respuestas: Json
          suscripciones: Json
          telefono: string
        }[]
      }
      get_promo_code: {
        Args: { _codigo: string; _evento_id: string }
        Returns: Json
      }
      get_promos_tienda_vigentes: {
        Args: Record<PropertyKey, never>
        Returns: {
          badge_texto: string
          campaign_id: string
          campaign_nombre: string
          descuento_pct: number
          fecha_fin: string
          mostrar_urgencia: boolean
          precio_efectivo: number
          precio_lista: number
          product_id: string
          solo_variantes: boolean
        }[]
      }
      get_promos_tienda_vigentes_por_pago: {
        Args: { p_metodo_pago?: string }
        Returns: {
          badge_texto: string
          campaign_id: string
          campaign_nombre: string
          descuento_pct: number
          fecha_fin: string
          medios_pago: string[]
          mostrar_urgencia: boolean
          precio_efectivo: number
          precio_lista: number
          product_id: string
          solo_variantes: boolean
        }[]
      }
      get_prospect_roadbook: { Args: { _token: string }; Returns: Json }
      get_public_class_schedule: {
        Args: Record<PropertyKey, never>
        Returns: {
          dia_semana: number
          grupos: string[]
          hora_fin: string
          hora_inicio: string
          sede: string
        }[]
      }
      get_public_jornada: {
        Args: { p_slug: string; p_token?: string }
        Returns: Json
      }
      get_public_program: { Args: { _cohort_slug: string }; Returns: Json }
      get_reingreso_checkout_context: {
        Args: { p_alumno_id: string }
        Returns: Json
      }
      get_reingreso_status: { Args: { p_alumno_id: string }; Returns: Json }
      get_rescheduling_context: {
        Args: {
          p_event_id: string
          p_reservation_id?: string
          p_token?: string
        }
        Returns: Json
      }
      get_reserva_turnera_by_token: {
        Args: { _id: string; _token: string }
        Returns: {
          apellido: string
          comprobante_url: string
          email: string
          fecha: string
          hold_expira_at: string
          hora_fin: string
          hora_inicio: string
          id: string
          metodo_pago: string
          moneda_snapshot: string
          motivo_rechazo: string
          nombre: string
          pago_estado: string
          pago_monto: number
          servicio_id: string
          servicio_nombre: string
          upload_token: string
        }[]
      }
      get_reservas_turnera_ocupadas: {
        Args: { p_desde: string; p_hasta: string; p_servicio_id: string }
        Returns: {
          coach_id: string
          fecha: string
          hora_fin: string
          hora_inicio: string
        }[]
      }
      get_reservation_participant_by_token: {
        Args: { p_token: string }
        Returns: {
          apellido: string
          email: string
          id: string
          nombre: string
        }[]
      }
      get_reservation_terms_by_token: {
        Args: { p_token: string }
        Returns: Json
      }
      get_resumen_financiero_mes: {
        Args: { _mes: string; _moneda?: string }
        Returns: Json
      }
      get_saldo_alumno: {
        Args: { p_alumno_id: string }
        Returns: {
          moneda: string
          saldo: number
          total_cargos: number
          total_pagos: number
        }[]
      }
      get_saldos_todos_alumnos: {
        Args: Record<PropertyKey, never>
        Returns: {
          alumno_id: string
          apellido: string
          cantidad_movimientos: number
          email: string
          estado: string
          grupo: string
          moneda: string
          nombre: string
          saldo: number
          sede_id: string
          telefono: string
          total_cargos: number
          total_pagos: number
          ultimo_movimiento: string
        }[]
      }
      get_staff_program_students: {
        Args: { _plan_id: string }
        Returns: {
          apellido: string
          es_staff: boolean
          fecha_nacimiento: string
          grupo: string
          id: string
          nombre: string
        }[]
      }
      get_staff_programs: {
        Args: Record<PropertyKey, never>
        Returns: {
          alumnos_activos: number
          nombre: string
          plan_id: string
        }[]
      }
      get_store_orders_saldo: {
        Args: { _ids: string[] }
        Returns: {
          currency: string
          order_id: string
          pagado: number
          saldo: number
          total: number
        }[]
      }
      get_survey_by_token: {
        Args: { _token: string }
        Returns: {
          activa: boolean
          anonima: boolean
          descripcion: string
          event_id: string
          event_title: string
          id: string
          preguntas: Json
          titulo: string
        }[]
      }
      get_trip_ad_purchases: {
        Args: { p_booking_id: string; p_secret: string }
        Returns: Json
      }
      get_trip_additional_day: {
        Args: { p_reservation_id: string; p_token?: string }
        Returns: Json
      }
      get_trip_assisted_booking: {
        Args: { p_booking_id: string; p_secret: string }
        Returns: Json
      }
      get_trip_assisted_offer: {
        Args: { p_event_id: string; p_package_id: string }
        Returns: Json
      }
      get_trip_food_stay: {
        Args: { p_reservation_id: string; p_token?: string }
        Returns: Json
      }
      get_trip_native_checkout_by_terms_token: {
        Args: { p_token: string }
        Returns: Json
      }
      get_trip_native_payment_context: {
        Args: { p_access_token?: string; p_reservation_id: string }
        Returns: Json
      }
      get_trip_participant_receipt: {
        Args: { p_reservation_id: string; p_secret: string }
        Returns: Json
      }
      get_trip_request_capacity: {
        Args: { p_event_id: string; p_package_id: string }
        Returns: Json
      }
      get_turnera_bank_config: {
        Args: Record<PropertyKey, never>
        Returns: {
          alias: string
          cbu: string
          cuit: string
          titular: string
        }[]
      }
      get_vehiculo_chequeo_diff: {
        Args: { _chequeo_id: string }
        Returns: {
          cantidad: number
          cliente_nombre: string
          en_base: boolean
          escaneado: boolean
          informado_entregado: boolean
          item_id: string
          producto: string
          resultado: string
          source_table: string
          variante: string
        }[]
      }
      get_vehiculo_chequeo_lineas: {
        Args: { _chequeo_id: string }
        Returns: {
          cliente_nombre: string
          esperado: number
          item_id: string
          producto: string
          registrado: boolean
          registrado_at: string
          registrado_por: string
          variante: string
          visto: number
        }[]
      }
      get_viajes_mp_account_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_waitlist_entries_for_template: {
        Args: { p_template_id: string }
        Returns: {
          created_at: string
          dni: string
          email: string
          entry_id: string
          estado: string
          event_id: string
          event_title: string
          nombre: string
          respuestas: Json
          telefono: string
        }[]
      }
      get_waitlist_template_direct_entries: {
        Args: { p_template_id: string }
        Returns: {
          created_at: string
          email: string
          entry_id: string
          estado: string
          nombre: string
          respuestas: Json
          telefono: string
          updated_at: string
        }[]
      }
      get_waitlist_template_public: { Args: { p_slug: string }; Returns: Json }
      grupo_rank: { Args: { p_grupo: string }; Returns: number }
      guest_get_trip_camp_prep: {
        Args: { p_reservation_id: string; p_token: string }
        Returns: Json
      }
      guest_request_trip_camp_extra: {
        Args: {
          p_addon_id: string
          p_cantidad: number
          p_expected_price: number
          p_reservation_id: string
          p_service_date?: string
          p_token: string
        }
        Returns: Json
      }
      guest_save_trip_camp_prep: {
        Args: { p_data: Json; p_reservation_id: string; p_token: string }
        Returns: Json
      }
      guest_withdraw_trip_camp_extra: {
        Args: {
          p_request_id: string
          p_reservation_id: string
          p_token: string
        }
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_fiscal_history: {
        Args: {
          p_documents: Json
          p_emisor_id: string
          p_source_cuit: string
          p_source_filename: string
        }
        Returns: Json
      }
      importe_a_pagar_ahora: {
        Args: { _reservation_id: string }
        Returns: Json
      }
      imputar_pago: {
        Args: {
          _alumno_id: string
          _metadata?: Json
          _moneda?: string
          _monto: number
          _obligacion_id: string
          _obligacion_tipo: string
          _pago_origen_id: string
          _pago_origen_tipo: string
        }
        Returns: string
      }
      imputar_pago_en_deudas: {
        Args: {
          _deudas: Json
          _lote_id?: string
          _pago_origen_id: string
          _pago_origen_tipo: string
        }
        Returns: Json
      }
      impute_validated_payments_to_installments: {
        Args: { p_reservation_id: string }
        Returns: Json
      }
      is_camp_credit_payment: {
        Args: { p_payment_id: string }
        Returns: boolean
      }
      is_metodo_auto_conciliado: {
        Args: { _metodo: string; _mp_payment_id: string }
        Returns: boolean
      }
      is_subscription_paid:
        | { Args: { _sub_id: string }; Returns: boolean }
        | {
            Args: {
              _chequeado_admin: boolean
              _metodo_pago: string
              _mp_payment_id: string
              _mp_status: string
              _origen_registro: string
              _sub_id: string
            }
            Returns: boolean
          }
      is_super_admin: { Args: { _user_id: string }; Returns: boolean }
      issue_broadcast_unsubscribe: {
        Args: { p_email: string }
        Returns: string
      }
      issue_student_benefit_token: {
        Args: { p_benefit_id: string }
        Returns: Json
      }
      join_program_waitlist: {
        Args: {
          _cohort_slug: string
          _email: string
          _nombre: string
          _sede_id: string
          _telefono: string
        }
        Returns: Json
      }
      jornada_normalize_phone: { Args: { p_phone: string }; Returns: string }
      link_mp_viajes_outflow_to_event: {
        Args: {
          p_categoria?: string
          p_descripcion?: string
          p_event_id: string
          p_movement_id: string
          p_notas?: string
          p_proveedor?: string
        }
        Returns: string
      }
      list_event_participants_for_roommate: {
        Args: { _event_id: string }
        Returns: {
          alumno_id: string
          email: string
          nombre: string
          reservation_id: string
        }[]
      }
      lookup_alumno_by_email: {
        Args: { p_email: string }
        Returns: {
          estado: string
          grupo: string
          id: string
          nombre: string
        }[]
      }
      lookup_alumno_duplicate: {
        Args: { p_documento?: string; p_email?: string; p_telefono?: string }
        Returns: {
          email_enmascarado: string
          estado: string
          motivo: string
          nombre_parcial: string
        }[]
      }
      manage_extra_night_by_token: {
        Args: {
          p_accept?: boolean
          p_action: string
          p_addon_id?: string
          p_pairing_id?: string
          p_partner_reservation_id?: string
          p_timing?: string
          p_token: string
        }
        Returns: Json
      }
      manage_trip_extras_by_token: {
        Args: { p_action?: string; p_selections?: Json; p_token: string }
        Returns: Json
      }
      marcar_baja_evitada: {
        Args: { p_motivo: string; p_solicitud_id: string }
        Returns: undefined
      }
      marcar_pago_verificado: {
        Args: {
          _fuente: string
          _nota?: string
          _registro_id: string
          _verificado?: boolean
        }
        Returns: undefined
      }
      marcar_reserva_turnera_realizada: {
        Args: { p_reserva_id: string }
        Returns: undefined
      }
      mark_admin_section_seen: {
        Args: { p_section_key: string }
        Returns: undefined
      }
      mark_cash_collected: {
        Args: {
          _announcement_id: string
          _notes?: string
          _payment_date?: string
        }
        Returns: Json
      }
      mark_reservation_transfer_contacted: {
        Args: { p_transfer_id: string }
        Returns: undefined
      }
      mark_turnera_reservations_seen: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      mark_waitlist_entries_seen: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      mark_waitlist_entries_seen_for_template: {
        Args: { p_template_id: string }
        Returns: number
      }
      mark_waitlist_template_entries_seen: {
        Args: { p_template_id?: string }
        Returns: number
      }
      match_gasto_categoria: {
        Args: { _descripcion: string; _proveedor?: string }
        Returns: {
          categoria_id: string
          regla_id: string
        }[]
      }
      materialize_reservation_installments: {
        Args: { p_reservation_id: string }
        Returns: number
      }
      merge_alumnos: {
        Args: { _duplicado_id: string; _principal_id: string }
        Returns: Json
      }
      mp_egreso_to_ejecucion: {
        Args: {
          _ejecucion_id: string
          _es_excedente?: boolean
          _movement_id: string
          _notas?: string
        }
        Returns: string
      }
      mp_egreso_to_gasto: {
        Args: {
          _categoria: string
          _descripcion: string
          _movement_id: string
          _notas: string
          _proveedor: string
          _subcategoria: string
          _unidad_negocio: string
        }
        Returns: string
      }
      normalizar_nombre: { Args: { _t: string }; Returns: string }
      normalizar_telefono_ar: { Args: { _t: string }; Returns: string }
      obligacion_alumno: {
        Args: { _id: string; _tipo: string }
        Returns: string
      }
      obligacion_imputado: {
        Args: { _id: string; _tipo: string }
        Returns: number
      }
      obligacion_moneda: {
        Args: { _id: string; _tipo: string }
        Returns: string
      }
      obligacion_monto: {
        Args: { _id: string; _tipo: string }
        Returns: number
      }
      obligacion_saldo: {
        Args: { _id: string; _tipo: string }
        Returns: number
      }
      obligacion_saldo_pendiente: {
        Args: { _id: string; _tipo: string }
        Returns: number
      }
      obligacion_tipo_normalizado: { Args: { _tipo: string }; Returns: string }
      pago_consumido_legacy: {
        Args: { _id: string; _tipo: string }
        Returns: boolean
      }
      pago_credito_representado: { Args: { _id: string }; Returns: number }
      pago_monto_bruto: {
        Args: { _id: string; _tipo: string }
        Returns: number
      }
      pago_monto_imputado: {
        Args: { _id: string; _tipo: string }
        Returns: number
      }
      pago_monto_legacy: {
        Args: { _id: string; _tipo: string }
        Returns: number
      }
      pago_monto_reconocido_cc: {
        Args: { _id: string; _tipo: string }
        Returns: number
      }
      pago_saldo_disponible: {
        Args: { _id: string; _tipo: string }
        Returns: number
      }
      pay_gasto_ejecucion: {
        Args: {
          p_fecha: string
          p_forma_pago: string
          p_id: string
          p_monto: number
          p_notas?: string
        }
        Returns: string
      }
      pay_liquidacion_coach: {
        Args: {
          p_coach_id: string
          p_liquidacion_id: string
          p_mes: string
          p_moneda?: string
          p_monto: number
        }
        Returns: undefined
      }
      preflight_facturacion_cola: {
        Args: Record<PropertyKey, never>
        Returns: {
          alumno_id: string
          clase: string
          cliente_nombre: string
          cola_id: string
          concepto: string
          doc_nro: string
          doc_tipo: number
          documento_actual: string
          documento_cola: string
          inconsistente: boolean
          mensaje: string
          monto: number
          nombre_fiscal: string
          pagado_at: string
          segmento: string
          tipo_documento: string
        }[]
      }
      preparar_liquidacion_mensual: {
        Args: { p_coach_id: string; p_mes: string }
        Returns: string
      }
      prepare_broadcast_send: {
        Args: {
          p_actor: string
          p_audience: string
          p_campaign: Json
          p_guard: string
          p_payload: string
          p_recipients: Json
        }
        Returns: Json
      }
      preview_baja_programa: {
        Args: { _suscripcion_id: string }
        Returns: Json
      }
      preview_merge_alumnos: {
        Args: { _duplicado_id: string; _principal_id: string }
        Returns: Json
      }
      preview_package_change: {
        Args: {
          p_package_nuevo_id: string
          p_price_override?: number
          p_reservation_id: string
          p_roommate_propuesto_id?: string
        }
        Returns: Json
      }
      preview_supplier_shortage_vs_delivery: {
        Args: { _list_id: string; _order_id: string }
        Returns: {
          a_quitar: number
          en_lista: number
          faltante: number
          pedido: number
          producto: string
          recibido: number
          variante: string
        }[]
      }
      procesar_cambio_grupo_alumno: {
        Args: {
          p_actor_uid?: string
          p_alumno_id: string
          p_grupo_previo: string
          p_nuevo_grupo: string
        }
        Returns: Json
      }
      procesar_graduacion_alumno: {
        Args: {
          p_actor_uid?: string
          p_alumno_id: string
          p_grupo_previo: string
          p_nuevo_grupo: string
        }
        Returns: Json
      }
      program_commercial_phase: {
        Args: { _day?: string; _plan_id: string }
        Returns: string
      }
      programa_clase_confirmar_docente: {
        Args: {
          p_confirmacion: string
          p_docente_id: string
          p_motivo?: string
        }
        Returns: undefined
      }
      programa_clase_set_admin_estado: {
        Args: {
          p_clase_id: string
          p_estado: string
          p_excepcion_nota?: string
          p_nota?: string
        }
        Returns: undefined
      }
      programa_clase_vincular_agenda: {
        Args: {
          p_agenda_id: string
          p_clase_id: string
          p_fecha?: string
          p_nota?: string
        }
        Returns: undefined
      }
      programa_sync_clases_agenda: {
        Args: {
          p_fechas: string[]
          p_hora_fin: string
          p_hora_inicio: string
          p_nota?: string
          p_plan_id: string
          p_sede_id: string
        }
        Returns: Json
      }
      prueba_convertir_en_venta: {
        Args: { p_cambio_id: string; p_nota?: string; p_precio: number }
        Returns: string
      }
      prueba_devolver: {
        Args: { p_cambio_id: string; p_nota?: string }
        Returns: undefined
      }
      prueba_usar_como_cambio: {
        Args: { p_cambio_id: string; p_nota?: string; p_order_item_id: string }
        Returns: string
      }
      publish_month: { Args: { p_mes: string }; Returns: number }
      reactivar_alumno: { Args: { p_alumno_id: string }; Returns: undefined }
      reasignar_comprador_entrega: {
        Args: {
          _alumno_id?: string
          _cliente_nombre?: string
          _item_id: string
        }
        Returns: Json
      }
      reasignar_imputacion: {
        Args: {
          _id: string
          _motivo?: string
          _obligacion_id: string
          _obligacion_tipo: string
        }
        Returns: string
      }
      reassign_payment_to_installment: {
        Args: {
          p_admin_note?: string
          p_payment_id: string
          p_target_installment_id: string
        }
        Returns: Json
      }
      rebalance_reservation_installments: {
        Args: { p_reservation_id: string }
        Returns: number
      }
      rebuild_facturacion_cola: { Args: { p_since?: string }; Returns: Json }
      recalc_gasto_ejecucion: {
        Args: { p_ejec_id: string }
        Returns: undefined
      }
      recalcular_movimientos_turnera: {
        Args: { p_coach_id?: string; p_dry_run?: boolean }
        Returns: {
          aplicado: boolean
          estado_nuevo: string
          fecha: string
          movimiento_id: string
          total_anterior: number
          total_nuevo: number
        }[]
      }
      recalculate_reservation_amount_total: {
        Args: { p_reservation_id: string }
        Returns: undefined
      }
      recalculate_reservation_payment_totals: {
        Args: { p_reservation_id: string }
        Returns: undefined
      }
      reconciliar_suscripcion_por_imputaciones: {
        Args: { _imputacion_id?: string; _suscripcion_id: string }
        Returns: string
      }
      reconciliar_tarea_whatsapp_grupo: {
        Args: {
          p_actor_uid?: string
          p_alumno_id: string
          p_grupo_previo: string
          p_nuevo_grupo: string
        }
        Returns: Json
      }
      record_trip_ad_booking: {
        Args: {
          p_attribution?: Json
          p_booking_id: string
          p_consent: boolean
          p_secret: string
        }
        Returns: Json
      }
      redeem_promo_code: {
        Args: { _alumno_id: string; _codigo: string; _evento_id: string }
        Returns: Json
      }
      reevaluar_facturacion_cola: { Args: { p_ids: string[] }; Returns: number }
      refresh_backfill_preview: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      refresh_combo_stock: { Args: { p_combo_id: string }; Returns: undefined }
      register_cash_box_manual_movement:
        | {
            Args: {
              p_amount: number
              p_description: string
              p_direction: string
              p_notes?: string
              p_occurred_at?: string
              p_unit: string
            }
            Returns: string
          }
        | {
            Args: {
              p_amount: number
              p_currency?: string
              p_description: string
              p_direction: string
              p_notes?: string
              p_occurred_at?: string
              p_unit: string
            }
            Returns: string
          }
      register_coach: {
        Args: { _email: string; _nombre: string; _user_id: string }
        Returns: undefined
      }
      register_current_auth_alias: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      register_event_mp_payment: {
        Args: {
          p_amount: number
          p_currency: string
          p_installment_number?: number
          p_mp_payment_id: string
          p_mp_status: string
          p_payment_date?: string
          p_reservation_id: string
        }
        Returns: Json
      }
      register_gasto_deuda_cargo: {
        Args: {
          p_concepto?: string
          p_fecha: string
          p_monto: number
          p_notas?: string
          p_rec_id: string
          p_tipo: string
        }
        Returns: string
      }
      register_gasto_deuda_pago: {
        Args: {
          p_fecha: string
          p_forma_pago: string
          p_monto: number
          p_notas?: string
          p_rec_id: string
        }
        Returns: string
      }
      register_gasto_pago: {
        Args: {
          p_ejec_id: string
          p_fecha: string
          p_forma_pago: string
          p_monto: number
          p_notas?: string
        }
        Returns: string
      }
      register_gasto_pago_v2:
        | {
            Args: {
              p_ejec_id: string
              p_es_excedente?: boolean
              p_fecha: string
              p_forma_pago: string
              p_monto: number
              p_motivo_excedente?: string
              p_notas?: string
              p_nuevo_previsto?: number
            }
            Returns: string
          }
        | {
            Args: {
              p_ejec_id: string
              p_es_excedente?: boolean
              p_fecha: string
              p_forma_pago: string
              p_monto: number
              p_motivo_excedente?: string
              p_notas?: string
              p_nuevo_previsto?: number
              p_sync_catalogo?: boolean
            }
            Returns: string
          }
      register_mp_preapproval_identity: {
        Args: {
          _alumno_id?: string
          _cuenta_mp_id?: string
          _descripcion?: string
          _importe?: number
          _moneda?: string
          _mp_plan_id?: string
          _payer_email?: string
          _preapproval_id: string
          _seen_at?: string
        }
        Returns: string
      }
      register_reservation_transfer_direct_payment: {
        Args: {
          p_amount: number
          p_notes?: string
          p_paid_at: string
          p_proof_path?: string
          p_transfer_id: string
        }
        Returns: Json
      }
      registrar_aviso_cambio: {
        Args: {
          p_cambio_id: string
          p_canal?: string
          p_mensaje?: string
          p_tipo: string
        }
        Returns: undefined
      }
      registrar_cambio_grupo_alumno: {
        Args: {
          p_alumno_id: string
          p_contexto?: string
          p_nuevo_grupo: string
        }
        Returns: Json
      }
      registrar_consulta_entrega_camioneta: {
        Args: { p_canal?: string; p_item_id: string; p_mensaje: string }
        Returns: string
      }
      registrar_devolucion: {
        Args: {
          p_alumno_id: string
          p_baja_solicitud_id?: string
          p_cuenta_mp_id?: string
          p_fecha?: string
          p_metodo?: string
          p_moneda?: string
          p_monto: number
          p_motivo?: string
          p_mp_movement_id?: string
          p_notas?: string
          p_referencia?: string
          p_reservation_id?: string
          p_reservation_payment_id?: string
          p_store_order_id?: string
          p_suscripcion_id?: string
        }
        Returns: string
      }
      registrar_envio_moto_reemplazo: {
        Args: { p_cambio_id: string; p_nota?: string }
        Returns: Json
      }
      registrar_obligacion_devolucion: {
        Args: {
          p_estado: string
          p_fuente: string
          p_politica_texto: string
          p_regla: string
          p_reservation_id: string
          p_retenido: number
          p_sugerido: number
        }
        Returns: Json
      }
      registrar_respuesta_entrega_camioneta: {
        Args: {
          p_comentario?: string
          p_consulta_id: string
          p_gusto?: string
          p_respuesta: string
        }
        Returns: undefined
      }
      registrar_seleccion_reingreso: {
        Args: {
          p_alumno_id: string
          p_fecha_fin: string
          p_fecha_inicio: string
          p_motivo?: string
          p_origen?: string
          p_plan_id: string
          p_suscripcion_id?: string
        }
        Returns: string
      }
      reject_roommate_invitation: {
        Args: { _roommate_id: string }
        Returns: Json
      }
      release_room_on_cancel: {
        Args: { _liberar: boolean; _reservation_id: string }
        Returns: Json
      }
      relink_reservation_payment_plan: {
        Args: { p_note?: string; p_reservation_id: string }
        Returns: Json
      }
      reopen_delivery_cash: { Args: { p_list_id: string }; Returns: undefined }
      reparar_cancelacion_legacy_stock: {
        Args: { p_order_id: string; p_user_id?: string }
        Returns: Json
      }
      reparar_egreso_capado_legacy: {
        Args: { p_movement_id: string; p_user_id?: string }
        Returns: Json
      }
      report_excepciones_revision_manual: {
        Args: Record<PropertyKey, never>
        Returns: {
          alumno_id: string
          alumno_nombre: string
          diferencia: number
          estado: string
          fecha_fin: string
          fecha_inicio: string
          motivo: string
          motivo_revision: string
          plan_id: string
          plan_nombre: string
          precio_base: number
          precio_final: number
          suscripcion_id: string
        }[]
      }
      report_precio_final_final_estado: {
        Args: Record<PropertyKey, never>
        Returns: {
          alumno_nombre: string
          clasificacion: string
          diferencia: number
          estado: string
          fecha_fin: string
          fecha_inicio: string
          plan_nombre: string
          precio_base: number
          precio_final: number
          precio_proxima_renovacion: number
          suscripcion_id: string
          tratamiento: string
        }[]
      }
      report_precio_final_sin_respaldo: {
        Args: Record<PropertyKey, never>
        Returns: {
          alumno_id: string
          alumno_nombre: string
          clasificacion: string
          diferencia: number
          estado: string
          fecha_fin: string
          fecha_inicio: string
          plan_id: string
          plan_nombre: string
          precio_base: number
          precio_final: number
          suscripcion_id: string
        }[]
      }
      request_alumno_email_link: {
        Args: {
          p_documento?: string
          p_nuevo_email: string
          p_telefono?: string
        }
        Returns: {
          alumno_id: string
          destino_email: string
          destino_enmascarado: string
          motivo: string
          nombre_completo: string
          token: string
        }[]
      }
      request_baja_alumno: {
        Args: {
          p_alumno_id: string
          p_comentario?: string
          p_motivo: string
          p_motivo_otro_detalle?: string
          p_origen?: string
        }
        Returns: string
      }
      request_cambio_indumentaria: {
        Args: {
          p_comentario: string
          p_compra_id: string
          p_fotos: string[]
          p_motivo: Database["public"]["Enums"]["cambio_motivo"]
          p_origen_tipo: string
          p_preorder_id: string
          p_producto_id: string
          p_variante_destino: Json
          p_variante_origen: Json
        }
        Returns: string
      }
      request_my_trip_camp_extra: {
        Args: {
          p_addon_id: string
          p_cantidad: number
          p_expected_price: number
          p_reservation_id: string
          p_service_date?: string
        }
        Returns: Json
      }
      reschedule_installment: {
        Args: {
          p_installment_id: string
          p_new_due_date: string
          p_reason: string
        }
        Returns: undefined
      }
      reservation_effective_payment_summary: {
        Args: { p_reservation_id: string }
        Returns: Json
      }
      reservation_transfer_payment_blocked: {
        Args: { p_reservation_id: string }
        Returns: boolean
      }
      reserve_nota_credito: {
        Args: {
          p_factura_id: string
          p_idempotency_key: string
          p_monto: number
          p_motivo: string
          p_usuario_id: string
        }
        Returns: string
      }
      resolve_alumno_for_enrollment: {
        Args: {
          _apellido: string
          _email: string
          _nombre: string
          _telefono?: string
        }
        Returns: Json
      }
      resolve_cash_announcement: {
        Args: {
          _announcement_id: string
          _motivo?: string
          _new_status: string
        }
        Returns: Json
      }
      resolve_variant_key: {
        Args: { p_product_id: string; p_variante: string }
        Returns: string
      }
      resolver_emisor_facturacion: {
        Args: {
          p_cuenta_mp_id: string
          p_emisor_explicito?: string
          p_metodo_pago: string
          p_override?: string
          p_segmento: string
        }
        Returns: Json
      }
      resolver_falta_stock: {
        Args: {
          p_comentario?: string
          p_order_item_id: string
          p_producto_reemplazo_id: string
          p_resolucion?: string
          p_variante_destino?: Json
        }
        Returns: string
      }
      resolver_item_chequeo: {
        Args: { _accion: string; _item_id: string }
        Returns: Json
      }
      resolver_precio_tienda: {
        Args: { p_product_id: string; p_variante?: Json }
        Returns: {
          badge_texto: string
          campaign_id: string
          campaign_nombre: string
          descuento_pct: number
          fecha_fin: string
          mostrar_urgencia: boolean
          precio_efectivo: number
          precio_lista: number
          product_id: string
          solo_variantes: boolean
        }[]
      }
      resolver_precio_tienda_por_pago: {
        Args: {
          p_metodo_pago?: string
          p_product_id: string
          p_variante?: Json
        }
        Returns: {
          badge_texto: string
          campaign_id: string
          campaign_nombre: string
          descuento_pct: number
          fecha_fin: string
          medios_pago: string[]
          mostrar_urgencia: boolean
          precio_efectivo: number
          precio_lista: number
          product_id: string
          solo_variantes: boolean
        }[]
      }
      resolver_solicitud_agenda: {
        Args: {
          p_aprobar: boolean
          p_respuesta?: string
          p_solicitud_id: string
        }
        Returns: undefined
      }
      respond_event_rsvp: {
        Args: {
          p_guests_count?: number
          p_participation_mode?: string
          p_response: string
          p_token: string
        }
        Returns: undefined
      }
      respond_event_rsvp_with_guest_types:
        | {
            Args: {
              p_cyclists: Json
              p_mode: string
              p_non_cyclists: Json
              p_response: string
              p_token: string
            }
            Returns: undefined
          }
        | {
            Args: {
              p_cyclists: Json
              p_identity: Json
              p_mode: string
              p_non_cyclists: Json
              p_response: string
              p_token: string
            }
            Returns: undefined
          }
      reuse_pending_subscription: {
        Args: {
          p_alumno_id: string
          p_descuento_id: string
          p_estado: string
          p_metodo_pago?: string
          p_notas?: string
          p_origen_registro?: string
          p_plan_id: string
          p_precio_base: number
          p_precio_final: number
          p_sub_id: string
        }
        Returns: string
      }
      revertir_clase_bono: { Args: { p_clase_id: string }; Returns: undefined }
      run_backfill_preview_tests: {
        Args: Record<PropertyKey, never>
        Returns: {
          detalle: string
          estado: string
          nombre: string
          test: number
        }[]
      }
      run_cuenta_corriente_pagos_parciales_tests: {
        Args: Record<PropertyKey, never>
        Returns: {
          detalle: string
          estado: string
          nombre: string
          test: number
        }[]
      }
      run_financial_regression_tests: {
        Args: Record<PropertyKey, never>
        Returns: {
          detalle: string
          estado: string
          nombre: string
          test: number
        }[]
      }
      run_financial_regression_tests_core: {
        Args: Record<PropertyKey, never>
        Returns: {
          detalle: string
          estado: string
          nombre: string
          test: number
        }[]
      }
      run_imputacion_estado_regression_tests: {
        Args: Record<PropertyKey, never>
        Returns: {
          detalle: string
          estado: string
          nombre: string
          test: number
        }[]
      }
      run_imputaciones_regression_tests: {
        Args: Record<PropertyKey, never>
        Returns: {
          detalle: string
          estado: string
          nombre: string
          test: number
        }[]
      }
      run_mp_multi_debt_regression_tests: {
        Args: Record<PropertyKey, never>
        Returns: {
          detalle: string
          estado: string
          nombre: string
          test: number
        }[]
      }
      run_programa_bajas_tests: {
        Args: Record<PropertyKey, never>
        Returns: {
          detalle: string
          estado: string
          nombre: string
          test: number
        }[]
      }
      run_store_pruebas_tests: {
        Args: Record<PropertyKey, never>
        Returns: {
          detalle: string
          estado: string
          nombre: string
          test: number
        }[]
      }
      run_store_stock_tests: {
        Args: Record<PropertyKey, never>
        Returns: {
          detalle: string
          estado: string
          nombre: string
          test: number
        }[]
      }
      run_tarifas_vigencia_tests: {
        Args: {
          _alumno_id: string
          _descuento_id: string
          _plan_id: string
          _servicio_id: string
        }
        Returns: Json
      }
      ruta_unidad_activa: {
        Args: { p_unidad: string }
        Returns: {
          activa: boolean
          cambiado_at: string
          cambiado_por: string | null
          cambiado_por_email: string | null
          cuenta_mp_id: string | null
          emisor_fiscal_id: string | null
          unidad: Database["public"]["Enums"]["unidad_negocio_mp"]
        }
        SetofOptions: {
          from: "*"
          to: "unidad_routing"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_extra_meal_survey: {
        Args: { p_requested: Json; p_reservation_id: string; p_token: string }
        Returns: Json
      }
      save_my_trip_camp_prep: {
        Args: { p_data: Json; p_reservation_id: string }
        Returns: Json
      }
      save_trip_additional_day: {
        Args: { p_answer: string; p_reservation_id: string; p_token?: string }
        Returns: Json
      }
      save_trip_additional_day_companions: {
        Args: { p_answer: string; p_reservation_id: string; p_token?: string }
        Returns: Json
      }
      save_trip_additional_day_qa: {
        Args: { p_answer: string; p_case_key: string; p_event_id: string }
        Returns: undefined
      }
      save_trip_additional_day_qa_companions: {
        Args: { p_answer: string; p_case_key: string; p_event_id: string }
        Returns: undefined
      }
      save_trip_food_survey_qa: {
        Args: { p_data: Json; p_id: string }
        Returns: Json
      }
      service_liquidacion_link: {
        Args: { p_coach_id: string; p_mes: string }
        Returns: string
      }
      set_alumno_sedes: {
        Args: {
          _alumno_id: string
          _principal_id?: string
          _sede_ids: string[]
        }
        Returns: {
          es_principal: boolean
          sede_id: string
        }[]
      }
      set_cola_emisor_override: {
        Args: { p_cola_id: string; p_emisor_id: string; p_motivo: string }
        Returns: Json
      }
      set_facturacion_auto_config: {
        Args: { p_emisor_id: string; p_habilitado: boolean; p_segmento: string }
        Returns: Json
      }
      set_facturacion_automatica_emisor: {
        Args: { p_activa: boolean; p_emisor_id: string }
        Returns: Json
      }
      set_gasto_categoria: {
        Args: {
          _categoria_id: string
          _crear_regla?: boolean
          _gasto_id: string
          _patron?: string
        }
        Returns: string
      }
      set_mp_preapproval_mapping: {
        Args: {
          _alumno_id?: string
          _aplicar_mapping?: boolean
          _estado: string
          _notas?: string
          _plan_id?: string
          _preapproval_id: string
        }
        Returns: Json
      }
      set_unidad_routing: {
        Args: { p_activa: boolean; p_motivo?: string; p_unidad: string }
        Returns: Json
      }
      shared_room_assignment_quote: {
        Args: { p_event_id: string; p_package_id: string }
        Returns: Json
      }
      solicitar_cambio_agenda: {
        Args: {
          p_alcance: string
          p_entidad_id: string
          p_entidad_tipo: string
          p_fecha_efectiva: string
          p_motivo: string
          p_tipo: string
          p_valores_nuevos: Json
        }
        Returns: string
      }
      split_mp_movement_among_alumnos: {
        Args: { _movement_id: string; _notes?: string; _splits: Json }
        Returns: Json
      }
      start_pausa_alumno: {
        Args: { p_alumno_id: string; p_fecha_regreso: string }
        Returns: Json
      }
      start_reservation_transfer: {
        Args: { p_notes?: string; p_original_reservation_id: string }
        Returns: Json
      }
      start_stock_count: { Args: { p_categoria: string }; Returns: Json }
      start_vehiculo_chequeo: {
        Args: { _carga_id: string; _responsable_nombre?: string }
        Returns: {
          carga_id: string
          closed_at: string | null
          created_at: string
          estado: string
          id: string
          notas: string | null
          responsable_nombre: string | null
          responsable_user_id: string | null
          resumen: Json | null
          ronda: number
          started_at: string
          tipo: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "vehiculo_chequeos"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      stock_control_desde: { Args: Record<PropertyKey, never>; Returns: string }
      store_cambio_correction_product: {
        Args: { p_product: string; p_variant: Json }
        Returns: undefined
      }
      store_open_delivery_case: {
        Args: {
          p_exchange?: string
          p_item: string
          p_kind: string
          p_quantity: number
          p_request: string
          p_variant: Json
        }
        Returns: string
      }
      store_order_compromete_stock: {
        Args: { p_status: string }
        Returns: boolean
      }
      store_order_estados_comprometidos: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      store_prepare_exchange_original: {
        Args: {
          p_cambio_id: string
          p_metodo: Database["public"]["Enums"]["cambio_metodo"]
          p_producto_id: string
          p_variante: Json
        }
        Returns: Json
      }
      store_request_exchange_original: {
        Args: {
          p_comentario: string
          p_compra_id: string
          p_fotos: string[]
          p_motivo: Database["public"]["Enums"]["cambio_motivo"]
          p_origen_tipo: string
          p_preorder_id: string
          p_producto_id: string
          p_variante_destino: Json
          p_variante_origen: Json
        }
        Returns: string
      }
      store_resolve_delivery_case: {
        Args: { p_case: string; p_note?: string; p_outcome: string }
        Returns: undefined
      }
      store_swap_delivery_variant: {
        Args: { p_case: string }
        Returns: undefined
      }
      student_benefits_access_reason: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      student_group_benefit: {
        Args: { p_event_id: string; p_input: Json }
        Returns: undefined
      }
      student_portal_data_allowed: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      student_portal_is_blocked: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      submit_contact_event_request: {
        Args: {
          p_comment: string
          p_consent: boolean
          p_email: string
          p_event_id: string
          p_first_name: string
          p_last_name: string
          p_package_id: string
          p_phone: string
          p_website?: string
        }
        Returns: Json
      }
      submit_date_poll_vote: {
        Args: { p_choice: string; p_suggestion?: string; p_token: string }
        Returns: Json
      }
      submit_event_booking_request: {
        Args: {
          p_email: string
          p_event_id: string
          p_input: Json
          p_nombre: string
          p_package_id: string
          p_telefono: string
        }
        Returns: Json
      }
      submit_event_consumer_request: {
        Args: {
          p_access_token?: string
          p_email: string
          p_event_id: string
          p_kind: string
          p_message: string
          p_receipt_secret: string
          p_reference: string
          p_submission_id: string
        }
        Returns: Json
      }
      submit_event_enrollment_request: {
        Args: {
          p_attendees: Json
          p_comment: string
          p_contact_consent: boolean
          p_email: string
          p_event_id: string
          p_extra_night: boolean
          p_final_conditions_accepted: boolean
          p_package_id: string
          p_people_count: number
          p_phone: string
          p_user_agent?: string
          p_website: string
        }
        Returns: Json
      }
      submit_event_preregistration: {
        Args: {
          p_comment: string
          p_consent: boolean
          p_email: string
          p_event_id: string
          p_extra_night: boolean
          p_first_name: string
          p_last_name: string
          p_package_id: string
          p_phone: string
          p_user_agent?: string
        }
        Returns: Json
      }
      submit_liquidacion_by_token: {
        Args: { p_items: Json; p_observaciones?: string; p_token: string }
        Returns: Json
      }
      submit_public_jornada: {
        Args: {
          p_first_name: string
          p_last_name: string
          p_phone: string
          p_response: string
          p_slug: string
          p_token: string
        }
        Returns: Json
      }
      submit_public_jornada_details: {
        Args: {
          p_arrival_mode: string
          p_device?: string
          p_first_name: string
          p_last_name: string
          p_phone: string
          p_response: string
          p_sensors?: string
          p_setup_goal?: string
          p_slug: string
          p_token: string
        }
        Returns: Json
      }
      submit_rescheduling_request: {
        Args: {
          p_command_id: string
          p_event_id: string
          p_expected_revision: number
          p_input: Json
          p_reservation_id: string
          p_token?: string
        }
        Returns: Json
      }
      submit_survey_response: {
        Args: { _nps?: number; _respuestas: Json; _token: string }
        Returns: string
      }
      submit_trip_assisted_booking: {
        Args: {
          p_accept: boolean
          p_attendees: Json
          p_booking_id: string
          p_comment?: string
          p_email: string
          p_event_id: string
          p_extra_night?: boolean
          p_package_id: string
          p_phone: string
          p_secret: string
          p_terms_version: string
        }
        Returns: Json
      }
      submit_waitlist_entry: {
        Args: {
          p_alumno_id: string
          p_dni: string
          p_email: string
          p_event_id: string
          p_nombre: string
          p_respuestas: Json
          p_telefono: string
          p_user_agent: string
        }
        Returns: Json
      }
      submit_waitlist_template_entry: {
        Args: {
          p_email: string
          p_nombre: string
          p_respuestas: Json
          p_slug: string
          p_telefono: string
          p_user_agent?: string
        }
        Returns: Json
      }
      subscribe_marketing_newsletter: {
        Args: {
          p_consent: boolean
          p_consent_version: string
          p_email: string
          p_source: string
          p_utm?: Json
          p_website?: string
        }
        Returns: Json
      }
      subscription_paid_amount: { Args: { _sub_id: string }; Returns: number }
      suscripcion_da_acceso_entrenamientos: {
        Args: {
          _cancelada_at: string
          _cancelada_motivo: string
          _estado: string
          _fecha_fin: string
          _fecha_inicio: string
          _hoy: string
          _mp_status: string
          _origen: string
        }
        Returns: boolean
      }
      sync_event_externals_to_marketing: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      sync_ex_alumnos_to_marketing: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      sync_reservation_package_from_room: {
        Args: {
          p_reservation_id: string
          p_room_package_id: string
          p_source?: string
        }
        Returns: Json
      }
      tarifa_vigente_plan: {
        Args: { _fecha: string; _plan_id: string }
        Returns: number
      }
      tarifa_vigente_servicio_turnera: {
        Args: { _fecha: string; _servicio_id: string }
        Returns: number
      }
      terms_reminder_candidates: {
        Args: Record<PropertyKey, never>
        Returns: {
          amount_paid: number
          apellido: string
          balance_due: number
          created_at: string
          days_since: number
          event_id: string
          event_title: string
          kind: string
          moneda: string
          nombre: string
          package_nombre: string
          recipient: string
          reservation_id: string
        }[]
      }
      terms_reminder_claim: {
        Args: { p_kind: string; p_recipient: string; p_reservation_id: string }
        Returns: Json
      }
      terms_reminder_finish: {
        Args: { p_error?: string; p_id: string; p_status: string }
        Returns: undefined
      }
      transition_cambio_estado: {
        Args: {
          p_id: string
          p_nota?: string
          p_nuevo_estado: Database["public"]["Enums"]["cambio_estado"]
        }
        Returns: undefined
      }
      trip_native_flow_enabled: {
        Args: { p_event_id: string }
        Returns: boolean
      }
      trip_native_mp_enabled: { Args: { p_event_id: string }; Returns: boolean }
      trip_request_individual_by_token: {
        Args: { p_note?: string; p_token: string }
        Returns: Json
      }
      trip_request_roommate_assignment_by_token: {
        Args: { p_token: string }
        Returns: Json
      }
      trip_roommate_assignment_status_by_token: {
        Args: { p_token: string }
        Returns: Json
      }
      trip_roommate_invite_by_token: {
        Args: { p_target_reservation_id: string; p_token: string }
        Returns: Json
      }
      trip_roommate_respond_by_token: {
        Args: { p_response: string; p_roommate_id: string; p_token: string }
        Returns: Json
      }
      trip_roommates_get_by_token: { Args: { p_token: string }; Returns: Json }
      unassign_mp_movement: { Args: { _movement_id: string }; Returns: Json }
      unsubscribe_broadcast: { Args: { p_token: string }; Returns: boolean }
      update_event_gasto: {
        Args: {
          p_categoria: string
          p_descripcion: string
          p_event_id: string
          p_fecha?: string
          p_forma_pago?: string
          p_gasto_id: string
          p_moneda?: string
          p_monto?: number
          p_notas?: string
          p_proveedor?: string
        }
        Returns: Json
      }
      update_gasto_deuda_mov: {
        Args: {
          p_concepto?: string
          p_fecha: string
          p_forma_pago?: string
          p_id: string
          p_monto: number
          p_notas?: string
        }
        Returns: undefined
      }
      update_gasto_pago: {
        Args: {
          p_fecha: string
          p_forma_pago: string
          p_monto: number
          p_notas?: string
          p_pago_id: string
        }
        Returns: undefined
      }
      user_matches_tarea_rol: {
        Args: {
          _rol: Database["public"]["Enums"]["tarea_rol"]
          _user_id: string
        }
        Returns: boolean
      }
      validate_merge_alumnos: { Args: { _principal_id: string }; Returns: Json }
      validate_subscription_checkout_payment: {
        Args: {
          p_alumno_id: string
          p_expected_amount: number
          p_plan_id: string
          p_sub_id: string
        }
        Returns: Json
      }
      validate_survey_token: {
        Args: { _token: string }
        Returns: {
          alumno_id: string
          event_id: string
          external_participant_id: string
          recipient_email: string
          recipient_name: string
          survey_id: string
          used_at: string
        }[]
      }
      verify_rescheduling_identity: {
        Args: {
          p_dni: string
          p_event_id: string
          p_first: string
          p_last: string
          p_reservation_id: string
          p_token: string
        }
        Returns: Json
      }
      verify_student_benefit_token: { Args: { p_code: string }; Returns: Json }
      vincular_devolucion_mp: {
        Args: { p_confirmar?: boolean; p_movement_id: string }
        Returns: Json
      }
      vincular_egreso_mp_coach: {
        Args: { _coach_id: string; _confirmar?: boolean; _movement_id: string }
        Returns: undefined
      }
      vincular_gasto_como_devolucion: {
        Args: {
          p_alumno_id?: string
          p_gasto_id: string
          p_motivo?: string
          p_notas?: string
          p_reservation_id?: string
        }
        Returns: string
      }
      void_reservation_transfer_direct_payment: {
        Args: { p_direct_payment_id: string; p_reason: string }
        Returns: Json
      }
      withdraw_my_trip_camp_extra: {
        Args: { p_request_id: string; p_reservation_id: string }
        Returns: Json
      }
    }
    Enums: {
      admin_role: "super_admin" | "admin" | "support" | "deposito"
      app_role: "admin" | "alumno" | "coach" | "deposito"
      cambio_estado:
        | "solicitado"
        | "aprobado"
        | "en_deposito"
        | "listo_retiro"
        | "entregado"
        | "rechazado"
        | "cancelado"
        | "devolucion_solicitada"
      cambio_iniciador: "alumno" | "admin"
      cambio_metodo: "qr" | "manual"
      cambio_motivo: "talle" | "color" | "defecto" | "otro"
      cambio_origen: "app" | "presencial"
      cambio_reemplazo_estado:
        | "sin_definir"
        | "pendiente_envio"
        | "enviado"
        | "entregado"
      estado_plan: "borrador" | "publicado"
      event_payment_mode: "cuotas" | "simple"
      event_type: "record_hora" | "camp" | "carrera" | "otro" | "viaje"
      gasto_ambito: "personal" | "emprendimiento" | "mixto"
      gasto_deuda_tipo: "cargo" | "ajuste" | "pago"
      gasto_ejecucion_estado:
        | "pendiente"
        | "pagado"
        | "vencido"
        | "omitido"
        | "parcial"
      gasto_frecuencia:
        | "mensual"
        | "bimestral"
        | "trimestral"
        | "semestral"
        | "anual"
        | "variable"
      grupo_ciclismo:
        | "G1"
        | "G2"
        | "G3"
        | "G4"
        | "Sin grupo"
        | "Principiante"
        | "Personalizado"
        | "Aspirantes"
      installment_reminder_channel: "email" | "whatsapp_manual" | "admin_alert"
      installment_reminder_recipient: "alumno" | "admin"
      installment_reminder_status: "pending" | "sent" | "failed" | "skipped"
      installment_type_enum: "sena" | "cuota"
      marketing_contact_type:
        | "lead"
        | "ex_alumno"
        | "evento_externo"
        | "manual"
        | "importado"
        | "whatsapp_web"
        | "cliente_tienda"
      modo_mp: "test" | "prod"
      payment_plan_monto_tipo: "fijo" | "porcentaje_saldo"
      payment_plan_regla_tardia:
        | "cobrar_al_reservar"
        | "reprogramar_a_hoy"
        | "mantener_fechas_fijas"
      payment_plan_sena_tipo: "monto_fijo" | "porcentaje_paquete"
      process_accion_final: "none" | "send_report" | "send_cohort_email"
      process_entidad_control:
        | "none"
        | "store_preorder"
        | "supplier_order"
        | "cohort_task"
        | "cohort_kpi"
      process_instance_estado: "en_curso" | "completada" | "cancelada"
      process_stage_estado: "pendiente" | "en_curso" | "completada"
      tarea_estado: "pendiente" | "en_curso" | "hecha" | "pospuesta"
      tarea_prioridad: "baja" | "media" | "alta" | "critica"
      tarea_rol: "super_admin" | "admin" | "coach" | "deposito"
      tarea_tipo: "automatica" | "manual" | "recurrente"
      tipo_entrenamiento: "ruta" | "rodillo" | "gimnasio" | "tecnica"
      unidad_negocio_mp:
        | "suscripcion_escuela"
        | "viaje_camp"
        | "evento"
        | "tienda"
        | "preventa"
        | "personalizado"
        | "turnera"
        | "otro"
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
      admin_role: ["super_admin", "admin", "support", "deposito"],
      app_role: ["admin", "alumno", "coach", "deposito"],
      cambio_estado: [
        "solicitado",
        "aprobado",
        "en_deposito",
        "listo_retiro",
        "entregado",
        "rechazado",
        "cancelado",
        "devolucion_solicitada",
      ],
      cambio_iniciador: ["alumno", "admin"],
      cambio_metodo: ["qr", "manual"],
      cambio_motivo: ["talle", "color", "defecto", "otro"],
      cambio_origen: ["app", "presencial"],
      cambio_reemplazo_estado: [
        "sin_definir",
        "pendiente_envio",
        "enviado",
        "entregado",
      ],
      estado_plan: ["borrador", "publicado"],
      event_payment_mode: ["cuotas", "simple"],
      event_type: ["record_hora", "camp", "carrera", "otro", "viaje"],
      gasto_ambito: ["personal", "emprendimiento", "mixto"],
      gasto_deuda_tipo: ["cargo", "ajuste", "pago"],
      gasto_ejecucion_estado: [
        "pendiente",
        "pagado",
        "vencido",
        "omitido",
        "parcial",
      ],
      gasto_frecuencia: [
        "mensual",
        "bimestral",
        "trimestral",
        "semestral",
        "anual",
        "variable",
      ],
      grupo_ciclismo: [
        "G1",
        "G2",
        "G3",
        "G4",
        "Sin grupo",
        "Principiante",
        "Personalizado",
        "Aspirantes",
      ],
      installment_reminder_channel: ["email", "whatsapp_manual", "admin_alert"],
      installment_reminder_recipient: ["alumno", "admin"],
      installment_reminder_status: ["pending", "sent", "failed", "skipped"],
      installment_type_enum: ["sena", "cuota"],
      marketing_contact_type: [
        "lead",
        "ex_alumno",
        "evento_externo",
        "manual",
        "importado",
        "whatsapp_web",
        "cliente_tienda",
      ],
      modo_mp: ["test", "prod"],
      payment_plan_monto_tipo: ["fijo", "porcentaje_saldo"],
      payment_plan_regla_tardia: [
        "cobrar_al_reservar",
        "reprogramar_a_hoy",
        "mantener_fechas_fijas",
      ],
      payment_plan_sena_tipo: ["monto_fijo", "porcentaje_paquete"],
      process_accion_final: ["none", "send_report", "send_cohort_email"],
      process_entidad_control: [
        "none",
        "store_preorder",
        "supplier_order",
        "cohort_task",
        "cohort_kpi",
      ],
      process_instance_estado: ["en_curso", "completada", "cancelada"],
      process_stage_estado: ["pendiente", "en_curso", "completada"],
      tarea_estado: ["pendiente", "en_curso", "hecha", "pospuesta"],
      tarea_prioridad: ["baja", "media", "alta", "critica"],
      tarea_rol: ["super_admin", "admin", "coach", "deposito"],
      tarea_tipo: ["automatica", "manual", "recurrente"],
      tipo_entrenamiento: ["ruta", "rodillo", "gimnasio", "tecnica"],
      unidad_negocio_mp: [
        "suscripcion_escuela",
        "viaje_camp",
        "evento",
        "tienda",
        "preventa",
        "personalizado",
        "turnera",
        "otro",
      ],
    },
  },
} as const
