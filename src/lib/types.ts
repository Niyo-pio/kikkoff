export type TrainingSlot = {
  slot_id: string
  session_name: string
  training_date: string
  starts_at: string
  duration_minutes: number
  capacity?: number
  location: string
  spots_left?: number
  club_id: string | null
  club_name: string | null
  playground_id: string | null
  playground_name: string | null
}

export type Club = {
  id: string
  name: string
}

export type Playground = {
  id: string
  name: string
  address: string
}

export type MemberFeedback = {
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

export type Testimonial = Pick<MemberFeedback, 'display_name' | 'message' | 'rating' | 'created_at'>

export type Booking = {
  id: string
  slot_id: string
  status: string
  created_at: string
  slot: {
    id: string
    training_date: string
    starts_at: string
    duration_minutes: number
    capacity: number
    location: string
    club_id: string | null
    playground_id: string | null
  }
}
