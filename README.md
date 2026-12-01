# Academia — plateforme de cotes, examens et formulaires

Next.js 15 (App Router) · Supabase (Postgres + Storage + Realtime) · Tailwind CSS v4 · TypeScript

> **Aucune manipulation dans Supabase** : vous ne fournissez que les identifiants de connexion.
> Au premier démarrage, l'application crée toutes les tables, index, triggers et règles de sécurité,
> les types de cotes par défaut, les buckets de stockage et le compte administrateur.
> (Code : `src/lib/db/schema.ts` → exécuté par `src/lib/db/index.ts` et `src/instrumentation.ts`.)

---

## 1. Installation

```bash
npm install
cp .env.example .env.local     # puis remplissez les valeurs
npm run dev                    # http://localhost:3000
```

Production : `npm run build && npm start` (ou déploiement Vercel / serveur Node).

### Variables à récupérer dans Supabase

| Variable | Où la trouver |
|---|---|
| `DATABASE_URL` | Project Settings → Database → Connection string → **URI** (Session pooler, port 5432, ou Transaction pooler, port 6543) |
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project Settings → API → `anon` key |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API → `service_role` key (**serveur uniquement**) |
| `AUTH_SECRET` | `openssl rand -base64 48` |
| `SMTP_*` | Votre serveur mail (Outlook/Office 365, Gmail, Mailgun…) |

Le temps réel fonctionne **sans configuration** via un flux serveur (`/api/live`, Server-Sent Events) sur un serveur unique (dev, VPS, Docker). Supabase Realtime prend le relais en hébergement multi-instances (Vercel). Si aucun canal n'est connecté, les pages se rafraîchissent toutes les 15 s. Après chaque action (dépôt d'un test, saisie de cote…), le cache client est vidé : on ne revoit jamais l'ancien état en revenant en arrière. L'envoi de fichiers nécessite le stockage Supabase.

## 2. Compte administrateur

| Nom | Nom d'utilisateur | Matricule | E-mail | Mot de passe |
|---|---|---|---|---|
| Peter Nzana | `peter` | `ADM123` | `peternzana@outlook.fr` | `Admin@1234` |

La connexion accepte **le nom d'utilisateur, l'e-mail ou le matricule**. Changez le mot de passe après la première connexion (Mon profil).

## 3. Fonctionnalités

**Authentification maison** (pas Supabase Auth) : tables `users` / `sessions`, mots de passe bcrypt, session JWT signée (cookie httpOnly), révocation de session, verrouillage après N échecs, réinitialisation par e-mail (lien valable 60 min), changement de mot de passe obligatoire à la première connexion.
**Middleware** (`src/middleware.ts`) : protection des routes par rôle — `admin` a accès à tout, `teacher` au tableau de bord et à ses cours, `student` à son espace.

**Utilisateurs (admin)** : DataTable complète, création/modification (drawer), photo de profil, import Excel avec aperçu, validation ligne par ligne, mot de passe par défaut défini à l'import, inscription directe aux cours, actions groupées (activer, désactiver, rôle, promotion, inscrire, réinitialiser le mot de passe, supprimer), colonne **En ligne** en temps réel (présence Supabase + battement de cœur).

**Cours** : création multiple, description, crédits, volume horaire, semestre, promotion, couleur, enseignants titulaires, inscriptions (individuelles ou par promotion), évaluations.

**Cotes**
- Types de cotes formalisés (`Paramètres`) : Interrogation, TD, TP, Devoir, Projet, Examen… avec maxima par défaut.
- Une évaluation = **cours + type + N°** (ex. *Interrogation N°2*) + **maxima** (/10, /20, /30…) + pondération + date + visibilité.
- **Saisie au clavier** (`Saisie des cotes`) : recherche floue sur nom, postnom, prénom (n'importe quel ordre, sans accents) ou matricule, ↑/↓ + Entrée, cote + Entrée, retour automatique à la recherche, « abs » = absent, « 15/20 » converti au maxima, `Ctrl+Z` pour annuler, mode séquentiel, onglets **Historique** (temps réel, modifiable), **Manquants**, **Tous**.
- **Fiche de cotation** : tableau étudiants × évaluations éditable comme un tableur (Entrée = valider et descendre), filtre « cases vides », totaux, %, note pondérée /20.
- **Export Excel** officiel (en-tête établissement, légende, moyennes, mention, signature) en cochant les évaluations à inclure.
- **Import Excel** : identification par matricule ou nom, association colonnes → évaluations, cases vides (ignorer / absent / 0), aperçu des changements, sélection des lignes **et** des colonnes à importer.
- **Envoi des cotes par e-mail** (sélection ou tous) ; historique complet de chaque modification (trigger SQL).
- L'étudiant voit sa cote **dès qu'elle est saisie** (notification + temps réel).

**Examens / tests** : choix unique, choix multiples (points partiels optionnels), vrai/faux, réponse courte (réponses acceptées), numérique (tolérance), rédaction et dépôt de fichier (correction manuelle), pièces jointes par question, documents de l'examen, période d'ouverture, **chronomètre**, tentatives, mélange questions/options, une question par page, navigation verrouillée.
**Anti-triche (chaque option désactivable par test)** : copier/couper, coller, clic droit, raccourcis (F12, impression…), changement d'onglet, redimensionnement, plein écran obligatoire, **caméra** (captures périodiques), dépôt automatique après N infractions.
**Correction** : automatique au dépôt ; questions ouvertes « en attente de correction » puis note finale ; journal de surveillance et captures pour l'enseignant ; report automatique de la meilleure note dans l'évaluation liée (convertie au maxima).

**Formulaires** : 10 types de champs, destinataires (cours, étudiants, enseignants, tous), date limite avec compte à rebours, modification de réponse, réponses multiples, anonymat, rapport (synthèse graphique + tableau) et export Excel.

**Documents** : stockage privé Supabase, URL signées, visibilité (public, cours, enseignants, privé), documents personnels sur le profil.

**Calendrier** (vue semaine / mois / jour) : événements, examens et échéances de formulaires agrégés, ligne de l'heure actuelle, mini-calendrier, détail de l'événement, création par double-clic.

**Tableaux de bord** par rôle, notifications temps réel, palette de commandes `⌘K`, thème clair/sombre.

## 4. DataTable (`src/components/data-table`)

Recherche globale sans accents · filtres par colonne (texte, liste, nombre, date, booléen, **est vide / n'est pas vide**) en chips + « Ajouter un filtre » · tri multiple (Maj+clic) · sélection par page, par plage (Maj+clic) ou de toutes les lignes filtrées · barre d'actions groupées · colonnes masquables, réordonnables (glisser-déposer) et redimensionnables · vue tableau / liste · densité · pagination · export Excel/CSV (filtré ou sélection) · vue mémorisée par tableau.

## 5. Temps réel

Le serveur diffuse des **signaux d'invalidation** (portée + identifiants, aucune donnée sensible) via l'API REST Broadcast de Supabase ; les clients rechargent alors les données via l'API authentifiée. La présence (« en ligne ») utilise Supabase Presence. Toutes les tables ont la RLS activée sans policy : la clé `anon` publique ne peut rien lire.

## 6. Structure

```
src/
  middleware.ts               protection des routes par rôle
  instrumentation.ts          exécution du schéma au démarrage
  lib/db/schema.ts            ⇦ tout le SQL (tables, triggers, RLS, données initiales)
  lib/{auth,api,grades,exams,forms,storage,email,excel,realtime-server}.ts
  components/ui/*             design system (boutons, champs, badges, modales, graphiques…)
  components/data-table/*     DataTable
  app/(auth)/*                connexion, mot de passe oublié/réinitialisation
  app/(app)/dashboard/*       admin & enseignants
  app/(app)/student/*         espace étudiant
  app/take/[attemptId]        passage d'un test (anti-triche)
  app/api/*                   API REST
```

## Nouveautés (v4)

**Fiche de cotation**
- Les tests passés sur l'app apparaissent comme colonnes « TL » (meilleure note, lecture seule).
- Chaque colonne (évaluation ou test) peut être incluse ou exclue de la fiche d'un clic ; ce choix sert aux totaux, à l'export Excel et aux e-mails.
- Note pondérée sur **10** par défaut (réglable dans Paramètres → « Note pondérée sur »). Maxima par défaut des catégories : 10.

**Étudiants (enseignant / admin)**
- Recherche directe dans la barre du haut (`Ctrl + /`) : matricule, nom, postnom, prénom, nom d'utilisateur ou e-mail, avec autocomplétion → ouvre la fiche de l'étudiant.
- `Étudiants` : liste avec moyenne, cours, tests, absences, présence en ligne.
- Fiche étudiant : vue d'ensemble par cours, cotes, tests (lien vers la copie), historique des modifications. L'enseignant ne voit que **ses** cours ; l'admin voit **tout** (+ formulaires et activité).

**Applications**
- Module d'applications activables **par promotion** (Administration → Accès aux applications).
- Première application : **Invite de commandes** — simulateur fidèle de cmd.exe (Windows 10, en français) : dir, cd, md, rd, copy, move, del, ren, type, tree, echo, set (/a, /p), if, for, scripts .bat (goto, call, %1…), tubes et redirections, ipconfig, ping, tracert, nslookup, netstat, tasklist, taskkill, systeminfo, color, title, prompt, notepad… Les fichiers de chaque étudiant sont sauvegardés sur son compte.
- Pour ajouter une application : `src/lib/apps.ts` (catalogue) + composant dans `src/components/apps/<clé>/` + `APP_COMPONENTS` dans `src/app/(app)/apps/[key]/page.tsx`.

**Hors ligne**
- Saisie des cotes : instantanée, file d'attente sur l'appareil, envoi en arrière-plan par lots, reprise automatique après coupure (indicateur « Tout est synchronisé / Hors ligne »).
- Tests : réponses et infractions gardées sur l'appareil pendant une coupure, renvoyées au retour du réseau ; dépôt mis en attente s'il n'y a pas de connexion ; envoi de secours à la fermeture de la page. Tolérance serveur de 90 s après l'heure limite.

## Notifications push (schéma v12)

- Variables Vercel : `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (les mêmes que FPI). Redéployer après les avoir ajoutées.
- Au premier passage sur le tableau de bord, chaque utilisateur se voit proposer d'activer les notifications sur son appareil (Activer / Plus tard / Non merci). Réglage aussi dans Profil → Informations.
- Chaque notification de l'app (cotes, tests, documents, groupes…) part aussi en push, après la réponse au navigateur. Les abonnements expirés sont supprimés automatiquement.
- iPhone : uniquement dans l'app ajoutée à l'écran d'accueil (iOS 16.4+).

## Pondération par type d'évaluation (schéma v11)

- Fiche de cotation → « Définir la pondération » : un pourcentage par type (ex. TD & TP 15 %, Interrogation 20 %, Exposés 15 %, Examens 50 %), total = 100 %.
- Chaque type compte pour (cotes obtenues / maxima du type) × son pourcentage ; total /100, note sur l'échelle et mention en découlent (fiche, export Excel, fiche étudiant).
- Un type sans évaluation dans la fiche est ignoré et le total est ramené sur les autres.
- Les cases des évaluations à plusieurs cotations (dont les évaluations de groupe) sont affichées en colonnes séparées, suivies du total de l'évaluation.

## Plusieurs cotations et évaluations de groupe (schéma v9)

- Une évaluation a une seule cote par défaut. Option « Plusieurs cotations » (ex. Rapport /10 + Présentation /5) : la cote de l'évaluation est la somme, le maxima la somme des maxima.
- Saisie des cotes : un champ par cotation (Entrée passe à la suivante). Onglet « Groupe » : recherche du groupe (nom ou membre), même cote pour tous les membres cochés sur une cotation, ou case par case.
- La fiche de cotation affiche ces colonnes en lecture seule (la saisie se fait dans « Saisie des cotes »).
- Évaluations de groupe (schéma v10) : créées depuis la page d'un groupement ou l'onglet « Groupe », avec plusieurs cases de cote (Question 1, Question 2…). Ce sont des évaluations du cours (cote = total des cases). « Cote pour tout le groupe » (activé par défaut) : la cote tapée pour un membre va à tous ; désactivé = membre par membre. La page du groupement affiche les totaux par membre (aussi dans l'export Excel).
- Groupes : noms par modèle (dont plages `{a-b}{1-4}{a-d}`) ou liste libre, renommables dans l'aperçu ; chef choisi d'un clic.

## Tests « d'abord dans le navigateur » (schéma v8) — offres gratuites

Pour tenir des centaines d'étudiants en même temps sur Vercel Hobby et Supabase gratuit :

- Pendant le test, les réponses et le journal de surveillance restent dans le navigateur (localStorage).
- Copie de secours : une seule requête toutes les ~2 min 30 (`/api/attempts/[id]/sync`), décalée au hasard selon l'étudiant.
- Dépôt : une seule requête avec la copie complète (`/api/attempts/[id]/submit`). À la fin du temps, chaque copie part après 0 à 20 s au hasard.
- Copie arrivée après l'heure limite (réseau coupé) : acceptée, marquée « en retard de X min » chez l'enseignant.
- Caméra : 4 captures à des moments imprévisibles au lieu d'une par minute.
- Temps réel réservé au personnel : les étudiants n'ouvrent pas de connexion Supabase Realtime (limite gratuite : 200). Leurs pages se rafraîchissent à chaque navigation et toutes les 5 min.
- Estimation : 700 étudiants pendant 1 h ≈ 15 000 requêtes (contre ~200 000 avant).

## Groupes de travail (schéma v7, migration automatique)

- **Enseignant / admin** → menu « Groupes de travail » : choisir un cours, la taille des groupes, l'ordre (alphabétique, matricule, hasard), le modèle de nom (`Groupe {n}`, `Groupe {A}`, `Groupe A{n}`, `Groupe a1{a}`, `G{nn}`) et le mode de répartition (à la suite, sauter 1, 2 ou 3 personnes). Aperçu en direct avant création.
- Le reste est ajouté aux premiers groupes, ou forme un dernier groupe plus petit.
- Rôles : chef (obligatoire, premier membre par défaut), sous-chef, secrétaire. Déplacement et retrait de membres, export Excel (feuille « Groupes » + feuille « Bureau »).
- **Espace du groupe** (`/groups/[id]`) : mots du bureau (chef, sous-chef, secrétaire), rencontres convoquées par le chef ou le sous-chef (date, durée, lieu, ordre du jour), réponses des membres (présent / peut-être / absent), appel par le chef ou le secrétaire.
- **Étudiant** → menu « Mes groupes » et carte sur l'accueil. Notifications et mise à jour en temps réel.

## Déploiement sur Vercel

1. **Base de données** — dans Supabase → *Connect*, copiez l'URL du **Transaction pooler** (port **6543**) dans `DATABASE_URL`.
   N'utilisez pas le Session pooler (5432) sur Vercel : chaque instance ouvre ses propres connexions et on atteint vite « max clients reached ».
2. **Variables d'environnement** (Vercel → Settings → Environment Variables) : toutes celles de `.env.example`.
   `APP_URL` = l'adresse publique du site (ex. `https://academia.vercel.app`), utilisée dans les e-mails.
3. **Région** — `vercel.json` place les fonctions à Dublin (`dub1`), au plus près d'une base Supabase `eu-west-1`.
   Si votre projet Supabase est ailleurs, changez la région (ex. `fra1` pour eu-central-1).
4. **Temps réel** — sur Vercel, il passe uniquement par Supabase Realtime (le flux `/api/live` se désactive tout seul).
   Dans Supabase → Project Settings → Realtime, laissez l'accès public aux canaux autorisé (pas « private channels only »).
   Si le temps réel est indisponible, les pages se rafraîchissent automatiquement (15 s, ou 60 s en filet de sécurité).
5. **Fichiers** — Vercel refuse les requêtes de plus de 4,5 Mo : au-delà de 3,5 Mo, les fichiers partent directement
   du navigateur vers Supabase Storage (URL signée), puis la route les récupère. Rien à configurer. Limite : 50 Mo par fichier.
   Les téléchargements passent par des liens signés (aucun fichier ne transite par Vercel).
6. **Durées** — les routes lourdes (imports, exports, envoi des cotes par e-mail) déclarent `maxDuration = 60` ;
   les e-mails partent 5 par 5 sur une connexion SMTP réutilisée.
7. Avant le premier déploiement, testez en local : `npm install && npm run build && npm start`.

Au premier démarrage, le schéma de la base et le compte admin sont créés automatiquement (comme en local).

## Réduire la consommation Vercel (ce qui tourne où)

| Tâche | Où ça tourne |
|---|---|
| Présence « en ligne » | Supabase Realtime (Presence). « Vu à » mis à jour dans la requête de session (plus de battement de cœur) |
| Diffusion temps réel | Postgres → `realtime.send()` (Broadcast from Database), repli REST si indisponible |
| Envoi de fichiers ≥ 512 Ko | Navigateur → Supabase Storage directement ; le serveur ne fait que **déplacer** le fichier dans Supabase |
| Téléchargements, photos | Liens signés / publics Supabase (aucun octet via Vercel) |
| Réponses d'examen | Gardées sur l'appareil, envoyées par lots (2,5 s après la dernière frappe, 6 s max) |
| Saisie des cotes | File locale, envoi par lots toutes les ~2 s |
| Rafraîchissement des pages | Temps réel ; pas de rechargement si les données ont < 15 s ; filet de sécurité 5 min (30 s si temps réel coupé) |
| Navigation | Pages visitées réutilisées 60 s, pas de préchargement automatique des liens du menu |
| Mots de passe (bcrypt) | **Postgres / pgcrypto** (dans Supabase). Repli bcryptjs si pgcrypto absent |
| Excel : imports, fiche de cotation, exports des tableaux, modèle d'import, réponses aux formulaires | **Navigateur** (ExcelJS chargé à la demande) |

Restent sur Vercel : l'authentification (cookie httpOnly), les règles d'accès par rôle, les lectures/écritures en base
et l'envoi d'e-mails — des tâches qui attendent surtout le réseau. Or le quota Hobby (4 h d'« Active CPU » / mois)
ne compte que le calcul, pas l'attente des requêtes à la base : ces appels coûtent très peu.

## Fonctionnalités par rôle (admin)

Page **Administration → Fonctionnalités** (`/dashboard/features`) : interrupteurs Cotes, Tests en ligne, Formulaires, Groupes, Applications, Documents, séparément pour les enseignants et les étudiants. Pour un enseignant précis, désactiver la fonction pour tous puis l'autoriser dans « Enseignants spécifiques ».
Stockage : ligne `features` de la table `settings` (aucune migration). Une fonction désactivée disparaît du menu, de l'accueil et de la palette de commandes, sa page affiche « Fonctionnalité désactivée », et ses routes API répondent 403 (règles dans `lib/features-shared.ts`, contrôle dans `route()` de `lib/api.ts`). L'admin n'est jamais limité. Les instances serveur relisent la config toutes les 60 s au plus.
