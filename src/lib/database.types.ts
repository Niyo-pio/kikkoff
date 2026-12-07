export type Database = {
  public: {
    Tables: {
      clubs: {
        Row: { id: string; name: string; created_at: string }
        Insert: { id?: string; name: string; created_at?: string }
        Update: { name?: string }
        Relationships: []
      }
      playgrounds: {
        Row: { id: string; name: string; address: string; created_at: string }
        Insert: { id?: string; name: string; address?: string; created_at?: string }
        Update: { name?: string; address?: string }
        Relationships: []
      }
      club_members: {
        Row: { club_id: string; member_id: string; created_at: string }
        Insert: { club_id: string; member_id: string; created_at?: string }
        Update: { club_id?: string; member_id?: string }
        Relationships: [
          {
            foreignKeyName: 'club_members_club_id_fkey'
            columns: ['club_id']
            isOneToOne: false
            referencedRelation: 'clubs'
            referencedColumns: ['id']
          },
        ]
      }
      member_feedback: {
        Row: {
          id: string
          member_id: string
          type: 'issue' | 'testimonial'
          message: string
          contact_email: string | null
          display_name: string | null
          rating: number | null
          status: 'new' | 'reviewed' | 'resolved' | 'published' | 'rejected'
          created_at: string
        }
        Insert: {
          id?: string
          member_id: string
          type: 'issue' | 'testimonial'
          message: string
          contact_email?: string | null
          display_name?: string | null
          rating?: number | null
          status?: 'new' | 'reviewed' | 'resolved' | 'published' | 'rejected'
          created_at?: string
        }
        Update: {
          status?: 'new' | 'reviewed' | 'resolved' | 'published' | 'rejected'
        }
        Relationships: []
      }
      training_slots: {
        Row: {
          id: string
          session_name: string
          training_date: string
          starts_at: string
          duration_minutes: number
          capacity: number
          location: string
          club_id: string | null
          playground_id: string | null
          created_at: string
        }
        Insert: {
          id?: string
          session_name?: string
          training_date: string
          starts_at: string
          duration_minutes?: number
          capacity?: number
          location?: string
          club_id?: string | null
          playground_id?: string | null
          created_at?: string
        }
        Update: {
          session_name?: string
          training_date?: string
          starts_at?: string
          duration_minutes?: number
          capacity?: number
          location?: string
          club_id?: string | null
          playground_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'training_slots_club_id_fkey'
            columns: ['club_id']
            isOneToOne: false
            referencedRelation: 'clubs'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'training_slots_playground_id_fkey'
            columns: ['playground_id']
            isOneToOne: false
            referencedRelation: 'playgrounds'
            referencedColumns: ['id']
          },
        ]
      }
      bookings: {
        Row: {
          id: string
          slot_id: string
          member_id: string
          status: string
          created_at: string
        }
        Insert: {
          id?: string
          slot_id: string
          member_id: string
          status?: string
          created_at?: string
        }
        Update: { status?: string }
        Relationships: [
          {
            foreignKeyName: 'bookings_slot_id_fkey'
            columns: ['slot_id']
            isOneToOne: false
            referencedRelation: 'training_slots'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: Record<string, never>
    Functions: {
      claim_club_admin: {
        Args: Record<string, never>
        Returns: boolean
      }
      club_admin_exists: {
        Args: Record<string, never>
        Returns: boolean
      }
      get_available_training_slots: {
        Args: Record<string, never>
        Returns: {
          slot_id: string
          session_name: string
          training_date: string
          starts_at: string
          duration_minutes: number
          capacity: number
          location: string
          spots_left: number
          club_id: string | null
          club_name: string | null
          playground_id: string | null
          playground_name: string | null
        }[]
      }
      book_training_slot: {
        Args: { p_slot_id: string }
        Returns: string
      }
      get_public_testimonials: {
        Args: Record<string, never>
        Returns: {
          display_name: string
          message: string
          rating: number
          created_at: string
        }[]
      }
      list_club_accounts: {
        Args: Record<string, never>
        Returns: {
          id: string
          email: string
          display_name: string
          role: string
          created_at: string
          last_sign_in_at: string | null
        }[]
      }
      set_club_member_admin: {
        Args: { target_id: string; make_admin: boolean }
        Returns: boolean
      }
      cancel_booking: {
        Args: { p_booking_id: string }
        Returns: boolean
      }
      change_booking: {
        Args: { p_booking_id: string; p_new_slot_id: string }
        Returns: boolean
      }
      list_upcoming_bookings: {
        Args: Record<string, never>
        Returns: {
          booking_id: string
          member_id: string
          member_name: string
          member_email: string
          slot_id: string
          training_date: string
          starts_at: string
          duration_minutes: number
          location: string
          club_name: string | null
          playground_name: string | null
        }[]
      }
      remove_club_member: {
        Args: { target_id: string }
        Returns: boolean
      }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
