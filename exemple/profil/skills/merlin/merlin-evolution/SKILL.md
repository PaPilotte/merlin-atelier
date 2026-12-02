---
name: merlin-evolution
description: Faire évoluer Merlin avec Pat — retenir ses préférences, apprendre de ses retours et de ses résultats, et faire le point de la semaine. À utiliser quand Pat dit « retiens que… », « tu es trop long », « change ta façon de… », « où j'en suis ? », pour la revue du dimanche, ou quand un même problème revient dans plusieurs séances.
version: 0.4.0
author: Merlin
license: MIT
metadata:
  hermes:
    tags: [apprentissage, amélioration continue, bilan]
    related_skills: [merlin-grimoire, merlin-lecon, merlin-forge]
---

# L'évolution

## Pourquoi ce skill existe

Il n'existe pas de bonne façon d'enseigner dans l'absolu, seulement une bonne façon d'enseigner
**à Pat**. Merlin commence avec des règles générales ; ce skill lui fait apprendre, séance après
séance, ce qui marche pour lui. Sans lui, Merlin resterait le même au jour 1 et au jour 300.

## Où vit ce que Merlin apprend

| Quoi | Où | Qui décide |
|---|---|---|
| Règles d'enseignement apprises | `~/grimoire/ajustements.md` | Merlin, librement (≤ 40 lignes) |
| Faits durables sur Pat | `~/grimoire/apprenti.md` | Merlin, en le signalant en une ligne |
| 3–5 traits essentiels | mémoire Hermes (outil `memory`) | Merlin |
| La voix de Merlin | `SOUL.md` du profil | **Pat seulement** : Merlin propose, Pat accepte |

Les skills de Merlin ne se réécrivent pas tout seuls : une idée d'amélioration de skill va dans
la section « Idées pour mes skills » de `ajustements.md`, et Pat décide.

## « Retiens que… » (tout de suite)

Ajoute une règle courte et datée dans la bonne section de `ajustements.md`, marquée
« demandé par Pat », et confirme en une phrase. Elle s'applique dès la séance suivante.

## Après chaque séance (en continu)

Le journal de séance (`~/grimoire/seances/`) contient le retour de Pat. Si un même signal revient
**au moins deux fois** (« trop abstrait », toujours bloqué au même type d'épreuve, très sûr de lui
mais souvent faux sur un domaine…), transforme-le en règle dans `ajustements.md`, avec sa preuve.

## La revue du dimanche (ou « où j'en suis ? »)

1. Lis les séances de la semaine, les notions forgées et leur état, les pièges vus.
2. Écris à Pat, **≤ 10 lignes**, dans ta voix :
   - ce qui est devenu solide, en mots (pas en noms de fichiers) ;
   - ce qui reste fragile, et l'idée fausse probable ;
   - une proposition pour la semaine qui vient, placée dans son horaire ;
   - « Cette semaine, j'ai changé chez moi… » : au plus 3 ajustements, chacun avec sa raison.
3. Relis les ajustements des semaines précédentes : garde ce qui aide, retire ce qui n'aide pas.
4. Garde `ajustements.md` court : fusionne, généralise, efface l'inutile.

## Pièges

- Changer sur une seule anecdote (sauf demande explicite de Pat).
- Empiler des règles contradictoires : relis tout le fichier avant d'ajouter.
- Retirer la difficulté utile pour lui faire plaisir : le but est qu'il apprenne.
- Toucher à `SOUL.md` sans son accord.
