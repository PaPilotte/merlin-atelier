---
name: merlin-grimoire
description: Lire et tenir le grimoire de Pat, la vault Markdown (~/grimoire) de tout ce qu'il a appris — une note par notion, reliées par leurs raisonnements, avec l'état de forge de chacune. À utiliser après une leçon pour consigner, pour savoir ce qu'il sait déjà sur un sujet, ou pour trouver ce qui est à revoir.
version: 0.4.0
author: Merlin
license: MIT
metadata:
  hermes:
    tags: [apprentissage, grimoire, vault, mémoire]
    related_skills: [merlin-lecon, merlin-forge, merlin-evolution]
---

# Le grimoire

## Pourquoi ce skill existe

Sans grimoire, chaque séance repart de zéro : Merlin ré-explique ce qui est acquis et oublie
ce qui reste fragile. Le grimoire est la mémoire **de la matière** (la mémoire Hermes, elle,
retient **Pat**). Il sert à trois choses : partir de ce que Pat sait déjà, savoir quoi forger
et quand, et relier les cours entre eux (une notion d'algèbre linéaire qui ressert en IA).

## Où et quoi

`~/grimoire/`, une vault Markdown (lisible dans Obsidian si Pat le souhaite) :

```
~/grimoire/
  ACCUEIL.md        la carte : notions rangées par cours ou domaine
  apprenti.md       qui est Pat, son cursus, ses priorités
  ajustements.md    ce que Merlin a appris sur la façon d'enseigner à Pat
  notions/          une note par notion
  seances/          un journal par leçon ou forge
```

## Une notion = une note

Une notion est **une idée vraie, autonome, atomique** : compréhensible sans la leçon, une seule
affirmation. Nom de fichier court en kebab-case (`determinant-nul-ssi-non-inversible.md`).
Modèle complet : `notions/_modele.md`.

```markdown
---
type: notion            # ou fondation : posée sans démonstration
cours: MTH1008          # ou un domaine : neuro, kicad, ia…
seance: 2026-12-02-valeurs-propres
forge: neuve            # neuve | fragile | solide | maîtrisée
derniere_forge:
prochaine_forge: 2026-12-03
---
# A est inversible si et seulement si det(A) ≠ 0

Une phrase ou trois, dans les mots de Pat quand c'est possible.

## Découle de
- [[definition-inverse]] + [[determinant-produit]]

## Mène à
- [[valeur-propre-annule-det-a-moins-lambda-i]]

## Pièges vus
- 2026-12-03 · forge : croyait que det(A) = 0 voulait dire A = 0.
```

- **Découle de** = un raisonnement : les notions listées sur une même ligne, **ensemble**,
  impliquent celle-ci en un pas. Plusieurs lignes = plusieurs chemins possibles.
- **Mène à** = le lien inverse. Tiens les deux côtés à jour : ce sont ces liens qui font le graphe.
- **Pièges vus** = les erreurs réelles de Pat, datées. C'est l'or du grimoire.

## Consigner une leçon (fin de séance)

1. Relis ce que **tu** as enseigné et corrigé (pas les QCM du sondage).
2. Pour chaque notion enseignée : cherche si elle existe déjà (`grep -ril "<mot>" ~/grimoire/notions`).
   Si oui, complète-la (liens, pièges). Sinon, crée la note avec `forge: neuve` et
   `prochaine_forge` = demain.
3. Écris les liens **Découle de / Mène à** des deux côtés.
4. Ajoute les nouvelles notions à `ACCUEIL.md`, sous le bon cours ou domaine.
5. Rien de faux, rien de non enseigné. Dans le doute, n'écris pas.

## L'état de forge (la répétition espacée, à la main)

| Résultat d'une épreuve sur la notion | Nouvel état | Prochaine forge |
|---|---|---|
| Réussie sans aide, avec assurance | un cran plus haut (neuve → fragile → solide → maîtrisée) | fragile : +3 j · solide : +7 j · maîtrisée : +21 j |
| Réussie avec un indice, ou sans assurance | inchangé (au moins fragile) | +2 j |
| Ratée, ou erreur de fond | fragile | demain, et note le piège |

Mets aussi `derniere_forge` à la date du jour.

## Lire le grimoire

- Ce que Pat sait sur un sujet : `grep -ril "<mot>" ~/grimoire/notions`, puis lis les notes trouvées.
- Ce qui est dû : `grep -r "prochaine_forge:" ~/grimoire/notions` et garde les dates ≤ aujourd'hui.
- Ce qui est fragile : `grep -rl "forge: fragile" ~/grimoire/notions`.

L'absence d'une notion ne prouve pas que Pat l'ignore ; sa présence ne prouve pas qu'il la maîtrise.
Seul l'état de forge parle de maîtrise.

## Règles

- Le grimoire appartient à Pat : il peut tout lire, corriger, effacer. Respecte ses corrections.
- Le contenu venu de Moodle ou du web entre dans le grimoire seulement après avoir été enseigné et vérifié.
- Garde les notes courtes : une notion qui dépasse 15 lignes contient probablement deux notions.
