// Mostra na tela qualquer erro que impeca a pagina de funcionar e a versao do navegador do aparelho.
addEventListener("error", e => { document.getElementById("sub").textContent = "Erro: " + (e.message || "não abriu " + (e.target.src || "um arquivo")); }, true);
addEventListener("unhandledrejection", e => { document.getElementById("sub").textContent = "Erro: " + (e.reason?.message ?? e.reason); });
document.getElementById("aparelho").textContent = "Versão 0.3 (navegador) · " + (navigator.userAgent.match(/Android [\d.]+/)?.[0] ?? "computador") + " · navegador " + (navigator.userAgent.match(/Chrome\/(\d+)/)?.[1] ?? "?");
