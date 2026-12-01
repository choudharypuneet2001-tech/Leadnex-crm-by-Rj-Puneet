import type { SupabaseClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '@/lib/ai/admin-client';

export interface ManagedClinic {
  id: string;
  city: string;
  name: string;
  address: string;
  landmark?: string;
  google_maps_url: string;
  helpline: string;
  timings: string;
  is_active: boolean;
  display_order: number;
}

export const DEFAULT_CLINICS: ManagedClinic[] = [
  {
    id: 'clinic-jaipur',
    city: 'Jaipur',
    name: 'Jaipur (Head Office, Vaishali Nagar)',
    address: '45, हनुमान वाटिका, चित्रकूट मार्ग, टैगोर नगर, वैशाली नगर, जयपुर, राजस्थान 302021',
    landmark: 'चित्रकूट मार्ग, वैशाली नगर',
    google_maps_url: 'https://maps.google.com/?q=Gynocci+Tagore+Nagar+Vaishali+Nagar+Jaipur',
    helpline: '+91 93524 93700',
    timings: '10:00 AM - 6:30 PM (सभी 7 दिन खुला / Open all 7 days)',
    is_active: true,
    display_order: 1,
  },
  {
    id: 'clinic-delhi',
    city: 'Delhi',
    name: 'Delhi (Rajouri Garden)',
    address: 'Ground Floor, A-11, Block A2, Near Metro Pillar No. 388, Rajouri Garden, New Delhi 110027',
    landmark: 'Metro Pillar No. 388 के पास, राजौरी गार्डन',
    google_maps_url: 'https://maps.google.com/?q=Gynocci+Rajouri+Garden+New+Delhi',
    helpline: '+91 93524 93700',
    timings: '10:00 AM - 6:30 PM (Wednesday se Monday खुला — Tuesday बंद)',
    is_active: true,
    display_order: 2,
  },
  {
    id: 'clinic-lucknow',
    city: 'Lucknow',
    name: 'Lucknow (Gomti Nagar)',
    address: 'DLF MyPAD, 1st Floor (Titan Eye+ के ऊपर), Vibhuti Khand, Gomti Nagar, Lucknow 226010',
    landmark: 'Titan Eye+ के ऊपर, गोमती नगर',
    google_maps_url: 'https://maps.google.com/?q=Gynocci+DLF+MyPAD+Gomti+Nagar+Lucknow',
    helpline: '+91 93524 93700',
    timings: '10:00 AM - 6:30 PM (Wednesday se Monday खुला — Tuesday बंद)',
    is_active: true,
    display_order: 3,
  },
  {
    id: 'clinic-amritsar',
    city: 'Amritsar',
    name: 'Amritsar (Ranjit Avenue)',
    address: 'SCO 138, 2nd Floor, D Block, Ranjit Avenue, Amritsar, Punjab 143001',
    landmark: 'D Block, Ranjit Avenue',
    google_maps_url: 'https://maps.google.com/?q=Gynocci+Ranjit+Avenue+Amritsar',
    helpline: '+91 93524 93700',
    timings: '10:00 AM - 6:30 PM (Wednesday se Monday खुला — Tuesday बंद)',
    is_active: true,
    display_order: 4,
  },
  {
    id: 'clinic-ludhiana',
    city: 'Ludhiana',
    name: 'Ludhiana (Ferozepur Road)',
    address: '1st Floor, SCO 18, Feroze Gandhi Market / Ferozepur Road, Ludhiana, Punjab 141001',
    landmark: 'Feroze Gandhi Market, Ferozepur Road',
    google_maps_url: 'https://maps.google.com/?q=Gynocci+Ferozepur+Road+Ludhiana',
    helpline: '+91 93524 93700',
    timings: '10:00 AM - 6:30 PM (Wednesday se Monday खुला — Tuesday बंद)',
    is_active: true,
    display_order: 5,
  },
  {
    id: 'clinic-chandigarh',
    city: 'Chandigarh',
    name: 'Chandigarh (Sector 35-C)',
    address: 'SCO 441-442, 1st Floor, Sector 35-C, Chandigarh 160022',
    landmark: 'Sector 35-C Commercial Complex',
    google_maps_url: 'https://maps.google.com/?q=Gynocci+Sector+35C+Chandigarh',
    helpline: '+91 93524 93700',
    timings: '10:00 AM - 6:30 PM (Wednesday se Monday खुला — Tuesday बंद)',
    is_active: true,
    display_order: 6,
  },
  {
    id: 'clinic-indore',
    city: 'Indore',
    name: 'Indore (Vijay Nagar)',
    address: 'Shop No. 204, 2nd Floor, Opposite Mangal City Mall, Vijay Nagar, Indore 452010',
    landmark: 'Mangal City Mall के सामने, विजय नगर',
    google_maps_url: 'https://maps.google.com/?q=Gynocci+Vijay+Nagar+Indore',
    helpline: '+91 93524 93700',
    timings: '10:00 AM - 6:30 PM',
    is_active: true,
    display_order: 7,
  },
  {
    id: 'clinic-patna',
    city: 'Patna',
    name: 'Patna (Kankarbagh)',
    address: 'Plot No. B-14, Near Shivaji Park, Main Kankarbagh Road, Patna, Bihar 800020',
    landmark: 'Shivaji Park के पास, कंकड़बाग मेन रोड',
    google_maps_url: 'https://maps.google.com/?q=Gynocci+Kankarbagh+Patna',
    helpline: '+91 93524 93700',
    timings: '10:00 AM - 6:30 PM (Wednesday se Monday खुला — Tuesday बंद)',
    is_active: true,
    display_order: 8,
  },
  {
    id: 'clinic-rewari',
    city: 'Rewari',
    name: 'Rewari (Model Town)',
    address: 'Shop No. 12, 1st Floor, Brass Market / Model Town, Near Circular Road, Rewari, Haryana 123401',
    landmark: 'Brass Market / Model Town',
    google_maps_url: 'https://maps.google.com/?q=Gynocci+Model+Town+Rewari',
    helpline: '+91 93524 93700',
    timings: '10:00 AM - 6:30 PM (Wednesday se Monday खुला — Tuesday बंद)',
    is_active: true,
    display_order: 9,
  },
];

const CLINICS_CONFIG_KEY = '__gynocci_clinics_config__';

/**
 * Loads managed clinics for an account.
 * Checks dedicated clinics table first; falls back to custom_fields storage,
 * and seeds DEFAULT_CLINICS if uninitialized.
 */
export async function getManagedClinics(
  db: SupabaseClient,
  accountId: string
): Promise<ManagedClinic[]> {
  if (!accountId) return DEFAULT_CLINICS;

  try {
    // 1. Try querying dedicated 'clinics' table
    const { data: tableData, error: tableError } = await db
      .from('clinics')
      .select('*')
      .eq('account_id', accountId)
      .order('display_order', { ascending: true });

    if (!tableError && tableData && tableData.length > 0) {
      return tableData as ManagedClinic[];
    }

    // 2. Fall back to custom_fields storage
    const { data: configData, error: configError } = await db
      .from('custom_fields')
      .select('id, field_options')
      .eq('account_id', accountId)
      .eq('field_name', CLINICS_CONFIG_KEY)
      .maybeSingle();

    if (!configError && configData?.field_options?.clinics) {
      const stored = configData.field_options.clinics as ManagedClinic[];
      if (Array.isArray(stored) && stored.length > 0) {
        return stored.sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0));
      }
    }

    // 3. Uninitialized: seed DEFAULT_CLINICS into custom_fields storage
    try {
      await saveManagedClinics(db, accountId, DEFAULT_CLINICS);
    } catch (seedErr) {
      console.warn('[clinics-service] seed fallback notice:', seedErr);
    }

    return DEFAULT_CLINICS;
  } catch (err) {
    console.warn('[clinics-service] getManagedClinics notice:', err);
    return DEFAULT_CLINICS;
  }
}

/**
 * Saves the full list of clinics for an account.
 */
export async function saveManagedClinics(
  db: SupabaseClient,
  accountId: string,
  clinics: ManagedClinic[],
  userId?: string
): Promise<void> {
  if (!accountId) return;

  // Try saving into dedicated clinics table if present
  try {
    const { error: tableTestError } = await db.from('clinics').select('id').limit(1);
    if (!tableTestError) {
      // Upsert clinics rows
      for (const clinic of clinics) {
        await db.from('clinics').upsert({
          id: clinic.id.includes('-') && !clinic.id.startsWith('clinic-') ? clinic.id : undefined,
          account_id: accountId,
          city: clinic.city,
          name: clinic.name,
          address: clinic.address,
          landmark: clinic.landmark || null,
          google_maps_url: clinic.google_maps_url,
          helpline: clinic.helpline,
          timings: clinic.timings,
          is_active: clinic.is_active,
          display_order: clinic.display_order,
          updated_at: new Date().toISOString(),
        });
      }
    }
  } catch {
    // ignore if table doesn't exist
  }

  // Always sync into custom_fields storage for universal durability
  let client = db;
  try {
    const admin = supabaseAdmin();
    if (admin) client = admin;
  } catch {
    // fallback
  }

  const { data: existing } = await client
    .from('custom_fields')
    .select('id')
    .eq('account_id', accountId)
    .eq('field_name', CLINICS_CONFIG_KEY)
    .maybeSingle();

  if (existing?.id) {
    const { error: updateErr } = await client
      .from('custom_fields')
      .update({
        field_options: { clinics },
      })
      .eq('id', existing.id);
    if (updateErr) throw updateErr;
  } else {
    let validUserId: string | null = null;
    if (userId) {
      const { data: check } = await client
        .from('profiles')
        .select('user_id')
        .eq('user_id', userId)
        .maybeSingle();
      if (check?.user_id) validUserId = check.user_id;
    }

    if (!validUserId) {
      const { data: ownerProf } = await client
        .from('profiles')
        .select('user_id')
        .eq('account_id', accountId)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      validUserId = ownerProf?.user_id || null;
    }

    if (!validUserId) {
      const { data: anyProf } = await client
        .from('profiles')
        .select('user_id')
        .limit(1)
        .maybeSingle();
      validUserId = anyProf?.user_id || null;
    }

    const insertPayload: Record<string, any> = {
      account_id: accountId,
      field_name: CLINICS_CONFIG_KEY,
      field_type: 'json',
      field_options: { clinics },
    };
    if (validUserId) {
      insertPayload.user_id = validUserId;
    }

    const { error: insertErr } = await client
      .from('custom_fields')
      .insert(insertPayload);
    if (insertErr) throw insertErr;
  }
}
