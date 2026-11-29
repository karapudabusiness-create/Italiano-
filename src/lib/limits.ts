import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useApp } from './store';

export interface UserLimits {
  minutes: number;
  /** null = bez limitu (administrator) */
  ai_tokens: number | null;
  tts_chars: number | null;
  used_tokens: number;
  used_chars: number;
}

/** Dzisiejsze limity AI i naturalnego głosu (wyliczane na serwerze z deklarowanego czasu nauki) */
export function useLimits(refreshKey: unknown = 0) {
  const session = useApp((s) => s.session);
  const [lim, setLim] = useState<UserLimits | null>(null);
  useEffect(() => {
    if (!supabase || !session) return;
    let alive = true;
    supabase.rpc('user_limits').then(({ data }) => alive && data && setLim(data as UserLimits), () => undefined);
    return () => {
      alive = false;
    };
  }, [session, refreshKey]);
  return lim;
}
