// src/supabase.js
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// This creates the special 'supabase' object that you will use in your app
export const supabase = createClient(supabaseUrl, supabaseAnonKey)