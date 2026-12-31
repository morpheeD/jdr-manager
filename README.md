# JDR Manager

Application web de gestion de sessions de jeu de rôle pour une communauté de 30 à 50 joueurs.

## Stack technique

- Next.js 15 / React 19 / TypeScript
- Supabase Auth et PostgreSQL
- Row Level Security (RLS) et fonctions RPC sécurisées
- Déploiement cible : Vercel

## Fonctionnalités présentes

### Joueurs
- Création de compte et connexion par e-mail.
- Catalogue des tables ouvertes avec scénario, système, date et places restantes.
- Demande d'inscription et suivi de ses propres demandes.
- Aucun affichage des noms des autres joueurs ni de l'identité des MJ dans le catalogue.

### Maîtres du jeu
- Proposition d'un scénario, d'une date souhaitée, d'une description et d'une capacité.
- Consultation des joueurs uniquement sur leurs propres tables.

### Administration
- Création de dates de jeu.
- Validation ou refus des propositions MJ.
- Création des tables avec capacité variable.
- Acceptation, refus ou mise en liste d'attente des demandes.
- Pointage des présences et absences.
- Historique des décisions et suggestions de rotation consultatives.

## Sécurité et confidentialité

- Les tables nominatives sont filtrées par RLS.
- Le catalogue joueur passe par la fonction `list_open_tables()`, qui ne renvoie aucune identité.
- Les listes de joueurs sont servies par `list_private_roster()` uniquement au MJ propriétaire ou à l'administrateur.
- Les suggestions de rotation sont réservées à l'administrateur.
- Une contrainte SQL contrôle la capacité lors de l'acceptation d'une inscription.
- Les décisions et présences sont historisées.

## Installation locale

1. Installer Node.js 20 ou 22.
2. Cloner le dépôt puis installer les dépendances :
   ```bash
   npm install
   ```
3. Copier le modèle d'environnement :
   ```bash
   cp .env.example .env.local
   ```
4. Renseigner les deux variables Supabase dans `.env.local`.
5. Lancer l'application :
   ```bash
   npm run dev
   ```
6. Ouvrir http://localhost:3000.

## Configuration Supabase

Le projet Supabase associé est `JDR Manager` (région `eu-west-1`).

Le schéma SQL initial se trouve dans `supabase/schema.sql`. Il a été appliqué au projet Supabase associé et les six tables principales avec RLS ont été vérifiées.

### Premier administrateur

1. Créer un compte depuis la page d'inscription.
2. Dans Supabase > SQL Editor, exécuter en remplaçant l'adresse :
   ```sql
   update public.profiles
   set role = 'admin'
   where email = 'TON_EMAIL';
   ```
3. Les autres comptes s'inscrivent comme joueurs par défaut. L'attribution du rôle MJ doit être faite par l'administrateur via SQL pour cette version.

Ne jamais exposer une clé `service_role` dans le navigateur ou dans le dépôt. La clé publique publishable/anon est la seule clé prévue côté navigateur.

## Variables d'environnement

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
```

## Limites à vérifier avant ouverture publique

Cette version constitue un socle fonctionnel, mais n'a pas encore passé une recette complète en production. À tester avec des comptes joueur, MJ et admin distincts :
- parcours d'inscription, confirmation e-mail, connexion et déconnexion ;
- création de dates, propositions, validation et création de tables ;
- refus d'accès aux listes nominatives depuis un compte joueur ;
- capacité maximale en cas d'inscriptions concurrentes ;
- pointage de présence/absence et historique ;
- comportement mobile et gestion des erreurs.

Les notifications e-mail métier, la gestion graphique des rôles MJ et les règles de conservation des données restent à compléter. Le dépôt dispose désormais d'une vérification CI de lint, de types et de build. Les tests fonctionnels multi-comptes et de concurrence réelle doivent encore être exécutés avec plusieurs sessions authentifiées.


## Déploiement Vercel

Le dépôt GitHub est relié au projet Vercel `jdr-manager`. Les déploiements automatiques sont déclenchés par les nouveaux commits sur la branche de production. Les variables publiques Supabase doivent être disponibles au minimum dans l'environnement Production ; pour les déploiements Preview, elles doivent aussi être configurées dans Vercel.


## Vérifications avant déploiement

- `npm run lint` : vérification ESLint avec la configuration Next.js.
- `npm run typecheck` : vérification TypeScript.
- `npm run build` : compilation de production.
- Le workflow GitHub Actions `CI` exécute ces trois contrôles sur chaque push et pull request.
- La règle SQL d'une seule inscription active par joueur et par date est appliquée par trigger, avec verrou transactionnel. Le test de non-régression manuel correspondant est conservé dans `supabase/verification/registration-per-date-smoke.sql`.

Dans Supabase Auth, activer également **Leaked password protection** dans les paramètres de sécurité des mots de passe. Ce réglage relève de la configuration Auth du tableau de bord et n'est pas modifiable via les accès API disponibles pour ce dépôt.
