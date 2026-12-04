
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
            "friendship_requests": {
                  Row: {
                    "addressee_id": string,"created_at": string,"id": string,"requester_id": string,"responded_at": string | null,"status": Database["public"]['Enums']["friendship_request_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "addressee_id": string,"created_at"?: string,"id"?: string,"requester_id": string,"responded_at"?: string | null,"status"?: Database["public"]['Enums']["friendship_request_status"]
                  }
                  Update: {
                    "addressee_id"?: string,"created_at"?: string,"id"?: string,"requester_id"?: string,"responded_at"?: string | null,"status"?: Database["public"]['Enums']["friendship_request_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "friendship_requests_addressee_id_fkey"
      columns: ["addressee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "friendship_requests_addressee_id_fkey"
      columns: ["addressee_id"]
isOneToOne: false
      referencedRelation: "v_profile_stats"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "friendship_requests_requester_id_fkey"
      columns: ["requester_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "friendship_requests_requester_id_fkey"
      columns: ["requester_id"]
isOneToOne: false
      referencedRelation: "v_profile_stats"
      referencedColumns: ["user_id"]
    }
                  ]
                },"friendships": {
                  Row: {
                    "created_at": string,"friend_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"friend_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"friend_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "friendships_friend_id_fkey"
      columns: ["friend_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "friendships_friend_id_fkey"
      columns: ["friend_id"]
isOneToOne: false
      referencedRelation: "v_profile_stats"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "friendships_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "friendships_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "v_profile_stats"
      referencedColumns: ["user_id"]
    }
                  ]
                },"game_rounds": {
                  Row: {
                    "betting_locked_at": string | null,"created_by": string | null,"dealer_participant_id": string,"ended_at": string | null,"finalization_key": string | null,"finalized_at": string | null,"finalized_by": string | null,"id": string,"max_bet_cents": number,"min_bet_cents": number,"next_round_id": string | null,"round_number": number,"session_id": string,"started_at": string,"status": Database["public"]['Enums']["round_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "betting_locked_at"?: string | null,"created_by"?: string | null,"dealer_participant_id": string,"ended_at"?: string | null,"finalization_key"?: string | null,"finalized_at"?: string | null,"finalized_by"?: string | null,"id"?: string,"max_bet_cents"?: number,"min_bet_cents"?: number,"next_round_id"?: string | null,"round_number": number,"session_id": string,"started_at"?: string,"status"?: Database["public"]['Enums']["round_status"]
                  }
                  Update: {
                    "betting_locked_at"?: string | null,"created_by"?: string | null,"dealer_participant_id"?: string,"ended_at"?: string | null,"finalization_key"?: string | null,"finalized_at"?: string | null,"finalized_by"?: string | null,"id"?: string,"max_bet_cents"?: number,"min_bet_cents"?: number,"next_round_id"?: string | null,"round_number"?: number,"session_id"?: string,"started_at"?: string,"status"?: Database["public"]['Enums']["round_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "game_rounds_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "room_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_rounds_dealer_participant_id_fkey"
      columns: ["dealer_participant_id"]
isOneToOne: false
      referencedRelation: "session_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_rounds_dealer_participant_id_fkey"
      columns: ["dealer_participant_id"]
isOneToOne: false
      referencedRelation: "v_session_balances"
      referencedColumns: ["session_participant_id"]
    },{
      foreignKeyName: "game_rounds_dealer_participant_id_fkey"
      columns: ["dealer_participant_id"]
isOneToOne: false
      referencedRelation: "v_session_standings"
      referencedColumns: ["session_participant_id"]
    },{
      foreignKeyName: "game_rounds_finalized_by_fkey"
      columns: ["finalized_by"]
isOneToOne: false
      referencedRelation: "room_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_rounds_next_round_id_fkey"
      columns: ["next_round_id"]
isOneToOne: false
      referencedRelation: "game_rounds"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_rounds_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "game_sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"game_sessions": {
                  Row: {
                    "completed_by": string | null,"created_at": string,"ended_at": string | null,"game_type": Database["public"]['Enums']["game_type"],"id": string,"room_id": string,"session_number": number,"started_at": string,"started_by": string | null,"status": Database["public"]['Enums']["session_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_by"?: string | null,"created_at"?: string,"ended_at"?: string | null,"game_type"?: Database["public"]['Enums']["game_type"],"id"?: string,"room_id": string,"session_number": number,"started_at"?: string,"started_by"?: string | null,"status"?: Database["public"]['Enums']["session_status"]
                  }
                  Update: {
                    "completed_by"?: string | null,"created_at"?: string,"ended_at"?: string | null,"game_type"?: Database["public"]['Enums']["game_type"],"id"?: string,"room_id"?: string,"session_number"?: number,"started_at"?: string,"started_by"?: string | null,"status"?: Database["public"]['Enums']["session_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "game_sessions_completed_by_fkey"
      columns: ["completed_by"]
isOneToOne: false
      referencedRelation: "room_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_sessions_room_id_fkey"
      columns: ["room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_sessions_started_by_fkey"
      columns: ["started_by"]
isOneToOne: false
      referencedRelation: "room_participants"
      referencedColumns: ["id"]
    }
                  ]
                },"game_transactions": {
                  Row: {
                    "amount_cents": number,"created_at": string,"created_by": string | null,"from_participant_id": string,"from_round_guard": string | null,"id": string,"idempotency_key": string,"kind": Database["public"]['Enums']["transaction_kind"],"note": string | null,"reversal_of": string | null,"reversed_at": string | null,"reversed_by": string | null,"round_id": string,"session_id": string,"to_participant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"created_at"?: string,"created_by"?: string | null,"from_participant_id": string,"from_round_guard"?: string | null,"id"?: string,"idempotency_key": string,"kind"?: Database["public"]['Enums']["transaction_kind"],"note"?: string | null,"reversal_of"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"round_id": string,"session_id": string,"to_participant_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"created_at"?: string,"created_by"?: string | null,"from_participant_id"?: string,"from_round_guard"?: string | null,"id"?: string,"idempotency_key"?: string,"kind"?: Database["public"]['Enums']["transaction_kind"],"note"?: string | null,"reversal_of"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"round_id"?: string,"session_id"?: string,"to_participant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "game_transactions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "room_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_transactions_from_participant_id_fkey"
      columns: ["from_participant_id"]
isOneToOne: false
      referencedRelation: "session_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_transactions_from_participant_id_fkey"
      columns: ["from_participant_id"]
isOneToOne: false
      referencedRelation: "v_session_balances"
      referencedColumns: ["session_participant_id"]
    },{
      foreignKeyName: "game_transactions_from_participant_id_fkey"
      columns: ["from_participant_id"]
isOneToOne: false
      referencedRelation: "v_session_standings"
      referencedColumns: ["session_participant_id"]
    },{
      foreignKeyName: "game_transactions_reversal_of_fkey"
      columns: ["reversal_of"]
isOneToOne: true
      referencedRelation: "game_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_transactions_reversed_by_fkey"
      columns: ["reversed_by"]
isOneToOne: false
      referencedRelation: "game_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_transactions_round_fk"
      columns: ["round_id","session_id"]
isOneToOne: false
      referencedRelation: "game_rounds"
      referencedColumns: ["id","session_id"]
    },{
      foreignKeyName: "game_transactions_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "game_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_transactions_to_participant_id_fkey"
      columns: ["to_participant_id"]
isOneToOne: false
      referencedRelation: "session_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "game_transactions_to_participant_id_fkey"
      columns: ["to_participant_id"]
isOneToOne: false
      referencedRelation: "v_session_balances"
      referencedColumns: ["session_participant_id"]
    },{
      foreignKeyName: "game_transactions_to_participant_id_fkey"
      columns: ["to_participant_id"]
isOneToOne: false
      referencedRelation: "v_session_standings"
      referencedColumns: ["session_participant_id"]
    }
                  ]
                },"in_between_pot_entries": {
                  Row: {
                    "amount_cents": number,"created_at": string,"created_by": string | null,"direction": number,"id": string,"idempotency_key": string,"is_all_in": boolean,"kind": Database["public"]['Enums']["in_between_entry_kind"],"note": string | null,"pot_id": string,"reversal_of": string | null,"reversed_at": string | null,"reversed_by": string | null,"session_id": string,"session_participant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"created_at"?: string,"created_by"?: string | null,"direction": number,"id"?: string,"idempotency_key"?: string,"is_all_in"?: boolean,"kind": Database["public"]['Enums']["in_between_entry_kind"],"note"?: string | null,"pot_id": string,"reversal_of"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"session_id": string,"session_participant_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"created_at"?: string,"created_by"?: string | null,"direction"?: number,"id"?: string,"idempotency_key"?: string,"is_all_in"?: boolean,"kind"?: Database["public"]['Enums']["in_between_entry_kind"],"note"?: string | null,"pot_id"?: string,"reversal_of"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"session_id"?: string,"session_participant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "in_between_pot_entries_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "room_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "in_between_pot_entries_pot_id_fkey"
      columns: ["pot_id"]
isOneToOne: false
      referencedRelation: "in_between_pots"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "in_between_pot_entries_pot_id_fkey"
      columns: ["pot_id"]
isOneToOne: false
      referencedRelation: "v_in_between_pot_totals"
      referencedColumns: ["pot_id"]
    },{
      foreignKeyName: "in_between_pot_entries_reversal_of_fkey"
      columns: ["reversal_of"]
isOneToOne: true
      referencedRelation: "in_between_pot_entries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "in_between_pot_entries_reversed_by_fkey"
      columns: ["reversed_by"]
isOneToOne: false
      referencedRelation: "in_between_pot_entries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "in_between_pot_entries_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "game_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "in_between_pot_entries_session_participant_id_fkey"
      columns: ["session_participant_id"]
isOneToOne: false
      referencedRelation: "session_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "in_between_pot_entries_session_participant_id_fkey"
      columns: ["session_participant_id"]
isOneToOne: false
      referencedRelation: "v_session_balances"
      referencedColumns: ["session_participant_id"]
    },{
      foreignKeyName: "in_between_pot_entries_session_participant_id_fkey"
      columns: ["session_participant_id"]
isOneToOne: false
      referencedRelation: "v_session_standings"
      referencedColumns: ["session_participant_id"]
    }
                  ]
                },"in_between_pots": {
                  Row: {
                    "close_idempotency_key": string | null,"closed_at": string | null,"closed_by": string | null,"id": string,"idempotency_key": string,"opened_at": string,"opened_by": string | null,"opened_reason": string,"pot_number": number,"session_id": string,"status": Database["public"]['Enums']["in_between_pot_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "close_idempotency_key"?: string | null,"closed_at"?: string | null,"closed_by"?: string | null,"id"?: string,"idempotency_key"?: string,"opened_at"?: string,"opened_by"?: string | null,"opened_reason"?: string,"pot_number": number,"session_id": string,"status"?: Database["public"]['Enums']["in_between_pot_status"]
                  }
                  Update: {
                    "close_idempotency_key"?: string | null,"closed_at"?: string | null,"closed_by"?: string | null,"id"?: string,"idempotency_key"?: string,"opened_at"?: string,"opened_by"?: string | null,"opened_reason"?: string,"pot_number"?: number,"session_id"?: string,"status"?: Database["public"]['Enums']["in_between_pot_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "in_between_pots_closed_by_fkey"
      columns: ["closed_by"]
isOneToOne: false
      referencedRelation: "room_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "in_between_pots_opened_by_fkey"
      columns: ["opened_by"]
isOneToOne: false
      referencedRelation: "room_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "in_between_pots_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "game_sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"in_between_seats": {
                  Row: {
                    "created_at": string,"is_in_current_pot": boolean,"session_id": string,"session_participant_id": string,"turn_order": number,"wants_next_pot": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"is_in_current_pot"?: boolean,"session_id": string,"session_participant_id": string,"turn_order": number,"wants_next_pot"?: boolean
                  }
                  Update: {
                    "created_at"?: string,"is_in_current_pot"?: boolean,"session_id"?: string,"session_participant_id"?: string,"turn_order"?: number,"wants_next_pot"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "in_between_seats_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "game_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "in_between_seats_session_participant_id_fkey"
      columns: ["session_participant_id"]
isOneToOne: true
      referencedRelation: "session_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "in_between_seats_session_participant_id_fkey"
      columns: ["session_participant_id"]
isOneToOne: true
      referencedRelation: "v_session_balances"
      referencedColumns: ["session_participant_id"]
    },{
      foreignKeyName: "in_between_seats_session_participant_id_fkey"
      columns: ["session_participant_id"]
isOneToOne: true
      referencedRelation: "v_session_standings"
      referencedColumns: ["session_participant_id"]
    }
                  ]
                },"in_between_sessions": {
                  Row: {
                    "auto_refill": boolean,"created_at": string,"current_turn_participant_id": string | null,"ended_at": string | null,"refill_cents": number,"session_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auto_refill"?: boolean,"created_at"?: string,"current_turn_participant_id"?: string | null,"ended_at"?: string | null,"refill_cents": number,"session_id": string
                  }
                  Update: {
                    "auto_refill"?: boolean,"created_at"?: string,"current_turn_participant_id"?: string | null,"ended_at"?: string | null,"refill_cents"?: number,"session_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "in_between_sessions_current_turn_participant_id_fkey"
      columns: ["current_turn_participant_id"]
isOneToOne: false
      referencedRelation: "session_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "in_between_sessions_current_turn_participant_id_fkey"
      columns: ["current_turn_participant_id"]
isOneToOne: false
      referencedRelation: "v_session_balances"
      referencedColumns: ["session_participant_id"]
    },{
      foreignKeyName: "in_between_sessions_current_turn_participant_id_fkey"
      columns: ["current_turn_participant_id"]
isOneToOne: false
      referencedRelation: "v_session_standings"
      referencedColumns: ["session_participant_id"]
    },{
      foreignKeyName: "in_between_sessions_session_id_fkey"
      columns: ["session_id"]
isOneToOne: true
      referencedRelation: "game_sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"in_between_turns": {
                  Row: {
                    "action": Database["public"]['Enums']["in_between_turn_action"],"bet_cents": number | null,"created_at": string,"created_by": string | null,"entry_id": string | null,"id": string,"idempotency_key": string,"pot_id": string,"reversed_at": string | null,"session_id": string,"session_participant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": Database["public"]['Enums']["in_between_turn_action"],"bet_cents"?: number | null,"created_at"?: string,"created_by"?: string | null,"entry_id"?: string | null,"id"?: string,"idempotency_key"?: string,"pot_id": string,"reversed_at"?: string | null,"session_id": string,"session_participant_id": string
                  }
                  Update: {
                    "action"?: Database["public"]['Enums']["in_between_turn_action"],"bet_cents"?: number | null,"created_at"?: string,"created_by"?: string | null,"entry_id"?: string | null,"id"?: string,"idempotency_key"?: string,"pot_id"?: string,"reversed_at"?: string | null,"session_id"?: string,"session_participant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "in_between_turns_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "room_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "in_between_turns_entry_id_fkey"
      columns: ["entry_id"]
isOneToOne: false
      referencedRelation: "in_between_pot_entries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "in_between_turns_pot_id_fkey"
      columns: ["pot_id"]
isOneToOne: false
      referencedRelation: "in_between_pots"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "in_between_turns_pot_id_fkey"
      columns: ["pot_id"]
isOneToOne: false
      referencedRelation: "v_in_between_pot_totals"
      referencedColumns: ["pot_id"]
    },{
      foreignKeyName: "in_between_turns_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "game_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "in_between_turns_session_participant_id_fkey"
      columns: ["session_participant_id"]
isOneToOne: false
      referencedRelation: "session_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "in_between_turns_session_participant_id_fkey"
      columns: ["session_participant_id"]
isOneToOne: false
      referencedRelation: "v_session_balances"
      referencedColumns: ["session_participant_id"]
    },{
      foreignKeyName: "in_between_turns_session_participant_id_fkey"
      columns: ["session_participant_id"]
isOneToOne: false
      referencedRelation: "v_session_standings"
      referencedColumns: ["session_participant_id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_url": string | null,"bio": string | null,"created_at": string,"display_name": string,"id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"bio"?: string | null,"created_at"?: string,"display_name": string,"id": string,"updated_at"?: string
                  }
                  Update: {
                    "avatar_url"?: string | null,"bio"?: string | null,"created_at"?: string,"display_name"?: string,"id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"room_participants": {
                  Row: {
                    "avatar_url": string | null,"claimed_at": string | null,"claimed_by": string | null,"display_name": string,"id": string,"is_guest": boolean,"joined_at": string,"removed_at": string | null,"role": string,"room_id": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"claimed_at"?: string | null,"claimed_by"?: string | null,"display_name": string,"id"?: string,"is_guest"?: boolean,"joined_at"?: string,"removed_at"?: string | null,"role"?: string,"room_id": string,"user_id"?: string | null
                  }
                  Update: {
                    "avatar_url"?: string | null,"claimed_at"?: string | null,"claimed_by"?: string | null,"display_name"?: string,"id"?: string,"is_guest"?: boolean,"joined_at"?: string,"removed_at"?: string | null,"role"?: string,"room_id"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "room_participants_claimed_by_fkey"
      columns: ["claimed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "room_participants_claimed_by_fkey"
      columns: ["claimed_by"]
isOneToOne: false
      referencedRelation: "v_profile_stats"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "room_participants_room_id_fkey"
      columns: ["room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    }
                  ]
                },"room_secrets": {
                  Row: {
                    "password_hash": string,"room_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "password_hash": string,"room_id": string
                  }
                  Update: {
                    "password_hash"?: string,"room_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "room_secrets_room_id_fkey"
      columns: ["room_id"]
isOneToOne: true
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    }
                  ]
                },"rooms": {
                  Row: {
                    "closed_at": string | null,"code": string,"created_at": string,"currency_symbol": string,"game_type": Database["public"]['Enums']["game_type"],"id": string,"max_players": number | null,"name": string,"owner_id": string,"pot_refill_cents": number | null,"starting_balance_cents": number,"status": Database["public"]['Enums']["room_status"],"visibility": Database["public"]['Enums']["room_visibility"]
                  }
                  ComputedFields: never
                  Insert: {
                    "closed_at"?: string | null,"code": string,"created_at"?: string,"currency_symbol"?: string,"game_type"?: Database["public"]['Enums']["game_type"],"id"?: string,"max_players"?: number | null,"name": string,"owner_id": string,"pot_refill_cents"?: number | null,"starting_balance_cents"?: number,"status"?: Database["public"]['Enums']["room_status"],"visibility"?: Database["public"]['Enums']["room_visibility"]
                  }
                  Update: {
                    "closed_at"?: string | null,"code"?: string,"created_at"?: string,"currency_symbol"?: string,"game_type"?: Database["public"]['Enums']["game_type"],"id"?: string,"max_players"?: number | null,"name"?: string,"owner_id"?: string,"pot_refill_cents"?: number | null,"starting_balance_cents"?: number,"status"?: Database["public"]['Enums']["room_status"],"visibility"?: Database["public"]['Enums']["room_visibility"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "rooms_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rooms_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "v_profile_stats"
      referencedColumns: ["user_id"]
    }
                  ]
                },"round_entry_corrections": {
                  Row: {
                    "corrected_by": string | null,"created_at": string,"entry_id": string,"id": string,"new_manual_net_cents": number | null,"new_net_cents": number,"new_result_type": Database["public"]['Enums']["round_result_type"],"previous_manual_net_cents": number | null,"previous_net_cents": number | null,"previous_result_type": Database["public"]['Enums']["round_result_type"] | null,"previous_status": Database["public"]['Enums']["round_entry_status"] | null,"reason": string,"round_id": string,"session_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "corrected_by"?: string | null,"created_at"?: string,"entry_id": string,"id"?: string,"new_manual_net_cents"?: number | null,"new_net_cents": number,"new_result_type": Database["public"]['Enums']["round_result_type"],"previous_manual_net_cents"?: number | null,"previous_net_cents"?: number | null,"previous_result_type"?: Database["public"]['Enums']["round_result_type"] | null,"previous_status"?: Database["public"]['Enums']["round_entry_status"] | null,"reason"?: string,"round_id": string,"session_id": string
                  }
                  Update: {
                    "corrected_by"?: string | null,"created_at"?: string,"entry_id"?: string,"id"?: string,"new_manual_net_cents"?: number | null,"new_net_cents"?: number,"new_result_type"?: Database["public"]['Enums']["round_result_type"],"previous_manual_net_cents"?: number | null,"previous_net_cents"?: number | null,"previous_result_type"?: Database["public"]['Enums']["round_result_type"] | null,"previous_status"?: Database["public"]['Enums']["round_entry_status"] | null,"reason"?: string,"round_id"?: string,"session_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "round_entry_corrections_corrected_by_fkey"
      columns: ["corrected_by"]
isOneToOne: false
      referencedRelation: "room_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "round_entry_corrections_entry_id_fkey"
      columns: ["entry_id"]
isOneToOne: false
      referencedRelation: "round_player_entries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "round_entry_corrections_round_id_fkey"
      columns: ["round_id"]
isOneToOne: false
      referencedRelation: "game_rounds"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "round_entry_corrections_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "game_sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"round_player_entries": {
                  Row: {
                    "bet_carried_forward": boolean,"bet_cents": number | null,"bet_submitted_at": string | null,"created_at": string,"id": string,"manual_net_cents": number | null,"net_cents": number | null,"participant_id": string,"result_submitted_at": string | null,"result_type": Database["public"]['Enums']["round_result_type"] | null,"revision": number,"round_id": string,"session_id": string,"status": Database["public"]['Enums']["round_entry_status"],"updated_at": string,"verified_at": string | null,"verified_by": string | null,"voided_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bet_carried_forward"?: boolean,"bet_cents"?: number | null,"bet_submitted_at"?: string | null,"created_at"?: string,"id"?: string,"manual_net_cents"?: number | null,"net_cents"?: number | null,"participant_id": string,"result_submitted_at"?: string | null,"result_type"?: Database["public"]['Enums']["round_result_type"] | null,"revision"?: number,"round_id": string,"session_id": string,"status"?: Database["public"]['Enums']["round_entry_status"],"updated_at"?: string,"verified_at"?: string | null,"verified_by"?: string | null,"voided_at"?: string | null
                  }
                  Update: {
                    "bet_carried_forward"?: boolean,"bet_cents"?: number | null,"bet_submitted_at"?: string | null,"created_at"?: string,"id"?: string,"manual_net_cents"?: number | null,"net_cents"?: number | null,"participant_id"?: string,"result_submitted_at"?: string | null,"result_type"?: Database["public"]['Enums']["round_result_type"] | null,"revision"?: number,"round_id"?: string,"session_id"?: string,"status"?: Database["public"]['Enums']["round_entry_status"],"updated_at"?: string,"verified_at"?: string | null,"verified_by"?: string | null,"voided_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "round_player_entries_round_fk"
      columns: ["round_id","session_id"]
isOneToOne: false
      referencedRelation: "game_rounds"
      referencedColumns: ["id","session_id"]
    },{
      foreignKeyName: "round_player_entries_seat_fk"
      columns: ["participant_id","session_id"]
isOneToOne: false
      referencedRelation: "session_participants"
      referencedColumns: ["id","session_id"]
    },{
      foreignKeyName: "round_player_entries_seat_fk"
      columns: ["participant_id","session_id"]
isOneToOne: false
      referencedRelation: "v_session_balances"
      referencedColumns: ["session_participant_id","session_id"]
    },{
      foreignKeyName: "round_player_entries_seat_fk"
      columns: ["participant_id","session_id"]
isOneToOne: false
      referencedRelation: "v_session_standings"
      referencedColumns: ["session_participant_id","session_id"]
    },{
      foreignKeyName: "round_player_entries_verified_by_fkey"
      columns: ["verified_by"]
isOneToOne: false
      referencedRelation: "room_participants"
      referencedColumns: ["id"]
    }
                  ]
                },"session_participants": {
                  Row: {
                    "created_at": string,"final_balance_cents": number | null,"id": string,"participant_id": string,"session_id": string,"starting_balance_cents": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"final_balance_cents"?: number | null,"id"?: string,"participant_id": string,"session_id": string,"starting_balance_cents"?: number
                  }
                  Update: {
                    "created_at"?: string,"final_balance_cents"?: number | null,"id"?: string,"participant_id"?: string,"session_id"?: string,"starting_balance_cents"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_participants_participant_id_fkey"
      columns: ["participant_id"]
isOneToOne: false
      referencedRelation: "room_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "session_participants_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "game_sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"settlement_transfers": {
                  Row: {
                    "amount_cents": number,"created_at": string,"from_participant_id": string,"id": string,"settlement_id": string,"to_participant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"created_at"?: string,"from_participant_id": string,"id"?: string,"settlement_id": string,"to_participant_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"created_at"?: string,"from_participant_id"?: string,"id"?: string,"settlement_id"?: string,"to_participant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "settlement_transfers_from_participant_id_fkey"
      columns: ["from_participant_id"]
isOneToOne: false
      referencedRelation: "session_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "settlement_transfers_from_participant_id_fkey"
      columns: ["from_participant_id"]
isOneToOne: false
      referencedRelation: "v_session_balances"
      referencedColumns: ["session_participant_id"]
    },{
      foreignKeyName: "settlement_transfers_from_participant_id_fkey"
      columns: ["from_participant_id"]
isOneToOne: false
      referencedRelation: "v_session_standings"
      referencedColumns: ["session_participant_id"]
    },{
      foreignKeyName: "settlement_transfers_settlement_id_fkey"
      columns: ["settlement_id"]
isOneToOne: false
      referencedRelation: "settlements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "settlement_transfers_to_participant_id_fkey"
      columns: ["to_participant_id"]
isOneToOne: false
      referencedRelation: "session_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "settlement_transfers_to_participant_id_fkey"
      columns: ["to_participant_id"]
isOneToOne: false
      referencedRelation: "v_session_balances"
      referencedColumns: ["session_participant_id"]
    },{
      foreignKeyName: "settlement_transfers_to_participant_id_fkey"
      columns: ["to_participant_id"]
isOneToOne: false
      referencedRelation: "v_session_standings"
      referencedColumns: ["session_participant_id"]
    }
                  ]
                },"settlements": {
                  Row: {
                    "created_at": string,"id": string,"individual_debts": NonNullable<Json>,"session_id": string,"total_cents": number,"transfer_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"individual_debts"?: NonNullable<Json>,"session_id": string,"total_cents"?: number,"transfer_count"?: number
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"individual_debts"?: NonNullable<Json>,"session_id"?: string,"total_cents"?: number,"transfer_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "settlements_session_id_fkey"
      columns: ["session_id"]
isOneToOne: true
      referencedRelation: "game_sessions"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "v_in_between_player_balances": {
                  Row: {
                    "avatar_url": string | null,"display_name": string,"is_guest": boolean,"is_in_current_pot": boolean,"net_cents": number | null,"paid_cents": number | null,"room_participant_id": string,"session_id": string,"session_participant_id": string,"turn_order": number,"user_id": string | null,"wants_next_pot": boolean,"won_cents": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "in_between_seats_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "game_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "in_between_seats_session_participant_id_fkey"
      columns: ["session_participant_id"]
isOneToOne: true
      referencedRelation: "session_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "in_between_seats_session_participant_id_fkey"
      columns: ["session_participant_id"]
isOneToOne: true
      referencedRelation: "v_session_balances"
      referencedColumns: ["session_participant_id"]
    },{
      foreignKeyName: "in_between_seats_session_participant_id_fkey"
      columns: ["session_participant_id"]
isOneToOne: true
      referencedRelation: "v_session_standings"
      referencedColumns: ["session_participant_id"]
    },{
      foreignKeyName: "session_participants_participant_id_fkey"
      columns: ["room_participant_id"]
isOneToOne: false
      referencedRelation: "room_participants"
      referencedColumns: ["id"]
    }
                  ]
                },"v_in_between_pot_totals": {
                  Row: {
                    "bet_count": number | null,"closed_at": string | null,"contributor_count": number | null,"has_bets": boolean | null,"opened_at": string,"opened_reason": string,"pot_cents": number | null,"pot_id": string,"pot_number": number,"session_id": string,"status": Database["public"]['Enums']["in_between_pot_status"]
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "in_between_pots_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "game_sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"v_leaderboard_stats": {
                  Row: {
                    "avatar_url": string | null,"currency_symbol": string,"display_name": string | null,"is_guest": boolean | null,"losses": number | null,"net_cents": number | null,"sessions_played": number | null,"total_losses_cents": number | null,"total_winnings_cents": number | null,"user_id": string | null,"wins": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_profile_stats": {
                  Row: {
                    "avatar_url": string | null,"display_name": string,"losses": number | null,"net_cents": number | null,"sessions_played": number | null,"total_losses_cents": number | null,"total_winnings_cents": number | null,"user_id": string,"wins": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_session_balances": {
                  Row: {
                    "balance_cents": number | null,"room_participant_id": string,"session_id": string,"session_participant_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "session_participants_participant_id_fkey"
      columns: ["room_participant_id"]
isOneToOne: false
      referencedRelation: "room_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "session_participants_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "game_sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"v_session_standings": {
                  Row: {
                    "avatar_url": string | null,"balance_cents": number | null,"display_name": string,"ended_at": string | null,"is_guest": boolean,"participant_id": string,"room_id": string,"session_id": string,"session_participant_id": string,"session_status": Database["public"]['Enums']["session_status"],"started_at": string,"starting_balance_cents": number,"user_id": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "room_participants_room_id_fkey"
      columns: ["room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "session_participants_participant_id_fkey"
      columns: ["participant_id"]
isOneToOne: false
      referencedRelation: "room_participants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "session_participants_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "game_sessions"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "adjust_in_between_pot":
{ Args: { "p_amount_cents": number,"p_direction": number,"p_idempotency_key"?: string,"p_note"?: string,"p_session_id": string,"p_session_participant_id": string }; Returns: string
                           },
"assign_dealer":
{ Args: { "p_dealer_participant_id": string,"p_session_id": string }; Returns: {
              "betting_locked_at": string | null,
"created_by": string | null,
"dealer_participant_id": string,
"ended_at": string | null,
"finalization_key": string | null,
"finalized_at": string | null,
"finalized_by": string | null,
"id": string,
"max_bet_cents": number,
"min_bet_cents": number,
"next_round_id": string | null,
"round_number": number,
"session_id": string,
"started_at": string,
"status": Database["public"]['Enums']["round_status"]
            }
                          SetofOptions: {
        from: "*"
        to: "game_rounds"
        isOneToOne: true
        isSetofReturn: false
      } },
"cancel_friend_request":
{ Args: { "p_request_id": string }; Returns: undefined
                           },
"cancel_session":
{ Args: { "p_session_id": string }; Returns: undefined
                           },
"close_room":
{ Args: { "p_room_id": string }; Returns: undefined
                           },
"collect_in_between_pot":
{ Args: { "p_idempotency_key"?: string,"p_session_id": string }; Returns: string
                           },
"complete_blackjack_session":
{ Args: { "p_individual_debts": Json,"p_optimized_transfers": Json,"p_session_id": string }; Returns: string
                           },
"complete_session":
{ Args: { "p_individual_debts": Json,"p_optimized_transfers": Json,"p_session_id": string }; Returns: string
                           },
"correct_round_entry":
{ Args: { "p_entry_id": string,"p_expected_revision"?: number,"p_manual_net_cents"?: number,"p_reason"?: string,"p_result_type": Database["public"]['Enums']["round_result_type"] }; Returns: {
              "bet_carried_forward": boolean,
"bet_cents": number | null,
"bet_submitted_at": string | null,
"created_at": string,
"id": string,
"manual_net_cents": number | null,
"net_cents": number | null,
"participant_id": string,
"result_submitted_at": string | null,
"result_type": Database["public"]['Enums']["round_result_type"] | null,
"revision": number,
"round_id": string,
"session_id": string,
"status": Database["public"]['Enums']["round_entry_status"],
"updated_at": string,
"verified_at": string | null,
"verified_by": string | null,
"voided_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "round_player_entries"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_in_between_room":
{ Args: { "p_code": string,"p_currency_symbol": string,"p_max_players": number,"p_name": string,"p_password_hash"?: string,"p_pot_refill_cents": number,"p_visibility": Database["public"]['Enums']["room_visibility"] }; Returns: {
              "closed_at": string | null,
"code": string,
"created_at": string,
"currency_symbol": string,
"game_type": Database["public"]['Enums']["game_type"],
"id": string,
"max_players": number | null,
"name": string,
"owner_id": string,
"pot_refill_cents": number | null,
"starting_balance_cents": number,
"status": Database["public"]['Enums']["room_status"],
"visibility": Database["public"]['Enums']["room_visibility"]
            }
                          SetofOptions: {
        from: "*"
        to: "rooms"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_room":
{ Args: { "p_code": string,"p_currency_symbol": string,"p_max_players": number,"p_name": string,"p_password_hash"?: string,"p_starting_balance_cents": number,"p_visibility": Database["public"]['Enums']["room_visibility"] }; Returns: {
              "closed_at": string | null,
"code": string,
"created_at": string,
"currency_symbol": string,
"game_type": Database["public"]['Enums']["game_type"],
"id": string,
"max_players": number | null,
"name": string,
"owner_id": string,
"pot_refill_cents": number | null,
"starting_balance_cents": number,
"status": Database["public"]['Enums']["room_status"],
"visibility": Database["public"]['Enums']["room_visibility"]
            }
                          SetofOptions: {
        from: "*"
        to: "rooms"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_room_internal":
{ Args: { "p_code": string,"p_currency_symbol": string,"p_game_type": Database["public"]['Enums']["game_type"],"p_max_players": number,"p_name": string,"p_password_hash": string,"p_pot_refill_cents": number,"p_starting_balance_cents": number,"p_visibility": Database["public"]['Enums']["room_visibility"] }; Returns: {
              "closed_at": string | null,
"code": string,
"created_at": string,
"currency_symbol": string,
"game_type": Database["public"]['Enums']["game_type"],
"id": string,
"max_players": number | null,
"name": string,
"owner_id": string,
"pot_refill_cents": number | null,
"starting_balance_cents": number,
"status": Database["public"]['Enums']["room_status"],
"visibility": Database["public"]['Enums']["room_visibility"]
            }
                          SetofOptions: {
        from: "*"
        to: "rooms"
        isOneToOne: true
        isSetofReturn: false
      } },
"end_dealer_round":
{ Args: { "p_session_id": string }; Returns: undefined
                           },
"end_in_between_game":
{ Args: { "p_idempotency_key"?: string,"p_individual_debts": Json,"p_optimized_transfers": Json,"p_session_id": string }; Returns: string
                           },
"finalize_blackjack_round":
{ Args: { "p_allow_incomplete"?: boolean,"p_idempotency_key": string,"p_round_id": string }; Returns: string
                           },
"get_leaderboard":
{ Args: { "p_currency"?: string,"p_scope"?: string }; Returns: {
              "avatar_url": string,"display_name": string,"net_cents": number,"rank_position": number,"sessions_played": number,"total_losses_cents": number,"total_winnings_cents": number,"user_id": string,"win_rate": number,"wins": number
            }[]
                           },
"in_between_advance_turn":
{ Args: { "p_after_session_participant_id": string,"p_session_id": string }; Returns: string
                           },
"in_between_open_pot":
{ Args: { "p_actor"?: string,"p_idempotency_key": string,"p_reason": string,"p_session_id": string }; Returns: string
                           },
"in_between_pot_cents":
{ Args: { "p_pot_id": string }; Returns: number
                           },
"in_between_pot_has_bets":
{ Args: { "p_pot_id": string }; Returns: boolean
                           },
"is_in_between_host":
{ Args: { "p_session_id": string }; Returns: boolean
                           },
"is_room_member":
{ Args: { "p_room_id": string }; Returns: boolean
                           },
"is_round_dealer":
{ Args: { "p_round_id": string }; Returns: boolean
                           },
"is_session_member":
{ Args: { "p_session_id": string }; Returns: boolean
                           },
"is_session_operator":
{ Args: { "p_session_id": string }; Returns: boolean
                           },
"join_room_as_user":
{ Args: { "p_guest_avatar"?: string,"p_guest_name"?: string,"p_is_guest": boolean,"p_room_id": string,"p_user_id": string }; Returns: {
              "avatar_url": string | null,
"claimed_at": string | null,
"claimed_by": string | null,
"display_name": string,
"id": string,
"is_guest": boolean,
"joined_at": string,
"removed_at": string | null,
"role": string,
"room_id": string,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "room_participants"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_in_between_bet":
{ Args: { "p_amount_cents": number,"p_idempotency_key"?: string,"p_outcome": string,"p_session_id": string,"p_session_participant_id": string }; Returns: string
                           },
"record_transaction":
{ Args: { "p_amount_cents": number,"p_from_participant_id": string,"p_idempotency_key"?: string,"p_kind"?: Database["public"]['Enums']["transaction_kind"],"p_note"?: string,"p_session_id": string,"p_to_participant_id": string }; Returns: {
              "amount_cents": number,
"created_at": string,
"created_by": string | null,
"from_participant_id": string,
"from_round_guard": string | null,
"id": string,
"idempotency_key": string,
"kind": Database["public"]['Enums']["transaction_kind"],
"note": string | null,
"reversal_of": string | null,
"reversed_at": string | null,
"reversed_by": string | null,
"round_id": string,
"session_id": string,
"to_participant_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "game_transactions"
        isOneToOne: true
        isSetofReturn: false
      } },
"remove_friend":
{ Args: { "p_friend_id": string }; Returns: undefined
                           },
"remove_participant":
{ Args: { "p_participant_id": string }; Returns: undefined
                           },
"reorder_in_between_seats":
{ Args: { "p_session_id": string,"p_session_participant_ids": (string)[] }; Returns: undefined
                           },
"respond_friend_request":
{ Args: { "p_accept": boolean,"p_request_id": string }; Returns: undefined
                           },
"reverse_transaction":
{ Args: { "p_idempotency_key"?: string,"p_reason"?: string,"p_transaction_id": string }; Returns: {
              "amount_cents": number,
"created_at": string,
"created_by": string | null,
"from_participant_id": string,
"from_round_guard": string | null,
"id": string,
"idempotency_key": string,
"kind": Database["public"]['Enums']["transaction_kind"],
"note": string | null,
"reversal_of": string | null,
"reversed_at": string | null,
"reversed_by": string | null,
"round_id": string,
"session_id": string,
"to_participant_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "game_transactions"
        isOneToOne: true
        isSetofReturn: false
      } },
"round_result_net_cents":
{ Args: { "p_bet_cents": number,"p_manual_net_cents"?: number,"p_max_bet_cents"?: number,"p_result_type": Database["public"]['Enums']["round_result_type"] }; Returns: number
                           },
"send_friend_request":
{ Args: { "p_addressee_id": string }; Returns: string
                           },
"set_in_between_participation":
{ Args: { "p_session_id": string,"p_session_participant_id": string,"p_sit_out": boolean }; Returns: undefined
                           },
"set_in_between_turn":
{ Args: { "p_session_id": string,"p_session_participant_id": string }; Returns: undefined
                           },
"set_round_bet_limits":
{ Args: { "p_max_bet_cents": number,"p_min_bet_cents": number,"p_round_id": string }; Returns: {
              "betting_locked_at": string | null,
"created_by": string | null,
"dealer_participant_id": string,
"ended_at": string | null,
"finalization_key": string | null,
"finalized_at": string | null,
"finalized_by": string | null,
"id": string,
"max_bet_cents": number,
"min_bet_cents": number,
"next_round_id": string | null,
"round_number": number,
"session_id": string,
"started_at": string,
"status": Database["public"]['Enums']["round_status"]
            }
                          SetofOptions: {
        from: "*"
        to: "game_rounds"
        isOneToOne: true
        isSetofReturn: false
      } },
"share_in_between_pot":
{ Args: { "p_idempotency_key"?: string,"p_session_id": string }; Returns: undefined
                           },
"skip_in_between_turn":
{ Args: { "p_idempotency_key"?: string,"p_session_id": string }; Returns: string
                           },
"start_in_between_session":
{ Args: { "p_room_id": string }; Returns: string
                           },
"start_session":
{ Args: { "p_dealer_participant_id"?: string,"p_room_id": string }; Returns: string
                           },
"submit_round_bet":
{ Args: { "p_bet_cents": number,"p_entry_id": string,"p_expected_revision"?: number }; Returns: {
              "bet_carried_forward": boolean,
"bet_cents": number | null,
"bet_submitted_at": string | null,
"created_at": string,
"id": string,
"manual_net_cents": number | null,
"net_cents": number | null,
"participant_id": string,
"result_submitted_at": string | null,
"result_type": Database["public"]['Enums']["round_result_type"] | null,
"revision": number,
"round_id": string,
"session_id": string,
"status": Database["public"]['Enums']["round_entry_status"],
"updated_at": string,
"verified_at": string | null,
"verified_by": string | null,
"voided_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "round_player_entries"
        isOneToOne: true
        isSetofReturn: false
      } },
"submit_round_result":
{ Args: { "p_entry_id": string,"p_expected_revision"?: number,"p_manual_net_cents"?: number,"p_result_type": Database["public"]['Enums']["round_result_type"] }; Returns: {
              "bet_carried_forward": boolean,
"bet_cents": number | null,
"bet_submitted_at": string | null,
"created_at": string,
"id": string,
"manual_net_cents": number | null,
"net_cents": number | null,
"participant_id": string,
"result_submitted_at": string | null,
"result_type": Database["public"]['Enums']["round_result_type"] | null,
"revision": number,
"round_id": string,
"session_id": string,
"status": Database["public"]['Enums']["round_entry_status"],
"updated_at": string,
"verified_at": string | null,
"verified_by": string | null,
"voided_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "round_player_entries"
        isOneToOne: true
        isSetofReturn: false
      } },
"undo_last_in_between_turn":
{ Args: { "p_session_id": string }; Returns: undefined
                           },
"verify_all_round_results":
{ Args: { "p_round_id": string }; Returns: number
                           },
"verify_round_entry":
{ Args: { "p_entry_id": string,"p_expected_revision"?: number }; Returns: {
              "bet_carried_forward": boolean,
"bet_cents": number | null,
"bet_submitted_at": string | null,
"created_at": string,
"id": string,
"manual_net_cents": number | null,
"net_cents": number | null,
"participant_id": string,
"result_submitted_at": string | null,
"result_type": Database["public"]['Enums']["round_result_type"] | null,
"revision": number,
"round_id": string,
"session_id": string,
"status": Database["public"]['Enums']["round_entry_status"],
"updated_at": string,
"verified_at": string | null,
"verified_by": string | null,
"voided_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "round_player_entries"
        isOneToOne: true
        isSetofReturn: false
      } }
          }
          Enums: {
            "friendship_request_status": "pending"|"accepted"|"rejected"|"cancelled","game_type": "blackjack"|"in_between","in_between_entry_kind": "refill"|"bet_loss"|"deposit"|"bet_win"|"share"|"refund"|"withdrawal"|"reversal","in_between_pot_status": "active"|"closed","in_between_turn_action": "win"|"lose"|"skip","room_status": "open"|"closed","room_visibility": "private"|"public","round_entry_status": "awaiting_bet"|"bet_placed"|"submitted"|"verified"|"corrected"|"voided","round_result_type": "win"|"lose"|"draw"|"blackjack"|"manual","round_status": "active"|"closed","session_status": "active"|"completed"|"cancelled","transaction_kind": "transfer"|"adjustment"|"reversal"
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
            "friendship_request_status": ["pending", "accepted", "rejected", "cancelled"],"game_type": ["blackjack", "in_between"],"in_between_entry_kind": ["refill", "bet_loss", "deposit", "bet_win", "share", "refund", "withdrawal", "reversal"],"in_between_pot_status": ["active", "closed"],"in_between_turn_action": ["win", "lose", "skip"],"room_status": ["open", "closed"],"room_visibility": ["private", "public"],"round_entry_status": ["awaiting_bet", "bet_placed", "submitted", "verified", "corrected", "voided"],"round_result_type": ["win", "lose", "draw", "blackjack", "manual"],"round_status": ["active", "closed"],"session_status": ["active", "completed", "cancelled"],"transaction_kind": ["transfer", "adjustment", "reversal"]
          }
        }
} as const
