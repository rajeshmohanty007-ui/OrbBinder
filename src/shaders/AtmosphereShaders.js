import Phaser from "phaser";

const ATMOSPHERE_POST_FRAG = `
precision mediump float;

uniform sampler2D uMainSampler;
uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uFogColor;
uniform float uFogAmount;
uniform float uMistStrength;
uniform float uRimStrength;
uniform float uDarken;

varying vec2 outTexCoord;

void main() {
    vec4 tex = texture2D(uMainSampler, outTexCoord);
    if (tex.a <= 0.001) {
        gl_FragColor = vec4(0.0);
        return;
    }

    vec3 rgb = tex.rgb / tex.a;

    // Directional top-left rim light facing the crescent moon
    vec2 texel = 2.0 / max(uResolution, vec2(1.0));
    float topLeftAlpha = texture2D(uMainSampler, outTexCoord + vec2(-texel.x, texel.y)).a;
    if (topLeftAlpha < 0.15 && uRimStrength > 0.0) {
        rgb = mix(rgb, vec3(0.62, 0.76, 0.92), uRimStrength);
    }

    // Subtle animated nocturnal horizon mist hugging the base around y~360 (uvY~0.33)
    float mistBand = smoothstep(0.62, 0.34, outTexCoord.y) * smoothstep(0.16, 0.34, outTexCoord.y);
    float mistWave = 0.72 + 0.28 * sin(outTexCoord.x * 16.0 + uTime * 0.42);
    float totalFog = clamp(uFogAmount + mistBand * mistWave * uMistStrength, 0.0, 0.92);

    rgb *= uDarken;
    rgb = mix(rgb, uFogColor, totalFog);

    gl_FragColor = vec4(rgb * tex.a, tex.a);
}
`;

const NIGHT_MIST_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2 resolution;
uniform float time;
uniform float scrollOffset;

varying vec2 fragCoord;
varying vec2 outTexCoord;

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
    );
}

void main() {
    // Snap to 2px pixel grid for pixel-art cohesion
    vec2 px = floor(fragCoord / 2.0) * 2.0;
    vec2 uv = px / max(resolution, vec2(1.0));

    float band = smoothstep(0.0, 0.32, uv.y) * smoothstep(1.0, 0.28, uv.y);
    vec2 p1 = vec2((px.x + scrollOffset) * 0.008 - time * 0.18, px.y * 0.026);
    vec2 p2 = vec2((px.x + scrollOffset * 0.7) * 0.014 + time * 0.11, px.y * 0.038 + 3.7);

    float n = noise(p1) * 0.65 + noise(p2) * 0.35;
    float wisp = smoothstep(0.46, 0.85, n) * band;
    float alpha = wisp * 0.26;

    vec3 mistColor = mix(vec3(0.14, 0.27, 0.56), vec3(0.36, 0.54, 0.78), n);
    gl_FragColor = vec4(mistColor * alpha, alpha);
}
`;

const STAR_SKY_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2 resolution;
uniform float time;

varying vec2 fragCoord;

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

void main() {
    // 2px crisp pixel grid stars
    vec2 cell = floor(fragCoord / 2.0);
    vec2 uv = (cell * 2.0) / max(resolution, vec2(1.0));

    // Only sprinkle stars in upper sky away from horizon
    float skyMask = smoothstep(0.28, 0.72, uv.y);

    // Subtle soft atmospheric scatter around top-left crescent moon (approx 120, 82)
    vec2 moonPos = vec2(120.0, resolution.y - 82.0);
    float distToMoon = length(cell * 2.0 - moonPos);
    float moonHalo = exp(-distToMoon * 0.011) * 0.075;

    // Sparse twinkling pixel stars
    vec2 starGrid = floor(cell / 14.0);
    vec2 local = mod(cell, 14.0);
    float r = hash(starGrid);
    float star = 0.0;
    if (r > 0.905 && distToMoon > 46.0) {
        vec2 starPos = vec2(floor(hash(starGrid + 1.3) * 11.0) + 1.0, floor(hash(starGrid + 4.7) * 11.0) + 1.0);
        if (abs(local.x - starPos.x) < 0.25 && abs(local.y - starPos.y) < 0.25) {
            float twinkle = 0.45 + 0.55 * sin(time * (1.2 + r * 3.0) + r * 62.83);
            star = twinkle * skyMask * 0.65;
        }
    }

    vec3 glowCol = vec3(0.45, 0.65, 0.85) * moonHalo;
    vec3 starCol = vec3(0.76, 0.88, 0.98) * star;
    float alpha = clamp(moonHalo + star, 0.0, 1.0);

    gl_FragColor = vec4(glowCol + starCol, alpha);
}
`;

export const ATMOSPHERE_PIPELINE_KEY = "AtmospherePostFX";

export class AtmospherePostFX extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline {
    constructor(game, config = {}) {
        super({
            game,
            name: ATMOSPHERE_PIPELINE_KEY,
            fragShader: ATMOSPHERE_POST_FRAG
        });
        this.layerConfig = config || {};
    }

    onDraw(renderTarget) {
        const data = this.gameObject?.postPipelineData || this.layerConfig || {};
        const fogColor = data.fogColor || [0.122, 0.255, 0.525];

        this.set2f("uResolution", this.renderer.width, this.renderer.height);
        this.set1f("uTime", this.game.loop.getDuration());
        this.set3f("uFogColor", fogColor[0], fogColor[1], fogColor[2]);
        this.set1f("uFogAmount", data.fogAmount ?? 0.2);
        this.set1f("uMistStrength", data.mistStrength ?? 0.2);
        this.set1f("uRimStrength", data.rimStrength ?? 0.2);
        this.set1f("uDarken", data.darken ?? 1.0);

        this.bindAndDraw(renderTarget);
    }
}

export function registerAtmosphereShaders(scene) {
    if (!scene?.game?.renderer || scene.game.renderer.type !== Phaser.WEBGL) {
        return false;
    }

    const pipelines = scene.game.renderer.pipelines;
    if (pipelines) {
        pipelines.addPostPipeline(ATMOSPHERE_PIPELINE_KEY, AtmospherePostFX);
    }

    if (scene.cache?.shader) {
        if (!scene.cache.shader.exists("night-mist")) {
            scene.cache.shader.add(
                "night-mist",
                new Phaser.Display.BaseShader("night-mist", NIGHT_MIST_FRAG, undefined, {
                    scrollOffset: { type: "1f", value: 0.0 }
                })
            );
        }
        if (!scene.cache.shader.exists("star-sky")) {
            scene.cache.shader.add(
                "star-sky",
                new Phaser.Display.BaseShader("star-sky", STAR_SKY_FRAG)
            );
        }
    }

    return true;
}
