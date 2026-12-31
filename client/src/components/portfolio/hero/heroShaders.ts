import * as THREE from 'three';

export function createGlowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      x: { value: 0 },
      p: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 w;
      void main() {
        w = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float x, p;
      varying vec3 w;
      void main() {
        float d = abs(w.x - x - w.y * 0.1);
        float v = 1.0 - smoothstep(1.0, 9.0, abs(w.y));
        vec3 c = vec3(1.0, 0.07, 0.035) * exp(-d * d * 0.16) * 0.75
               + vec3(1.0, 0.10, 0.05) * exp(-d * 1.1) * 0.6
               + vec3(1.0, 0.62, 0.5) * (1.0 - smoothstep(0.03, 0.16, d));
        gl_FragColor = vec4(c * v * p + vec3(0.012, 0.007, 0.007), 1.0);
      }
    `,
  });
}

export function createPortraitMaterial(
  man: THREE.Texture,
  depth: THREE.Texture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      map: { value: man },
      dep: { value: depth },
      lp: { value: new THREE.Vector3() },
      p: { value: 1 },
      show: { value: 1 },
      t: { value: 0 },
    },
    transparent: true,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform sampler2D dep;
      uniform vec3 lp;
      uniform float p;
      uniform float show;
      uniform float t;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float hash(vec2 q) {
        return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453);
      }

      void main() {
        vec4 c = texture2D(map, vUv);
        if (c.a < 0.01) discard;

        float e = 0.012;
        float d = texture2D(dep, vUv).r;
        vec2 g = vec2(
          texture2D(dep, vUv + vec2(e, 0.0)).r - texture2D(dep, vUv - vec2(e, 0.0)).r,
          texture2D(dep, vUv + vec2(0.0, e)).r - texture2D(dep, vUv - vec2(0.0, e)).r
        );
        vec2 n = -g / (length(g) + 0.03);
        vec2 L = lp.xy - vWorldPos.xy;
        L.y *= 0.25;
        float far = length(L);
        L /= far + 0.001;

        float rim = pow(max(dot(n, L), 0.0), 1.5) * pow(1.0 - d, 1.6) * exp(-far * 0.2) * p;

        // c.rgb is already hardware-decoded linear because map.colorSpace = SRGBColorSpace
        float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
        vec3 k = pow(max(c.rgb, vec3(0.0)), vec3(1.04)) * 1.18 * vec3(1.0, 0.975, 0.96);
        k += vec3(1.35, 0.13, 0.07) * rim * (0.55 + lum * 2.2);
        k += (hash(gl_FragCoord.xy + t) - 0.5) * 0.012;

        float f = smoothstep(0.0, 0.42, vUv.y);
        float alpha = c.a * show * smoothstep(0.0, 0.18, vUv.y);
        gl_FragColor = vec4(max(vec3(0.0), k) * show * mix(0.25, 1.0, f), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
