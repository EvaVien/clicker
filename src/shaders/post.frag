uniform sampler2D tScene;  // фон (слой 0)
uniform sampler2D tGlow;   // золото и его свечение (слой 1 + bloom)
uniform float uTime;
uniform vec2 uScreenPx;    // размер экрана в пикселях
uniform vec2 uSceneRes;    // размер половинного таргета в пикселях

varying vec2 vUv;

// Стартовые числа из спецификации. Крутить на глаз на бюджетном Android, не на десктопе.
const float VIG_START = 0.75;        // с какого расстояния от центра начинается затемнение
const float VIG_END = 1.45;          // где затемнение полное (углы)
const float ABERRATION_PX = 1.5;     // сдвиг цветов в пикселях
const float ABERRATION_ZONE = 0.30;  // доля высоты кадра снизу
const float GRAIN_AMP = 0.03;        // амплитуда зерна

// Хэш без sin: не даёт повторяющихся узоров на разных видеокартах
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float channel(vec2 uv, int c) {
  vec3 s = texture2D(tScene, uv).rgb + texture2D(tGlow, uv).rgb;
  return c == 0 ? s.r : (c == 1 ? s.g : s.b);
}

void main() {
  // Aberration только в нижних 30% кадра (vUv.y = 0 это низ), внизу сильнее всего
  float zone = 1.0 - smoothstep(0.0, ABERRATION_ZONE, vUv.y);
  vec2 dir = vUv - 0.5;
  float len = length(dir);
  dir = len > 0.0001 ? dir / len : vec2(0.0);
  vec2 offset = dir * (ABERRATION_PX / uScreenPx) * zone;

  vec3 col;
  col.r = channel(vUv + offset, 0);
  col.g = channel(vUv, 1);
  col.b = channel(vUv - offset, 2);

  // Vignette: края и углы темнеют к чёрному
  float d = length((vUv - 0.5) * 2.0);
  col *= 1.0 - smoothstep(VIG_START, VIG_END, d);

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>

  // Grain после перевода в sRGB, по клеткам размером с пиксель половинного таргета
  vec2 cell = floor(vUv * uSceneRes);
  float n = hash(cell + uTime * vec2(37.0, 17.0));
  gl_FragColor.rgb += (n - 0.5) * 2.0 * GRAIN_AMP;
}