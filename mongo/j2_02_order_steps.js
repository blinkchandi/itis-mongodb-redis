// J2-02 — Effet de l'ordre $sort puis $match, compare a $match puis $sort.

const indexName = "ruche_id_1_date_-1";

try {
  db.measures.createIndex(
    { ruche_id: 1, date: -1 },
    { name: indexName }
  );
  print("Index utilise : " + indexName);
} catch (error) {
  print("Index deja present : " + error.message);
}

const debut = ISODate("2025-03-01T00:00:00Z");
const fin = ISODate("2025-03-31T23:59:59Z");

const triPuisFiltre = [
  { $sort: { ruche_id: 1, date: -1 } },
  {
    $match: {
      ruche_id: "RU-0142",
      date: { $gte: debut, $lte: fin }
    }
  },
  { $group: { _id: "$ruche_id", nombre: { $sum: 1 } } }
];

const filtrePuisTri = [
  {
    $match: {
      ruche_id: "RU-0142",
      date: { $gte: debut, $lte: fin }
    }
  },
  { $sort: { ruche_id: 1, date: -1 } },
  { $group: { _id: "$ruche_id", nombre: { $sum: 1 } } }
];

print("=== A : $sort puis $match ===");
const explicationA = db.runCommand({
  aggregate: "measures",
  pipeline: triPuisFiltre,
  explain: true
});
for (let i = 0; i < explicationA.stages.length; i++) {
  if (explicationA.stages[i]["$cursor"]) {
    printjson(explicationA.stages[i]["$cursor"].queryPlanner.winningPlan);
  }
}

print("=== B : $match puis $sort ===");
const explicationB = db.runCommand({
  aggregate: "measures",
  pipeline: filtrePuisTri,
  explain: true
});
for (let i = 0; i < explicationB.stages.length; i++) {
  if (explicationB.stages[i]["$cursor"]) {
    printjson(explicationB.stages[i]["$cursor"].queryPlanner.winningPlan);
  }
}
