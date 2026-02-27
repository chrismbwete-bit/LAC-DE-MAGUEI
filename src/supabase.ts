import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://odaksyrfoujnpzzoetew.supabase.co";
const supabaseAnonKey =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9kYWtzeXJmb3VqbnB6em9ldGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzA5NTI3OTAsImV4cCI6MjA4NjUyODc5MH0.8L8kBAQK_ITaSpPTde3G2dJBGfFRWCwiRDV5nu0YhZc";

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
export const isSupabaseReady = true;
export const SUPABASE_STORAGE_BUCKET = "shop-media";