let D = null;
async function loadData() {
    if (!D) {
        const res = await fetch('/src/data/db.json');
        D = await res.json()
    }
    return D;
}

const addOrRefresh = (state, effect) => {
    const existing = state.status.find(e => e.type === effect.type);
    if (existing) {
        if (existing.duration) existing.duration = effect.duration;
        else if (effect.value) existing.value += effect.value;
    }
    else {
        state.status.push({ ...effect });
    }
}
const Effects = {
    burn: async (state, effect, feed) => {
        state.health = Math.max(0, state.health - effect.value);
        await feed.AddDamage("Burn - " + effect.value);
        effect.duration--;
    },
    poison: async (state, effect, feed) => {
        state.health = Math.max(0, state.health - effect.value);
        await feed.AddDamage("Poison - " + effect.value);
        effect.duration--;
    },
    heal: async (state, effect, feed) => {
        await feed.AddHealing("Heal + " + effect.value);
        state.health = Math.min(state.maxHP, state.health + effect.value);
    },
    spGain: async (state, effect, feed) => {
        await feed.AddHealing("SP + " + effect.value);
        state.shield += effect.value;
    },
    break_shield: async (state, effect, feed) => {
        await feed.AddDamage("SP Break");
        state.shield = 0;
    }
}

export async function updateStatus(strikerStatus, enemyStatus, beam) {
    const data = await loadData();
    const core1 = data.core[beam.core];
    const particle1 = data.particle[beam.particle];

    core1?.effect?.forEach(effect => {
        if (effect.for == "hero") {
            addOrRefresh(strikerStatus, effect);
        }
        else {
            addOrRefresh(enemyStatus, effect);
        }
    })
    particle1?.effect?.forEach(effect => {
        if (effect.for == "hero") {
            addOrRefresh(strikerStatus, effect);
        }
        else {
            addOrRefresh(enemyStatus, effect);
        }
    })

}

export async function applyStatus(strikerStatus, enemyStatus, heroFeed, enemyFeed) {
    for (const effect of [...strikerStatus.status]) {
        const handler = Effects[effect.type];
        if (handler) {
            await handler(strikerStatus, effect, heroFeed);
            if (effect.duration === undefined || effect.duration <= 0) {
                strikerStatus.status = strikerStatus.status.filter(e => e !== effect);
            }
        }
    }
    for (const effect of [...enemyStatus.status]) {
        const handler = Effects[effect.type];
        if (handler) {
            await handler(enemyStatus, effect, enemyFeed);
            if (effect.duration === undefined || effect.duration <= 0) {
                enemyStatus.status = enemyStatus.status.filter(e => e !== effect);
            }
        }
    }
}