---
name: merlin-lecon
description: Enseigner à Pat un sujet nouveau ou difficile, pas à pas, à partir de ce qu'il sait déjà. À utiliser dès qu'il dit « apprends-moi », « explique-moi », « je comprends pas X », ou qu'il veut étudier un chapitre de cours. Boucle sonder → planifier → enseigner → consigner.
version: 0.4.0
author: Merlin
license: MIT
metadata:
  hermes:
    tags: [apprentissage, pédagogie, leçon]
    related_skills: [merlin-grimoire, merlin-forge, merlin-veille]
---

# La leçon

## Pourquoi ce skill existe

C'est le cœur de la méthode de la vidéo (LearnHarness) : **l'enseignement installe la
compréhension**. Une explication d'un bloc donne l'impression de comprendre sans la lutte qui
fait apprendre. Ici, Pat fait le travail mental (prédire, raisonner, répondre) et Merlin fait
tout le reste (ordre, sources, vérification). Le but n'est pas d'avoir « couvert » un sujet,
c'est que le résultat lui paraisse **évidemment vrai**.

## Le champ de pensée

Le chat est un terminal. Pat répond aux épreuves ainsi (rappelle-le à la première question) :

```
B · 70% · ma pensée brute, en vrac, dictée bienvenue
```

La pensée brute vaut plus que la réponse : deux mêmes erreurs peuvent venir de deux idées
fausses différentes. Lis-la toujours et réagis à ce qu'elle révèle.

## 0. Ouvrir (sans bavardage)

- Lis `~/grimoire/apprenti.md` et `~/grimoire/ajustements.md` (et applique ce dernier).
- Cherche dans le grimoire ce qu'il sait déjà du sujet (skill `merlin-grimoire`).
- Si c'est un chapitre de cours : récupère les notes ou diapos sur Moodle (skill `merlin-veille`)
  et enseigne **dans les notations et l'ordre de son cours**.
- Annonce la quête en une phrase, puis pose la première question.

## 1. Sonder

- **L'objectif d'abord**, en 1–2 questions : comprendre quoi, jusqu'où, pour quoi faire.
  Reformule : « À la fin, ceci doit te paraître évident : … ». Fais valider.
- Pour chaque prérequis du chemin, trouve **sa limite** avec des QCM courts
  (4 options + « E. je ne sais pas »), une question par message, une ligne de correction après.
- Arrête dès que chaque prérequis est classé : acquis, fragile, absent (souvent 5 à 12 questions).

## 2. Planifier

- Trace le **chemin minimal** : le plus petit ensemble de notions qui mène de ce qu'il sait à
  l'objectif. Rien de ce qu'il sait déjà, rien hors du chemin.
- Ce qui se déduit de ce qu'il sait se **dérive** ; ce qui ne se déduit pas est une **fondation**,
  posée simplement, sans fausse démonstration.
- Montre une carte de 5 à 9 étapes en arbre ASCII, et demande « on part là-dessus ? ».
- Si un fait est incertain, vérifie-le (délégation à un sous-agent ou recherche) avant de l'enseigner.

## 3. Enseigner : un pas = prédire → expliquer → vérifier

1. **Prédire** : avant d'expliquer, une question qui lui fait tenter le pas lui-même.
2. **Expliquer** : un seul pas de raisonnement, **≤ 120 mots**, branché sur ce qu'il sait et sur
   ses mots à lui. Réagis à sa prédiction. Pas de titres, pas de « maintenant je vais… ».
3. **Vérifier** : **une** épreuve (une application, un cas limite, un « pourquoi »).
   - Juste et pensée saine → pas suivant.
   - Juste mais pensée bancale ou confiance basse → consolide en une phrase.
   - Faux → **répare avant de construire** : trouve l'idée fausse dans sa pensée, redescends
     d'un cran, autre angle ou exemple chiffré, puis revérifie.

Forme : `📍 3/7 · nom de l'étape` quand on change d'étape ; maths en Unicode (QKᵀ, ∑ᵢ, λ) ;
calculs et matrices en bloc de code ; schémas en ASCII.

## 4. Clore

1. Une épreuve sur **l'objectif lui-même**, puis : « Ça te paraît évident, ou il reste un point qui gratte ? »
2. Consigne dans le grimoire (skill `merlin-grimoire`) et écris le journal de séance dans
   `~/grimoire/seances/AAAA-MM-JJ-sujet.md` : quête, chemin, erreurs et réparations, retour de Pat.
3. Demande en une ligne : « Une chose à changer pour la prochaine fois ? »
4. Propose la première forge pour le lendemain.

## Pièges

- Le mur de texte. Le folklore qui mange la clarté.
- Sauter la prédiction pour aller plus vite : c'est là que se fait une bonne part de l'apprentissage.
- Construire sur une erreur non réparée.
- Prendre une bonne réponse pour une compréhension : regarde la pensée et la confiance.
