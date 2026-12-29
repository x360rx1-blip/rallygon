// RALLYGON car catalogue: torque curves, turbo behaviour, gearboxes, suspension bases.

export const TIRE_COMPOUNDS = {
  gravel: {
    id: 'gravel',
    name: { ru: 'Гравий', en: 'Gravel' },
    descKey: 'compound.gravelDesc',
    // grip multiplier per surface key
    grip: { gravel: 1.06, tarmac: 0.80, mud: 0.98, ice: 0.45, offroad: 1.0 },
    lateral: 0.96,
    rollingResistance: 1.0,
  },
  tarmac: {
    id: 'tarmac',
    name: { ru: 'Асфальт', en: 'Tarmac' },
    descKey: 'compound.tarmacDesc',
    grip: { gravel: 0.70, tarmac: 1.14, mud: 0.58, ice: 0.40, offroad: 0.62 },
    lateral: 1.12,
    rollingResistance: 0.75,
  },
  snow: {
    id: 'snow',
    name: { ru: 'Снег / лёд', en: 'Snow / Ice' },
    descKey: 'compound.snowDesc',
    grip: { gravel: 0.84, tarmac: 0.68, mud: 0.80, ice: 1.08, offroad: 0.9 },
    lateral: 0.88,
    rollingResistance: 1.25,
  },
};

export const COMPOUND_IDS = Object.keys(TIRE_COMPOUNDS);

export const CARS = [
  {
    id: 'groupb',
    name: { ru: 'Легенда Группы B · 1985', en: '1985 Group B Legend', de: '1985 Gruppe-B-Legende', es: 'Leyenda del Grupo B 1985', fi: '1985 B-ryhmän legenda' },
    shortName: { ru: 'Группа B', en: 'Group B', de: 'Gruppe B', es: 'Grupo B', fi: 'B-ryhmä' },
    origin: { ru: 'Ингольштадт, Германия', en: 'Ingolstadt, Germany', de: 'Ingolstadt, Deutschland', es: 'Ingolstadt, Alemania', fi: 'Ingolstadt, Saksa' },
    drivetrain: 'AWD',
    driveFrontShare: 0.42, // rear-biased AWD, tail-happy
    diffLock: 0.65,
    weight: 1030,
    powerHP: 550,
    zero100: 3.4,
    topSpeedKmh: 222,
    gearboxKind: { ru: '5-ступ. МКПП', en: '5-speed manual', de: '5-Gang H-Schaltung', es: 'Manual de 5 velocidades', fi: '5-vaihteinen manuaali' },
    description: {
      ru: 'Сырая мощь и чудовищная турбояма. Квадратный аэрообвес, четыре круглые фары и характер, который прощает ошибки только самым быстрым. Рулите газом — зад всегда готов уйти в занос.',
      en: 'Raw power and monstrous turbo lag. Boxy aero, four round nose lamps and a character that only forgives the fastest drivers. Steer with the throttle — the rear is always ready to step out.',
      de: 'Rohe Kraft und gewaltiges Turboloch. Kantige Aero, vier runde Scheinwerfer und Charakter, der nur den Schnellsten verzeiht. Lenken Sie mit dem Gas — das Heck will immer ausbrechen.',
      es: 'Potencia bruta y un enorme hueco de turbo. Aero cuadrado, cuatro faros redondos y un carácter que solo perdona a los más rápidos. Dirija con el acelerador: la zaga siempre quiere irse.',
      fi: 'Raaka voima ja valtava turbon viive. Kulmikas aero, neljä pyöreää ajovaloa ja luonne, joka antaa anteeksi vain nopeimmille. Ohjaa kaasulla — perä haluaa aina lähteä luisuun.',
    },
    // torque at full boost, Nm vs rpm
    torqueCurve: [
      [1200, 210], [2000, 300], [2800, 400], [3600, 500], [4500, 565],
      [5500, 545], [6500, 465], [7500, 380], [8300, 295],
    ],
    idleRpm: 950,
    redline: 8000,
    gearRatios: [3.10, 1.90, 1.38, 1.06, 0.86],
    finalDrive: 3.60,
    shiftTime: 0.22,
    turboLag: 1.15,      // seconds — notorious spool lag
    turboDecay: 0.55,
    maxBoost: 1.9,       // bar gauge
    minTorqueFactor: 0.42, // fraction of torque available with zero boost
    suspension: { stiffness: 30000, bump: 2400, rebound: 3400, antiRoll: 9500 },
    wheelRadius: 0.335,
    wheelWidth: 0.28,
    wheelbase: 2.52,
    trackWidth: 1.58,
    length: 4.28,
    width: 1.86,
    brakeWheelTorque: 2500,
    aero: { drag: 0.62, downforce: 0.75 },
    engineSound: { cylinders: 5, timbre: 1.0, boxer: false },
    colors: { paint: 0xb3231b, accent: 0xf2f2f2, rim: 0xe8e8e8, caliper: 0xd21f26, glass: 0x10151c },
    liveryStyle: 'groupb',
    lampStyle: 'quad',
    wing: 'boxy',
  },
  {
    id: 'jdm98',
    name: { ru: 'Японская турбо-икона · 1998', en: '1998 JDM Turbo Icon', de: '1998 JDM Turbo-Ikone', es: 'Icono Turbo JDM 1998', fi: '1998 JDM-turboikoni' },
    shortName: { ru: 'JDM ’98', en: 'JDM ’98' },
    origin: { ru: 'Фудзи, Япония', en: 'Fuji, Japan', de: 'Fuji, Japan', es: 'Fuji, Japón', fi: 'Fuji, Japani' },
    drivetrain: 'AWD',
    driveFrontShare: 0.50,
    diffLock: 0.50,
    weight: 1230,
    powerHP: 335,
    zero100: 4.6,
    topSpeedKmh: 242,
    gearboxKind: { ru: '6-ступ. МКПП', en: '6-speed manual', de: '6-Gang manuell', es: 'Manual de 6 velocidades', fi: '6-vaihteinen manuaali' },
    description: {
      ru: 'Сбалансированная машина с фирменным рокотом оппозитного двигателя. Точная морда, честный полный привод и характер, который учит пилотажа, а не пугает. Идеальный выбор для грязного Уэльса.',
      en: 'A balanced machine with the signature boxer-engine rumble. Sharp front end, honest all-wheel drive and a character that teaches car control instead of scaring you. Perfect for muddy Wales.',
      de: 'Ausgewogenes Auto mit dem typischen Boxer-Grollen. Scharfe Front, ehrlicher Allrad und Charakter, der Fahren lehrt, statt zu erschrecken. Perfekt für das schlammige Wales.',
      es: 'Un coche equilibrado con el característico ronroneo bóxer. Frontal afilado, tracción total honesta y un carácter que enseña a conducir sin asustar. Perfecto para el barro de Gales.',
      fi: 'Tasapainoinen auto tunnusomaisella bokserin murinalla. Terävä keula, rehellinen neliveto ja luonne, joka opettaa ajamista pelottelun sijaan. Täydellinen mutaiseen Walesiin.',
    },
    torqueCurve: [
      [1200, 260], [2200, 340], [3200, 405], [4200, 435], [5200, 418],
      [6200, 365], [7100, 305], [7800, 240],
    ],
    idleRpm: 860,
    redline: 7600,
    gearRatios: [3.30, 2.00, 1.45, 1.10, 0.88, 0.72],
    finalDrive: 3.90,
    shiftTime: 0.13,
    turboLag: 0.68,
    turboDecay: 0.45,
    maxBoost: 1.35,
    minTorqueFactor: 0.55,
    suspension: { stiffness: 34500, bump: 2800, rebound: 3900, antiRoll: 11000 },
    wheelRadius: 0.325,
    wheelWidth: 0.26,
    wheelbase: 2.54,
    trackWidth: 1.54,
    length: 4.42,
    width: 1.78,
    brakeWheelTorque: 2350,
    aero: { drag: 0.56, downforce: 1.05 },
    engineSound: { cylinders: 4, timbre: 0.92, boxer: true },
    colors: { paint: 0x1a4aa8, accent: 0xffc61a, rim: 0xc9a227, caliper: 0xffc61a, glass: 0x0e141c },
    liveryStyle: 'jdm',
    lampStyle: 'quad-round',
    wing: 'gt',
  },
  {
    id: 'wrc24',
    name: { ru: 'Современный WRC Hybrid · 2024', en: 'Modern WRC Hybrid · 2024', de: 'Moderner WRC Hybrid · 2024', es: 'WRC Híbrido moderno · 2024', fi: 'Moderni WRC-hybridi · 2024' },
    shortName: { ru: 'WRC Hybrid', en: 'WRC Hybrid', de: 'WRC Hybrid', es: 'WRC Híbrido', fi: 'WRC-hybridi' },
    origin: { ru: 'Альцера, Финляндия', en: 'Alzenau, Finland', de: 'Alzenau, Finnland', es: 'Alzenau, Finlandia', fi: 'Alzenau, Suomi' },
    drivetrain: 'AWD',
    driveFrontShare: 0.48,
    diffLock: 0.85,
    weight: 1270,
    powerHP: 550,
    zero100: 3.1,
    topSpeedKmh: 230,
    gearboxKind: { ru: '6-ступ. секвентальная', en: '6-speed sequential', de: '6-Gang sequentiell', es: 'Secuencial de 6 velocidades', fi: '6-vaihteinen sekventiaali' },
    description: {
      ru: 'Гибридный монстр с электронаддувом: турбоямы почти нет, переключения — за 45 миллисекунд, а прижимная сила держит машину на асфальте Монте-Карло лучше, чем гоночный трек. Самая быстрая машина в гараже.',
      en: 'A hybrid monster with electric boost: virtually no turbo lag, 45-millisecond shifts, and downforce that pins the car to Monte Carlo tarmac harder than a race track. The fastest car in the garage.',
      de: 'Hybrid-Monster mit Elektro-Boost: praktisch kein Turboloch, Schaltzeiten von 45 Millisekunden und Abtrieb, der das Auto in Monte Carlo auf den Asphalt nagelt. Das schnellste Auto in der Garage.',
      es: 'Un monstruo híbrido con impulso eléctrico: casi sin hueco de turbo, cambios en 45 milisegundos y una carga que pega el coche al asfalto de Montecarlo más que un circuito. El coche más rápido del garaje.',
      fi: 'Hybridihirviö sähkövahvistuksella: käytännössä ei turbon viivettä, vaihdot 45 millisekunnissa ja downforce, joka liimaa auton Monten asfalttiin kiinni kuin ratakone. Garagen nopein auto.',
    },
    torqueCurve: [
      [1500, 380], [2400, 500], [3300, 595], [4200, 645], [5200, 615],
      [6100, 535], [6900, 450], [7600, 350],
    ],
    idleRpm: 920,
    redline: 7500,
    gearRatios: [2.90, 1.95, 1.42, 1.09, 0.87, 0.71],
    finalDrive: 4.10,
    shiftTime: 0.045,
    turboLag: 0.30,
    turboDecay: 0.35,
    maxBoost: 1.55,
    minTorqueFactor: 0.72,
    suspension: { stiffness: 42500, bump: 3400, rebound: 4600, antiRoll: 15000 },
    wheelRadius: 0.33,
    wheelWidth: 0.27,
    wheelbase: 2.62,
    trackWidth: 1.62,
    length: 4.35,
    width: 1.92,
    brakeWheelTorque: 2800,
    aero: { drag: 0.58, downforce: 2.45 },
    engineSound: { cylinders: 4, timbre: 1.08, boxer: false },
    colors: { paint: 0xe9edf3, accent: 0x1e6fd9, rim: 0x22262c, caliper: 0x1e9be0, glass: 0x0c1219 },
    liveryStyle: 'wrc',
    lampStyle: 'sleek',
    wing: 'swan',
  },
];

export function getCar(id) {
  return CARS.find((c) => c.id === id) || CARS[0];
}

export function defaultSetupForCompound(compound) {
  return {
    stiffness: 1.0,      // multiplier 0.7 .. 1.4
    brakeBias: 0.62,     // front share 0.5 .. 0.8
    compound: compound || 'gravel',
    gearboxMode: 'auto', // 'auto' | 'manual'
  };
}
