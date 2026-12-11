import { useCallback, useRef, useState } from 'react';

import { showToast } from '@/components/Toast';
import { errorMessage } from '@/lib/store';
import { AuthRequiredError } from '@/services/authService';
import { NoticeError } from '@/services/youtubeService';

/** Wraps a sync job for pull-to-refresh. Errors become toasts; cached data is never cleared. */
export function useSync(job: () => Promise<void>) {
  const [refreshing, setRefreshing] = useState(false);
  const running = useRef(false);

  const run = useCallback(
    async (silent = false) => {
      if (running.current) return;
      running.current = true;
      if (!silent) setRefreshing(true);
      try {
        await job();
      } catch (e) {
        console.warn('[sync] failed:', errorMessage(e));
        if (e instanceof NoticeError || e instanceof AuthRequiredError) showToast(e.message);
        else showToast(errorMessage(e), 'error');
      } finally {
        running.current = false;
        setRefreshing(false);
      }
    },
    [job],
  );

  return { refreshing, run };
}
