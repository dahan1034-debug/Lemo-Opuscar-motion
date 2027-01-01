// One shared material per surface family, so the merged geometry stays cheap.
import * as THREE from 'three';

const std = (o) => new THREE.MeshStandardMaterial(o);

export function buildMaterials(T) {
  const M = {};

  // --- mud-brick tower walls: the same map, four tints, like batches of earth
  const mudTints = [0xffffff, 0xf3e2d0, 0xe6d0ba, 0xd8bfa6, 0xfff2e2];
  mudTints.forEach((c, i) => {
    M['mud' + i] = std({
      map: T.mud, bumpMap: T.mudBump, bumpScale: 0.9,
      color: c, roughness: 0.97, metalness: 0,
    });
  });

  M.brick = std({ map: T.brick, roughness: 0.93, metalness: 0 });
  M.white = std({ map: T.white, roughness: 0.95, metalness: 0 });
  M.frieze = std({ map: T.frieze, roughness: 0.93, metalness: 0 });
  M.dome = std({ map: T.dome, roughness: 0.85, metalness: 0 });
  M.stone = std({ map: T.stone, bumpMap: T.stoneBump, bumpScale: 0.6, roughness: 0.95, metalness: 0 });
  M.earth = std({ map: T.earth, roughness: 1, metalness: 0 });

  M.wood = std({ map: T.wood, roughness: 0.82, metalness: 0 });
  M.woodDark = std({ map: T.woodDark, roughness: 0.85, metalness: 0 });
  M.woodPale = std({ map: T.wood, color: 0xd8c0a0, roughness: 0.85, metalness: 0 });
  M.door = std({ map: T.door, roughness: 0.7, metalness: 0.05 });
  M.shutter = std({ map: T.shutter, roughness: 0.7, metalness: 0.25 });

  M.metal = std({ color: 0x6b6a66, roughness: 0.55, metalness: 0.75 });
  M.metalDark = std({ color: 0x3a3833, roughness: 0.6, metalness: 0.7 });
  M.steel = std({ color: 0xb9b8b2, roughness: 0.4, metalness: 0.85 });
  M.plastWhite = std({ color: 0xe8e6de, roughness: 0.62, metalness: 0 });
  M.plastBlue = std({ color: 0x2f5f8a, roughness: 0.6, metalness: 0 });
  M.plastBlack = std({ color: 0x2b2b2a, roughness: 0.65, metalness: 0 });
  M.plastRed = std({ color: 0x8a3a2c, roughness: 0.65, metalness: 0 });

  M.cloth = std({ map: T.cloth, roughness: 0.98, metalness: 0, side: THREE.DoubleSide });
  const clothTints = [0xffffff, 0xd8e2ea, 0xe8d3c2, 0xa8b8a0, 0xc8a8a0, 0xf0d890, 0x8fa2b8];
  clothTints.forEach((c, i) => {
    M['cloth' + i] = std({ map: T.cloth, color: c, roughness: 0.98, metalness: 0, side: THREE.DoubleSide });
  });

  M.awning = std({ map: T.awning, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  M.sack = std({ color: 0xbda682, roughness: 1, metalness: 0 });
  M.terracotta = std({ color: 0xa9603f, roughness: 0.95, metalness: 0 });
  M.spiceA = std({ color: 0x9c4a1e, roughness: 1 });   // paprika / sumac
  M.spiceB = std({ color: 0xc99628, roughness: 1 });   // turmeric
  M.spiceC = std({ color: 0x5b6b32, roughness: 1 });   // dried herbs
  M.spiceD = std({ color: 0x6e3a24, roughness: 1 });   // coffee husk
  M.foliage = std({ color: 0x47603a, roughness: 0.95, metalness: 0, flatShading: true });
  M.foliagePale = std({ color: 0x5d7743, roughness: 0.95, metalness: 0, flatShading: true });
  M.bark = std({ color: 0x5b4a38, roughness: 1 });
  M.water = std({ color: 0x2f4f4a, roughness: 0.15, metalness: 0.2 });

  // flat planes: windows / grilles / doors (alpha cut-out keeps edges crisp)
  M.qamariya = std({ map: T.qamariya, alphaTest: 0.5, transparent: false, roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
  M.qamariyaWide = std({ map: T.qamariyaWide, alphaTest: 0.5, transparent: false, roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
  M.grille = std({ map: T.grille, alphaTest: 0.5, transparent: false, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  M.doorPlane = std({ map: T.door, roughness: 0.7, metalness: 0.05, side: THREE.DoubleSide });
  M.lampGlass = std({ color: 0xffe6b0, emissive: 0xffca70, emissiveIntensity: 0.35, roughness: 0.4 });

  for (const k of Object.keys(M)) M[k].userData = { key: k };
  for (const k of ['qamariya', 'qamariyaWide', 'grille', 'doorPlane', 'awning', 'cloth']) {
    if (M[k]) M[k].userData.noShadow = true;
  }
  return M;
}
