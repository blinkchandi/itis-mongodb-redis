#!/usr/bin/env bash

set -Eeuo pipefail

# Se placer automatiquement à la racine du projet
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

CONTAINER="queenbee-mongodb"
DATABASE="queenbee"

echo "=========================================="
echo " IMPORTATION DES DONNEES QUEENBEE"
echo "=========================================="

# 1. Vérifier les fichiers JSON
for file in data/hives.json data/inspections.json data/measures.json; do
    if [[ ! -f "$file" ]]; then
        echo "ERREUR : fichier introuvable : $file"
        exit 1
    fi
done

# 2. Vérifier que MongoDB fonctionne
if [[ "$(docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null || true)" != "true" ]]; then
    echo "ERREUR : le conteneur MongoDB n'est pas démarré."
    echo "Lancez d'abord : docker compose up -d"
    exit 1
fi

echo ""
echo "1. Vérification des collections..."

# 3. Refuser une nouvelle importation si les collections ne sont pas vides
docker exec "$CONTAINER" mongosh "$DATABASE" --quiet --eval '
const collections = ["hives", "inspections", "measures"];
let hasData = false;

for (const name of collections) {
    const count = db.getCollection(name).countDocuments();
    print(name + " : " + count + " document(s)");

    if (count > 0) {
        hasData = true;
    }
}

if (hasData) {
    print("ERREUR : au moins une collection contient déjà des données.");
    print("Importation annulée pour éviter les doublons.");
    quit(1);
}
'

echo ""
echo "2. Importation des ruches..."

docker exec -i "$CONTAINER" mongoimport \
    --db "$DATABASE" \
    --collection hives \
    --jsonArray \
    < data/hives.json

echo ""
echo "3. Importation des inspections..."

docker exec -i "$CONTAINER" mongoimport \
    --db "$DATABASE" \
    --collection inspections \
    --jsonArray \
    < data/inspections.json

echo ""
echo "4. Importation des mesures..."

docker exec -i "$CONTAINER" mongoimport \
    --db "$DATABASE" \
    --collection measures \
    --jsonArray \
    < data/measures.json

echo ""
echo "5. Conversion des dates en BSON Date..."

docker exec "$CONTAINER" mongosh "$DATABASE" --quiet --eval '
const inspections = db.inspections.updateMany(
    { date: { $type: "string" } },
    [{ $set: { date: { $dateFromString: { dateString: "$date" } } } }]
);

const measures = db.measures.updateMany(
    { date: { $type: "string" } },
    [{ $set: { date: { $dateFromString: { dateString: "$date" } } } }]
);

print("Dates converties - inspections : " + inspections.modifiedCount);
print("Dates converties - mesures     : " + measures.modifiedCount);
'

echo ""
echo "6. Vérification des importations..."

docker exec "$CONTAINER" mongosh "$DATABASE" --quiet --eval '
print("Ruches       : " + db.hives.countDocuments());
print("Inspections  : " + db.inspections.countDocuments());
print("Mesures      : " + db.measures.countDocuments());

print("Type date inspection : " +
    db.inspections.findOne().date.constructor.name);

print("Type date mesure : " +
    db.measures.findOne().date.constructor.name);
'

echo ""
echo "=========================================="
echo " IMPORTATION TERMINEE"
echo "=========================================="
