-- Data of the RGAA states of rgaa.yaml (MAIR-316), run by the seeder-a11y service of
-- docker-compose-accessibility.yml only, after init-test.sql (user 2). The ZAP / k6 stacks keep
-- the minimal seed. Schema: the liquibase-migrations image of the stack (projects, tasks,
-- task_assignees, project_members, events). Ids start at 9100 so that they never clash with
-- init-test.sql nor with rows the APIs create through their sequences.
\set ON_ERROR_STOP on

-- User 3: same role as user 2 but no project or task (empty cards; the public events still show). No password:
-- the engine signs its JWT, and chk_users_password_hashed refuses a plaintext one.
INSERT INTO users (id, first_name, last_name, email, password, status)
VALUES (3, 'Rgaa', 'Empty', 'rgaa-empty@mairie360.fr', NULL, 'active')
ON CONFLICT (id) DO NOTHING;
INSERT INTO user_roles (user_id, role_id)
SELECT 3, r.id FROM roles r WHERE lower(r.name) = 'user'
ON CONFLICT DO NOTHING;

-- Projects owned by user 2 (Project API shows a "User" its own projects and the ones it is a
-- member of). Fixed due dates: the dashboard only formats them.
INSERT INTO projects (id, title, description, status, owner_id, responsible_id, priority, due_date, created_at)
VALUES
  (9101, 'Rénovation de la salle des fêtes', 'Travaux de mise aux normes de la salle des fêtes.', 'active', 2, 2, 'high', DATE '2026-06-30', TIMESTAMP '2026-01-05 09:00:00'),
  (9102, 'Fleurissement du centre-bourg', 'Plantations du printemps dans le centre-bourg.', 'active', 2, 2, 'medium', DATE '2026-04-15', TIMESTAMP '2026-01-04 09:00:00'),
  (9103, 'Bulletin municipal de janvier', 'Rédaction et diffusion du bulletin municipal.', 'completed', 2, 2, 'low', DATE '2026-01-10', TIMESTAMP '2026-01-03 09:00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO project_members (project_id, user_id)
VALUES (9101, 2), (9102, 2), (9103, 2)
ON CONFLICT DO NOTHING;

-- Tasks: the dashboard lists the open ones (status other than completed) of the recent projects.
INSERT INTO tasks (id, project_id, title, status, priority, due_date, assigned_to)
VALUES
  (9201, 9101, 'Demander les devis d''électricité', 'todo', 'high', TIMESTAMP '2026-02-10 12:00:00', 2),
  (9202, 9101, 'Planifier la visite de sécurité', 'in_progress', 'medium', TIMESTAMP '2026-03-02 12:00:00', 2),
  (9203, 9101, 'Valider le cahier des charges', 'completed', 'medium', TIMESTAMP '2026-01-12 12:00:00', 2),
  (9204, 9102, 'Commander les plants', 'todo', 'low', NULL, 2),
  (9205, 9103, 'Relire le bulletin', 'completed', 'low', TIMESTAMP '2026-01-08 12:00:00', 2)
ON CONFLICT (id) DO NOTHING;
INSERT INTO task_assignees (task_id, user_id)
VALUES (9201, 2), (9202, 2), (9203, 2), (9204, 2), (9205, 2)
ON CONFLICT DO NOTHING;

-- Events of user 2. BFF_Dashboard asks BFF Calendar for the events between today and today + 30
-- days with the real server clock, so these dates are relative to the day of the run (a fixed date
-- would leave the card empty once passed). Times are fixed.
INSERT INTO events (id, name, description, start_date, end_date, created_by, owner_id, visibility, category, location)
VALUES
  (9301, 'Conseil municipal', 'Séance ordinaire du conseil municipal.',
   (CURRENT_DATE + 3) + TIME '18:00', (CURRENT_DATE + 3) + TIME '20:00', 2, 2, 'public', 'meeting', 'Salle du conseil'),
  (9302, 'Marché de producteurs', 'Marché mensuel des producteurs locaux.',
   (CURRENT_DATE + 10) + TIME '08:00', (CURRENT_DATE + 10) + TIME '13:00', 2, 2, 'public', 'activity', 'Place de la mairie'),
  (9303, 'Cérémonie des vœux', 'Vœux du maire aux habitants.',
   (CURRENT_DATE + 20) + TIME '11:00', (CURRENT_DATE + 20) + TIME '12:30', 2, 2, 'public', 'ceremony', 'Salle des fêtes')
ON CONFLICT (id) DO NOTHING;
-- BFF Calendar only keeps the events the caller is a member of (is_member of Calendar API).
INSERT INTO event_members (event_id, user_id, validation_status)
VALUES (9301, 2, 'validated'), (9302, 2, 'validated'), (9303, 2, 'validated')
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------------------------
-- Projects section (/projets)
-- ---------------------------------------------------------------------------------------------
-- Data of the RGAA states of rgaa.yaml (MAIR-316), loaded by the seeder-a11y service of
-- docker-compose-accessibility.yml only, after init-test.sql (user 2). The ZAP / k6 stacks keep
-- the minimal seed. Ids start at 10 (users), 101 (projects) and 1001 (tasks) so that they never
-- clash with init-test.sql nor with the rows a writing state creates (sequences moved past them).
-- Fixed dates only: the browser clock of the engine is fixed at 2026-01-15.
--
-- Project API 0.5.1 shows a project to its owner and its members (all of them for Admin / Maire);
-- BFF_Project 0.4.0 maps projects.status (active -> in-progress, suspended -> review,
-- completed -> done, anything else -> todo), derives the priority and the due date of a project
-- from its tasks, and only lets Admin / Maire / Responsable manage projects.
BEGIN;

-- Users. Every user needs a user_roles row (core-api answers 502 otherwise); inserted in the same
-- transaction as the user, so the deferred default-role trigger does not add Guest.
--   10 manager  (Responsable): owns the projects of the board, every non-mutating state
--   11 creator  (Responsable): owns project 111, only for the duplicate state (writes)
--   12 newcomer (User): no project, empty board
INSERT INTO users (id, first_name, last_name, email, password, status) VALUES
    (10, 'Claire', 'Martin', 'rgaa-manager@mairie360.fr', NULL, 'active'),
    (11, 'Paul', 'Bernard', 'rgaa-creator@mairie360.fr', NULL, 'active'),
    (12, 'Léa', 'Petit', 'rgaa-newcomer@mairie360.fr', NULL, 'active')
ON CONFLICT (id) DO NOTHING;

INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id
FROM (VALUES (10, 'Responsable'), (11, 'Responsable'), (12, 'User')) AS u(id, role)
JOIN roles r ON r.name = u.role
ON CONFLICT DO NOTHING;

-- Projects of the manager, one per column of the board. User 2 (role User) is a member of 101
-- and 102, so the agent states show a read-only board.
INSERT INTO projects (id, title, description, status, owner_id, responsible_id, priority, due_date, labels, created_at) VALUES
    (101, 'Rénovation de l''école Jules Ferry', 'Mise aux normes énergétiques et accessibilité des salles de classe.', 'active', 10, 10, 'high', DATE '2026-03-31', ARRAY['Travaux', 'Éducation'], TIMESTAMP '2025-11-03 09:00:00'),
    (102, 'Plan de mobilité douce', 'Pistes cyclables et stationnement vélo autour de la mairie.', 'todo', 10, 10, 'medium', DATE '2026-06-30', ARRAY['Voirie'], TIMESTAMP '2025-11-10 09:00:00'),
    (103, 'Budget participatif 2026', 'Recueil et vote des propositions des habitants.', 'suspended', 10, 10, 'low', DATE '2026-02-28', ARRAY['Citoyenneté'], TIMESTAMP '2025-10-01 09:00:00'),
    (104, 'Fleurissement du centre-ville', 'Plantations de printemps des places et des ronds-points.', 'completed', 10, 10, 'medium', DATE '2025-12-15', ARRAY['Espaces verts'], TIMESTAMP '2025-09-15 09:00:00'),
    (111, 'Marché de Noël', 'Organisation des chalets et des animations de décembre.', 'active', 11, 11, 'medium', DATE '2026-12-01', ARRAY['Événement'], TIMESTAMP '2025-11-20 09:00:00')
ON CONFLICT (id) DO NOTHING;

INSERT INTO project_members (project_id, user_id) VALUES
    (101, 10), (101, 2),
    (102, 10), (102, 2),
    (103, 10),
    (104, 10),
    (111, 11)
ON CONFLICT DO NOTHING;

-- Tasks: they give each project its priority, due date and progress.
INSERT INTO tasks (id, project_id, title, status, priority, due_date, assigned_to, created_at, updated_at) VALUES
    (1001, 101, 'Diagnostic énergétique', 'completed', 'high', TIMESTAMP '2026-01-10 12:00:00', 10, TIMESTAMP '2025-11-03 09:00:00', TIMESTAMP '2025-12-01 09:00:00'),
    (1002, 101, 'Remplacement des fenêtres', 'in_progress', 'high', TIMESTAMP '2026-02-20 12:00:00', 2, TIMESTAMP '2025-11-03 09:00:00', TIMESTAMP '2025-12-01 09:00:00'),
    (1003, 101, 'Rampe d''accès au préau', 'todo', 'medium', TIMESTAMP '2026-03-31 12:00:00', 10, TIMESTAMP '2025-11-03 09:00:00', TIMESTAMP '2025-12-01 09:00:00'),
    (1004, 102, 'Relevé des itinéraires', 'todo', 'medium', TIMESTAMP '2026-04-15 12:00:00', 10, TIMESTAMP '2025-11-10 09:00:00', TIMESTAMP '2025-12-01 09:00:00'),
    (1005, 103, 'Appel à propositions', 'in_progress', 'low', TIMESTAMP '2026-02-28 12:00:00', 10, TIMESTAMP '2025-10-01 09:00:00', TIMESTAMP '2025-12-01 09:00:00'),
    (1006, 104, 'Commande des plants', 'completed', 'medium', TIMESTAMP '2025-11-30 12:00:00', 10, TIMESTAMP '2025-09-15 09:00:00', TIMESTAMP '2025-12-01 09:00:00'),
    (1007, 104, 'Plantations', 'completed', 'medium', TIMESTAMP '2025-12-15 12:00:00', 10, TIMESTAMP '2025-09-15 09:00:00', TIMESTAMP '2025-12-01 09:00:00'),
    (1011, 111, 'Réservation des chalets', 'todo', 'medium', TIMESTAMP '2026-10-01 12:00:00', 11, TIMESTAMP '2025-11-20 09:00:00', TIMESTAMP '2025-12-01 09:00:00')
ON CONFLICT (id) DO NOTHING;

INSERT INTO task_assignees (task_id, user_id)
SELECT id, assigned_to FROM tasks WHERE id BETWEEN 1001 AND 1011
ON CONFLICT DO NOTHING;

-- Every project needs a group since Projects V2: the Responsable (10) and the creator (11) share
-- group 10, which holds the project the creator duplicates. Without it the creation dialog has no
-- group to offer and « Dupliquer » is not proposed.
INSERT INTO groups (id, owner_id, name, description)
VALUES (10, 10, 'Services techniques', 'Group of the RGAA states')
ON CONFLICT (id) DO NOTHING;
INSERT INTO group_members (group_id, user_id) VALUES (10, 10), (10, 11) ON CONFLICT DO NOTHING;
INSERT INTO project_groups (project_id, group_id) VALUES (111, 10) ON CONFLICT DO NOTHING;
SELECT setval(pg_get_serial_sequence('groups', 'id'), GREATEST((SELECT max(id) FROM groups), 10));
-- Rows created by a writing state (duplicate) take ids after the seeded ones.
SELECT setval(pg_get_serial_sequence('users', 'id'), GREATEST((SELECT max(id) FROM users), 100));
SELECT setval(pg_get_serial_sequence('projects', 'id'), GREATEST((SELECT max(id) FROM projects), 1000));
SELECT setval(pg_get_serial_sequence('tasks', 'id'), GREATEST((SELECT max(id) FROM tasks), 10000));

COMMIT;

-- ---------------------------------------------------------------------------------------------
-- Calendar section (/calendrier)
-- ---------------------------------------------------------------------------------------------
-- Data of the states of rgaa.yaml (accessibility stack only, run by seeder-a11y after init-test.sql).
-- Schema: liquibase-migrations 1.3.0 (events, event_members, recurrence_rules, groups).
-- The RGAA engine fixes the browser clock at 2026-01-15T09:00:00+01:00 (a Thursday): the events
-- sit around that day so the month, week and day views all show some. Fixed ids from 900, far from
-- the ones the API hands out, and the sequences are moved past them.
--
-- Users (user 2, role User, comes from init-test.sql):
--   3  Rgaa Writer       User         only for the writing state (create-event-saved)
--   4  Rgaa Responsable  Responsable  validates the pending event of user 2 (same group)
INSERT INTO users (id, first_name, last_name, email, password, status) VALUES
    (3, 'Rgaa', 'Writer', 'rgaa-writer@mairie360.fr', NULL, 'active'),
    (4, 'Rgaa', 'Responsable', 'rgaa-responsable@mairie360.fr', NULL, 'active')
ON CONFLICT (id) DO NOTHING;
INSERT INTO user_roles (user_id, role_id)
SELECT 3, r.id FROM roles r WHERE r.name = 'User'
ON CONFLICT DO NOTHING;
INSERT INTO user_roles (user_id, role_id)
SELECT 4, r.id FROM roles r WHERE r.name = 'Responsable'
ON CONFLICT DO NOTHING;
-- init-test.sql gives user 2 the Admin role for the E2E journeys (MAIR-603). An event created by an
-- Admin needs no approval, so the Responsable could not validate event 901 (state event-to-validate,
-- MAIR-1003): the RGAA states run user 2 as a plain User, as rgaa.yaml declares.
UPDATE user_roles SET role_id = (SELECT id FROM roles WHERE name = 'User') WHERE user_id = 2;
-- init-test.sql also seeds user 4 as a plain User for the messaging journeys: here he is the Responsable.
UPDATE user_roles SET role_id = (SELECT id FROM roles WHERE name = 'Responsable') WHERE user_id = 4;
SELECT setval(pg_get_serial_sequence('users', 'id'), GREATEST((SELECT max(id) FROM users), 1000));

-- One service shared by users 2 and 4: an event of user 2 with user 4 assigned needs his approval.
-- The trigger trigger_add_owner_as_member adds the owner (user 4) as a member.
INSERT INTO groups (id, owner_id, name, description)
VALUES (900, 4, 'Service Culture', 'Service of the RGAA seed')
ON CONFLICT (id) DO NOTHING;
INSERT INTO group_members (group_id, user_id) VALUES (900, 2) ON CONFLICT DO NOTHING;
SELECT setval(pg_get_serial_sequence('groups', 'id'), GREATEST((SELECT max(id) FROM groups), 1000));

-- Weekly rule of the recurring event 904 (every Tuesday of January 2026, 14:00 Paris, 1 h).
INSERT INTO recurrence_rules (id, type_recurrence, intervalle, start_date, end_date, start_time, duration,
                              owner_id, days_of_week)
VALUES (900, 'weekly', 1, '2026-01-06 14:00:00+01', '2026-02-01 00:00:00+00', '13:00:00', '1 hour',
        2, ARRAY[2]::smallint[])
ON CONFLICT (id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('recurrence_rules', 'id'),
              GREATEST((SELECT max(id) FROM recurrence_rules), 1000));

INSERT INTO events (id, name, description, start_date, end_date, created_by, owner_id, category, location,
                    recurrence_id, is_exception) VALUES
    (900, 'Conseil municipal', 'Séance publique du conseil municipal.',
     '2026-01-15 10:00:00+01', '2026-01-15 12:00:00+01', 2, 2, 'meeting', 'Salle du conseil', NULL, NULL),
    (901, 'Atelier numérique', 'Initiation aux démarches en ligne.',
     '2026-01-16 14:00:00+01', '2026-01-16 16:00:00+01', 2, 2, 'activity', 'Médiathèque', NULL, NULL),
    (902, 'Cérémonie des vœux', 'Vœux du maire aux habitants.',
     '2026-01-20 18:00:00+01', '2026-01-20 19:30:00+01', 2, 2, 'ceremony', 'Salle des fêtes', NULL, NULL),
    (903, 'Réunion de quartier', NULL,
     '2026-01-13 09:00:00+01', '2026-01-13 10:30:00+01', 2, 2, 'other', NULL, NULL, NULL),
    (904, 'Permanence du maire', 'Accueil des habitants sans rendez-vous.',
     '2026-01-06 14:00:00+01', '2026-01-06 15:00:00+01', 2, 2, 'meeting', 'Mairie', 900, false)
ON CONFLICT (id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('events', 'id'), GREATEST((SELECT max(id) FROM events), 1000));

-- User 2 is assigned to every event (canEdit / canDelete as the creator). Event 901 also has the
-- Responsable 4, who shares a group with user 2: it waits for his approval (canValidate for user 4).
INSERT INTO event_members (event_id, user_id, validation_status) VALUES
    (900, 2, 'validated'),
    (901, 2, 'pending'),
    (901, 4, 'pending'),
    (902, 2, 'validated'),
    (903, 2, 'validated'),
    (904, 2, 'validated')
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------------------------
-- Messaging section (/messagerie)
-- ---------------------------------------------------------------------------------------------
-- Data of the messaging states of rgaa.yaml. Fixed dates: the engine fixes the browser clock at
-- 2026-01-15T09:00:00+01:00. Message API lists the conversations of a user through conversation_members
-- (newest created_at first), its messages from messages, and the unread counts from unread_counters, which
-- the messages insert trigger fills for the other members.
--
-- Users of their own (role User), so that no conversation reaches the accounts the other sections keep empty:
--   20 Contact Sample   direct conversation with user 2, member of the group
--   21 Camille Martin   third member of the group conversation of user 2
--   22 Rgaa Courrier    only for message-sent, which posts a message (the states run in parallel, the ones
--                       played as user 2 must not see it): it has a conversation of its own
-- User 12 (no conversation at all) plays empty-inbox.
BEGIN;
INSERT INTO users (id, first_name, last_name, email, password, status)
VALUES
  (20, 'Contact', 'Sample', 'contact-sample@mairie360.fr', NULL, 'active'),
  (21, 'Camille', 'Martin', 'camille-martin@mairie360.fr', NULL, 'active'),
  (22, 'Rgaa', 'Courrier', 'rgaa-courrier@mairie360.fr', NULL, 'active')
ON CONFLICT (id) DO NOTHING;
INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM roles r CROSS JOIN (VALUES (20), (21), (22)) AS u(id)
WHERE lower(r.name) = 'user'
ON CONFLICT DO NOTHING;
COMMIT;

-- Explicit ids, then the sequence is moved past them so that the conversations created by the application
-- never collide. Messages keep their generated ids. A direct conversation names its pair (lowest id first,
-- chk_conversations_direct_pair); any other kind has none.
INSERT INTO conversations (id, title, kind, direct_user_low, direct_user_high, created_at)
VALUES
  -- Direct conversation of user 2 with user 20 (older: second in the list).
  (101, 'Planning de la semaine', 'direct', 2, 20, '2026-01-12T08:00:00Z'),
  -- Group conversation of users 2, 20 and 21 (newest: first in the list, selected on load).
  (102, 'Équipe accueil', 'group', NULL, NULL, '2026-01-13T09:00:00Z'),
  -- Conversation of the writer (user 22) with user 20, invisible to user 2.
  (103, 'Courrier entrant', 'direct', 20, 22, '2026-01-10T10:00:00Z')
ON CONFLICT (id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('conversations', 'id'), 1000);

INSERT INTO conversation_members (conversation_id, user_id, joined_at)
VALUES
  (101, 2, '2026-01-12T08:00:00Z'),
  (101, 20, '2026-01-12T08:00:00Z'),
  (102, 2, '2026-01-13T09:00:00Z'),
  (102, 20, '2026-01-13T09:00:00Z'),
  (102, 21, '2026-01-13T09:00:00Z'),
  (103, 22, '2026-01-10T10:00:00Z'),
  (103, 20, '2026-01-10T10:00:00Z')
ON CONFLICT (conversation_id, user_id) DO NOTHING;

-- Incoming and outgoing messages for user 2; the ones of users 20 and 21 leave unread counts (trigger).
-- Idempotent: a seeder run again on a kept database must not duplicate the messages.
INSERT INTO messages (conversation_id, owner_id, content, created_at)
SELECT v.conversation_id, v.owner_id, v.content, v.created_at::timestamptz
FROM (VALUES
  (101, 20, 'Bonjour, pouvez-vous me transmettre le planning de la semaine ?', '2026-01-12T08:05:00Z'),
  (101, 2, 'Oui, je vous l''envoie dans la matinée.', '2026-01-12T08:20:00Z'),
  (102, 21, 'Bonjour à tous, la réunion d''équipe est avancée à 14 h.', '2026-01-14T08:30:00Z'),
  (102, 20, 'Merci, je préviens le service état civil.', '2026-01-14T08:45:00Z'),
  (102, 2, 'Bien noté, à tout à l''heure.', '2026-01-14T09:10:00Z'),
  (103, 20, 'Le courrier du jour est arrivé.', '2026-01-14T07:30:00Z')
) AS v(conversation_id, owner_id, content, created_at)
WHERE NOT EXISTS (
  SELECT 1 FROM messages m
  WHERE m.conversation_id = v.conversation_id AND m.owner_id = v.owner_id AND m.created_at = v.created_at::timestamptz
);

-- ---------------------------------------------------------------------------------------------
-- E-learning section (/e-learning)
-- ---------------------------------------------------------------------------------------------
-- User 2 (init-test.sql) is enrolled in course 1, not started: the learner view. User 23 only plays
-- course-content-completed, which writes a completion (the states run in parallel): same course, in progress.
INSERT INTO users (id, first_name, last_name, email, password, status)
VALUES (23, 'Rgaa', 'Progress', 'rgaa-progress@mairie360.fr', NULL, 'active')
ON CONFLICT (id) DO NOTHING;
INSERT INTO user_roles (user_id, role_id)
SELECT 23, r.id FROM roles r WHERE r.name = 'User'
ON CONFLICT DO NOTHING;
INSERT INTO user_courses (user_id, course_id, status)
VALUES (23, 1, 'in_progress')
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------------------------
-- Settings section (/parametres)
-- ---------------------------------------------------------------------------------------------
-- User 30 only plays profile-saved, which changes the profile. Two other sessions of user 2 fill the Sessions tab
-- (fixed dates: the engine fixes the browser clock at 2026-01-15).
BEGIN;
INSERT INTO users (id, first_name, last_name, email, password, status)
VALUES (30, 'Rgaa', 'Editor', 'rgaa-editor@mairie360.fr', NULL, 'active')
ON CONFLICT (id) DO NOTHING;
INSERT INTO user_roles (user_id, role_id)
SELECT 30, r.id FROM roles r WHERE r.name = 'User'
ON CONFLICT DO NOTHING;
INSERT INTO sessions (id, user_id, token_hash, device_info, ip_address, created_at, expires_at)
VALUES
  ('3a0e6c1e-0000-4000-8000-000000000001', 2, 'rgaa-session-1', 'Firefox 140 sur Windows', '192.0.2.10', '2026-01-14T08:30:00+01:00', '2099-01-01T00:00:00+00:00'),
  ('3a0e6c1e-0000-4000-8000-000000000002', 2, 'rgaa-session-2', 'Safari sur iPhone', '192.0.2.11', '2026-01-12T18:05:00+01:00', '2099-01-01T00:00:00+00:00')
ON CONFLICT (id) DO NOTHING;
COMMIT;

-- ---------------------------------------------------------------------------------------------
-- Administration section (/administration)
-- ---------------------------------------------------------------------------------------------
-- The console of an administrator: users 40 (the administrator of the states), 41 and 42 (the row the edit,
-- suspension and deletion states open), 51 to 75 (enough accounts for two pages, a few Maire / Responsable),
-- groups 40 and 41 and three sessions of the administrator. Ids of their own: 10 to 30 belong to the other sections.
BEGIN;

INSERT INTO users (id, first_name, last_name, email, password, phone_number, status, created_at, updated_at)
VALUES
    -- Administrator of every read-only state.
    (40, 'Camille', 'Administratrice', 'rgaa-console-admin@mairie360.fr', NULL, '0102030405', 'active',
        '2026-01-05 09:00:00+01', '2026-01-05 09:00:00+01'),
    -- Second administrator, kept for a writing state (none since the password reset was removed).
    (41, 'Dominique', 'Gestionnaire', 'rgaa-console-writer@mairie360.fr', NULL, NULL, 'active',
        '2026-01-05 09:00:00+01', '2026-01-05 09:00:00+01'),
    -- First row of the table (sorted by last name): the user the edit, suspension and deletion states open.
    (42, 'Rémi', 'Aubert', 'remi.aubert@mairie360.fr', NULL, NULL, 'active',
        '2026-01-05 09:00:00+01', '2026-01-05 09:00:00+01')
ON CONFLICT (id) DO NOTHING;

-- 25 agents: with the users above, more than one page of 20 (pagination enabled).
INSERT INTO users (id, first_name, last_name, email, password, phone_number, status, created_at, updated_at)
SELECT 50 + n, v.first_name, v.last_name,
       lower(translate(v.first_name || '.' || v.last_name, 'éèçëï ', 'eecei-')) || '@mairie360.fr',
       NULL, CASE WHEN n % 3 = 0 THEN '01020304' || lpad(n::text, 2, '0') END,
       CASE WHEN n % 7 = 0 THEN 'inactive' ELSE 'active' END,
       '2026-01-06 10:00:00+01'::timestamptz, '2026-01-06 10:00:00+01'::timestamptz
FROM (VALUES
    (1, 'Alice', 'Bernard'), (2, 'Bruno', 'Petit'), (3, 'Chloé', 'Robert'), (4, 'David', 'Richard'),
    (5, 'Emma', 'Durand'), (6, 'François', 'Dubois'), (7, 'Gabrielle', 'Moreau'), (8, 'Hugo', 'Laurent'),
    (9, 'Inès', 'Simon'), (10, 'Julien', 'Michel'), (11, 'Karima', 'Lefebvre'), (12, 'Louis', 'Leroy'),
    (13, 'Manon', 'Roux'), (14, 'Nicolas', 'David'), (15, 'Océane', 'Bertrand'), (16, 'Paul', 'Morel'),
    (17, 'Quitterie', 'Fournier'), (18, 'Rachid', 'Girard'), (19, 'Sophie', 'Bonnet'), (20, 'Thomas', 'Dupont'),
    (21, 'Ursule', 'Lambert'), (22, 'Victor', 'Fontaine'), (23, 'Wendy', 'Rousseau'), (24, 'Xavier', 'Vincent'),
    (25, 'Yasmine', 'Muller')
) AS v(n, first_name, last_name)
ON CONFLICT (id) DO NOTHING;

INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id
FROM users u
JOIN roles r ON r.name = CASE
    -- Admin only for the two seeded accounts: matched by e-mail too, so an existing row at id
    -- 10 or 11 (kept by ON CONFLICT DO NOTHING above) never gets the role silently.
    WHEN (u.id, u.email) IN ((40, 'rgaa-console-admin@mairie360.fr'), (41, 'rgaa-console-writer@mairie360.fr')) THEN 'Admin'
    WHEN u.id IN (51, 52) THEN 'Maire'
    WHEN u.id IN (53, 54, 55) THEN 'Responsable'
    ELSE 'User'
END
WHERE (u.id, u.email) IN ((40, 'rgaa-console-admin@mairie360.fr'), (41, 'rgaa-console-writer@mairie360.fr'))
   OR u.id = 42 OR u.id BETWEEN 51 AND 75
ON CONFLICT DO NOTHING;

-- Groups (the owner is added as a member by a trigger).
INSERT INTO groups (id, owner_id, name, description, created_at)
VALUES
    (40, 40, 'Services techniques', 'Voirie, bâtiments et espaces verts.', '2026-01-07 09:00:00'),
    (41, 40, 'Conseil municipal', 'Élus et secrétariat du conseil.', '2026-01-07 09:00:00')
ON CONFLICT (id) DO NOTHING;
INSERT INTO group_members (group_id, user_id, joined_at)
-- Typed literals: a UNION resolves untyped ones as text, which a timestamp column refuses.
SELECT 40, id, '2026-01-08 09:00:00'::timestamp FROM users WHERE id BETWEEN 53 AND 58
UNION ALL
SELECT 41, id, '2026-01-08 09:00:00'::timestamp FROM users WHERE id IN (51, 52, 59)
ON CONFLICT DO NOTHING;

-- Sessions of the main administrator (Sessions tab): one active, one revoked, one expired.
-- expires_at is set by a BEFORE INSERT trigger (now() + 7 days), hence the UPDATE.
INSERT INTO sessions (id, user_id, token_hash, device_info, ip_address, created_at)
VALUES
    ('00000000-0000-4000-8000-000000000101', 40, 'rgaa-token-hash-active', 'Firefox 133 sur Ubuntu', '192.0.2.10', '2026-01-14 08:30:00+01'),
    ('00000000-0000-4000-8000-000000000102', 40, 'rgaa-token-hash-revoked', 'Chrome 131 sur Windows 11', '192.0.2.11', '2026-01-10 14:00:00+01'),
    ('00000000-0000-4000-8000-000000000103', 40, 'rgaa-token-hash-expired', 'Safari 18 sur iPhone', '192.0.2.12', '2025-12-20 18:15:00+01')
ON CONFLICT (id) DO NOTHING;
UPDATE sessions SET expires_at = '2030-01-14 08:30:00+01' WHERE id = '00000000-0000-4000-8000-000000000101';
UPDATE sessions SET expires_at = '2030-01-10 14:00:00+01', revoked_at = '2026-01-12 17:45:00+01'
    WHERE id = '00000000-0000-4000-8000-000000000102';
UPDATE sessions SET expires_at = '2025-12-27 18:15:00+01' WHERE id = '00000000-0000-4000-8000-000000000103';

-- Explicit ids do not move the sequences.
SELECT setval(pg_get_serial_sequence('users', 'id'), GREATEST((SELECT max(id) FROM users), 1000));
SELECT setval(pg_get_serial_sequence('groups', 'id'), GREATEST((SELECT max(id) FROM groups), 1000));

COMMIT;
