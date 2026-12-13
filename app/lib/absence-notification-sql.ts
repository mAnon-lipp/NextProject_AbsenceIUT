export const ABSENCE_NOTIFICATION_BASE_AT = `COALESCE(
  (
    SELECT initial.created_at
    FROM public.absence_email_notification initial
    WHERE initial.absence_id = a.id
      AND initial.notification_type = 'INITIAL'
    ORDER BY initial.id
    LIMIT 1
  ),
  COALESCE(a.ends_at, a.created_at AT TIME ZONE 'UTC')
)`;
