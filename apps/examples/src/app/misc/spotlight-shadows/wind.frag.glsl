varying vec2 vUv;
uniform sampler2D uShadowMap;
uniform float uTime;

void main() {
  vec2 uv = mod(vUv, 0.4) * 2.5;
  uv.x += sin(uv.y * 10.0 + uTime * 0.5) * 0.02;
  uv.y += sin(uv.x * 10.0 + uTime * 0.5) * 0.02;
  vec3 color = texture2D(uShadowMap, uv).xyz;
  gl_FragColor = vec4(color, 1.0);
}
