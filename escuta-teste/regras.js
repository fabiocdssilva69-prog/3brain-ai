// Regras PURAS (provadas em testes_regras.mjs). Limiares medidos a 15/12 em 308 sons (beta_construcao/escuta_1512).
export const SONS = {
  "Tosse": { classes: ["Cough", "Throat clearing"], limiar: 0.15 },
  "Espirro": { classes: ["Sneeze"], limiar: 0.15 },
  "Ronco": { classes: ["Snoring", "Snort"], limiar: 0.30 },
  "Gemido": { classes: ["Groan"], limiar: 0.30 },
  "Chiado": { classes: ["Wheeze"], limiar: 0.30 },
  "Baque": { classes: ["Thump, thud"], limiar: 0.40 },
  "Grito": { classes: ["Screaming", "Shout"], limiar: 0.40 },
};
export const TAXA = 16000, JANELA = 15600, PASSO = 3900, MESMO_EVENTO_MS = 2000;

// notas: {nomeDaClasse: 0..1} -> {som, voz, musica}; ganha o som mais forte acima do seu limiar
export function decide(notas) {
  let som = null, maior = 0;
  for (const [nome, r] of Object.entries(SONS)) {
    const n = Math.max(...r.classes.map(c => notas[c] ?? 0));
    if (n >= r.limiar && n > maior) { som = nome; maior = n; }
  }
  return { som, voz: (notas["Speech"] ?? 0) >= 0.30, musica: (notas["Music"] ?? 0) >= 0.40 };
}

// o mesmo som em menos de 2 s e' o mesmo evento
export function eventoNovo(ultimo, som, agora) {
  if (!som) return false;
  const novo = agora - (ultimo[som] ?? -Infinity) > MESMO_EVENTO_MS;
  ultimo[som] = agora;
  return novo;
}
