// 

// PARTIE 1 : CREATION DES TROIS RUCHES
//  pour la creation des ruches nous avons utlisés la commande: 
//  db.hives.insertMany([ insertions de toutes les ruches  ]) 

// PARTIE 2 : CRUD SUR UNE INSPECTION

// 1. CREATE : créer une inspection
// avec plusieurs inspections nous avons utilisé la commande: 
// db.inspections.insertMany([toutes les inspections]) pour céer les inspections.

// 2. READ : consulter l'inspection
// la commande utilisée pour afficher toutes les instructions est :db.inspections.find()
// pour afficher une inspections spécifiques nous utiliserons cette instruction:
// db.inspections.findOne({ ruche_id: "RU-0142")

// 3. UPDATE : modifier son état
//  db.inspections.updateOne({ruche_id: "RU-0142"},{$set:{ etat:"faible"}}) c'est la commande que nous avons utilisé 
// pour modifier l'état de l'inspection de la ruche RU-0142 en "faible".

// 4. DELETE : supprimer l'inspection
// db.inspections.deleteOne({etat:"moyen"}) 
// c'est la commande que nous avons utilisé pour supprimer l'inspection avec l'état "moyen".