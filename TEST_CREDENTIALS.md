# Credentials de test — version beta

> **À usage interne uniquement. Ne pas partager publiquement.**

## Compte SuperAdmin (test)

| Champ      | Valeur              |
|------------|---------------------|
| Identifiant | `Admin`            |
| Mot de passe | `AdminFphConnect2026` |
| Rôle       | `superadmin`        |

## Accès

- **PWA** : `http://localhost:5000` (ou l'URL de déploiement)
- **API FastAPI** : `http://localhost:8000/docs`

## Ce que le SuperAdmin peut faire

- Voir et gérer tous les utilisateurs
- Valider les employés → ils voient le bouton **Serveur** (téléchargement Kivy)
- Gérer les églises, événements, organisations MEOL
- Accéder à la console d'administration `/admin`

## Rôles autorisés pour le bouton Serveur (Kivy)

`superadmin`, `admin`, `dept_manager`, `church_admin`, `service_manager`

## Changer le mot de passe après le premier test

```bash
cd server
python -m app.admin_cli reset-password --user Admin --keep
```

---
*Généré pour la version beta v0.2.0*
