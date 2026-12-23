-- Account of the e-mail change journey (MAIR-1512, e2e/settings.spec.ts), loaded by the seeder of docker-compose-e2e.yml
-- only: its address changes, so no other journey may use it. Same template password hash as init-test.sql.
INSERT INTO users (id, first_name, last_name, email, password, status, first_connect)
VALUES (62, 'Camille', 'Départ', 'camille-depart@mairie360.fr', '$argon2id$v=19$m=19456,t=2,p=1$/iKF9PbiDRDs4EKPjlIIhg$UKx9vfwwps250mEP/bYp63CXbEnQGULeUAhDq+az9Aw', 'active', FALSE)
ON CONFLICT (id) DO NOTHING;
INSERT INTO user_roles (user_id, role_id)
SELECT 62, r.id FROM roles r WHERE lower(r.name) = 'user'
ON CONFLICT DO NOTHING;
INSERT INTO user_preferences (user_id, onboarding_completed) VALUES (62, TRUE)
ON CONFLICT (user_id) DO UPDATE SET onboarding_completed = TRUE;
SELECT setval(pg_get_serial_sequence('users', 'id'), (SELECT MAX(id) FROM users));
