// J2-01 — Pipelines d'agrégation QueenBee

// Normalise les dates des inspections importées en BSON Date.
db.inspections.updateMany(
  { date: { $type: "string" } },
  [
    {
      $set: {
        date: { $dateFromString: { dateString: "$date" } }
      }
    }
  ]
);

// (a) Moyennes des mesures par ruche et par jour.
const moyennesParRucheEtJour = [
  {
    $match: {
      ruche_id: { $type: "string" },
      date: { $type: "date" }
    }
  },
  {
    $group: {
      _id: {
        ruche_id: "$ruche_id",
        jour: {
          $dateToString: { format: "%Y-%m-%d", date: "$date" }
        }
      },
      temperature_moyenne: { $avg: "$temperature" },
      humidite_moyenne: { $avg: "$humidite" },
      poids_moyen: { $avg: "$poids_kg" },
      nombre_mesures: { $sum: 1 }
    }
  },
  { $sort: { "_id.jour": 1, "_id.ruche_id": 1 } }
];

// (b) Ruches sans inspection depuis plus de 30 jours.
const ruchesSansInspectionRecente = [
  {
    $lookup: {
      from: "inspections",
      let: { codeRuche: "$code" },
      pipeline: [
        {
          $match: {
            $expr: {
              $and: [
                { $eq: ["$ruche_id", "$$codeRuche"] },
                {
                  $gte: [
                    "$date",
                    {
                      $dateSubtract: {
                        startDate: "$$NOW",
                        unit: "day",
                        amount: 30
                      }
                    }
                  ]
                }
              ]
            }
          }
        }
      ],
      as: "inspections_recentes"
    }
  },
  { $match: { inspections_recentes: { $size: 0 } } },
  {
    $project: {
      _id: 0,
      code: 1,
      site: 1,
      espece: 1,
      actif: 1
    }
  },
  { $sort: { site: 1, code: 1 } }
];

// (c) Rapport par site : nombre de ruches et nombre de ruches actives.
const rapportParSite = [
  {
    $group: {
      _id: "$site",
      nombre_ruches: { $sum: 1 },
      ruches_actives: {
        $sum: { $cond: [{ $eq: ["$actif", true] }, 1, 0] }
      }
    }
  },
  {
    $project: {
      _id: 0,
      site: "$_id",
      nombre_ruches: 1,
      ruches_actives: 1,
      ruches_inactives: {
        $subtract: ["$nombre_ruches", "$ruches_actives"]
      }
    }
  },
  { $sort: { nombre_ruches: -1, site: 1 } }
];

// Option : niveau moyen de varroa par ruche.
const niveauMoyenVarroaParRuche = [
  { $unwind: "$observations" },
  { $match: { "observations.type": "varroa" } },
  {
    $group: {
      _id: "$ruche_id",
      niveau_moyen: { $avg: "$observations.niveau" },
      nombre_observations: { $sum: 1 }
    }
  },
  { $sort: { niveau_moyen: -1, _id: 1 } }
];

print("=== J2-01 (a) Moyennes par ruche et par jour ===");
let nombreGroupesMoyennes = 0;
db.measures.aggregate(moyennesParRucheEtJour).forEach((doc) => {
  nombreGroupesMoyennes++;
  if (nombreGroupesMoyennes <= 24) {
    printjson(doc);
  }
});
print("Nombre total de groupes ruche/jour : " + nombreGroupesMoyennes);

print("=== J2-01 (b) Ruches sans inspection depuis 30 jours ===");
db.hives.aggregate(ruchesSansInspectionRecente).forEach(printjson);

print("=== J2-01 (c) Rapport par site ===");
db.hives.aggregate(rapportParSite).forEach(printjson);

print("=== J2-01 option — Niveau moyen de varroa par ruche ===");
db.inspections.aggregate(niveauMoyenVarroaParRuche).forEach(printjson);
