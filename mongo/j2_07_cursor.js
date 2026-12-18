// J2-07 — Pagination par curseur sur (date, _id).

db.inspections.createIndex(
  { ruche_id: 1, date: -1, _id: -1 },
  { name: "ruche_id_1_date_-1__id_-1" }
);

db.inspections.createIndex(
  { date: -1, _id: -1 },
  { name: "date_-1__id_-1" }
);

const rucheId = "RU-0142";
const dateCurseur = ISODate("2025-06-30T00:00:00Z");
const idCurseur = "ffffffffffffffffffffffff";

const curseur = {
  ruche_id: rucheId,
  $or: [
    { date: { $lt: dateCurseur } },
    { date: dateCurseur, _id: { $lt: idCurseur } }
  ]
};

print("=== Pagination par curseur ===");
printjson(db.inspections.find(curseur)
  .sort({ date: -1, _id: -1 })
  .limit(20)
  .explain("executionStats"));

print("=== Pagination par skip (comparaison) ===");
printjson(db.inspections.find({ ruche_id: rucheId })
  .sort({ date: -1, _id: -1 })
  .skip(100)
  .limit(20)
  .explain("executionStats"));
