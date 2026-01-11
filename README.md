# Tetris Web — Prototype

Petit prototype Tetris jouable sur PC & mobile (navigateur).

Fonctionnalités :
- Détection plateforme (clavier sur PC, boutons tactiles sur mobile)
- Écran de chargement, lobby (Jouer, Paramètres, Boutique, Crédits)
- Paramètres persistants (volume, langue, thème)
- Boutique cosmétique (achats avec pièces gagnées)
- Gameplay Tetris basique : bloc, rotation, chute rapide, lignes, score

Comment exécuter :
- Ouvrez `index.html` dans un navigateur (Chrome/Edge/Firefox). Pour de meilleures performances et éviter des restrictions, servez le dossier via un petit serveur HTTP (ex. `npx http-server` ou `python -m http.server`).

Contrôles :
- PC : flèches gauche/droite = déplacer, flèche haut = rotation, flèche bas = soft drop, Espace = hard drop
- Mobile : boutons tactiles à l'écran (gauche/droite/rotation/descente/pose)

Droits : Code libre pour utilisation et modification locale.

Prochaines étapes : ajouter animations, son, musiques, sauvegarde cloud, options de partage et mise en production (Netlify, GitHub Pages, etc.).

Paiements : un exemple d'intégration PayPal est fourni dans `server.example.js` et `PAYPAL_SETUP.md` pour déployer un serveur de capture d'ordres et donner des pièces après paiement réussi.
