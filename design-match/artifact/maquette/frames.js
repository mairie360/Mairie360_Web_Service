/* Mairie360 mockup frames: the single list read by maquette.html (gallery) and maquette/driver.js (state replay).
 * id = <screen>/<view>/<state>/<theme>. `shell: true` keeps the application shell; otherwise the frame is cropped to the content.
 * steps: click {click, text?, nth?} · fill {fill, value} · key {key?, press} · js {js} · wait {wait} · until {until} · loaded. `any: true` lets a click reach a hidden simulation control. `hold: true` keeps the simulated loading. */
window.M360_MAQUETTE = {
  width: 1440,
  height: 900,
  clock: '2026-12-07T10:00:00',
  settle: 300,
  busy: '[class*="skel"], .db-sk, [aria-busy="true"]',
  hide: ['.m360-role', '.m360-mode', '#review', '#review-btn', '#review-panel', '.sim', '.sim-panel', '.sim-btn', '#demo', '.changes'],
  screens: [
    { key: 'tableau-de-bord', grow: true, title: 'Tableau de bord', file: 'tableau-de-bord.html', aliases: ['index.html', ''], route: '/', content: 'main' },
    { key: 'projets', grow: true, title: 'Projets', file: 'projets.html', route: '/projets', content: 'main' },
    { key: 'calendrier', grow: true, title: 'Calendrier', file: 'calendrier.html', route: '/calendrier', content: 'main' },
    { key: 'messagerie', title: 'Messagerie', file: 'messagerie.html', route: '/messagerie', content: 'main' },
    { key: 'e-learning', grow: true, title: 'E-learning', file: 'e-learning.html', route: '/e-learning', content: 'main' },
    { key: 'administration', grow: true, title: 'Administration', file: 'administration.html', route: '/administration', content: 'main' },
    { key: 'parametres', grow: true, title: 'Paramètres', file: 'parametres.html', route: '/parametres', content: 'main' }
  ],
  frames: [
    /* ---- Tableau de bord ---- */
    { id: 'tableau-de-bord/accueil/chargé/clair', title: 'Accueil chargé', shell: true, note: 'Frame de référence du cadre : navigation repliée, barre du haut, compte de Claire Martin.', steps: [] },
    { id: 'tableau-de-bord/accueil/chargement/clair', title: 'Accueil en chargement', hold: true, note: 'Trois squelettes par panneau.', steps: [] },
    { id: 'tableau-de-bord/accueil/vide/clair', title: 'Accueil sans donnée', steps: [{ click: '[data-group=scenario] [data-v=empty]', any: true }, { wait: 300 }, { loaded: 1 }] },
    { id: 'tableau-de-bord/accueil/erreur/clair', title: 'Service indisponible', steps: [{ click: '[data-group=scenario] [data-v=error]', any: true }, { wait: 300 }, { loaded: 1 }] },
    { id: 'tableau-de-bord/accueil/calendrier-indisponible/clair', title: 'Calendrier indisponible', note: 'Erreur partielle : seul le panneau « Événements à venir » est en défaut.', steps: [{ click: '[data-group=scenario] [data-v=unavailable]', any: true }, { wait: 300 }, { loaded: 1 }] },
    { id: 'tableau-de-bord/cadre/navigation-dépliée/clair', title: 'Cadre · navigation dépliée', shell: true, viewport: true, steps: [{ click: '#pb-toggle' }] },
    { id: 'tableau-de-bord/cadre/notifications/clair', title: 'Cadre · notifications ouvertes', shell: true, viewport: true, steps: [{ click: 'button', text: 'Notifications' }] },
    { id: 'tableau-de-bord/cadre/compte/clair', title: 'Cadre · menu du compte', shell: true, viewport: true, steps: [{ click: '.pb-user' }] },

    /* ---- Projets ---- */
    { id: 'projets/liste/chargé/clair', title: 'Liste des projets · kanban', shell: true, steps: [] },
    { id: 'projets/liste/chargement/clair', title: 'Liste des projets · chargement', hold: true, steps: [] },
    { id: 'projets/liste-tableau/chargé/clair', title: 'Liste des projets · tableau', steps: [{ click: 'main button', text: 'Tableau' }] },
    { id: 'projets/liste-grille/chargé/clair', title: 'Liste des projets · grille', steps: [{ click: 'main button', text: 'Grille' }] },
    { id: 'projets/liste/aucun-résultat/clair', title: 'Liste des projets · recherche sans résultat', steps: [{ fill: 'main input', value: 'zzz' }] },
    { id: 'projets/création/modale/clair', title: 'Nouveau projet · modale', shell: true, viewport: true, steps: [{ click: 'button', text: 'Nouveau projet' }] },
    { id: 'projets/détail/chargé/clair', title: 'Projet · vue d’ensemble', steps: [{ click: '.pcard', text: 'Rénovation de la mairie' }, { loaded: 1 }] },
    { id: 'projets/détail-tâches/chargé/clair', title: 'Projet · tâches', steps: [{ click: '.pcard', text: 'Rénovation de la mairie' }, { loaded: 1 }, { click: '[role=tab]', text: 'Tâches' }] },

    /* ---- Calendrier ---- */
    { id: 'calendrier/mois/chargé/clair', title: 'Vue mois', shell: true, steps: [] },
    { id: 'calendrier/mois/chargement/clair', title: 'Vue mois · chargement', hold: true, steps: [] },
    { id: 'calendrier/mois/erreur/clair', title: 'Calendrier indisponible', steps: [{ click: '#sim-down', any: true }, { click: 'button', text: 'Actualiser' }, { wait: 300 }, { loaded: 1 }] },
    { id: 'calendrier/semaine/chargé/clair', title: 'Vue semaine', steps: [{ click: 'button', text: 'Semaine' }] },
    { id: 'calendrier/jour/chargé/clair', title: 'Vue jour', steps: [{ click: 'button', text: 'Jour' }] },
    { id: 'calendrier/création/modale/clair', title: 'Nouvel événement · modale', shell: true, viewport: true, steps: [{ click: 'button', text: 'Créer' }] },
    { id: 'calendrier/événement/détail/clair', title: 'Détail d’un événement', shell: true, viewport: true, steps: [{ click: '.ev', text: 'Conseil municipal' }] },

    /* ---- Messagerie ---- */
    { id: 'messagerie/conversation/chargé/clair', title: 'Conversation ouverte', shell: true, steps: [] },
    { id: 'messagerie/conversation/chargement/clair', title: 'Messagerie · chargement', steps: [{ click: '[data-scen=loading]', any: true }] },
    { id: 'messagerie/conversation/erreur/clair', title: 'Messagerie indisponible', steps: [{ click: '[data-scen=error]', any: true }] },
    { id: 'messagerie/conversation/réception-retardée/clair', title: 'Réception retardée', steps: [{ click: '[data-scen=delayed]', any: true }] },
    { id: 'messagerie/liste/vide/clair', title: 'Aucune conversation', steps: [{ click: '[data-scen=none]', any: true }] },
    { id: 'messagerie/liste/aucun-résultat/clair', title: 'Recherche de conversation sans résultat', steps: [{ fill: 'main input[type=search], main input', value: 'zzz' }] },
    { id: 'messagerie/nouvelle-conversation/menu/clair', title: 'Nouvelle conversation · menu', shell: true, viewport: true, steps: [{ click: 'button', text: 'Nouvelle conversation' }] },

    /* ---- E-learning ---- */
    { id: 'e-learning/catalogue/chargé/clair', title: 'Catalogue', shell: true, steps: [] },
    { id: 'e-learning/catalogue/chargement/clair', title: 'Catalogue · chargement', steps: [{ click: '#demo [data-v=loading]', any: true }] },
    { id: 'e-learning/catalogue/vide/clair', title: 'Catalogue vide', steps: [{ click: '#demo [data-v=empty]', any: true }] },
    { id: 'e-learning/catalogue/erreur/clair', title: 'Catalogue indisponible', steps: [{ click: '#demo [data-v=error]', any: true }] },
    { id: 'e-learning/fiche/modale/clair', title: 'Fiche d’une formation', shell: true, viewport: true, steps: [{ click: 'button', text: 'Voir la fiche' }] },
    { id: 'e-learning/lecture/chargé/clair', title: 'Lecture d’une formation', shell: true, content: '#fmain', steps: [{ click: 'button', text: 'Reprendre' }] },

    /* ---- Administration ---- */
    { id: 'administration/utilisateurs/chargé/clair', title: 'Utilisateurs', shell: true, steps: [] },
    { id: 'administration/utilisateurs/erreur/clair', title: 'Utilisateurs indisponibles', steps: [{ click: '[data-act=simUsersFail]', any: true }] },
    { id: 'administration/utilisateurs/aucun-résultat/clair', title: 'Utilisateurs · recherche sans résultat', steps: [{ fill: 'main input', value: 'zzz' }] },
    { id: 'administration/utilisateurs/création-modale/clair', title: 'Nouvel utilisateur · modale', shell: true, viewport: true, steps: [{ click: 'button', text: 'Nouvel utilisateur' }] },
    { id: 'administration/rôles/chargé/clair', title: 'Rôles', steps: [{ click: '.tab', text: 'Rôles' }] },
    { id: 'administration/groupes/chargé/clair', title: 'Groupes', steps: [{ click: '.tab', text: 'Groupes' }] },
    { id: 'administration/sécurité/chargé/clair', title: 'Sécurité', steps: [{ click: '.tab', text: 'Sécurité' }] },

    /* ---- Paramètres ---- */
    { id: 'parametres/profil/chargé/clair', title: 'Profil', shell: true, steps: [] },
    { id: 'parametres/sécurité/chargé/clair', title: 'Sécurité', steps: [{ click: '#tab-securite' }] },
    { id: 'parametres/sessions/chargé/clair', title: 'Sessions', steps: [{ click: '#tab-sessions' }] },
    { id: 'parametres/notifications/chargé/clair', title: 'Notifications', steps: [{ click: '#tab-notifications' }] },
    { id: 'parametres/apparence/chargé/clair', title: 'Apparence', steps: [{ click: '#tab-apparence' }] },
    { id: 'parametres/général/chargé/clair', title: 'Général', steps: [{ click: '#tab-general' }] }
  ]
};
