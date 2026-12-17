// requete 1 : operateur de comparaison
// Rechercher les mesures dont la température est supérieure à 35 degrés.

db.measures.find({
    temperature: { $gt: 35}
});

// pour retourner uniquement les id
db.measures.find(
    { temperature: { $gt: 35} },
    { _id: 1 }
);

// pour retourner uniquement le nombre de resultats
db.measures.countDocuments(
    { temperature: { $gt: 35}}
)


// requete 2: $in et $or
// recherchons des ruches appartenant a certains sites ex: douala, yaounde
// cette commande retourne toutes les ruches dont le site est soit douala soit yaounde
db.hives.find(
    {
        site: { $in: ["Kolda-03", "Abidjan-01"] }
    }
);


// l'operateur $or
// recherchons des ruches appartenant a un site ou qui sont actives
// avec cet operateur mongoDB retournes les documents respectant lune ou l'autre condition
db.hives.find(
    { $or: [
        {active: true},
        {site: "Kolda-03"}
    ]
    }
)


// Requête 3 : Rechercher dans un tableau avec $elemMatch
// recherchons une inspection dont le type d'observation est varroa et dont le niveau est superieur ou egal a 5
db.inspections.find({
    observations: {
        $elemMatch: {
            type: "varroa",
            niveau: { $gte: 5 }
        }
    }
});


// Requête 4 : Projection, tri et limite
// // avec uniquement les champs mentionnes dans la projection
db.measures.find(
    {},
    {
        ruche_id: 1,
        date: 1,
        temperature: 1,
        poids_kg: 1,
        _id: 0
    }
)
.sort({ date: -1 })
.limit(5);



// REQUETE 5 : DIFFERENCE ENTRE NULL ET $EXISTS
// Rechercher les inspections dont la note est nulle OU absente.
// NULL: Cette recherche retourne les documents dans lesquels le champ est explicitement nul, mais également ceux dans lesquels il est absent.
// $EXISTS: Cette recherche retourne uniquement les documents dans lesquels le champ est absent.

db.inspections.find({
    "observations.note": null
});


// Rechercher uniquement les inspections pour
// lesquelles le champ note est absent.

db.inspections.find({
    "observations.note": {
        $exists: false
    }
});
