# Propagation épidémique en salle de classe — extension du Jeu de la Vie

Ce projet étend l'automate cellulaire du [Jeu de la Vie de Conway](https://jeu-de-la-vie-m1-sled26.vercel.app) pour modéliser la propagation d'une maladie infectieuse dans une salle de classe. La grille et le voisinage de Conway sont conservés, mais les règles de transition deviennent **probabilistes** et s'appuient sur un modèle épidémiologique **SEIR**.

## Sommaire

- [Propagation épidémique en salle de classe — extension du Jeu de la Vie](#propagation-épidémique-en-salle-de-classe--extension-du-jeu-de-la-vie)
  - [Sommaire](#sommaire)
  - [Le modèle SEIR](#le-modèle-seir)
  - [Diagramme d'état](#diagramme-détat)
  - [Règles de transition](#règles-de-transition)
    - [S → E (contamination)](#s--e-contamination)
    - [E → I (fin d'incubation)](#e--i-fin-dincubation)
    - [I → R (guérison)](#i--r-guérison)
    - [Voisinage](#voisinage)
  - [Hypothèses du modèle](#hypothèses-du-modèle)
  - [Paramètres et scénarios à explorer](#paramètres-et-scénarios-à-explorer)
    - [Conseils pour la démo](#conseils-pour-la-démo)
  - [Structure du projet](#structure-du-projet)

## Le modèle SEIR

Chaque case de la grille représente un élève (ou l'enseignant) et se trouve à tout instant dans un de ces quatre états :

| État            | Symbole | Couleur | Signification                                        |
| --------------- | ------- | ------- | ---------------------------------------------------- |
| **S**usceptible | S       | bleu    | Sain, peut être contaminé                            |
| **E**xposé      | E       | orange  | Infecté mais en incubation, pas encore contagieux    |
| **I**nfecté     | I       | rouge   | Contagieux, peut transmettre la maladie              |
| **R**établi     | R       | vert    | Immunisé, ne peut plus être contaminé ni transmettre |

Ce modèle est une adaptation directe du modèle SEIR utilisé en épidémiologie compartimentale, appliqué ici à une **grille spatiale** (au lieu d'une population homogène), avec un voisinage de contact inspiré du Jeu de la Vie.

## Diagramme d'état

![Diagramme d'état SEIR](seir-state-diagram.svg)

Le diagramme illustre :

- **S → E** : transition probabiliste, déclenchée par le contact avec un ou plusieurs voisins infectés (I)
- **E → I** : transition déterministe, après une durée fixe d'incubation
- **I → R** : transition déterministe, après une durée fixe de contagion
- **R** : état absorbant (immunité permanente dans ce modèle simplifié — aucune flèche sortante)

## Règles de transition

### S → E (contamination)

Pour chaque case Saine (S), on calcule la probabilité de **rester sain** sur ce tour, en combinant les contributions de chaque voisin infecté :

```
probabilité_de_rester_sain = produit( (1 - p_contact) pour chaque contact à risque )
```

Où `p_contact` dépend de :

- le **taux de transmission de base** (paramètre global)
- le **port du masque** de la source et de la cible (réduction multiplicative si l'un ou l'autre porte un masque)
- la **zone** (réduction si la case est en zone ventilée, près d'une fenêtre)
- la **proximité de l'enseignant** (facteur multiplicatif de risque si l'enseignant infecté est adjacent)

Si un tirage aléatoire dépasse cette probabilité de rester sain, la case passe à l'état E.

### E → I (fin d'incubation)

Après un nombre fixe de jours (`incubationDuration`), une case Exposée devient automatiquement Infectée et devient contagieuse.

### I → R (guérison)

Après un nombre fixe de jours (`infectionDuration`), une case Infectée devient automatiquement Rétablie et immunisée.

### Voisinage

Le voisinage de contact suit le principe du Jeu de la Vie (voisinage de Moore) avec deux configurations possibles :

- **Rayon 1** (8 voisins) : représente une salle avec distanciation
- **Rayon 2** (24 voisins) : représente une salle dense, sans distanciation

## Hypothèses du modèle

Ce modèle fait volontairement des simplifications :

1. **Grille statique** : les élèves ne changent pas de place pendant la simulation (sauf l'enseignant)
2. **Immunité permanente** : pas de réinfection possible (R est un état absorbant), donc pas de modélisation de variants ou de perte d'immunité dans le temps
3. **Pas de contacts hors de la salle** : la propagation ne tient pas compte des contacts en dehors du cours (cantine, transports, etc.)
4. **Durées fixes** : les durées d'incubation et de contagion sont déterministes et identiques pour tous les individus (en réalité, elles varient selon les personnes)
5. **Pas de symptômes différenciés** : tous les individus infectés sont également contagieux, sans distinction symptomatique/asymptomatique
6. **Un seul patient zéro** : la simulation démarre avec une seule case infectée (sauf placement manuel supplémentaire)
7. **Enseignant simplifié** : un seul agent mobile, suivant un parcours fixe (serpentin), représentant une personne en contact rapproché répété avec plusieurs élèves

## Paramètres et scénarios à explorer

Le tableau suivant propose des combinaisons de paramètres pour observer des comportements contrastés

| Scénario                            | Transmission | Masques                | Ventilation | Vaccination | Voisinage           | Enseignant                         | Observation attendue                                                                |
| ----------------------------------- | ------------ | ---------------------- | ----------- | ----------- | ------------------- | ---------------------------------- | ----------------------------------------------------------------------------------- |
| **Référence (sans mesure)**         | 35%          | 0%                     | Off         | 0%          | Dense (rayon 2)     | Activé                             | Pic d'infectés rapide et élevé, presque toute la classe touchée                     |
| **Masques généralisés**             | 35%          | 90% à 70% d'efficacité | Off         | 0%          | Dense               | Activé                             | Pic retardé et aplati, courbe S décroît plus lentement                              |
| **Distanciation seule**             | 35%          | 0%                     | Off         | 0%          | Distancié (rayon 1) | Activé                             | Réduction du nombre de contacts à risque, pic moins haut                            |
| **Salle ventilée**                  | 35%          | 0%                     | On (40-60%) | 0%          | Dense               | Activé                             | Les élèves près des fenêtres sont protégés, propagation plus lente sur les bords    |
| **Immunité collective**             | 35%          | 0%                     | Off         | 60-80%      | Dense               | Activé                             | Si le taux de vaccinés est suffisant, l'épidémie ne décolle pas (peu ou pas de pic) |
| **Combiné (mesures cumulées)**      | 35%          | 60% à 50%              | On (40%)    | 30%         | Distancié           | Activé, masqué                     | Courbe très aplatie, faible nombre total de cas                                     |
| **Enseignant non masqué vs masqué** | 35%          | 0% (élèves)            | Off         | 0%          | Dense               | Activé, comparer masqué/non masqué | Mesurer l'écart sur la vitesse de propagation selon le statut de l'enseignant       |
| **Transmission très élevée**        | 80-100%      | 0%                     | Off         | 0%          | Dense               | Activé                             | Quasi tous les élèves passent par E→I→R rapidement, courbe en cloche très marquée   |

### Conseils pour la démo

- Lancer **deux runs successifs** avec les mêmes graines de hasard n'est pas garanti identique (le modèle est stochastique) : relancer plusieurs fois un même scénario montre la variabilité, ce qui est un bon point pédagogique sur la nature probabiliste du modèle
- Utiliser le mode **Étape** pour montrer pas à pas comment une case passe de S à E, puis de E à I, puis de I à R
- Le placement manuel du patient zéro (clic sur une case) permet de comparer l'effet de sa position : un patient zéro au centre se propage plus vite qu'un patient zéro dans un coin

## Structure du projet

```
.
├── index.html               # structure de la page (grille, panneau de contrôle, graphique)
├── style.css                # mise en page dashboard, palette light mode
├── script.js                # modèle SEIR, logique de simulation, rendu, graphique
├── seir-state-diagram.svg    # diagramme d'état S→E→I→R (pour l'exposé)
└── README.md                # ce fichier
```
