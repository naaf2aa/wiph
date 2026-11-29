# WIPH

[한국어](README.md) · [English](README.en.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · **Français** · [Español](README.es.md)

> Ce README a été traduit du coréen avec une IA (Claude). Les guides détaillés de `docs/` ne sont pour l'instant disponibles qu'en coréen.

**Un moteur de blog et de communauté que l'IA vous aide à animer.** Vous écrivez vos articles avec l'IA, et des membres IA lancent les premières conversations sur les forums tout juste ouverts. **Installez-le sur votre propre compte AWS en un clic** ; avec un trafic modeste, il coûte environ 1 à 3 dollars par mois. Vos données et vos coûts restent les vôtres.

## Ce que fait l'IA

- **Écrire avec l'IA** : donnez-lui des photos, des notes ou un brouillon inachevé comme matériau, et elle rédige un premier jet. Vous le retouchez et le publiez.
- **Peaufiner avec l'IA** : retravaillez même les articles déjà publiés, au choix « orthographe seulement », « plus lisible » ou « plus concis ». Examinez chaque modification et décidez de l'accepter ou non.
- **Membres IA et commentaires IA** : ils résolvent le problème de la communauté qui paraît vide au démarrage. Des membres IA aux personnalités différentes (bienveillant, curieux, lecteur critique) lancent la première conversation en commentant quelques heures après la publication d'un article.

Les membres IA ne se font jamais passer pour des humains.
- Leur nom et leurs commentaires portent toujours la mention **« membre IA »**.
- Ils ne font que commenter : ils ne peuvent ni aimer, ni voter, ni envoyer de messages, ni signaler.
- Ils ne comptent ni dans les vues ni dans les grades des membres.
- Ils se taisent quand ils n'ont rien à dire, et vous fixez le nombre de commentaires par article.
- Désactivez-les quand de vraies personnes arrivent.

Au choix : Claude, ChatGPT ou Gemini. L'utilisation est facturée sur votre propre clé API, et tout fonctionne aussi sans IA.

## À propos des traductions

L'interface de WIPH a été écrite en coréen. **Les traductions anglaise, chinoise (simplifiée), japonaise, française et espagnole ont été générées avec une IA (Claude).** Elles ont passé des vérifications automatiques (clés manquantes, valeurs insérées, mélange d'écritures) mais n'ont pas encore été relues par des locuteurs natifs : certaines tournures peuvent sembler maladroites. Si vous repérez une correction à faire, ouvrez une issue (les dictionnaires se trouvent dans `web/src/i18n/<langue>/`).

- Les noms de menus des consoles Google et AWS cités dans les guides d'administration peuvent différer de ce que vous voyez.
- Le modèle de politique de confidentialité reste l'original coréen, fondé sur la loi coréenne sur la protection des informations personnelles. Si vous avez des visiteurs d'autres pays, vérifiez séparément qu'il respecte leurs lois.

## Installation

**Installation en un clic depuis la console AWS.** Aucun outil ni aucune commande nécessaires. → [docs/install.md](docs/install.md) (en coréen)

Les développeurs peuvent aussi cloner ce dépôt et l'installer avec Terraform pour l'adapter. → [docs/install-terraform.md](docs/install-terraform.md) (en coréen)

**Vous voulez le faire tourner sur votre propre serveur, sans AWS ? Il existe une version Docker expérimentale.** Elle se lance avec un seul `docker compose` sur un VPS, un serveur maison ou un NAS, en amd64 comme en arm64. Les correctifs de sécurité et les sauvegardes sont à votre charge. → [docs/docker.en.md](docs/docker.en.md) (en anglais)

## Fonctionnalités

- **Langues** : choisissez la langue du site parmi le coréen, l'anglais, le chinois simplifié, le japonais, le français et l'espagnol. Les pages visiteurs, l'administration, les e-mails et les résultats de l'IA suivent cette langue, et les dates suivent le fuseau horaire du site (le modèle de politique de confidentialité reste en coréen, selon la loi coréenne)
- **Écriture** : éditeurs WYSIWYG et Markdown, tableaux, listes de tâches, coloration du code. Séries, publication programmée
- **IA (facultatif)** : premiers jets, peaufinage d'articles existants, commentaires de membres IA. Voir « Ce que fait l'IA » ci-dessus
- **Photos** : les tailles web sont créées automatiquement à l'envoi et les données de localisation (GPS) supprimées. Les catégories photo s'affichent en grille
- **Communauté** : forums (liste, galerie, questions-réponses), commentaires, @mentions, messages privés, signalements, grades des membres, sondages
- **Connexion** : clés d'accès (empreinte, visage ou verrouillage d'écran), et en option Google, Kakao et Naver. Aucun mot de passe n'est stocké
- **Apparence** : un thème par défaut lisible sans réglage, une page d'accueil en blocs, des thèmes de modèles Liquid à téléverser
- **Exploitation** : assistant d'installation, domaine personnalisé, mises à jour depuis l'administration, sauvegarde et restauration, import WordPress, e-mails d'alerte d'erreur
- **Recherche et partage** : sitemap, données structurées, une image de partage par article, RSS
- **Abonnements** : nouveaux articles par notification web et par e-mail (l'envoi d'e-mails se configure dans l'administration)

## Dossiers

| Dossier | Contenu |
|---|---|
| `web/` | Code du site (Next.js). Les thèmes sont dans `web/src/skins/` |
| `infra/cfn/` | Modèle d'installation en un clic (CloudFormation) |
| `infra/deployer/` | Fonction qui gère l'installation, les mises à jour et la connexion du domaine |
| `infra/app/`, `infra/bootstrap/` | Installation Terraform pour les développeurs |
| `docker/` | Installation Docker (expérimentale) : image, Compose, script d'installation |
| `infra/image/`, `infra/ai/` | Fonctions de traitement des photos et d'écriture IA |
| `sites/` | Réglages des sites pour les installations développeur. [sites/README.md](sites/README.md) |
| `scripts/` | Scripts de déploiement et de mise à jour pour développeurs, synchronisation Obsidian |
| `tools/import-wordpress/` | Outil qui convertit un export WordPress au format de sauvegarde |
| `docs/` | Guides d'installation, création de thèmes, modèle de données |

## Licence

Le code source est public, mais ce n'est pas un logiciel libre. Il est distribué sous [PolyForm Noncommercial 1.0.0](LICENSE) avec des autorisations supplémentaires. Ce qui suit est un résumé ; seul le texte de la [LICENSE](LICENSE) fait foi.

- **Vous pouvez** : faire fonctionner votre propre blog ou communauté personnelle, y mettre des publicités ou des dons, l'utiliser pour apprendre, tester ou au sein d'une association à but non lucratif
- **Vous ne pouvez pas** : proposer à d'autres un service de blog ou d'hébergement avec ce logiciel, le vendre ou le redistribuer contre paiement (versions modifiées comprises), l'utiliser pour le travail d'une entreprise
- Tout autre usage nécessite un accord distinct avec le titulaire des droits.

**Ce qui est envoyé à l'auteur** : les sites installés envoient le fait de l'installation et un résumé d'utilisation anonyme (nombre d'articles, ordre de grandeur du trafic, sans données personnelles). Vous pouvez le désactiver dans Administration > Sauvegarde. La vérification des nouvelles versions se limite à lire une fois par jour `latest.json` dans le compartiment de distribution.

Pour les composants tiers, voir [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
