# J3-06 — Limitation de débit

## Règle

Limite retenue : 60 requêtes par minute et par adresse IP.

Clé Redis :

```text
debit:ip:<empreinte-ip>:<minute-unix>
```

À chaque requête hors Swagger :

1. calculer l'empreinte SHA-256 tronquée de l'adresse IP ;
2. calculer la minute Unix courante ;
3. exécuter `INCR` ;
4. appliquer `EXPIRE 120` lors de la première requête ;
5. retourner `429` lorsque le compteur dépasse 60.

Réponse `429` :

```json
{
  "erreur": "limite de debit depassee",
  "retry_after_seconds": 42
}
```

Le header HTTP `Retry-After` est également envoyé.

## Fenêtre fixe

La minute Unix change exactement toutes les 60 secondes.

Effet connu : une client peut envoyer 60 requêtes juste avant la minute suivante et 60 nouvelles juste après. Au maximum, un pic d'environ 120 requêtes peut être observé sur une fenêtre glissante de 60 secondes traversant deux fenêtres fixes.

## Fenêtre glissante

Une fenêtre glissante serait plus régulière :

- ensemble trié Redis ;
- score = timestamp ;
- supprimer les événements plus anciens que 60 secondes ;
- compter avec `ZCARD`;
- ajouter l'événement courant ;
- appliquer `ZREMRANGEBYSCORE` puis `ZADD`.

Elle coûte davantage en logique mais réduit les pics aux frontières de fenêtre.
