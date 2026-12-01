# 💛 Plateforme d'invitations de mariage

Next.js 15 (App Router) · Supabase · Tailwind CSS v4 · design system **my-ui** (`src/components/my-ui`)

## 👥 Comptes et rôles

| Rôle | Accès |
|---|---|
| **Administrateur** | Page **Comptes** (créer, modifier, désactiver, supprimer, changer le rôle, réinitialiser le mot de passe) + tout le reste |
| **Client** | Invitations, tables, accueil jour J, paramètres de l'invitation |
| **Service** | Se connecte, aucun accès aux données pour le moment |

- Le compte de `ADMIN_EMAIL` est toujours administrateur et actif.
- Les comptes sont créés par l'admin (menu **Comptes**). Toute inscription faite en dehors de l'application est **inactive** et n'a accès à rien.
- La sécurité est appliquée **dans la base** (RLS Supabase) et dans l'API, pas seulement à l'écran.
- Conseil : dans Supabase → Authentication → Sign In / Providers, désactivez « Allow new users to sign up ».

## 🔎 Mes invitations
Chaque invitation garde **qui l'a créée**. Dans *Invitations*, *Tableau de bord* et *Tables* : bouton **Toutes / Mes invitations**, plus le filtre **Créée par : …** (le choix est mémorisé sur l'appareil). Depuis *Comptes*, cliquer le nombre d'invitations d'une personne ouvre ses invitations.

- **Invitations numériques** : lien personnel `/nom-invite-123456`, envoi WhatsApp en 1 clic, aperçu du lien avec image, indicateur d'ouverture en temps réel.
- **Invitations papier** : ajoutées directement, cartes imprimables avec QR code + code + table.
- **Code unique à 6 chiffres** par invitation. Il ne change **jamais** : vous pouvez renommer l'invité ou changer sa table, le code (et le QR) désigne toujours la même personne. Si le nom change, l'ancien lien redirige automatiquement vers le nouveau.
- **Tables** : création / suppression / capacité / ordre, placement des invités (numériques et papier sur la même table), indicateur de type pour chaque invité.
- **Accueil jour J** : scan du QR (caméra) ou saisie du code → nom, places, table, confirmation d'arrivée.
- **Paramètres** (icône ⚙️ en haut à droite) : couple, date, message, verset, programme, lieu, tous les titres, message WhatsApp, image/titre/description de l'aperçu du lien, photo, lettrage, musique, tables.
- **DataTable** moderne : recherche, tri, filtres, pagination, sélection multiple + actions groupées, colonnes masquables, export CSV, vue cartes sur mobile.

---

## 🚀 Installation (aucune requête SQL à lancer à la main)

1. Créez un projet sur [supabase.com](https://supabase.com).
2. Copiez `.env.example` en `.env.local` et remplissez :
   | Variable | Où la trouver |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API |
   | `SUPABASE_DB_URL` | Bouton **Connect** → *Session pooler* → URI (remplacez `[YOUR-PASSWORD]`) |
   | `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Votre choix : le compte est créé automatiquement |
   | `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` en local, votre domaine en production |
3. Lancez :
   ```bash
   npm install
   npm run dev
   ```
   Au démarrage, l'application **crée automatiquement** les tables, la fonction de code unique, la sécurité (RLS), le temps réel, le bucket d'images et le compte admin (voir `src/lib/setup.ts`). Le terminal affiche `✓ [setup] Schéma Supabase prêt`.
4. Ouvrez http://localhost:3000 → connectez-vous avec `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

> Secours : le même script est dans `supabase/schema.sql` si vous préférez le coller dans le SQL Editor.

### Déploiement (Vercel)
Importez le projet, ajoutez les mêmes variables d'environnement (avec `NEXT_PUBLIC_SITE_URL=https://votre-domaine.com`), déployez.

---

## 🔗 Liens & codes

- Format : `https://votre-domaine.com/jean-marie-482913`
- Seul le code final compte. `/n-importe-quoi-482913` redirige vers le bon nom.
- `/apercu` : aperçu de l'invitation avec un invité fictif (pas de suivi).
- `?preview=1` sur un lien : vous pouvez le voir sans compter une ouverture.

### Indicateur d'ouverture (liste des invitations)
- ○ gris : pas encore envoyé · ● ambre : envoyé, pas ouvert · ● vert : ouvert (survolez pour voir combien de fois et quand).
- Les robots d'aperçu WhatsApp/Facebook ne sont **pas** comptés : seule une vraie ouverture par l'invité l'est.

### Message WhatsApp — variables
`{nom}` `{couple}` `{date}` `{heure}` `{lien}` `{code}` `{table}` `{places}` `{lieu}`
(utilisables aussi dans le titre et la description de l'aperçu du lien)

Les numéros commençant par `0` reçoivent l'indicatif par défaut (243 pour la RDC, modifiable).

### Image du lien
Paramètres → *WhatsApp & lien* → téléversez une image (redimensionnée automatiquement en 1200 px). WhatsApp met les aperçus en cache : sur un lien déjà partagé, la nouvelle image peut tarder à apparaître.

---

## 📁 Structure

```
src/
  app/
    [slug]/            → page publique de l'invitation (+ invitation.css, style d'origine)
    admin/             → tableau de bord, invitations, tables, accueil, paramètres, impression
    api/open           → suivi d'ouverture du lien
    api/accounts       → gestion des comptes (admin)
    api/me             → « Mon compte »
    api/upload         → envoi d'images / musique vers Supabase Storage
    login/
  components/
    my-ui/             → votre kit de composants (DataTable, Dialog, Select, thème clair/sombre…)
    admin/             → menu, en-tête, contrôle des rôles, « Mon compte »
    invitation/        → rendu de l'invitation
    invitations/       → formulaire, indicateurs, actions (WhatsApp, copie…)
    settings/ tables/
  lib/                 → Supabase, store temps réel, types, valeurs par défaut, setup auto
supabase/schema.sql
public/invitation/     → photo, lettrage « Save the date », musique, image d'aperçu par défaut
```

## Dernières évolutions
- Onglet **Par table** dans Invitations : choisir une table, voir/déplacer/retirer ses invités, en ajouter.
- Icône **WhatsApp** sur chaque ligne/carte ; cartes mobiles compactes (nom, places, table, WhatsApp).
- **Tableau de bord** minimal : liste « À faire » + dernières ouvertures (plus de KPI).
- **Tables** : plan visuel (tables rondes avec une chaise par place, initiale de l'invité), bascule Plan / Liste.
- Sélecteur de couleur retiré.
- Déconnexions : le middleware ne rafraîchit plus la session (conflit de jetons) ; le navigateur s'en charge. Dans Supabase → Authentication → Sessions, laissez « Time-box » et « Inactivity timeout » vides.
- Tables : titre + description facultative ; au survol du plan, liste des invités.

## Connexion (système maison, sans l'auth Supabase)
- Comptes dans la table `profiles` (mot de passe haché en scrypt), session par cookie signé httpOnly de 30 jours (glissants).
- Le navigateur ne parle plus jamais à Supabase : tout passe par l'API de l'app, qui vérifie la session et le rôle. Les tables sont verrouillées (RLS sans règle).
- Mise à jour depuis la version Supabase-auth : seul le compte `ADMIN_EMAIL` reçoit son mot de passe automatiquement. Les autres comptes existants doivent recevoir un nouveau mot de passe par l'admin (page Comptes). `ADMIN_RESET_PASSWORD=true` réinitialise le mot de passe admin.
- Plus de temps réel Supabase : l'écran se met à jour toutes les 20 s et au retour sur l'onglet.

## Logo & favicon
Logo « Votre Invitation » dans `public/brand/` (clair/sombre selon le thème) ; favicon, icône iOS/Android et manifest dans `public/`. Menu « … » : affiché au-dessus du tableau (plus coupé).

## Tables réservées
Chaque table peut être « Partagée » (tout le monde y place des invités) ou réservée à une personne : elle seule (et l'admin) la voit et peut y placer. Contrôlé côté serveur.
Invitations : solo = 1 place, couple = 2, famille = nombre libre ; plus de téléphone ni de notes ; table avec recherche.
