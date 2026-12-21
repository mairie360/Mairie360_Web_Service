-- Accounts of the bell journeys (MAIR-1400, e2e/notifications.spec.ts), loaded after init-test.sql by the seeder of
-- docker-compose-e2e.yml only. Ids of their own, so that the notifications they receive reach no other journey.
-- Same template password hash as init-test.sql.
INSERT INTO users (id, first_name, last_name, email, password, status, first_connect)
VALUES
  (60, 'Nora', 'Cloche', 'nora-cloche@mairie360.fr', '$argon2id$v=19$m=19456,t=2,p=1$/iKF9PbiDRDs4EKPjlIIhg$UKx9vfwwps250mEP/bYp63CXbEnQGULeUAhDq+az9Aw', 'active', FALSE),
  (61, 'Léo', 'Veille', 'leo-veille@mairie360.fr', '$argon2id$v=19$m=19456,t=2,p=1$/iKF9PbiDRDs4EKPjlIIhg$UKx9vfwwps250mEP/bYp63CXbEnQGULeUAhDq+az9Aw', 'active', FALSE)
ON CONFLICT (id) DO NOTHING;
INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM (VALUES (60), (61)) AS u(id), roles r WHERE lower(r.name) = 'user'
ON CONFLICT DO NOTHING;
-- Both went through the welcome tour already: the F51 journey waits on the dashboard, which shows it to a new account.
INSERT INTO user_preferences (user_id, onboarding_completed) VALUES (60, TRUE), (61, TRUE)
ON CONFLICT (user_id) DO UPDATE SET onboarding_completed = TRUE;
-- Nora is in the group of the projects the journeys create (owned by user 2), so a task can be assigned to her.
INSERT INTO group_members (group_id, user_id) VALUES (1, 60) ON CONFLICT DO NOTHING;
-- A mandatory course Nora has started and not finished, past its deadline: user 5 reminds her of it.
INSERT INTO courses (id, title, description, category, level, is_mandatory, deadline)
VALUES (60, 'Accueil du public', 'Formation obligatoire des parcours de la cloche', 'onboarding', 'beginner', TRUE, CURRENT_DATE - 1)
ON CONFLICT (id) DO NOTHING;
INSERT INTO user_courses (user_id, course_id, status) VALUES (60, 60, 'in_progress') ON CONFLICT DO NOTHING;
SELECT setval(pg_get_serial_sequence('courses', 'id'), (SELECT MAX(id) FROM courses));
-- A stolen-session alert of Léo, as the authentication API queues it: the business API turns it into a `login_alert`
-- notification (MAIR-1396) within NOTIFICATION_ALERT_INTERVAL_SECONDS.
INSERT INTO session_security_alerts (session_id, user_id, level) VALUES (gen_random_uuid(), 61, 'certain');
SELECT setval(pg_get_serial_sequence('users', 'id'), (SELECT MAX(id) FROM users));
