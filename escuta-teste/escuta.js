import { AudioClassifier, FilesetResolver } from "./lib/audio_bundle.js";
import { SONS, TAXA, JANELA, PASSO, decide, eventoNovo } from "./regras.js";
const $ = id => document.getElementById(id);
let modelo, ctx, fluxo, trava, ligada = false, ultimo = {}, conta = {}, falaS = 0, blocos = 0, janela = new Float32Array(JANELA);

function desenhaConta() {
  const itens = [...Object.keys(SONS).map(n => [n, conta[n] ?? 0]), ["Fala", falaS < 90 ? Math.round(falaS) + " s" : Math.round(falaS / 60) + " min"]];
  $("conta").replaceChildren(...itens.map(([n, v]) => {
    const d = document.createElement("div"), b = document.createElement("b"), s = document.createElement("span");
    b.textContent = v; s.textContent = n; if (v && v !== "0 s") d.className = "tem"; d.append(b, s); return d;
  }));
}
function regista(som) {
  conta[som] = (conta[som] ?? 0) + 1;
  const li = document.createElement("li"), t = document.createElement("time"), b = document.createElement("b");
  t.textContent = new Date().toLocaleTimeString("pt-BR"); b.textContent = som; li.append(t, b);
  const l = $("lista"); if (l.querySelector(".fraco")) l.replaceChildren(); l.prepend(li);
  while (l.children.length > 200) l.lastChild.remove();
}
function ouve(bloco) {
  if (!ligada) return;
  blocos++;
  janela.copyWithin(0, PASSO); janela.set(bloco, JANELA - PASSO);
  let pico = 0; for (const x of bloco) pico = Math.max(pico, Math.abs(x));
  $("nivel").style.width = Math.min(100, pico * 160) + "%";
  const notas = {};
  for (const r of modelo.classify(janela, TAXA)) for (const c of r.classifications[0].categories) notas[c.categoryName] = Math.max(notas[c.categoryName] ?? 0, c.score);
  const d = decide(notas);
  if (d.voz) falaS += PASSO / TAXA;
  if (eventoNovo(ultimo, d.som, performance.now())) regista(d.som);
  $("agora").textContent = d.som ?? ([d.voz && "Pessoas falando", d.musica && "Música"].filter(Boolean).join(" e ") || "Silêncio");
  desenhaConta();
}
async function liga() {
  $("botao").disabled = true; $("titulo").textContent = "Preparando…";
  try {
    const passo = t => { $("sub").textContent = t; };
    if (!navigator.mediaDevices) throw new Error("Este navegador não dá acesso ao microfone. Abra no Chrome.");
    passo("1 de 3: pedindo o microfone. Toque em Permitir.");
    fluxo = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, noiseSuppression: false, echoCancellation: false, autoGainControl: true } });
    passo("2 de 3: baixando o reconhecedor de sons (11 MB na primeira vez).");
    modelo ??= await AudioClassifier.createFromOptions(await FilesetResolver.forAudioTasks("./lib"), { baseOptions: { modelAssetPath: "./lib/yamnet.tflite" }, maxResults: -1 });
    passo("3 de 3: começando a ouvir.");
    ctx = new AudioContext({ sampleRate: TAXA });
    await ctx.audioWorklet.addModule("captura.js");
    const no = new AudioWorkletNode(ctx, "captura", { numberOfOutputs: 1 }); no.port.onmessage = e => ouve(e.data);
    ctx.createMediaStreamSource(fluxo).connect(no); no.connect(ctx.destination);
    if (ctx.state !== "running") await Promise.race([ctx.resume(), new Promise(k => setTimeout(k, 1500))]);
    navigator.wakeLock?.request("screen").then(t => { if (ligada) trava = t; else t.release(); }, () => {});
    ligada = true; document.body.classList.add("ligada");
    $("titulo").textContent = "MICROFONE LIGADO"; $("sub").textContent = "Teste do SAVI: só sons. Nada é gravado nem enviado."; $("botao").textContent = "Calar o microfone";
    blocos = 0; const meu = ctx; setTimeout(() => { if (ligada && ctx === meu && !blocos) $("sub").textContent = "O microfone abriu, mas o som não está chegando (" + meu.state + ")."; }, 4000);
  } catch (e) {
    cala(); $("titulo").textContent = "Não consegui abrir o microfone"; $("sub").textContent = e.name === "NotAllowedError" ? "O microfone foi negado. Toque no cadeado ao lado do endereço, libere o microfone e toque de novo." : String(e.message ?? e);
  }
  $("botao").disabled = false;
}
function cala() {
  ligada = false; fluxo?.getTracks().forEach(t => t.stop()); ctx?.close(); trava?.release?.(); fluxo = ctx = trava = null; janela.fill(0);
  document.body.classList.remove("ligada"); $("titulo").textContent = "Microfone desligado"; $("sub").textContent = "Teste da escuta do SAVI"; $("botao").textContent = "Ligar a escuta"; $("agora").textContent = "Parado"; $("nivel").style.width = 0;
}
$("botao").addEventListener("click", () => ligada ? cala() : liga());
document.addEventListener("visibilitychange", async () => { if (ligada && document.visibilityState === "visible") { try { trava = await navigator.wakeLock?.request("screen"); } catch { /* igual */ } } });
desenhaConta();
