export type AnalyticsDateRangePreset =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | 'this_month'
  | 'all'
  | 'custom';

export interface DateRangeFilter {
  preset: AnalyticsDateRangePreset;
  from?: string; // ISO string
  to?: string;   // ISO string
}

export interface AdPerformanceItem {
  ad_name: string;
  ad_id: string | null;
  leads_count: number;
  bookings_count: number; // System Bookings confirmed in CRM
  website_bookings_count: number; // Bookings done on website
  conversion_rate: number; // 0 to 100 (system bookings / leads)
  website_conversion_rate: number; // 0 to 100 (website bookings / leads)
  top_concern: string;
  top_city: string;
  clinic_visits: number;
  video_consultations: number;
}

export interface HealthConcernItem {
  category: string;
  label_hi: string;
  count: number;
  percentage: number; // 0 to 100
  bookings_count: number;
  conversion_rate: number; // 0 to 100
  color: string;
}

export interface GenderStats {
  female_count: number;
  female_percentage: number;
  male_count: number;
  male_percentage: number;
  unknown_count: number;
  total: number;
}

export interface CityPerformanceItem {
  city: string;
  leads_count: number;
  bookings_count: number;
  conversion_rate: number;
  clinic_visits: number;
  video_consultations: number;
  has_clinic: boolean;
  clinic_name?: string;
}

export interface AiAdCreativeHook {
  title: string;
  angle: string;
  hook_hindi: string;
  body_hindi: string;
  recommended_cta: string;
  target_audience: string;
}

export interface AiAdRecommendation {
  winning_concern: string;
  winning_conversion_rate: number;
  high_intent_cities: string[];
  budget_advice: string;
  creative_hooks: AiAdCreativeHook[];
  summary: string;
}

export type LeadIntentStage =
  | 'ready_to_convert'   // 🔥 High Intent - Symptoms / Reports / Booking Details shared
  | 'fees_hesitation'    // ⚠️ Price / Fees Hesitation (High Convert)
  | 'clinic_opportunity' // 🏥 Clinic Visit Interest / Asked Clinic Location
  | 'awareness_only'     // 💡 General Info Only (Engaged without booking/symptom intent)
  | 'ad_click_no_reply'  // 👆 Ad Button Click Only (Zero follow-up reply after greeting)
  | 'booked';            // ✅ Booking Confirmed

export interface LeadAiAnalysis {
  intent_stage: LeadIntentStage;
  intent_label: string;
  intent_badge_color: string;
  dropout_reason: string;
  calling_pitch: string;
  urgency: 'high' | 'medium' | 'low';
  disease_cause?: string;
  disease_treatment?: string;
  video_recommendation?: string;
}

export interface AnalyticsLeadItem {
  id: string;
  contact_id?: string | null;
  created_at: string;
  first_message_at?: string;
  name: string;
  phone: string;
  city: string | null;
  gender: 'female' | 'male' | 'unknown';
  ad_name: string | null;
  ad_id: string | null;
  health_concern: string | null;
  concern_category: string;
  has_booking: boolean;
  booking_id: string | null;
  booking_query_id: string | null;
  booking_status: string | null;
  website_status?: 'done' | 'pending' | null;
  consultation_type: string | null;
  clinic_location: string | null;
  conversation_id: string | null;
  notes: string | null;
  tags?: string[];
  ai_analysis: LeadAiAnalysis;
}

export interface AnalyticsSummary {
  total_leads: number;
  total_bookings: number; // System Bookings (confirmed in CRM)
  website_bookings: number; // Website Bookings (marked Done on Website)
  website_conversion_rate: number; // % of total leads with website booking done
  conversion_rate: number;
  clinic_visits: number;
  video_consultations: number;
  meta_ad_leads: number;
  organic_leads: number;
  ready_to_convert_count: number;
  fees_hesitation_count: number;
  clinic_opportunity_count: number;
  awareness_only_count: number;
  ad_click_no_reply_count: number;
  high_convert_count: number;
  ad_performance: AdPerformanceItem[];
  health_concerns: HealthConcernItem[];
  gender_stats: GenderStats;
  top_cities: CityPerformanceItem[];
  ai_recommendations: AiAdRecommendation;
  leads: AnalyticsLeadItem[];
  date_range_label: string;
}
