import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { storage } from './local-storage';

// The project URL and publishable key are public by design (row-level security protects the data),
// so they ship as defaults. Override them with EXPO_PUBLIC_* variables for another project.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://svxmjsvymxaohoafcsbz.supabase.co';
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_w-SK6P9lPNIe1oNg9ucuZA_fBmeuDUB';

/**
 * Supabase client. The app still works fully on-device when signed out.
 */
export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: {
          storage: storage ?? undefined,
          autoRefreshToken: true,
          persistSession: true,
          // Web signs in from the emailed link; native apps use the 6-digit code instead.
          detectSessionInUrl: Platform.OS === 'web',
        },
      })
    : null;

if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
