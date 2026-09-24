// tenjinData - verified dataset for Tenjin Business Center II (OMA,
// Fukuoka 2026). Sources: archdaily.com/1184460, OMA release text,
// Fukuoka City project page. All dimensions mm unless noted.
export const TENJIN = {
  project: {
    name: 'Tenjin Business Center II',
    architect: 'OMA - Shohei Shigematsu',
    client: 'Fukuoka Jisho',
    location: 'Tenjin, Fukuoka, Japan',
    opened: '2026-08-04',
    source: 'archdaily.com/1184460',
  },
  mass: {
    floorsAbove: 18,
    floorsBelow: 2,
    grossAreaSqm: 62720,
    programSqm: { office: 39570, reboot: 4760, retail: 5590, mechAndBOH: 12800 },
    podium: { w: 45000, d: 71000 },   // B2..F5 plate
    tower: { w: 42000, d: 58000 },    // F6..F18 plate (setback = retreat)
    towerOffset: { x: 3000, y: 6500 },// SW corner retreat toward City Hall Plaza
    pixelStep: 2000,                  // pixelation module at podium corners
    storeyH: 4000,                    // typical floor-to-floor
    basementH: 3300,
  },
  levels: [
    { name: 'TJ B2', z: -6600, program: 'Gourmet street / BOH', zone: 'podium' },
    { name: 'TJ B1', z: -3300, program: 'Gourmet street, Lawson', zone: 'podium' },
    { name: 'TJ F1', z: 0,     program: 'Retail concourse, Starbucks Reserve, Kafer ALPS KITCHEN', zone: 'podium' },
    { name: 'TJ F2', z: 4000,  program: 'Business lobby, Junkudo', zone: 'podium' },
    { name: 'TJ F3', z: 8000,  program: 'Junkudo, Fukuoka Innovation Lab', zone: 'podium' },
    { name: 'TJ F4', z: 12000, program: 'Reboot!', zone: 'podium' },
    { name: 'TJ F5', z: 16000, program: 'Reboot! + Accelarium top', zone: 'podium' },
    { name: 'TJ F6',  z: 20000, program: 'Office', zone: 'tower' },
    { name: 'TJ F7',  z: 24000, program: 'Office', zone: 'tower' },
    { name: 'TJ F8',  z: 28000, program: 'Office', zone: 'tower' },
    { name: 'TJ F9',  z: 32000, program: 'Office', zone: 'tower' },
    { name: 'TJ F10', z: 36000, program: 'Office', zone: 'tower' },
    { name: 'TJ F11', z: 40000, program: 'Office', zone: 'tower' },
    { name: 'TJ F12', z: 44000, program: 'Office', zone: 'tower' },
    { name: 'TJ F13', z: 48000, program: 'Office', zone: 'tower' },
    { name: 'TJ F14', z: 52000, program: 'Office', zone: 'tower' },
    { name: 'TJ F15', z: 56000, program: 'Office', zone: 'tower' },
    { name: 'TJ F16', z: 60000, program: 'Office', zone: 'tower' },
    { name: 'TJ F17', z: 64000, program: 'Office', zone: 'tower' },
    { name: 'TJ F18', z: 68000, program: 'Office / roof plant', zone: 'tower' },
  ],
  designMoves: [
    { id: 'accelarium', label: 'Accelarium atrium B2-F5', detail: '7-storey atrium, cascading planted platforms + suspended escalators' },
    { id: 'street-retreat', label: 'South corner street retreat', detail: 'volume pulls back toward Fukuoka City Hall Plaza' },
    { id: 'pixelation', label: 'Pixelated facade base', detail: 'eroded 2 m pixel steps at podium bottom/side elevations' },
    { id: 'transparent-corners', label: 'Transparent active corners', detail: 'high-transparency glazing at retail/lobby corners' },
    { id: 'materials', label: 'Steel / wood / terrazzo / pin light', detail: 'interior palette - not representable with current toolset' },
  ],
} as const;
