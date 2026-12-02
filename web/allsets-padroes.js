/* Padrões da AllSets (lista oficial de peças de aço, 62 itens, e fabricantes/modelos de vidro).
 * Fonte: ALLCAD (tools/codigos_pecas.tsv e SUPORTE DE VIDROS/*.txt), copiado em 02/12/2026.
 * Vira o cadastro inicial do app; depois será trocado pelos dados do sistema da AllSets. */
const ALLSETS_PECAS = [
 {
  "ordem": 1,
  "nome": "Parabrisa",
  "cod": "PBS",
  "lados": "LR",
  "esp": "2.5",
  "nota": "L/R (PBSC = central)"
 },
 {
  "ordem": 2,
  "nome": "Base da Proteção de Câmera",
  "cod": "BPCM",
  "lados": "U",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 3,
  "nome": "Caixinha da Proteção de Câmera",
  "cod": "CPCM",
  "lados": "U",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 4,
  "nome": "Entrada de Ar em Duas Peças",
  "cod": "ENA",
  "lados": "LR",
  "esp": "",
  "nota": ""
 },
 {
  "ordem": 5,
  "nome": "Entrada de Ar Peça Única",
  "cod": "ENTA",
  "lados": "U",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 6,
  "nome": "Churrasqueira",
  "cod": "CHUR",
  "lados": "U",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 7,
  "nome": "Coluna A",
  "cod": "COA",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 8,
  "nome": "Coluna B",
  "cod": "COB",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 9,
  "nome": "Coluna C Superior",
  "cod": "CCS",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 10,
  "nome": "Coluna C Inferior (Pé de Pato)",
  "cod": "CCI",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 11,
  "nome": "Coluna D",
  "cod": "COD",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 12,
  "nome": "Longarina A",
  "cod": "LOA",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 13,
  "nome": "Longarina B",
  "cod": "LOB",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 14,
  "nome": "Longarina C",
  "cod": "LOC",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 15,
  "nome": "Travessa Frontal",
  "cod": "TRAF",
  "lados": "U",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 16,
  "nome": "Travessa Central",
  "cod": "TRAC",
  "lados": "U",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 17,
  "nome": "Travessa Traseira",
  "cod": "TRAT",
  "lados": "U",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 18,
  "nome": "Overlap do Quarter",
  "cod": "OVQ",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 19,
  "nome": "Aço Superior do Quarter",
  "cod": "ASQ",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 20,
  "nome": "Aço Inferior do Quarter",
  "cod": "AIQ",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 21,
  "nome": "Aço Lateral do Quarter",
  "cod": "ALQ",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 22,
  "nome": "Complemento Inferior de Overlap de Quarter",
  "cod": "OVI",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 23,
  "nome": "Complemento Lateral de Overlap de Quarter",
  "cod": "OVL",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 24,
  "nome": "Aro de Acabamento do Quarter",
  "cod": "AAQ",
  "lados": "LR",
  "esp": "1",
  "nota": ""
 },
 {
  "ordem": 25,
  "nome": "Saída de Ar",
  "cod": "SAA",
  "lados": "LR",
  "esp": "2.5",
  "nota": "L/R (SAIA = unica)"
 },
 {
  "ordem": 26,
  "nome": "Proteção de Maçaneta Dianteira (Guitarra Dianteira)",
  "cod": "PMD",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 27,
  "nome": "Proteção de Maçaneta Traseira (Guitarra Traseira)",
  "cod": "PMT",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 28,
  "nome": "Barra Superior de Porta Dianteira",
  "cod": "SPD",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 29,
  "nome": "Barra Superior de Porta Traseira",
  "cod": "SPT",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 30,
  "nome": "Barra de Porta Dianteira",
  "cod": "BPD",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 31,
  "nome": "Barra de Porta Traseira",
  "cod": "BPT",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 32,
  "nome": "Complemento de Porta Dianteira",
  "cod": "CPD",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 33,
  "nome": "Complemento de Porta Traseira",
  "cod": "CPT",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 34,
  "nome": "Retrovisor Lateral",
  "cod": "REL",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 35,
  "nome": "Coluna de Porta Dianteira",
  "cod": "CPD",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 36,
  "nome": "Coluna de Porta Traseira",
  "cod": "CPT",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 37,
  "nome": "Aro de Colagem do Teto Solar (Arinho do teto)",
  "cod": "ACTS",
  "lados": "U",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 38,
  "nome": "Steel do Teto Solar Dianteiro",
  "cod": "STSD",
  "lados": "U",
  "esp": "2",
  "nota": ""
 },
 {
  "ordem": 39,
  "nome": "Steel do Teto Solar Lateral",
  "cod": "STS",
  "lados": "LR",
  "esp": "2",
  "nota": ""
 },
 {
  "ordem": 40,
  "nome": "Steel do Teto Solar Traseiro",
  "cod": "STST",
  "lados": "U",
  "esp": "2",
  "nota": ""
 },
 {
  "ordem": 41,
  "nome": "Steel do Teto Solar (Peça Única)",
  "cod": "STTS",
  "lados": "U",
  "esp": "2",
  "nota": ""
 },
 {
  "ordem": 42,
  "nome": "Estrutura Teto Solar (Peça Única)",
  "cod": "ETSL",
  "lados": "U",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 43,
  "nome": "Estrutura Frontal de Teto Solar",
  "cod": "EFTS",
  "lados": "U",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 44,
  "nome": "Estrutura Traseira de Teto Solar",
  "cod": "ETTS",
  "lados": "U",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 45,
  "nome": "Estrutura Lateral de Teto Solar",
  "cod": "ELT",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 46,
  "nome": "Overlap Tampa Traseira",
  "cod": "OVTT",
  "lados": "U",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 47,
  "nome": "Tampa de Porta Traseira",
  "cod": "TPT",
  "lados": "LR",
  "esp": "2.5",
  "nota": "L/R (TAPT = unica)"
 },
 {
  "ordem": 48,
  "nome": "Lanterna do Porta Malas",
  "cod": "LAN",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 49,
  "nome": "Steel Lateral do Vigia",
  "cod": "VGA",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 50,
  "nome": "Steel Superior do Vigia",
  "cod": "VGAS",
  "lados": "U",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 51,
  "nome": "Steel Inferior do Vigia",
  "cod": "VGAI",
  "lados": "U",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 52,
  "nome": "Steel Lateral do Quarter",
  "cod": "QUA",
  "lados": "LR",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 53,
  "nome": "Steel Superior do Quarter",
  "cod": "QUAS",
  "lados": "U",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 54,
  "nome": "Steel Inferior do Quarter",
  "cod": "QUAI",
  "lados": "U",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 55,
  "nome": "Limpador Vigia",
  "cod": "LVGA",
  "lados": "U",
  "esp": "2.5",
  "nota": ""
 },
 {
  "ordem": 56,
  "nome": "Lanterna Coluna E",
  "cod": "LCE",
  "lados": "LR",
  "esp": "2",
  "nota": ""
 },
 {
  "ordem": 57,
  "nome": "Caixa de Carregador",
  "cod": "CAIC",
  "lados": "U",
  "esp": "2",
  "nota": ""
 },
 {
  "ordem": 58,
  "nome": "Suporte de Vidro Dianteiro",
  "cod": "SVD",
  "lados": "LR",
  "esp": "1",
  "nota": ""
 },
 {
  "ordem": 59,
  "nome": "Suporte de Vidro Traseiro",
  "cod": "SVT",
  "lados": "LR",
  "esp": "1",
  "nota": ""
 },
 {
  "ordem": 60,
  "nome": "Proteção de Fechadura Dianteira",
  "cod": "PFD",
  "lados": "LR",
  "esp": "2",
  "nota": ""
 },
 {
  "ordem": 61,
  "nome": "Proteção de Fechadura Traseira",
  "cod": "PFT",
  "lados": "LR",
  "esp": "2",
  "nota": ""
 },
 {
  "ordem": 62,
  "nome": "Suporte de Airbag",
  "cod": "SUA",
  "lados": "LR",
  "esp": "2",
  "nota": ""
 }
];
const ALLSETS_VIDRO_FAB = ["SERGLASS", "AGP", "AG", "ANGLOGLASS", "ARGUS", "ARMOGLASS", "B3GLASS", "BLINDACO", "FANAVID", "GEPCO", "GLASSHIELD", "HIGHGLASS", "INBRAGLASS", "INOVAGLASS", "IRONGLASS", "LIDERGLASS", "MDVGLASS", "MLAYER", "NEWGLASS", "OGARA", "OPERAGLASS", "POWERGLASS", "PROJETIL", "PROTECHTOR", "SAFEWAYGLASS", "SCAPEGLASS", "SILVERGLASS", "UNIGLASS", "VANTECHGLASS"];
const ALLSETS_VIDRO_MOD = [{"fab": "HIGHGLASS", "nome": "EXTRA CLEAR"}, {"fab": "HIGHGLASS", "nome": "GRAFFENO"}, {"fab": "SERGLASS", "nome": "INFINITY"}, {"fab": "AGP", "nome": "IB33"}, {"fab": "AGP", "nome": "B33"}, {"fab": "AG", "nome": "NEO SLIM"}, {"fab": "AG", "nome": "FUMÊ"}];
