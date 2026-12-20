import db from "./db.json";

export async function loadData() {
    return db;
}
export async function coinMapping() {
    const data = await loadData();
    const coinMap1 = Object.fromEntries(Object.keys(data.core).map(core => [core, data.core[core].cost]));
    const coinMap2 = Object.fromEntries(Object.keys(data.particle).map(par => [par, data.particle[par].cost]));
    let coinMap = { ...coinMap1, ...coinMap2 };
    return coinMap;
}