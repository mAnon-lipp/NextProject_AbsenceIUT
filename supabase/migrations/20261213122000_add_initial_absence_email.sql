ALTER TABLE public.absence_email_notification
  DROP CONSTRAINT absence_email_notification_notification_type_check,
  DROP CONSTRAINT absence_email_notification_sequence_check;

ALTER TABLE public.absence_email_notification
  ADD CONSTRAINT absence_email_notification_notification_type_check
    CHECK (notification_type IN ('INITIAL', 'REMINDER', 'DEADLINE')),
  ADD CONSTRAINT absence_email_notification_sequence_check
    CHECK (
      (notification_type = 'REMINDER' AND reminder_number > 0)
      OR (notification_type IN ('INITIAL', 'DEADLINE') AND reminder_number = 0)
    );
