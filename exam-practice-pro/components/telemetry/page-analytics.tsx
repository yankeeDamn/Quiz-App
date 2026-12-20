'use client';

import { Analytics } from '@vercel/analytics/next';
import { analyticsUrl } from '@/lib/track-policy';

export function PageAnalytics() {
  if (process.env.NODE_ENV !== 'production') return null;
  return (
    <Analytics
      debug={false}
      beforeSend={(event) => {
        const sanitized = analyticsUrl(event.url, event.type === 'event');
        if (!sanitized) return null;
        return { ...event, url: sanitized };
      }}
    />
  );
}
