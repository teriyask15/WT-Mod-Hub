export interface VehicleFamily {
  name: string;
  members: string[];
}

export const VEHICLE_FAMILIES: VehicleFamily[] = [
  {
    name: 'Eurofighter Typhoon',
    members: ['ef_2000_block_10', 'ef_2000_aesa', 'ef_2000a', 'ef_2000_fgr4'],
  },
  {
    name: 'F/A-18 Hornet',
    members: [
      'fa_18c_switzerland',
      'fa_18c_switzerland_late',
      'fa_18c_early',
      'fa_18c_late',
      'fa_18c_finland',
      'fa_18a',
    ],
  },
  {
    name: 'MiG-29',
    members: ['mig_29_9_12_germany', 'mig_29g', 'mig_29_9_13', 'mig_29smt_9_19'],
  },
  {
    name: 'Su-27 / J-11',
    members: ['su_27', 'su_27sm', 'j_11', 'j_11a', 'j_11b'],
  },
  {
    name: 'Su-25 / Su-39',
    members: ['su_25', 'su_25k', 'su_25bm_558arz', 'su_25t', 'su_25tm', 'su_25sm3'],
  },
  {
    name: 'F-4 Phantom II',
    members: ['f-4f', 'f-4f_early', 'f-4f_kws_lv', 'f-4e', 'f-4s', 'f-4j'],
  },
  {
    name: 'Tornado',
    members: [
      'tornado_ids_de_assta1',
      'tornado_ids_de_mfg',
      'tornado_ids_de_wtd61',
      'tornado_gr1',
      'tornado_gr4',
    ],
  },
  {
    name: 'Leopard 2',
    members: [
      'germ_leopard_2a4',
      'germ_leopard_2a5',
      'germ_leopard_2a6',
      'germ_leopard_2a7v',
      'germ_leopard_2pso',
    ],
  },
  {
    name: 'T-80',
    members: [
      'ussr_t_80b',
      'ussr_t_80u',
      'ussr_t_80uk',
      'ussr_t_80ue1',
      'ussr_t_80bvm',
    ],
  },
];

export function findSisterVehicles(sourceVehicleId: string): {
  familyName: string | null;
  suggestions: string[];
} {
  const lower = sourceVehicleId.toLowerCase();
  for (const fam of VEHICLE_FAMILIES) {
    if (fam.members.some((m) => m.toLowerCase() === lower || lower.includes(m.toLowerCase()))) {
      return {
        familyName: fam.name,
        suggestions: fam.members.filter((m) => m.toLowerCase() !== lower),
      };
    }
  }
  return { familyName: null, suggestions: [] };
}
