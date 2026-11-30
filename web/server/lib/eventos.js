// Avisos en vivo al navegador (Server-Sent Events): la web se recarga sola cuando cambia algo.
const clientes = new Set();

function suscribir(req, res) {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
  res.write("retry: 3000\n\n");
  clientes.add(res);
  req.on("close", () => clientes.delete(res));
}

// «tipo» por defecto es «cambio» (las notas han cambiado); otras vistas pueden emitir los suyos
function avisar(tipo = "cambio") { for (const r of clientes) r.write("data: " + tipo + "\n\n"); }

setInterval(() => { for (const r of clientes) r.write(": latido\n\n"); }, 25000).unref();

module.exports = { suscribir, avisar };
