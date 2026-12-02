// Catalogue des composants de simulation. Sert à la fois :
//  - à l'Atelier (validation, galerie, formulaire « nouvelle simulation ») ;
//  - au serveur MCP (outil atelier_composants : Merlin y lit les paramètres et un exemple).

export interface DefComposant {
  nom: string;
  titre: string;
  pour: string; // à quoi ça sert pédagogiquement
  params: Record<string, string>; // nom → description (type, défaut)
  exemple: Record<string, unknown>;
}

export const COMPOSANTS: Record<string, DefComposant> = {
  'transformation-2d': {
    nom: 'transformation-2d',
    titre: 'Transformation linéaire du plan',
    pour:
      "Voir une matrice 2×2 agir sur le plan : grille déformée, image de î et ĵ, aire (= |det|), orientation, vecteurs propres qui restent sur leur droite. Pat peut glisser les colonnes ou éditer les coefficients.",
    params: {
      matrice: 'number[2][2], par lignes. Défaut [[1,1],[0,1]]',
      vecteurs: 'number[][] optionnel : vecteurs supplémentaires à suivre, ex. [[1,2]]',
      vecteurs_propres: 'boolean, défaut true : affiche les droites propres réelles et λ',
      animation: 'boolean, défaut true : interpole de I vers A',
      editable: 'boolean, défaut true',
      masquer: "string[] optionnel : éléments cachés pour faire PRÉDIRE Pat (« det », « propres », « valeurs »)"
    },
    exemple: { matrice: [[2, 1], [1, 2]], vecteurs: [[1, 0]], vecteurs_propres: true, masquer: ['propres'] }
  },
  fonction: {
    nom: 'fonction',
    titre: 'Courbes avec curseurs',
    pour:
      'Tracer une ou plusieurs fonctions de x avec des paramètres réglables au curseur (prédire l’effet d’un paramètre, puis vérifier). Syntaxe : + - * / ^, sin cos exp ln sqrt abs sigmoid relu heaviside, pi, e.',
    params: {
      expressions: "Array<{ f: string, nom?: string }>, ex. [{ f: 'a*sin(b*x)' }]",
      x: 'number[2], défaut [-10, 10]',
      y: 'number[2] optionnel (sinon auto)',
      parametres: 'Record<nom, { min, max, pas?, valeur }> : un curseur par paramètre',
      points: 'number[][] optionnel : points à placer (mesures, données)'
    },
    exemple: {
      expressions: [{ f: '1/(1+exp(-k*(x-x0)))', nom: 'sigmoïde' }],
      x: [-6, 6],
      y: [-0.1, 1.1],
      parametres: { k: { min: 0.1, max: 5, valeur: 1 }, x0: { min: -3, max: 3, valeur: 0 } }
    }
  },
  'circuit-logique': {
    nom: 'circuit-logique',
    titre: 'Fonctions logiques : table de vérité et Karnaugh',
    pour:
      "INF1500 : basculer les entrées, voir les sorties, la table de vérité complète et la table de Karnaugh (≤ 4 variables), comparer deux expressions (équivalence). Syntaxe : A·B + C', A & !B, A ⊕ B, AND/OR/NOT/XOR.",
    params: {
      entrees: "string[], ex. ['A','B','C'] (≤ 6)",
      sorties: "Record<nom, expression>, ex. { S: \"A·B + C'\" }",
      karnaugh: 'boolean, défaut true (si ≤ 4 entrées)',
      masquer_sorties: 'boolean, défaut false : Pat remplit la table avant de révéler'
    },
    exemple: { entrees: ['A', 'B', 'C'], sorties: { S: "A·B + A'·C", T: 'A ⊕ C' }, karnaugh: true, masquer_sorties: true }
  },
  'neurone-lif': {
    nom: 'neurone-lif',
    titre: 'Neurone intègre-et-tire à fuite',
    pour:
      'Neuro computationnelle : potentiel de membrane τ·dV/dt = −(V − V_repos) + R·I, seuil, remise à zéro, période réfractaire ; courbe fréquence-courant. Pat joue avec le courant et τ.',
    params: {
      tau_ms: 'number, défaut 20',
      resistance_mohm: 'number, défaut 10',
      courant_na: 'number, défaut 1.8',
      seuil_mv: 'number, défaut -50',
      repos_mv: 'number, défaut -65',
      reset_mv: 'number, défaut -70',
      refractaire_ms: 'number, défaut 2',
      duree_ms: 'number, défaut 200',
      bruit: 'number, défaut 0 (écart type du courant, nA)',
      courant: "string optionnel : I(t) en nA, ex. '2*heaviside(t-50)'"
    },
    exemple: { tau_ms: 20, courant_na: 1.8, duree_ms: 300, courant: '2.2*heaviside(t-50)*heaviside(200-t)' }
  },
  hopfield: {
    nom: 'hopfield',
    titre: 'Réseau de Hopfield (mémoire associative)',
    pour:
      "Pont algèbre linéaire ↔ neuro : stocker des motifs (règle de Hebb W = Σ ξξᵀ), bruiter un motif, regarder l'énergie E = −½ sᵀWs descendre jusqu'à un attracteur. Mémoire, états stables, persistance.",
    params: {
      cote: 'number, défaut 7 (grille cote × cote)',
      motifs: "string[][] : chaque motif = lignes de '#' et '.', ex. [['.###.', '#...#', …]]",
      bruit: 'number 0–1, défaut 0.25',
      mise_a_jour: "'asynchrone' (défaut) | 'synchrone'"
    },
    exemple: {
      cote: 5,
      motifs: [
        ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'],
        ['..#..', '..#..', '#####', '..#..', '..#..']
      ],
      bruit: 0.25
    }
  },
  'systeme-dynamique': {
    nom: 'systeme-dynamique',
    titre: 'Portrait de phase 2D',
    pour:
      "Champ de vecteurs de ẋ = f(x,y), ẏ = g(x,y) ; clic = trajectoire. Points fixes, stabilité, cycles limites. Ex. ẋ = Ax (valeurs propres → nœud, selle, spirale) ou FitzHugh-Nagumo.",
    params: {
      dx: "string, ex. 'a*x + b*y'",
      dy: "string, ex. 'c*x + d*y'",
      x: 'number[2], défaut [-3, 3]',
      y: 'number[2], défaut [-3, 3]',
      parametres: 'Record<nom, { min, max, pas?, valeur }>',
      departs: 'number[][] optionnel : trajectoires initiales'
    },
    exemple: {
      dx: 'x - x^3/3 - y + I',
      dy: '0.08*(x + 0.7 - 0.8*y)',
      x: [-2.5, 2.5],
      y: [-1.5, 2.5],
      parametres: { I: { min: 0, max: 1.5, valeur: 0.5 } },
      departs: [[-1, 1]]
    }
  },
  'trace-code': {
    nom: 'trace-code',
    titre: 'Trace de code pas à pas',
    pour:
      "INF1007/INF1015 : dérouler un programme ligne par ligne avec l'état des variables et la sortie. Mode prédiction : Pat devine la valeur avant de révéler l'étape suivante.",
    params: {
      langage: "string, ex. 'python'",
      code: 'string : le code complet',
      etapes: 'Array<{ ligne: number (1-indexée), variables: Record<string, unknown>, sortie?: string, note?: string }>',
      prediction: 'boolean, défaut true : demander de prédire avant de révéler'
    },
    exemple: {
      langage: 'python',
      code: 'total = 0\nfor i in range(3):\n    total += i\nprint(total)',
      etapes: [
        { ligne: 1, variables: { total: 0 } },
        { ligne: 2, variables: { total: 0, i: 0 } },
        { ligne: 3, variables: { total: 0, i: 0 } },
        { ligne: 2, variables: { total: 0, i: 1 } },
        { ligne: 3, variables: { total: 1, i: 1 } },
        { ligne: 2, variables: { total: 1, i: 2 } },
        { ligne: 3, variables: { total: 3, i: 2 } },
        { ligne: 4, variables: { total: 3, i: 2 }, sortie: '3' }
      ]
    }
  }
};
