export type BiomeId = 'desert' | 'ice' | 'volcano' | 'moon' | 'industrial' | 'crystal';
export type HazardKind = 'geyser' | 'slick' | 'lava' | 'meteor' | 'arc' | 'drain';
export type Look = 'rock' | 'mesa' | 'ice' | 'basalt' | 'boulder' | 'tower' | 'container' | 'crystal' | 'pylon';
export interface BiomeDef {
  id: BiomeId; name: string; hazardName: string; hazardText: string;
  shape: 'dunes' | 'terrace' | 'ridge' | 'crater' | 'flat' | 'plateau'; height: number; scale: number; gravity: number;
  /** Ground pattern: 0 grid, 1 contour lines, 2 glowing cracks, 3 plates, 4 triangles. */
  pattern: number;
  ground: number; line: number; accent: number; fog: number; skyTop: number; skyLow: number; light: number;
  fogNear: number; fogFar: number;
  looks: Look[]; obstacles: number; hazard: HazardKind; hazards: number;
  particle: 'dust' | 'snow' | 'ember' | 'none' | 'spark' | 'mote'; far: 'mesas' | 'peaks' | 'volcano' | 'craters' | 'city' | 'shards';
}
export const BIOMES: Record<BiomeId, BiomeDef> = {
  desert: { id: 'desert', name: 'Neon Desert', hazardName: 'Static geysers', hazardText: 'Vents erupt every few seconds. Watch for the glow.', shape: 'dunes', height: 11, scale: 70, gravity: 1, pattern: 0, ground: 0x160a2e, line: 0xff3da5, accent: 0x25f4ff, fog: 0x2a0d45, skyTop: 0x070318, skyLow: 0x8a1f6e, light: 0xff9ad8, fogNear: 90, fogFar: 430, looks: ['mesa', 'rock', 'pylon'], obstacles: 46, hazard: 'geyser', hazards: 7, particle: 'dust', far: 'mesas' },
  ice: { id: 'ice', name: 'Frozen Wasteland', hazardName: 'Slick ice', hazardText: 'You keep sliding on the pale sheets.', shape: 'terrace', height: 12, scale: 85, gravity: 1, pattern: 1, ground: 0x0a1c30, line: 0x6fd8ff, accent: 0xd8f6ff, fog: 0x173a55, skyTop: 0x020a18, skyLow: 0x2f7f9c, light: 0xbfeaff, fogNear: 70, fogFar: 380, looks: ['ice', 'ice', 'boulder'], obstacles: 50, hazard: 'slick', hazards: 8, particle: 'snow', far: 'peaks' },
  volcano: { id: 'volcano', name: 'Volcanic Rift', hazardName: 'Lava pools', hazardText: 'Lava burns you for as long as you touch it.', shape: 'ridge', height: 13, scale: 80, gravity: 1, pattern: 2, ground: 0x140a0c, line: 0xff5a1f, accent: 0xffb02e, fog: 0x35100c, skyTop: 0x0a0306, skyLow: 0x7a2210, light: 0xff9a5a, fogNear: 70, fogFar: 390, looks: ['basalt', 'rock', 'basalt'], obstacles: 48, hazard: 'lava', hazards: 7, particle: 'ember', far: 'volcano' },
  moon: { id: 'moon', name: 'Rocky Moon', hazardName: 'Meteor strikes', hazardText: 'Low gravity. Leave the red circles before the rocks land.', shape: 'crater', height: 12, scale: 95, gravity: .45, pattern: 4, ground: 0x15161f, line: 0x8c9cff, accent: 0xffffff, fog: 0x0a0c18, skyTop: 0x010106, skyLow: 0x10142c, light: 0xf2f4ff, fogNear: 150, fogFar: 520, looks: ['boulder', 'rock', 'boulder'], obstacles: 44, hazard: 'meteor', hazards: 0, particle: 'none', far: 'craters' },
  industrial: { id: 'industrial', name: 'Industrial Zone', hazardName: 'Live conductors', hazardText: 'Floor plates arc on a steady rhythm. Cross between pulses.', shape: 'flat', height: 5, scale: 60, gravity: 1, pattern: 3, ground: 0x0b1518, line: 0x2dffa0, accent: 0xffa12e, fog: 0x0c2a26, skyTop: 0x02080a, skyLow: 0x14564a, light: 0xb8ffe0, fogNear: 80, fogFar: 400, looks: ['tower', 'container', 'container', 'pylon'], obstacles: 58, hazard: 'arc', hazards: 8, particle: 'spark', far: 'city' },
  crystal: { id: 'crystal', name: 'Crystal World', hazardName: 'Resonance fields', hazardText: 'Resonance drains your energy and stalls your shields.', shape: 'plateau', height: 13, scale: 90, gravity: .85, pattern: 1, ground: 0x130b2c, line: 0xb35cff, accent: 0x4dffd2, fog: 0x24104c, skyTop: 0x050216, skyLow: 0x4a2596, light: 0xd9b8ff, fogNear: 80, fogFar: 410, looks: ['crystal', 'crystal', 'boulder'], obstacles: 50, hazard: 'drain', hazards: 7, particle: 'mote', far: 'shards' },
};
export const BIOME_IDS = Object.keys(BIOMES) as BiomeId[];
