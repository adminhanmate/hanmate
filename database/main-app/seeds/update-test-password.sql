UPDATE users
SET password_hash = '$2a$10$3VvW2p/XlD3DHhnhdFxUiu3Tz4.9tKidjBKm0Ui/1nxVZfne/aeRW',
    updated_at = datetime('now')
WHERE email = 'hanmate-test@example.com';