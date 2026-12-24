
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "agent_tasks": {
                  Row: {
                    "agent": string,"created_at": string,"id": string,"mission_id": string | null,"params": NonNullable<Json>,"status": string,"step_id": string | null,"title_key": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agent": string,"created_at"?: string,"id"?: string,"mission_id"?: string | null,"params"?: NonNullable<Json>,"status"?: string,"step_id"?: string | null,"title_key": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "agent"?: string,"created_at"?: string,"id"?: string,"mission_id"?: string | null,"params"?: NonNullable<Json>,"status"?: string,"step_id"?: string | null,"title_key"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "agent_tasks_mission_id_fkey"
      columns: ["mission_id"]
isOneToOne: false
      referencedRelation: "missions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "agent_tasks_step_id_fkey"
      columns: ["step_id"]
isOneToOne: false
      referencedRelation: "mission_steps"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "agent_tasks_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"approvals": {
                  Row: {
                    "action": string,"agent": string,"created_at": string,"decided_at": string | null,"decided_via": string | null,"id": string,"mission_id": string | null,"payload": NonNullable<Json>,"status": string,"step_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"agent": string,"created_at"?: string,"decided_at"?: string | null,"decided_via"?: string | null,"id"?: string,"mission_id"?: string | null,"payload"?: NonNullable<Json>,"status"?: string,"step_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "action"?: string,"agent"?: string,"created_at"?: string,"decided_at"?: string | null,"decided_via"?: string | null,"id"?: string,"mission_id"?: string | null,"payload"?: NonNullable<Json>,"status"?: string,"step_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "approvals_mission_id_fkey"
      columns: ["mission_id"]
isOneToOne: false
      referencedRelation: "missions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "approvals_step_id_fkey"
      columns: ["step_id"]
isOneToOne: false
      referencedRelation: "mission_steps"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "approvals_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "actor": string,"agent": string | null,"created_at": string,"details": NonNullable<Json>,"entity_id": string | null,"entity_type": string | null,"event": string,"id": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor": string,"agent"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"entity_id"?: string | null,"entity_type"?: string | null,"event": string,"id"?: never,"user_id": string
                  }
                  Update: {
                    "actor"?: string,"agent"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"entity_id"?: string | null,"entity_type"?: string | null,"event"?: string,"id"?: never,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"chat_messages": {
                  Row: {
                    "agent": string | null,"body": string,"card": Json | null,"channel": string,"created_at": string,"id": string,"mission_id": string | null,"sender": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agent"?: string | null,"body"?: string,"card"?: Json | null,"channel"?: string,"created_at"?: string,"id"?: string,"mission_id"?: string | null,"sender": string,"user_id"?: string
                  }
                  Update: {
                    "agent"?: string | null,"body"?: string,"card"?: Json | null,"channel"?: string,"created_at"?: string,"id"?: string,"mission_id"?: string | null,"sender"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chat_messages_mission_id_fkey"
      columns: ["mission_id"]
isOneToOne: false
      referencedRelation: "missions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chat_messages_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"connected_apps": {
                  Row: {
                    "app_key": string,"preview_enabled": boolean,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "app_key": string,"preview_enabled"?: boolean,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "app_key"?: string,"preview_enabled"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "connected_apps_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"documents": {
                  Row: {
                    "created_at": string,"doc_type": string,"file_name": string,"id": string,"linked_field": string | null,"mime_type": string,"size_bytes": number,"storage_path": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"doc_type": string,"file_name": string,"id"?: string,"linked_field"?: string | null,"mime_type": string,"size_bytes": number,"storage_path": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"doc_type"?: string,"file_name"?: string,"id"?: string,"linked_field"?: string | null,"mime_type"?: string,"size_bytes"?: number,"storage_path"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"financial_passports": {
                  Row: {
                    "created_at": string,"fields": NonNullable<Json>,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"fields"?: NonNullable<Json>,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"fields"?: NonNullable<Json>,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "financial_passports_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"mission_steps": {
                  Row: {
                    "agent": string,"evidence": NonNullable<Json>,"finished_at": string | null,"id": string,"idx": number,"key": string,"kind": string,"mission_id": string,"output": Json | null,"started_at": string | null,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agent": string,"evidence"?: NonNullable<Json>,"finished_at"?: string | null,"id"?: string,"idx": number,"key": string,"kind": string,"mission_id": string,"output"?: Json | null,"started_at"?: string | null,"status"?: string,"user_id": string
                  }
                  Update: {
                    "agent"?: string,"evidence"?: NonNullable<Json>,"finished_at"?: string | null,"id"?: string,"idx"?: number,"key"?: string,"kind"?: string,"mission_id"?: string,"output"?: Json | null,"started_at"?: string | null,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mission_steps_mission_id_fkey"
      columns: ["mission_id"]
isOneToOne: false
      referencedRelation: "missions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mission_steps_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"missions": {
                  Row: {
                    "completed_at": string | null,"created_at": string,"id": string,"inputs": NonNullable<Json>,"kind": string,"result": Json | null,"source": string,"status": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string | null,"created_at"?: string,"id"?: string,"inputs"?: NonNullable<Json>,"kind": string,"result"?: Json | null,"source"?: string,"status"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "completed_at"?: string | null,"created_at"?: string,"id"?: string,"inputs"?: NonNullable<Json>,"kind"?: string,"result"?: Json | null,"source"?: string,"status"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "missions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "agent_permissions": NonNullable<Json>,"agents_paused": boolean,"created_at": string,"display_name": string | null,"id": string,"is_demo": boolean,"locale": string,"onboarding_completed_at": string | null,"onboarding_step": number,"role": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agent_permissions"?: NonNullable<Json>,"agents_paused"?: boolean,"created_at"?: string,"display_name"?: string | null,"id": string,"is_demo"?: boolean,"locale"?: string,"onboarding_completed_at"?: string | null,"onboarding_step"?: number,"role"?: string,"updated_at"?: string
                  }
                  Update: {
                    "agent_permissions"?: NonNullable<Json>,"agents_paused"?: boolean,"created_at"?: string,"display_name"?: string | null,"id"?: string,"is_demo"?: boolean,"locale"?: string,"onboarding_completed_at"?: string | null,"onboarding_step"?: number,"role"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"recurring_costs": {
                  Row: {
                    "amount_cents": number,"category": string,"created_at": string,"essential": boolean,"frequency": string,"id": string,"name": string,"source": string,"status": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"category": string,"created_at"?: string,"essential"?: boolean,"frequency"?: string,"id"?: string,"name": string,"source"?: string,"status"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "amount_cents"?: number,"category"?: string,"created_at"?: string,"essential"?: boolean,"frequency"?: string,"id"?: string,"name"?: string,"source"?: string,"status"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recurring_costs_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"savings_goals": {
                  Row: {
                    "created_at": string,"id": string,"kind": string,"monthly_contribution_cents": number,"name": string,"saved_cents": number,"target_cents": number,"target_date": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"monthly_contribution_cents"?: number,"name": string,"saved_cents"?: number,"target_cents": number,"target_date"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"monthly_contribution_cents"?: number,"name"?: string,"saved_cents"?: number,"target_cents"?: number,"target_date"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "savings_goals_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"waitlist": {
                  Row: {
                    "created_at": string,"email": string,"id": string,"ip_hash": string | null,"locale": string,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"id"?: string,"ip_hash"?: string | null,"locale"?: string,"source"?: string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"id"?: string,"ip_hash"?: string | null,"locale"?: string,"source"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"log_app_error":
{ Args: { "p_digest"?: string,"p_kind": string,"p_message": string,"p_path": string }; Returns: undefined
                           },
"ops_sweep":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"rate_limit_hit":
{ Args: { "p_key": string,"p_window_seconds": number }; Returns: {
              "reset_at": string,"total": number
            }[]
                           },
"recent_app_errors":
{ Args: { "p_limit"?: number }; Returns: {
              "created_at": string,"digest": string,"id": number,"kind": string,"message": string,"path": string
            }[]
                           },
"stale_demo_users":
{ Args: { "max_age"?: string,"max_rows"?: number }; Returns: string[]
                           },
"start_demo":
{ Args: { "p_locale"?: string }; Returns: undefined
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
