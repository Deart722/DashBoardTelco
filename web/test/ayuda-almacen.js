// AlmacenMemoria: implementación de la interfaz Almacen (public/js/nucleo/almacen.js) en memoria, para probar las operaciones
// del núcleo sin disco ni servidor. Mapa ruta relativa al vault → { texto, version }; la versión es un texto opaco ("v1", "v2"…).
const { ErrorNota, CAMBIO } = require("../public/js/nucleo/error.js");
const { interpretarNota } = require("../public/js/nucleo/notas.js");

class AlmacenMemoria {
  constructor(archivos = {}) {
    this.mapa = new Map();
    this.contador = 0;
    for (const [rel, texto] of Object.entries(archivos)) this.mapa.set(rel, { texto, version: this.nueva() });
  }
  nueva() { return "v" + ++this.contador; }
  texto(rel) { return this.mapa.get(rel)?.texto; }
  version(rel) { return this.mapa.get(rel)?.version; }
  async leer(rel) {
    const e = this.mapa.get(rel);
    if (!e) throw new ErrorNota(404, "No existe " + rel + ".");
    return { texto: e.texto, version: e.version };
  }
  async existe(rel) { return this.mapa.has(rel); }
  async listar(dirRel) {
    const pref = dirRel.replace(/\/$/, "") + "/";
    return [...this.mapa.keys()].filter((k) => k.startsWith(pref) && !k.slice(pref.length).includes("/") && k.toLowerCase().endsWith(".md")).map((k) => k.slice(pref.length));
  }
  async escribir(rel, texto, version) {
    const e = this.mapa.get(rel);
    if (!e) throw new ErrorNota(404, "No existe " + rel + ".");
    if (e.version !== version) throw new ErrorNota(409, CAMBIO);
    e.texto = texto; e.version = this.nueva();
    return e.version;
  }
  async crear(rel, texto) {
    if (this.mapa.has(rel)) throw new ErrorNota(409, "Ya existe: " + rel.split("/").pop().replace(/\.md$/, ""));
    const version = this.nueva();
    this.mapa.set(rel, { texto, version });
    return version;
  }
  async mover(deRel, aRel, version) {
    const e = this.mapa.get(deRel);
    if (!e) throw new ErrorNota(404, "No existe " + deRel + ".");
    if (e.version !== version) throw new ErrorNota(409, CAMBIO);
    if (this.mapa.has(aRel)) throw new ErrorNota(409, "Ya existe " + aRel + "; no se sobrescribe.");
    this.mapa.delete(deRel); this.mapa.set(aRel, e);
  }
  async borrar(rel, version) {
    const e = this.mapa.get(rel);
    if (!e) throw new ErrorNota(404, "No existe " + rel + ".");
    if (e.version !== version) throw new ErrorNota(409, CAMBIO);
    this.mapa.delete(rel);
  }
  async borrarVarios(rels) {
    let n = 0;
    for (const r of rels) if (this.mapa.delete(r)) n++;
    return n;
  }
  async notas(carpeta) {
    const dir = "DashBoardTelco/" + carpeta;
    return (await this.listar(dir)).map((f) => {
      const e = this.mapa.get(dir + "/" + f);
      return interpretarNota(e.texto, { carpeta, archivo: f.slice(0, -3), version: e.version });
    });
  }
  async enlazanA(rel) {
    const nombre = rel.split("/").pop().replace(/\.md$/, "");
    return [...this.mapa].filter(([k, e]) => k !== rel && e.texto.includes("[[" + nombre + "]]")).map(([k]) => k).sort();
  }
}

module.exports = { AlmacenMemoria };
