// MAIR-1388: the shared dataset of the version comparison. The artifact « Front unique Mairie360 » shows one
// account (Claire Martin) at the fixed clock 2026-12-07 10:00; the simulated BFF (mock-bff.mjs) answers the front
// with these values so that both sides show the same data. Every answer is a contract answer: `npm run
// test:contracts` (tests/design-match-dataset.test.cjs) validates each one against contracts/openapi.json.
//
// `scenarios.<name>` holds the answers of a scenario, keyed by `METHOD /contract/template`; a scenario only lists
// what differs from `default`, and a read nobody lists gets the smallest answer of the contract
// (contract-sample.mjs). `errors` lists the reads answered 503, `delay` holds every read that long (milliseconds).

const person = (id, name) => ({ id: `user-${id}`, name, avatarUrl: null });
const claire = person(1, 'Claire Martin');
const julien = person(2, 'Julien Bernard');
const sophie = person(3, 'Sophie Laurent');

const me = {
  user: { id: 1, first_name: 'Claire', last_name: 'Martin', email: 'claire.martin@saint-andre.fr', status: 'online', role: 'Admin' },
  groups: [{ id: 1, name: 'Services techniques', owner_id: 1, description: null }],
  roles: [{ id: 1, name: 'Admin' }],
  modules: ['dashboard', 'projects', 'calendar', 'messages', 'training', 'admin', 'settings'],
};

const dashboard = {
  userFirstName: 'Claire',
  userLastName: 'Martin',
  userRole: 'Admin',
  communeName: 'Saint-André',
  onboardingCompleted: true,
  unreadMessages: 6,
  projects: [
    { id: 'p-1', title: 'Rénovation de la mairie', progress: 65, status: 'in-progress', dueDate: '2026-12-15T00:00:00.000Z' },
    { id: 'p-2', title: 'Plan local d’urbanisme', progress: 80, status: 'in-progress', dueDate: '2027-03-30T00:00:00.000Z' },
    { id: 'p-3', title: 'Application citoyenne', progress: 100, status: 'done', dueDate: '2026-09-01T00:00:00.000Z' },
    { id: 'p-4', title: 'Festival d’été 2027', progress: 0, status: 'todo', dueDate: '2027-06-01T00:00:00.000Z' },
  ],
  tasks: [
    { id: 't-1', title: 'Valider le budget 2027', dueDate: '2026-12-07T17:00:00.000Z', priority: 'high', completed: false, projectId: 'p-1' },
    { id: 't-2', title: 'Répondre à la préfecture', dueDate: '2026-12-08T17:00:00.000Z', priority: 'high', completed: false, projectId: 'p-2' },
    { id: 't-3', title: 'Préparer le conseil municipal', dueDate: '2026-12-10T17:00:00.000Z', priority: 'medium', completed: false, projectId: 'p-1' },
    { id: 't-4', title: 'Mettre à jour le site web', dueDate: '2026-12-11T17:00:00.000Z', priority: 'low', completed: false, projectId: 'p-3' },
  ],
  trainings: [
    { id: 'c-1', title: 'Accueil du public en situation de handicap', status: 'in-progress', completedModules: 3, totalModules: 5, progress: 60, dueDate: '2026-11-30' },
    { id: 'c-2', title: 'RGPD : les bons réflexes en mairie', status: 'in-progress', completedModules: 1, totalModules: 4, progress: 25, dueDate: '2026-12-15' },
    { id: 'c-3', title: 'Prise en main de Mairie360', status: 'done', completedModules: 6, totalModules: 6, progress: 100, dueDate: null },
    { id: 'c-4', title: 'Marchés publics : les bases', status: 'todo', completedModules: 0, totalModules: 6, progress: 0, dueDate: '2027-01-31' },
  ],
  events: [
    { id: 'e-1', title: 'Réunion de service', date: '2026-12-09', startTime: '09:30', location: 'Bureau 204' },
    { id: 'e-2', title: 'Organisation du marché de Noël', date: '2026-12-11', startTime: '14:00', location: 'Salle des fêtes' },
    { id: 'e-3', title: 'Conseil municipal', date: '2026-12-17', startTime: '18:00', location: 'Salle du conseil' },
    { id: 'e-4', title: 'Vœux du maire', date: '2027-01-09', startTime: '18:30', location: 'Salle des fêtes' },
  ],
  metrics: { totalProjects: 4, eventsThisMonth: 3, eventsPeriod: { from: '2026-12-01', to: '2026-12-31' } },
  sources: { projects: 'available', tasks: 'available', calendar: 'available', trainings: 'available', messages: 'available' },
};

const STATUS = { todo: 'À faire', 'in-progress': 'En cours', review: 'En revue', 'on-hold': 'Suspendu', done: 'Terminé' };
const PRIORITY = { high: 'Haute', medium: 'Moyenne', low: 'Basse' };
const allowed = { canView: true, canEdit: true, canDuplicate: true, canDelete: true, canCreateTask: true, canAssignMembers: true, canClose: true, canReopen: true };
const project = (id, title, status, priority, progress, dueDate, total, completed) => ({
  id, title, description: `${title} : suivi du projet par les services de la mairie.`,
  status, statusLabel: STATUS[status], priority, priorityLabel: PRIORITY[priority],
  responsible: claire, assignees: [claire, julien], labels: ['mairie'], progress, dueDate,
  createdAt: '2026-09-01T08:30:00.000Z',
  members: [{ ...claire, role: 'manager' }, { ...julien, role: 'contributor' }, { ...sophie, role: 'reader' }],
  myRole: 'manager', budgetVoted: 12000000, budgetCommitted: 7800000,
  tasks: { total, completed, active: total - completed, archived: 0 }, permissions: allowed,
});
const projects = [
  project('p-1', 'Rénovation de la mairie', 'in-progress', 'high', 65, '2026-12-15T00:00:00.000Z', 12, 8),
  project('p-2', 'Plan local d’urbanisme', 'in-progress', 'medium', 80, '2027-03-30T00:00:00.000Z', 10, 8),
  project('p-5', 'Réfection de la voirie', 'review', 'medium', 90, '2026-12-20T00:00:00.000Z', 6, 5),
  project('p-3', 'Application citoyenne', 'done', 'low', 100, '2026-09-01T00:00:00.000Z', 9, 9),
  project('p-4', 'Festival d’été 2027', 'todo', 'low', 0, '2027-06-01T00:00:00.000Z', 4, 0),
];
const column = status => {
  const ids = projects.filter(item => item.status === status).map(item => item.id);
  return { status, label: STATUS[status], projectIds: ids, count: ids.length };
};
const projectsPage = {
  access: { role: 'Admin', scope: 'all', canCreateProject: true, canManageProjects: true, canManageTasks: true, canUpdateAssignedTaskStatus: true, canCommentTasks: true, user: { id: 'user-1', name: 'Claire Martin' } },
  page: { title: 'Projets', subtitle: 'Suivez l’avancement des projets de la commune.', defaultView: 'kanban', views: [{ value: 'kanban', label: 'Kanban' }, { value: 'table', label: 'Tableau' }, { value: 'grid', label: 'Grille' }] },
  filters: { search: null, status: 'all', priority: 'all', statuses: [{ label: 'Tous les statuts', value: 'all' }, ...Object.entries(STATUS).map(([value, label]) => ({ label, value }))], priorities: [{ label: 'Toutes les priorités', value: 'all' }, ...Object.entries(PRIORITY).map(([value, label]) => ({ label, value }))] },
  options: { members: [claire, julien, sophie].map(item => ({ label: item.name, value: item.id, name: item.name, avatarUrl: null })), labels: [{ label: 'mairie', value: 'mairie' }] },
  summary: { totalProjects: projects.length, projectsByStatus: { 'in-progress': 2, review: 1, done: 1, todo: 1 }, projectsByPriority: { high: 1, medium: 2, low: 2 } },
  kanban: { columns: ['todo', 'in-progress', 'review', 'done'].map(column) },
  projects,
  pagination: { page: 1, limit: 50, total: projects.length, hasNextPage: false },
};

const assignees = [
  { id: 1, name: 'Claire Martin', email: 'claire.martin@saint-andre.fr', role: 'Admin' },
  { id: 2, name: 'Julien Bernard', email: 'julien.bernard@saint-andre.fr', role: 'User' },
  { id: 3, name: 'Sophie Laurent', email: 'sophie.laurent@saint-andre.fr', role: 'Responsable' },
];
const event = (id, title, date, startTime, endTime, location, category) => ({
  id, title, date, startTime, endTime, location, category, service: 'Mairie', description: '',
  assigneeIds: [1, 2], assignees: assignees.slice(0, 2), approvalStatus: 'approved', createdById: 1,
  canValidate: true, canEdit: true, canDelete: true, myParticipation: 'accepted', canRespond: true, visibility: 'public',
});
const calendar = {
  events: [
    event('e-1', 'Réunion de service', '2026-12-09', '09:30', '10:30', 'Bureau 204', 'meeting'),
    event('e-2', 'Organisation du marché de Noël', '2026-12-11', '14:00', '16:00', 'Salle des fêtes', 'activity'),
    event('e-3', 'Conseil municipal', '2026-12-17', '18:00', '20:00', 'Salle du conseil', 'meeting'),
    event('e-5', 'Commémoration', '2026-12-05', '11:00', '12:00', 'Monument aux morts', 'ceremony'),
  ],
  users: {},
  assignees,
  categories: [{ label: 'Réunion', value: 'meeting' }, { label: 'Activité', value: 'activity' }, { label: 'Cérémonie', value: 'ceremony' }, { label: 'Autre', value: 'other' }],
  services: [{ label: 'Mairie', value: 'Mairie' }, { label: 'Services techniques', value: 'Services techniques' }],
  currentUser: { id: 1, name: 'Claire Martin', email: 'claire.martin@saint-andre.fr', role: 'Admin', groupIds: [1] },
  assigneeScope: 'all',
};

const currentAgent = { id: 1, name: 'Claire Martin', email: 'claire.martin@saint-andre.fr', role: 'Admin', service: 'Mairie', position: 'Secrétaire générale' };
const message = (id, authorId, authorName, direction, content, sentAt) => ({
  id, conversationId: 'conv-1', content, sentAt, authorId, authorName, direction, kind: 'user', deleted: false,
  mentionsEveryone: false, groupMentions: [], links: [], reactions: [],
});
const messaging = {
  contacts: [
    { id: 2, name: 'Julien Bernard', email: 'julien.bernard@saint-andre.fr', department: 'Services techniques', initials: 'JB', presence: 'online' },
    { id: 3, name: 'Sophie Laurent', email: 'sophie.laurent@saint-andre.fr', department: 'Urbanisme', initials: 'SL', presence: 'away' },
  ],
  currentUser: currentAgent,
  conversations: [
    { id: 'conv-1', name: 'Julien Bernard', kind: 'direct', contactId: 2, initials: 'JB', presence: 'online', department: 'Services techniques', lastMessage: 'Je passe en fin de matinée.', lastMessageAt: '2026-12-07T09:42:00.000Z', unreadCount: 2, memberCount: 2 },
    { id: 'conv-2', name: 'Préparation du conseil', kind: 'group', initials: 'PC', lastMessage: 'L’ordre du jour est en ligne.', lastMessageAt: '2026-12-06T16:10:00.000Z', unreadCount: 4, memberCount: 5 },
  ],
  activeConversationId: 'conv-1',
  messages: [
    message('m-1', 2, 'Julien Bernard', 'incoming', 'Bonjour Claire, les devis de la rénovation sont arrivés.', '2026-12-07T09:30:00.000Z'),
    message('m-2', 1, 'Claire Martin', 'outgoing', 'Merci, je les regarde ce matin.', '2026-12-07T09:35:00.000Z'),
    message('m-3', 2, 'Julien Bernard', 'incoming', 'Je passe en fin de matinée.', '2026-12-07T09:42:00.000Z'),
  ],
};

const course = (id, title, statusValue, progress, mandatory) => ({
  id, title, description: `${title} : formation proposée aux agents de la commune.`, instructor: 'Centre de formation',
  rating: 4.5, ratingCount: 12, duration: '2 h', durationSeconds: 7200, chapters: 5, learners: 24, category: 'Accueil',
  level: 'beginner', mandatory, source: 'internal', statusValue, progress,
  titleBadge: mandatory ? { label: 'Obligatoire', variant: 'mandatory' } : undefined,
  levelBadge: { label: 'Débutant', variant: 'beginner' },
  statusBadge: { label: { 'not-started': 'À faire', 'in-progress': 'En cours', completed: 'Terminée' }[statusValue], variant: { 'not-started': 'notStarted', 'in-progress': 'inProgress', completed: 'completed' }[statusValue] },
});
const elearning = {
  user: { id: '1', name: 'Claire Martin', initials: 'CM', email: 'claire.martin@saint-andre.fr', isAdmin: true, role: 'Admin' },
  notifications: { unreadCount: 0 },
  catalog: {
    title: 'E-learning', subtitle: 'Formez-vous à votre rythme.', certificationCount: 1, emptyLabel: 'Aucune formation ne correspond à votre recherche.',
    statuses: [{ label: 'Toutes', value: 'all' }, { label: 'À faire', value: 'not-started' }, { label: 'En cours', value: 'in-progress' }, { label: 'Terminées', value: 'completed' }],
    courses: [
      course('c-1', 'Accueil du public en situation de handicap', 'in-progress', 60, true),
      course('c-2', 'RGPD : les bons réflexes en mairie', 'in-progress', 25, true),
      course('c-3', 'Prise en main de Mairie360', 'completed', 100, false),
      course('c-4', 'Marchés publics : les bases', 'not-started', 0, false),
    ].map(item => JSON.parse(JSON.stringify(item))),
  },
};

const adminUser = (id, first, last, role, account_status, methods) => ({
  id, first_name: first, last_name: last, email: `${first}.${last}@saint-andre.fr`.toLowerCase(), phone_number: null,
  status: 'online', is_archived: false, roles: [{ id: role === 'Admin' ? 1 : 2, name: role }], account_status,
  active_sessions: account_status === 'active' ? 1 : 0, last_login_at: account_status === 'active' ? '2026-12-07T08:00:00.000Z' : null,
  two_factor: { methods, last_verified_at: methods.length ? '2026-12-07T08:00:00.000Z' : null }, service: { id: 1, name: 'Mairie' },
});
const adminUsers = {
  users: [
    adminUser(1, 'Claire', 'Martin', 'Admin', 'active', ['totp', 'backup_codes']),
    adminUser(2, 'Julien', 'Bernard', 'User', 'active', []),
    adminUser(3, 'Sophie', 'Laurent', 'Responsable', 'invited', []),
  ],
  page: 1, page_size: 20, total: 3, total_pages: 1,
};

const MODULES = ['dashboard', 'projects', 'calendar', 'messages', 'training', 'settings'];
const adminRoles = { roles: [
  { id: 1, name: 'Admin', description: 'Accès complet, administration comprise.', can_be_deleted: false, modules: [...MODULES, 'admin'] },
  { id: 2, name: 'User', description: 'Agent de la mairie.', can_be_deleted: false, modules: MODULES },
  { id: 3, name: 'Responsable', description: 'Responsable de service.', can_be_deleted: true, modules: MODULES },
] };
const adminGroups = { groups: [
  { id: 1, name: 'Services techniques', description: 'Voirie, bâtiments et espaces verts.', owner_id: 1, color: 'blue', project_count: 2 },
  { id: 2, name: 'Urbanisme', description: 'Permis et plan local d’urbanisme.', owner_id: 3, color: 'green', project_count: 1 },
] };
const adminServices = { services: [{ id: 1, name: 'Mairie', created_at: '2026-01-05T09:00:00.000Z', agents: 3 }] };

const session = (id, device_info, created_at) => ({ id, device_info, ip_address: '192.0.2.10', created_at, expires_at: '2026-12-14T10:00:00.000Z', revoked_at: null });
const settings = {
  profile: { first_name: 'Claire', last_name: 'Martin', email: 'claire.martin@saint-andre.fr', phone: null, phone_country: null, pending_email: null, biography: null, job_title: 'Secrétaire générale', has_photo: false, service: { id: 1, name: 'Mairie' } },
  sessions: [session('s-1', 'Firefox sur Windows', '2026-12-07T08:00:00.000Z'), session('s-2', 'Safari sur iPhone', '2026-12-05T18:20:00.000Z')],
  current_session_id: 's-1',
  session_history: [session('s-0', 'Chrome sur Windows', '2026-11-28T08:10:00.000Z')],
  appearance: { theme: 'light', font_family: null, font_size: null, density: null },
  general: { language: 'fr', timezone: 'Europe/Paris', date_format: null, home_page: '/dashboard', auto_open_notifications: false, autosave: true },
  notifications: { email: true, push: false, desktop: false, messages: true, projects: true, calendar: true, system_updates: false, login_alerts: true, training: true, email_frequency: 'immediate' },
  sources: { sessions: 'available', session_history: 'available', preferences: 'available', notifications: 'available' },
};

const READS = ['GET /dashboard/bootstrap', 'GET /projects-page', 'GET /calendar/bootstrap', 'GET /messaging/bootstrap', 'GET /elearning/catalog', 'GET /admin/users', 'GET /admin/roles', 'GET /admin/groups', 'GET /settings/bootstrap'];

export const scenarios = {
  default: {
    answers: {
      'GET /me': me,
      'GET /session/me': me,
      'GET /dashboard/bootstrap': dashboard,
      'GET /projects-page': projectsPage,
      'GET /calendar/bootstrap': calendar,
      'GET /messaging/bootstrap': messaging,
      'GET /messaging/me': { currentUser: currentAgent },
      'GET /elearning/catalog': elearning,
      'GET /admin/users': adminUsers,
      'GET /admin/roles': adminRoles,
      'GET /admin/groups': adminGroups,
      'GET /admin/services': adminServices,
      'GET /settings/bootstrap': settings,
    },
  },
  // Lists without a row: the empty states of every section.
  empty: {
    answers: {
      'GET /dashboard/bootstrap': { ...dashboard, projects: [], tasks: [], trainings: [], events: [], metrics: { ...dashboard.metrics, totalProjects: 0, eventsThisMonth: 0 } },
      'GET /projects-page': { ...projectsPage, projects: [], kanban: { columns: projectsPage.kanban.columns.map(item => ({ ...item, projectIds: [], count: 0 })) }, summary: { totalProjects: 0, projectsByStatus: {}, projectsByPriority: {} }, pagination: { ...projectsPage.pagination, total: 0 } },
      'GET /calendar/bootstrap': { ...calendar, events: [] },
      'GET /messaging/bootstrap': { ...messaging, conversations: [], messages: [], activeConversationId: undefined },
      'GET /elearning/catalog': { ...elearning, catalog: { ...elearning.catalog, courses: [] } },
    },
  },
  // Every business read of the sections fails: the error states.
  error: { errors: READS },
  // Only the calendar source of the dashboard is down (frame « Calendrier indisponible »).
  'calendar-unavailable': {
    answers: { 'GET /dashboard/bootstrap': { ...dashboard, events: [], sources: { ...dashboard.sources, calendar: 'unavailable' } } },
  },
  // The reads take long: the loading states (the capture keeps them with `hold`).
  loading: { delay: 30000 },
};
