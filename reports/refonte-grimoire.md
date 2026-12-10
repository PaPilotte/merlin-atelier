# Refonte du grimoire : la carte du royaume (v0.11)

## Ce que disait l'ancien graphe (vu sur les vraies données, 82 notes)

Mesures et captures du 10 déc. 2026, avant toute modification.

| Constat | Pourquoi ça nuisait |
|---|---|
| Un seul nuage de 80 éléments : MTH1008 et INF1500 mélangés (le cours n'était qu'un filtre) | Impossible de savoir où l'on est ; deux matières sans aucun rapport se disputent la place |
| Chaque nœud = l'énoncé complet d'une notion, tronqué (« Si A = PDPᵀ avec D diagonale, … ») | On ne peut pas reconnaître une notion sans cliquer ; la carte ne se lit pas |
| Un point de 7 à 15 px, coloré par état | 60 notions sur 82 sont « fragile » : la couleur ne distingue plus rien |
| Une icône « grimoire » au centre, reliée par des dizaines de rayons à toutes les fondations | Du bruit pur : ces rayons ne disent rien sur la matière |
| Un seul sens de lien (« mène à ») + un petit cercle ⊕ | Rien ne dit ce qu'on peut en faire ; les confusions de Pat (la vraie matière du grimoire) n'y figurent pas |
| Un nœud n'est détaillé qu'après un clic, dans un panneau | Aucun niveau intermédiaire : tout est au même niveau de détail, à toutes les échelles |

Ce que Pat a dit, relu dans les séances et `ajustements.md`, et qui a guidé les choix :
- il apprend en **expliquant son erreur et d'où elle vient** → les pièges vus sont la première chose du panneau, et les confusions deviennent un type de lien ;
- son erreur n° 1 est **d'attribuer une conséquence à la mauvaise hypothèse** (symétrie ↔ orthonormalité ↔ normalisation) → « Ne pas confondre avec » et les raisonnements `A + B ⇒ C` visibles ;
- le vocabulaire le freine, il comprend les mécanismes → noms courts et formule-clef par thème, énoncé complet à la demande ;
- il veut des **équations** → les formules sont rendues (KaTeX) dans le panneau et l'aide-mémoire ;
- il n'ouvrait jamais la section : elle devait servir **pendant un exercice** → recherche, aide-mémoire, « à consolider d'abord ».

## Ce qui a été construit

1. **Un royaume par domaine** (onglets) : MTH1008 (la forêt de Brocéliande), INF1500 (les murailles de Camelot) ; INF1007 et INF1015 sont des « terres inconnues » jusqu'à leurs premières notions.
2. **Trois niveaux** : régions → thèmes → notions. On voit d'abord de grands médaillons (anneau = état des notions, badge = à forger, fanion = pièges) ; zoomer ou cliquer en ouvre un dans un territoire coloré, le zoom arrière le referme. Seuils : un médaillon s'ouvre quand son disque dépasse ≈ 110 px (région) ou 90 px (thème) de rayon.
3. **Des liens qui disent quelque chose** :
   - flèche pleine = « sert à fonder » (on lit de haut en bas : fondations en haut) ;
   - losange ⊕ = ces notions n'agissent qu'ensemble (ligne `[[a]] + [[b]]` du grimoire) ;
   - pointillés ≠ = à ne pas confondre (section `## Ne pas confondre avec`, tirée des pièges réels) ;
   - entre deux médaillons fermés, les raisonnements se fondent en un trait épais compté (×3).
4. **Clair-obscur** : survol ou sélection d'une notion → son amont (or) et son aval (rouge) s'allument, le reste s'estompe.
5. **Panneau** : énoncé, pièges vus, ne pas confondre, découle de / à consolider d'abord, sert à fonder, simulations, forger / revoir. Pour un thème : essence, formule-clef, notions dans l'ordre. Sans sélection : où j'en suis, à forger, fragiles et porteuses.
6. **Aide-mémoire** : la même chose à plat, imprimable, pour un exercice.
7. **Filtres** : à forger, fragiles et porteuses (pas acquises et d'autres reposent dessus), pièges vus. Recherche qui ouvre le chemin et s'y rend. Lien profond `/grimoire?d=MTH1008&n=<notion>`.
8. **Physique** : d3-force sur les seuls éléments visibles + forces de rangées relatives (chaque groupe range ses enfants par niveau autour de son centre). Dessin canvas à la demande. Mesuré avec tout ouvert (67 éléments, 63 liens) : dessin ≈ 1,5 ms, simulation ≈ 1 ms par image.

## Données

- En-tête d'une notion : `theme: <id>` et `nom: "nom court"` (≤ 34 caractères).
- Section `## Ne pas confondre avec` : `- [[autre-notion]] : ce qui les distingue`.
- `domaines/<COURS>.yaml` : royaume, légende, couleur, emblème, `regions`, `themes` (essence, formule, légende). **Les phrases contenant « : » doivent être entre guillemets.**
- Une notion sans thème tombe dans « à ranger » ; un fichier de domaine illisible est signalé par le soin du grimoire.

## Bug trouvé en chemin

Une ligne `examen_fait: 2026-12-10 (Pat : examen passé…)` ajoutée à l'en-tête de 81 notes contenait « : » non guillemeté : YAML invalide, donc ces notes apparaissaient « neuves et sans cours ». Les notes sont corrigées (guillemets) et la lecture est devenue tolérante (repli ligne à ligne).

## Pas fait / à surveiller

- Les trois niveaux sont pensés pour 20 à 150 notions par domaine ; au-delà, prévoir un quatrième niveau ou une recherche seule.
- Pas de test sur un vrai écran tactile : pincer-zoomer et glisser sont implémentés (événements pointeur) mais vérifiés seulement par émulation.
- Les thèmes de MTH1008 et INF1500 ont été rangés par Merlin d'après les titres et les liens existants ; Pat peut les corriger (`theme:` dans la note, ou `domaines/*.yaml`).
