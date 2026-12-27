export type MissionType = 'eliminate' | 'defend' | 'escort' | 'generators' | 'survive' | 'capture' | 'recover' | 'boss';
export interface MissionDef { id: MissionType; name: string; brief: string; reward: number; icon: string }
export const MISSIONS: Record<MissionType, MissionDef> = {
  eliminate: { id: 'eliminate', name: 'Eliminate', brief: 'Destroy every enemy vehicle in the sector.', reward: 1, icon: '✕' },
  defend: { id: 'defend', name: 'Defend', brief: 'Keep the relay station standing until the attack breaks.', reward: 1.1, icon: '⛨' },
  escort: { id: 'escort', name: 'Escort', brief: 'See the transport safely to the gate. It only moves while you are near.', reward: 1.15, icon: '➤' },
  generators: { id: 'generators', name: 'Sabotage', brief: 'Destroy the shield generators and get past their guards.', reward: 1.1, icon: '⚡\uFE0E' },
  survive: { id: 'survive', name: 'Hold Out', brief: 'Stay alive until the timer runs out. They will not stop coming.', reward: 1.05, icon: '◷' },
  capture: { id: 'capture', name: 'Capture', brief: 'Hold each uplink zone until it is yours. Enemies inside block the capture.', reward: 1.1, icon: '⚑\uFE0E' },
  recover: { id: 'recover', name: 'Recover', brief: 'Collect the lost technology, then reach the extraction point.', reward: 1.15, icon: '◈' },
  boss: { id: 'boss', name: 'Boss', brief: 'Destroy the command vehicle.', reward: 2, icon: '☠\uFE0E' },
};
export const MISSION_TYPES = Object.keys(MISSIONS) as MissionType[];
