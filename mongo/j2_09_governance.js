// J2-09 — Qualité, traçabilité et rejet.

db.rejected_documents.createIndex(
  { occurred_at: -1 },
  { name: "occurred_at_-1" }
);

print("Journal des documents rejetés :");
printjson(db.rejected_documents.getIndexes());

print("Exemple de champs de traçabilité attendus dans une inspection :");
printjson({
  created_at: "Date de création",
  updated_at: "Date de dernière modification",
  origine: "api | terrain | import",
  payload_hash: "Empreinte SHA-256 du contenu",
  version: "Version positive"
});
