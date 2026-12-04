// Version et numéro de build de Kad Passerelle.
// Règle à suivre à chaque mise à jour :
//  - correction ou petit changement  -> on augmente BUILD de 1 (ex. 1 -> 2)
//  - nouvelle fonction importante   -> on augmente la version mineure (ex. 1.0.0 -> 1.1.0) et BUILD repart à 1
//  - gros changement / refonte      -> on augmente la version majeure (ex. 1.0.0 -> 2.0.0) et BUILD repart à 1
// La version s'affiche en bas de page et sur /api/version (avec le commit Git du déploiement).
export const APP_NAME = "Kad Passerelle";
export const APP_VERSION = "1.0.0";
export const APP_BUILD = "2";
export const APP_VERSION_LABEL = `Version ${APP_VERSION} — Build ${APP_BUILD}`;
