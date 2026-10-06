let D = null;
async function loadData() {
    if (!D) {
        const res = await fetch('/src/data/db.json');
        D = await res.json();
    }
    return D;
}

export default async function Calc(core, particle, ring, c = 1, p = 1) {
    const D = await loadData();

    const core1 = core ? D.core[core] : null;
    const particle1 = particle ? D.particle[particle] : null;
    const ring1 = ring ? D.rings[ring] : null;
    let damage = core1 ? core1.damage : 0;

    if (particle1) {
        if (particle1.el_damage && core1?.element === particle1.element) {
            damage *= (1 + (particle1.el_damage / 100));
        } else if (particle1.damage) {
            damage *= (1 + (particle1.damage / 100));
        }

        if (core1?.element && core1.element === particle1.element) {
            damage *= 1.05;
        }
    }

    if (ring1?.damage) {
        damage += ring1.damage;
    }
    return Math.round(damage);
}
