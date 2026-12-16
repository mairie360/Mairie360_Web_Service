-- Seed minimal pour les tests isolés (performance / sécurité) du front Dashboard.
-- L'utilisateur 2 est celui référencé par les JWT de test (claim sub = "2") :
--   * load-test.js le signe dynamiquement et l'envoie en cookie accessToken,
--   * docker-compose-security.yml injecte un cookie statique via le replacer ZAP.
INSERT INTO users (id, first_name, last_name, email, password, status)
VALUES (2, 'Perf', 'Tester', 'perf-tester@mairie360.fr', '$argon2id$v=19$m=19456,t=2,p=1$/iKF9PbiDRDs4EKPjlIIhg$UKx9vfwwps250mEP/bYp63CXbEnQGULeUAhDq+az9Aw', 'active')
ON CONFLICT (id) DO NOTHING;
-- Core API >= 1.1.1 exige au moins un rôle sur l'utilisateur pour GET /user/me
-- (sinon 502 côté BFF User, donc sur /dashboard/bootstrap via BFF Dashboard).
INSERT INTO user_roles (user_id, role_id)
SELECT 2, r.id FROM roles r WHERE lower(r.name) IN ('user', 'admin')
ON CONFLICT DO NOTHING;
-- End-to-end journeys (MAIR-603): user 2 carries the "Admin" role instead, so Project API lets it
-- create the project and the task its widgets show (the journeys create them through the API).
-- A user holds a single role (user_roles is keyed by user_id), hence an update.
UPDATE user_roles SET role_id = (SELECT id FROM roles WHERE lower(name) = 'admin') WHERE user_id = 2;
-- End-to-end journeys (MAIR-603): user 3 only carries the "User" role, outside that project: it must not see it.
-- Same template password hash as user 2.
INSERT INTO users (id, first_name, last_name, email, password, status)
VALUES (3, 'Membre', 'Lecteur', 'membre-lecteur@mairie360.fr', '$argon2id$v=19$m=19456,t=2,p=1$/iKF9PbiDRDs4EKPjlIIhg$UKx9vfwwps250mEP/bYp63CXbEnQGULeUAhDq+az9Aw', 'active')
ON CONFLICT (id) DO NOTHING;
-- The renewal journey signs user 3 in on the authentication API with the template password
-- (`password_template`): a returning account, not a first sign-in that must choose a password.
UPDATE users SET first_connect = FALSE WHERE id = 3;
INSERT INTO user_roles (user_id, role_id)
SELECT 3, r.id FROM roles r WHERE lower(r.name) = 'user'
ON CONFLICT DO NOTHING;
-- End-to-end journeys of the messaging (MAIR-603): user 3 receives the direct message of user 2, and user 4 takes
-- part in no conversation, so the conversation of users 2 and 3 must stay out of its reach. Same template password hash.
INSERT INTO users (id, first_name, last_name, email, password, status)
VALUES (4, 'Agent', 'Externe', 'agent-externe@mairie360.fr', '$argon2id$v=19$m=19456,t=2,p=1$/iKF9PbiDRDs4EKPjlIIhg$UKx9vfwwps250mEP/bYp63CXbEnQGULeUAhDq+az9Aw', 'active')
ON CONFLICT (id) DO NOTHING;
INSERT INTO user_roles (user_id, role_id)
SELECT 4, r.id FROM roles r WHERE lower(r.name) = 'user'
ON CONFLICT DO NOTHING;
-- Every project needs a group since Projects V2: the end-to-end journeys create theirs in group 1,
-- of which user 2 is the owner and only member.
INSERT INTO groups (id, owner_id, name, description)
VALUES (1, 2, 'End-to-end journeys', 'Projects created by the end-to-end journeys')
ON CONFLICT (id) DO NOTHING;
INSERT INTO group_members (group_id, user_id) VALUES (1, 2) ON CONFLICT DO NOTHING;
SELECT setval(pg_get_serial_sequence('groups', 'id'), GREATEST((SELECT MAX(id) FROM groups), 1));
-- E-learning: one course (a chapter holding a PDF content) user 2 is enrolled in, so the catalogue of the isolated
-- stacks is not empty: the k6 writers start the course and complete its content, and the ZAP spider reaches the
-- course routes (MAIR-516). Explicit ids keep load-test.js simple. User 3 is enrolled in no course.
INSERT INTO courses (id, title, description, category, level)
VALUES (1, 'Isolated stack onboarding', 'Course seeded for the performance and security stacks', 'onboarding', 'beginner')
ON CONFLICT (id) DO NOTHING;
INSERT INTO course_modules (id, course_id, title, content, sort_order)
VALUES (1, 1, 'Welcome', 'Single chapter of the seeded course', 1)
ON CONFLICT (id) DO NOTHING;
INSERT INTO course_attachments (id, module_id, file_name, file_type, file_url, file_size_bytes, title, sort_order)
VALUES (1, 1, 'welcome.pdf', 'pdf', 'courses/1/welcome.pdf', 1024, 'Welcome guide', 1)
ON CONFLICT (id) DO NOTHING;
-- User 4, a plain agent, is enrolled too: the end-to-end journeys play the learner with it (user 2 is an
-- administrator there, and sees the administration of the catalogue).
INSERT INTO user_courses (user_id, course_id, status)
VALUES (2, 1, 'not_started'), (4, 1, 'not_started')
ON CONFLICT DO NOTHING;
-- Administrator of the e-learning enrolment journey (e2e): enrols user 3 in the seeded course. User 4 stays a
-- plain agent for the messaging journeys, hence another account.
INSERT INTO users (id, first_name, last_name, email, password, status)
VALUES (5, 'Admin', 'Formation', 'admin-formation@mairie360.fr', '$argon2id$v=19$m=19456,t=2,p=1$/iKF9PbiDRDs4EKPjlIIhg$UKx9vfwwps250mEP/bYp63CXbEnQGULeUAhDq+az9Aw', 'active')
ON CONFLICT (id) DO NOTHING;
INSERT INTO user_roles (user_id, role_id)
SELECT 5, r.id FROM roles r WHERE lower(r.name) = 'admin'
ON CONFLICT DO NOTHING;
-- The GDPR simulation creates courses: the sequences move past the seeded course, module and attachment.
SELECT setval(pg_get_serial_sequence('courses', 'id'), (SELECT MAX(id) FROM courses));
SELECT setval(pg_get_serial_sequence('course_modules', 'id'), (SELECT MAX(id) FROM course_modules));
SELECT setval(pg_get_serial_sequence('course_attachments', 'id'), (SELECT MAX(id) FROM course_attachments));
-- The users above carry explicit ids: move the id sequence past them, or the first account a
-- journey creates (Administrator) collides with user 2 (MAIR-603).
SELECT setval(pg_get_serial_sequence('users', 'id'), (SELECT MAX(id) FROM users));
