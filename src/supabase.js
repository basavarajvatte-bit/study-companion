import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'sc-auth' },
});

export async function audit(action, entity, entity_id, meta = {}) {
  // Audit fail hone se main kaam nahi rukna chahiye
  try { await sb.from('sc_audit_logs').insert({ action, entity, entity_id, meta }); } catch {}
}

export function must({ data, error }) {
  if (error) throw new Error(error.message || 'Database error');
  return data;
}
