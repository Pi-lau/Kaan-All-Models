const NOISE3 = /* glsl */`
  float m3(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float s3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(m3(i),m3(i+vec3(1,0,0)),f.x),mix(m3(i+vec3(0,1,0)),m3(i+vec3(1,1,0)),f.x),f.y),mix(mix(m3(i+vec3(0,0,1)),m3(i+vec3(1,0,1)),f.x),mix(m3(i+vec3(0,1,1)),m3(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

/** Boyaya gerçek yüzey davranışı: dokudaki panel çizgileri oyulur, parlaklık bölge bölge değişir, akış yönünde hafif iz kalır */
export function finish(m) {
  if (m.map) m.map.anisotropy = 16;
  const hull = /^MMU_(Dis_Kaplama|Ek)|^Beyaz$/.test(m.name);
  if (hull) {
    if (!/Metal/.test(m.name)) { m.roughness = .46; m.metalness = .12; }
    if (m.map) { m.bumpMap = m.map; m.bumpScale = 1.2; }
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 op;').replace('#include <begin_vertex>', '#include <begin_vertex>\nop=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 op; ${NOISE3}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          float wear=.6*s3(op*vec3(3.,3.,.7))+.4*s3(op*vec3(11.,11.,2.)); roughnessFactor=clamp(roughnessFactor*(.74+.52*wear),.05,1.); diffuseColor.rgb*=.93+.12*wear;`);
    };
  } else if (m.name === 'Hud_Cam') { m.opacity = .16; m.emissiveIntensity = .12; m.roughness = .05;
  } else if (/Cam$/.test(m.name) && m.transparent) { m.roughness = .03; m.envMapIntensity = 1.5; }
}
