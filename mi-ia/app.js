"use strict";
const REPO = "Julian19788/agente-scripts";
const API = `https://api.github.com/repos/${REPO}`;
const CLAVE = "mi-ia-clave";
const $ = (id) => document.getElementById(id);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
let actual = null, instalador = null;

$("crear").href = "https://github.com/settings/personal-access-tokens/new?" + new URLSearchParams({
  name: "Xelvora celular", description: "App Xelvora AI: leer y responder propuestas",
  target_name: "Julian19788", expires_in: "90", issues: "write", actions: "write",
});

function token() { try { return localStorage.getItem(CLAVE) || ""; } catch { return ""; } }

async function gh(ruta, datos) {
  let r;
  try {
    r = await fetch(API + ruta, {
      method: datos ? "POST" : "GET", cache: "no-store",
      headers: { Authorization: `Bearer ${token()}`, Accept: "application/vnd.github+json" },
      body: datos ? JSON.stringify(datos) : undefined,
    });
  } catch { throw Object.assign(new Error("No hay internet. Intenta otra vez."), { red: true }); }
  if (r.status === 401) { mostrarAjustes(); throw new Error("La clave no sirve o ya venció. Crea otra."); }
  if (r.status === 403 || r.status === 404) throw new Error("A la clave le falta permiso. Revisa que tenga agente-scripts, Issues y Actions.");
  if (!r.ok) throw new Error(`GitHub respondió con error ${r.status}.`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

/* Mientras espera, una falla de señal no cancela todo: se reintenta en la siguiente vuelta. */
async function sinCorte(f) { try { return await f(); } catch (e) { if (e.red) return undefined; throw e; } }

/* --- Pantallas --- */
function pantalla(...visibles) {
  for (const id of ["propuesta", "rechazo", "pedir", "ajustes", "acciones"]) $(id).hidden = !visibles.includes(id);
  document.body.classList.toggle("leyendo", visibles.includes("propuesta") || visibles.includes("rechazo"));
  verInstalar();
  $("desconectar").hidden = !token() || !visibles.includes("pedir");
}
function animo(cual) {
  document.body.classList.remove("pensando", "hablando", "oyendo");
  if (cual) document.body.classList.add(cual);
}
function decir(texto) { $("estado").textContent = texto; }
function mostrarAjustes() { actual = null; callar(); pantalla("ajustes"); decir(""); }
function inicio(texto = "Escribe qué quieres, o déjalo vacío, y toca Lanzar.") {
  actual = null; pantalla("pedir"); decir(texto); $("compa").setAttribute("aria-label", "Dame una idea");
}

/* --- Voz --- */
let turnoVoz = 0;
function guardado(k, defecto) { try { return localStorage.getItem(`xelvora-${k}`) || defecto; } catch { return defecto; } }
function guardar(k, v) { try { localStorage.setItem(`xelvora-${k}`, v); } catch { /* sin almacenamiento */ } }
function vocesEs() { return "speechSynthesis" in window ? speechSynthesis.getVoices().filter((v) => /^es/i.test(v.lang)) : []; }
function vozElegida() {
  const v = vocesEs(), nombre = guardado("voz", "");
  return v.find((x) => x.voiceURI === nombre)
    || v.find((x) => /\b(male|hombre|masculin[ao]|jorge|juan|diego|ra[uú]l|pablo|carlos)\b/i.test(x.name))
    || v.find((x) => /^es[-_](MX|US|419)/i.test(x.lang)) || v[0];
}
function llenarVoces() {
  const v = vocesEs(), elegida = vozElegida();
  $("voces").hidden = !v.length;
  $("voz").replaceChildren(...v.map((x, i) => {
    const o = document.createElement("option");
    o.value = x.voiceURI; o.textContent = `${i + 1}. ${x.name} (${x.lang})`; o.selected = x === elegida; return o;
  }));
  $("tono").value = guardado("tono", "0.85");
}
function callar() { turnoVoz++; if ("speechSynthesis" in window) speechSynthesis.cancel(); animo(); }
function leer(texto) {
  callar();
  if (!("speechSynthesis" in window)) return;
  const turno = turnoVoz;
  const voz = vozElegida(), tono = Number(guardado("tono", "0.85"));
  // En frases cortas, porque Android corta los textos largos.
  const frases = texto.match(/[^.!?\n]+[.!?]*/g) || [];
  frases.forEach((f, i) => {
    const u = new SpeechSynthesisUtterance(f.trim());
    u.lang = voz ? voz.lang : "es-MX"; if (voz) u.voice = voz;
    u.pitch = tono; u.rate = 0.96;
    u.onstart = () => turno === turnoVoz && animo("hablando");
    u.onerror = () => turno === turnoVoz && animo();
    if (i === frases.length - 1) u.onend = () => turno === turnoVoz && animo();
    speechSynthesis.speak(u);
  });
}

/* --- Propuesta --- */
function partir(cuerpo) {
  const [antes, resto = ""] = cuerpo.split("<details>");
  const partes = [...antes.matchAll(/^\*\*([^*:]+):\*\*\s*(.+)$/gm)].map((m) => [m[1], m[2]]);
  const aviso = (antes.match(/^\*\*(Si apruebas:.+)\*\*$/m) || [])[1];
  if (aviso) partes.push(["Qué pasa si dices que sí", aviso.replace(/^Si apruebas:\s*/, "")]);
  const codigo = (resto.match(/^(`{3,})python\n([\s\S]*?)\n\1\s*$/m) || [])[2] || "";
  return { partes, codigo };
}
function mostrar(issue) {
  actual = issue;
  const { partes, codigo } = partir(issue.body || "");
  $("titulo").textContent = issue.title;
  $("codigo").textContent = codigo;
  $("partes").replaceChildren(...partes.flatMap(([t, x]) => {
    const h = document.createElement("h2"), p = document.createElement("p");
    h.textContent = t; p.textContent = x; return [h, p];
  }));
  pantalla("propuesta", "acciones");
  decir("Tócame para escucharla.");
  $("compa").setAttribute("aria-label", "Escuchar la propuesta");
  window.scrollTo(0, 0);
}
function leerActual() {
  const { partes } = partir(actual.body || "");
  leer(`Señor, tengo una propuesta. ${actual.title}. ${partes.map(([t, x]) => `${t}: ${x}`).join("\n")}\n¿Procedo, señor? Diga sí, o no y el motivo.`);
}
async function buscar() {
  const lista = await gh("/issues?labels=propuesta-agente&state=open&per_page=10");
  return lista.find((i) => !i.pull_request && i.user.login === "github-actions[bot]") || null;
}

async function pedir() {
  const pendiente = await buscar();
  if (pendiente) { mostrar(pendiente); leerActual(); return; }
  const antes = (await gh("/actions/workflows/cuerpo.yml/runs?event=workflow_dispatch&per_page=1")).workflow_runs[0];
  await gh("/actions/workflows/cuerpo.yml/dispatches", { ref: "main", inputs: { tarea: $("tarea").value.trim() } });
  $("tarea").value = "";
  pantalla(); animo("pensando"); decir("Estoy pensando una idea.\nTarda uno o dos minutos.");
  for (let i = 0; i < 100; i++) {
    await esperar(6000);
    const issue = await sinCorte(buscar);
    if (issue) { animo(); mostrar(issue); leerActual(); return; }
    const run = (await sinCorte(() => gh("/actions/workflows/cuerpo.yml/runs?event=workflow_dispatch&per_page=1")))?.workflow_runs[0];
    if (run && (!antes || run.id !== antes.id) && run.status === "completed") {
      const ultimo = await buscar();
      if (ultimo) { animo(); mostrar(ultimo); leerActual(); return; }
      throw new Error("Esta vez no salió una buena idea. Tócame para intentar de nuevo.");
    }
  }
  throw new Error("Está tardando más de lo normal. Tócame en un rato.");
}

async function responder(texto) {
  const issue = actual;
  callar(); pantalla(); animo("pensando"); decir("Guardando tu respuesta…");
  const enviado = await gh(`/issues/${issue.number}/comments`, { body: texto });
  for (let i = 0; i < 40; i++) {
    await esperar(5000);
    const nuevos = ((await sinCorte(() => gh(`/issues/${issue.number}/comments?per_page=100`))) || [])
      .filter((c) => c.id > enviado.id && c.user.login === "github-actions[bot]");
    if (nuevos.length) {
      const mensaje = nuevos[nuevos.length - 1].body;
      const cerrado = (await gh(`/issues/${issue.number}`)).state === "closed";
      animo();
      if (cerrado) inicio(`${mensaje}\n\nToca Lanzar y te doy otra idea.`);
      else { mostrar(issue); decir(mensaje); }
      leer(mensaje.replace(/https?:\/\/\S+/g, "el enlace"));
      return;
    }
  }
  throw new Error("Tu respuesta se envió, pero está tardando en procesarse. Tócame en un rato.");
}

/* --- Contestar hablando --- */
function interpretar(dicho) {
  const t = dicho.trim().toLowerCase().replace(/[.,!¡¿?]/g, "").replace(/\s+/g, " ");
  if (/^(s[ií]( s[ií])*|s[ií] (apruebo|me gusta|quiero)|apruebo|aprobar|aprobado)$/.test(t)) return { si: true };
  const m = t.match(/^(?:no|rechazar|rechazo)(?:\s+(.*))?$/);
  return m ? { si: false, motivo: m[1] || "" } : null;
}
function escuchar() {
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Rec) { decir("Este navegador no reconoce la voz. Usa los botones."); return; }
  callar();
  const r = new Rec();
  r.lang = "es-MX"; r.interimResults = false; r.maxAlternatives = 1;
  $("hablar").disabled = true; animo("oyendo"); decir("Te escucho: di «sí», o «no» y por qué.");
  let oido = false;
  r.onresult = (e) => {
    oido = true;
    const dicho = e.results[0][0].transcript, d = interpretar(dicho);
    if (!d) decir(`Entendí: «${dicho}». Di solo «sí», o «no» y el motivo.`);
    else if (d.si) accion(() => responder("aprobar"));
    else { abrirRechazo(d.motivo); }
  };
  r.onerror = (e) => { oido = true; decir(e.error === "not-allowed" ? "Dame permiso de usar el micrófono." : "No te escuché. Intenta otra vez."); };
  r.onend = () => { $("hablar").disabled = false; if (document.body.classList.contains("oyendo")) animo(); if (!oido) decir("No te escuché. Intenta otra vez."); };
  r.start();
}
function abrirRechazo(motivo = "") {
  callar(); pantalla("rechazo"); decir(""); $("motivo").value = motivo; $("motivo").focus();
}

/* --- Instalar --- */
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); instalador = e; verInstalar(); });
window.addEventListener("appinstalled", () => { instalador = null; verInstalar(); });
function verInstalar() { $("instalar").hidden = !instalador || ($("pedir").hidden && $("ajustes").hidden); }
$("instalar").onclick = async () => {
  if (!instalador) return;
  const i = instalador; instalador = null; verInstalar(); await i.prompt();
};

/* --- Una acción a la vez --- */
let ocupado = false;
async function accion(f) {
  if (ocupado) return;
  ocupado = true; $("compa").disabled = true;
  try { await f(); }
  catch (e) {
    animo();
    if (!$("ajustes").hidden || !token()) { pantalla("ajustes"); decir(e.message); }
    else inicio(e.message);
  } finally { ocupado = false; $("compa").disabled = false; }
}

$("compa").onclick = () => {
  if (!token()) return mostrarAjustes();
  if (document.body.classList.contains("hablando")) return callar();
  if (actual) return leerActual();
  decir("Un momento…"); accion(pedir);
};
$("lanzar").onclick = () => $("compa").click();
$("tarea").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); $("tarea").blur(); $("compa").click(); } };
$("voz").onchange = () => guardar("voz", $("voz").value);
$("tono").onchange = () => guardar("tono", $("tono").value);
$("probar").onclick = () => leer("A sus órdenes, señor. Todos los sistemas están listos.");
if ("speechSynthesis" in window) { llenarVoces(); speechSynthesis.addEventListener("voiceschanged", llenarVoces); }
$("si").onclick = () => accion(() => responder("aprobar"));
$("no").onclick = () => abrirRechazo();
$("hablar").onclick = escuchar;
$("cancelar").onclick = () => mostrar(actual);
$("enviar").onclick = () => {
  const m = $("motivo").value.trim().replace(/\s+/g, " ");
  if (!m) { decir("Dime por qué, aunque sea en pocas palabras."); return; }
  accion(() => responder(`rechazar: ${m}`));
};
$("guardar").onclick = () => {
  const t = $("token").value.trim();
  if (!/^github_pat_\w+$/.test(t)) { decir("Esa no parece la clave. Empieza con github_pat_"); return; }
  try { localStorage.setItem(CLAVE, t); } catch { decir("Tu navegador no deja guardar la clave."); return; }
  $("token").value = ""; accion(arrancar);
};
$("desconectar").onclick = () => { try { localStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ } mostrarAjustes(); };

async function arrancar() {
  decir("Un momento…");
  const p = await buscar();
  if (p) mostrar(p); else inicio();
}
if (token()) accion(arrancar); else mostrarAjustes();
