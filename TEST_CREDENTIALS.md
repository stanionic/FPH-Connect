# Credentials de test — version beta

> **Comptes de démonstration. Ne pas utiliser en production réelle.**
> Ils sont créés automatiquement au démarrage de l'API si la base ne les contient pas
> (voir `server/app/main.py`). Désactiver avec `FPH_SEED_DEMO_ACCOUNTS=0`.

## Comptes créés automatiquement

| Rôle          | Identifiant            | Mot de passe          | Usage                          |
|---------------|------------------------|-----------------------|--------------------------------|
| `superadmin`  | `Admin`                | `AdminFphConnect2026` | Console `/admin`, gestion totale |
| `public`      | `crudtest`             | `TestCrud2026!`       | Tests CRUD / lecture publique  |

Le compte `public` peut aussi se connecter avec `crudtest2026@gmail.com`.
La connexion accepte indifféremment le pseudo ou l'e-mail (insensible à la casse).

## Accès

- **PWA** : `http://localhost:5000` (ou l'URL de déploiement)
- **API FastAPI** : `http://localhost:8000/docs`
- **Console CRUD** : `/admin` après connexion SuperAdmin

## Ce que le SuperAdmin peut faire

- Voir et gérer tous les utilisateurs
- Valider les employés → ils voient le bouton **Serveur** (téléchargement Kivy)
- Gérer les églises, événements, organisations MEOL
- Créer, modifier, archiver des comptes depuis la console `/admin`

## Rôles autorisés pour le bouton Serveur (Kivy)

`superadmin`, `admin`, `dept_manager`, `church_admin`, `service_manager`

## Changer le mot de passe après le premier test

```bash
cd server
python -m app.admin_cli reset-password --user Admin --keep
```

Le remplissage automatique ne recrée pas un compte existant : un mot de passe changé
reste en place. Pour réinitialiser le mot de passe beta, supprimer le compte puis
redémarrer l'API, ou utiliser la commande ci-dessus.

## Désactiver les comptes de démonstration

```bash
FPH_SEED_DEMO_ACCOUNTS=0
```

À faire avant toute mise en production réelle contenant des données sensibles.

## Base en ligne contenant déjà ces comptes

Si l'API en ligne possède déjà un compte `admin` (ou `crudtest`) avec un autre mot de
passe, le remplissage automatique ne le modifie pas. Pour réappliquer les mots de passe
beta au prochain démarrage :

```bash
FPH_SEED_DEMO_FORCE_UPDATE=1
```

Retirer cette variable une fois la base de test réinitialisée.

---
*Généré pour la version beta v0.2.0*
