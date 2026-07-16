/* ============================================================
   PROJECT ASCEND — DATA
   Todo el contenido visible al usuario está en español.
   Todo lo de aquí abajo son VALORES POR DEFECTO.
   El Administrador puede sobrescribirlos en tiempo real desde
   la Sala de Control — ver STATE.config en main.js.
   ============================================================ */

const PILLAR_COLORS = {
  mind: "#6f9fff",
  body: "#ef6a4c",
  faith: "#e8c34d",
  build: "#57c98a",
  life: "#d977c2"
};

const DEFAULT_PILLARS = [
  {
    id: "mind",
    name: "MIND",
    tag: "Conocimiento",
    desc: "Aprender no es opcional. Es la materia prima de todo lo demás.",
    items: ["Aprender", "Leer", "Estudiar", "Cursos", "Marketing", "Negocios", "Conocimiento"]
  },
  {
    id: "body",
    name: "BODY",
    tag: "Disciplina física",
    desc: "El cuerpo es el primer sistema que debe obedecer, antes que la mente lo pida.",
    items: ["Entrenar", "Moverse", "Dormir", "Comer bien", "Disciplina"]
  },
  {
    id: "faith",
    name: "FAITH",
    tag: "Centro",
    desc: "Todo lo demás gira alrededor de esto. No es una casilla más. Es el eje.",
    items: ["Dios", "Oración", "Reflexión", "Biblia", "Gratitud", "Integridad"]
  },
  {
    id: "build",
    name: "BUILD",
    tag: "El futuro que estáis construyendo",
    desc: "Dos caminos distintos. Una sola dirección.",
    items: ["Marca personal", "Negocio", "Marketing", "Emprendimiento", "Creación"]
  },
  {
    id: "life",
    name: "LIFE",
    tag: "Lo que hace que valga la pena",
    desc: "Si esto desaparece, todo lo demás pierde sentido.",
    items: ["Piano", "Guitarra", "Creatividad", "Descanso", "Tiempo juntos", "Disfrutar el proceso"]
  }
];

const DEFAULT_NON_NEGOTIABLES = [
  { id: "nn-porn", label: "Sin pornografía", private: true },
  { id: "nn-procrast", label: "Sin procrastinar deliberadamente" },
  { id: "nn-exercise", label: "Ejercicio" },
  { id: "nn-read", label: "Lectura" },
  { id: "nn-learn", label: "Aprendizaje" },
  { id: "nn-pray", label: "Oración" },
  { id: "nn-meditate", label: "Meditación" },
  { id: "nn-sleep", label: "Dormir bien" },
  { id: "nn-phone", label: "Uso limitado del móvil" }
];

// Rotating pool of daily "orders" (missions), verbs not tasks.
const DEFAULT_ORDER_POOL = [
  { verb: "Entrenar", detail: "El cuerpo obedece antes de que la mente esté lista." },
  { verb: "Crear", detail: "Algo que no existía ayer, existe hoy por vosotros." },
  { verb: "Aprender", detail: "Una idea nueva que vale más que una hora de scroll." },
  { verb: "Leer", detail: "Aunque sean diez páginas. Aunque sea de madrugada." },
  { verb: "Orar", detail: "Un minuto de silencio con Dios antes que con el móvil." },
  { verb: "Reflexionar", detail: "Mirar el día antes de que el día os mire a vosotros." }
];

// Four milestone beats, positioned proportionally across the season
// (originally día 7 / 14 / 21 / 31 of a 31-day season).
const MILESTONE_FRACTIONS = [7/31, 14/31, 21/31, 1];
const MILESTONE_CONTENT = [
  {
    title: "Primera ceremonia",
    body: [
      "Una semana no cambia una vida.",
      "Pero prueba algo que ninguna motivación podría probar:",
      "que podéis presentaros incluso cuando no queréis.",
      "Eso es todo lo que la disciplina siempre fue."
    ]
  },
  {
    title: "Nuevo capítulo",
    body: [
      "Lo que empezó como una decisión de una noche",
      "ya empieza a parecerse a quienes sois,",
      "no a algo que estáis haciendo."
    ]
  },
  {
    title: "La carta",
    body: [
      "Hace tiempo, alguien os escribió una carta.",
      "Esa persona no sabía si llegaríais hasta aquí.",
      "Ahora podéis leerla."
    ],
    letter: true
  },
  {
    title: "Ceremonia final",
    body: [
      "La misión ha terminado.",
      "Pero la persona en la que os habéis convertido...",
      "...solo acaba de empezar."
    ],
    final: true
  }
];

/* ============================================================
   PERSONALIZATION — content written specifically for Felipe & Mari
   ============================================================ */
const STAT_KEYS = ["mind","body","faith","business","creativity","discipline"];
const STAT_LABELS = { mind:"Conocimiento", body:"Cuerpo", faith:"Fe", business:"Negocio", creativity:"Creatividad", discipline:"Disciplina" };

const RANKS = [
  { key:"bronze",    label:"Bronce",     icon:"🥉", min:0 },
  { key:"silver",    label:"Plata",      icon:"🥈", min:15 },
  { key:"gold",      label:"Oro",        icon:"🥇", min:32 },
  { key:"platinum",  label:"Platino",    icon:"💎", min:50 },
  { key:"diamond",   label:"Diamante",   icon:"👑", min:68 },
  { key:"ascendant", label:"Ascendente", icon:"🌌", min:84 },
  { key:"legend",    label:"Leyenda",    icon:"🏔",  min:95 }
];

const PERSONAL_MISSIONS = {
  felipe: [
    { verb: "Crear", detail: "Contenido: un vídeo, una idea, un guion o una publicación.", stats:["creativity","business"] },
    { verb: "Avanzar el negocio", detail: "Buscar, negociar, reparar o publicar.", stats:["business"] },
    { verb: "Aprender", detail: "Un concepto que puedas aplicar esta misma semana.", stats:["mind"] },
    { verb: "Crear", detail: "Algo nuevo para tu marca personal, aunque sea pequeño.", stats:["creativity","business"] },
    { verb: "Avanzar el negocio", detail: "Un paso más cerca de cerrar una venta.", stats:["business"] },
    { verb: "Aprender", detail: "Marketing o negocio — una idea que valga la pena.", stats:["mind","business"] }
  ],
  mari: [
    { verb: "Estudiar", detail: "Marketing, para tu próxima etapa.", stats:["mind","business"] },
    { verb: "Atreverte", detail: "Haz una cosa incómoda hoy.", stats:["discipline","creativity"] },
    { verb: "Crear", detail: "Diseño, idea o escritura — algo tuyo.", stats:["creativity"] },
    { verb: "Estudiar", detail: "Algo que te acerque a septiembre.", stats:["mind"] },
    { verb: "Atreverte", detail: "Una acción pequeña fuera de tu zona de confort.", stats:["discipline"] },
    { verb: "Crear", detail: "Algo nuevo, aunque sea imperfecto.", stats:["creativity"] }
  ]
};

const PILLAR_PERSONAL = {
  felipe: {
    mind: { tag: "Marketing y negocio", desc: "Cada idea que aprendes hoy es una herramienta más para tu marca y tu negocio.", items: ["Marketing", "Negocio", "Libros", "Aprendizaje", "Sistemas"] },
    body: { tag: "Disciplina física", desc: "El cuerpo que entrenas hoy es el mismo que sostendrá los días largos de construir algo propio.", items: ["Entrenamiento", "Movimiento", "Nutrición", "Sueño", "Disciplina"] },
    faith: { tag: "El centro", desc: "Todo lo que construyes — marca, negocio, futuro — gira alrededor de esto.", items: ["Oración", "Biblia", "Reflexión", "Integridad", "Gratitud"] },
    build: { tag: "Tu marca y tu negocio", desc: "Marca personal, contenido y negocio: el camino que estás construyendo con tus manos.", items: ["Marca personal", "Contenido", "Negocio", "Marketing", "Emprendimiento"] },
    life: { tag: "Lo que hace que valga la pena", desc: "El piano, la guitarra, el tiempo con Mari — si esto desaparece, todo lo demás pierde sentido.", items: ["Piano", "Guitarra", "Creatividad", "Mari", "Disfrutar el proceso"] }
  },
  mari: {
    mind: { tag: "Aprendizaje y marketing", desc: "Cada cosa que aprendes hoy te acerca a la etapa académica y profesional que quieres.", items: ["Marketing", "Aprendizaje", "Creatividad", "Libros", "Crecimiento"] },
    body: { tag: "Disciplina física", desc: "El cuerpo que entrenas hoy es el mismo que necesitarás para sostener tus propios proyectos.", items: ["Movimiento", "Entrenamiento", "Salud", "Sueño", "Disciplina"] },
    faith: { tag: "El centro", desc: "Todo lo que construyes — estudios, negocio, futuro — gira alrededor de esto.", items: ["Oración", "Biblia", "Reflexión", "Gratitud", "Integridad"] },
    build: { tag: "Tu futuro negocio", desc: "Marketing, futura agencia e ideas de negocio: los pasos hacia tu propia independencia.", items: ["Marketing", "Futura agencia", "Ideas de negocio", "Emprendimiento", "Preparación"] },
    life: { tag: "Lo que hace que valga la pena", desc: "El tiempo con Felipe, la creatividad, la música — si esto desaparece, todo lo demás pierde sentido.", items: ["Tiempo con Felipe", "Creatividad", "Descanso", "Música", "Disfrutar el camino"] }
  }
};

const HOME_CONTENT = {
  felipe: {
    intro: "Constructor. Operativo. Creador. Futuro empresario.",
    why: "Dejaste de esperar a tener ganas. Cada día construyes a la persona capaz de crear libertad para ti, tu familia y tu futuro.",
    vision: "Construir una marca personal, hacer crecer un negocio rentable de compraventa, dominar el marketing y crear una vida donde tu tiempo te pertenezca.",
    dream: "Libertad financiera. Ayudar a tus padres sin dudarlo. Construir una familia con Mari donde Dios esté siempre en el centro.",
    quote: "La disciplina crea la vida que la motivación solo se atreve a soñar."
  },
  mari: {
    intro: "Crecimiento. Confianza. Calma. Futura empresaria.",
    why: "Ya no esperas a sentirte lista. Cada paso pequeño construye confianza y te acerca a la vida que de verdad quieres.",
    vision: "Estudiar marketing, construir tu propio negocio, ser financieramente independiente y crear un futuro tranquilo con tu propio trabajo.",
    dream: "Una vida tranquila con Felipe. Libertad. Ayudar a tus padres. Construir un futuro donde el dinero nunca sea la razón para renunciar a tus sueños.",
    quote: "La confianza se construye con la acción, nunca antes de ella."
  }
};

const WELCOME_MESSAGES = {
  great: [
    "Ayer completaste casi todo. Eso no se improvisa.",
    "Tu constancia está mejorando de verdad.",
    "Pocas personas sostienen un día tan completo. Tú lo hiciste."
  ],
  good: [
    "Ayer fue un buen día. No perfecto — bueno, que es suficiente.",
    "Te presentaste ayer, y eso ya cuenta más que cualquier excusa.",
    "Un paso sólido más hacia quien quieres ser."
  ],
  partial: [
    "Ayer no fue perfecto, pero hoy es una oportunidad nueva.",
    "Algunas cosas quedaron a medias. Hoy puedes retomarlas sin culpa.",
    "Un día irregular no borra los que sí completaste."
  ],
  missed: [
    "Ayer costó. Hoy es un día completamente nuevo para empezar de nuevo.",
    "Nadie construye una identidad sin días difíciles de por medio.",
    "Lo de ayer ya pasó. Lo único que existe ahora es hoy."
  ],
  first: [
    "Hoy empieza todo. No hay ayer que mirar todavía — solo lo que decidas hacer hoy."
  ]
};

const THEMES = {
  midnight:{ label:"🌑 Midnight", bg:"#08090b", surface:"#16171b", text:"#edeae3", accent:"#e8a33d", accentDim:"#8a5f22" },
  aurora:  { label:"🌅 Aurora",   bg:"#070a14", surface:"#141a28", text:"#e8ecf6", accent:"#8fa8ff", accentDim:"#4a5aa8" },
  sakura:  { label:"🌸 Sakura",   bg:"#150d12", surface:"#221420", text:"#f5e8ee", accent:"#e88fb0", accentDim:"#9c4f6b" },
  cloud:   { label:"☁️ Cloud",    bg:"#f4f2ee", surface:"#ffffff", text:"#181818", accent:"#a8763f", accentDim:"#c9a06a" },
  forest:  { label:"🌲 Forest",   bg:"#0a120d", surface:"#141f18", text:"#e6ede8", accent:"#5fae7f", accentDim:"#356b48" },
  nebula:  { label:"🌌 Nebula",   bg:"#0a0714", surface:"#171128", text:"#ece8f6", accent:"#b48fe8", accentDim:"#6b4a9c" },
  ocean:   { label:"🌊 Ocean",    bg:"#050f14", surface:"#0f1f28", text:"#e6f2f6", accent:"#4fb8d9", accentDim:"#2a7189" }
};

const PERSONAL_NONNEGOTIABLES = {
  felipe: [
    { id: "nn-porn", label: "Sin pornografía", private: true, stats:["discipline"] },
    { id: "nn-exercise", label: "Ejercicio", stats:["body"] },
    { id: "nn-pray", label: "Oración", stats:["faith"] },
    { id: "nn-bible", label: "Biblia", stats:["faith"] },
    { id: "nn-read", label: "Lectura", stats:["mind"] },
    { id: "nn-phone", label: "Menos móvil", stats:["discipline"] },
    { id: "nn-procrast", label: "Sin procrastinar", stats:["discipline"] },
    { id: "nn-content", label: "Crear contenido", stats:["creativity","business"] },
    { id: "nn-business", label: "Avanzar en el negocio", stats:["business"] },
    { id: "nn-sleep", label: "Dormir bien", stats:["discipline"] }
  ],
  mari: [
    { id: "nn-study", label: "Estudiar", stats:["mind"] },
    { id: "nn-exercise", label: "Ejercicio", stats:["body"] },
    { id: "nn-pray", label: "Oración", stats:["faith"] },
    { id: "nn-read", label: "Lectura", stats:["mind"] },
    { id: "nn-procrast", label: "Reducir la procrastinación", stats:["discipline"] },
    { id: "nn-brave", label: "Una acción fuera de tu zona de confort", stats:["discipline","creativity"] },
    { id: "nn-september", label: "Prepararte para septiembre", stats:["mind"] },
    { id: "nn-phone", label: "Menos móvil", stats:["discipline"] },
    { id: "nn-sleep", label: "Dormir bien", stats:["discipline"] },
    { id: "nn-confidence", label: "Construir confianza", stats:["discipline"] }
  ]
};

const DAILY_ADVICE = {
  felipe: [
    "Publica antes de sentirte listo.",
    "Un anuncio más lo cambia todo.",
    "Tu futuro negocio crece cada vez que aprendes algo nuevo.",
    "Las acciones pequeñas ganan a los planes perfectos.",
    "Construye incluso cuando nadie está mirando."
  ],
  mari: [
    "Tu zona de confort nunca construirá tu futuro.",
    "Una acción valiente hoy cambia el mañana.",
    "Nadie empieza con confianza.",
    "Aprende antes de necesitarlo.",
    "Cada experta alguna vez se sintió exactamente como tú."
  ]
};

const COPY = {
  wrongHint: "El sistema espera.",
  flameStates: {
    empty: "La señal de hoy: apagada",
    dim: "La señal de hoy: débil",
    building: "La señal de hoy: creciendo",
    full: "La señal de hoy: encendida"
  },
  seasonNotStarted: "La temporada aún no ha comenzado. Esperando instrucciones del Administrador."
};

/* ============================================================
   DEFAULT CONFIGURATION
   Everything here can be overridden by the Administrator and is
   persisted inside STATE.config.
   ============================================================ */
const DAILY_CLOSE_LINES = [
  "{name}, hoy no esperaste a tener ganas. Eso es todo lo que hace falta.",
  "Un día más en el que {name} eligió la disciplina antes que la excusa.",
  "{name}, esto no se nota hoy. Se nota dentro de treinta días.",
  "La versión de {name} que procrastinaba se queda un poco más atrás.",
  "{name}, nadie más lo vio. Pero tú sabes que se hizo.",
  "Hoy {name} construyó algo que la motivación nunca podría construir sola.",
  "{name}, esto es identidad, no una lista de tareas.",
  "Un ladrillo más, {name}. Así se levantan todas las cosas que importan.",
  "{name}, sigues aquí incluso en los días difíciles. Eso ya te distingue.",
  "El futuro que {name} quiere se paga en días exactamente como hoy.",
  "{name}, la constancia no se siente épica. Pero es lo único que funciona.",
  "Hoy {name} se pareció un poco más a la persona que quiere ser."
];

function freshDefaultConfig(){
  return {
    seasonLength: 31,
    seasonStartDate: null,      // "YYYY-MM-DD" — set when the Administrator starts the season
    seasonPausedAt: null,       // "YYYY-MM-DD" — while set, the day count freezes
    devDayOverride: null,       // testing only — forces a specific day regardless of the calendar

    participantNames: { felipe: "Felipe", mari: "Mari" },
    participantPhotos: { felipe: null, mari: null }, // data URLs

    pillars: JSON.parse(JSON.stringify(DEFAULT_PILLARS)),
    nonNegotiables: JSON.parse(JSON.stringify(DEFAULT_NON_NEGOTIABLES)),
    orderPool: JSON.parse(JSON.stringify(DEFAULT_ORDER_POOL)),

    ceremoniesLocked: [false, false, false, false],

    orderPoolCustomized: false,
    nonNegotiablesCustomized: false,

    theme: "midnight",

    participantPrefs: {
      felipe: { theme: "midnight", musicVolume: 0.7, sfxVolume: 0.7, particleIntensity: 1, glassIntensity: 1 },
      mari:   { theme: "sakura",   musicVolume: 0.7, sfxVolume: 0.7, particleIntensity: 1, glassIntensity: 1 }
    },

    lastWelcomeShownDay: { felipe: 0, mari: 0 },
    introSeenByOp: { felipe: false, mari: false }
  };
}
