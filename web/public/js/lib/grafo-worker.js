// Layout por fuerzas del grafo. Sirve de Web Worker (módulo ES, sin dependencias) y también se importa desde la vista
// como plan B si el navegador no puede crear el worker. Repulsión con rejilla espacial: solo se comparan nodos de celdas vecinas
// (el corte de la fuerza es de 500 unidades, igual que la celda), así que el resultado es el mismo que comparando todos con todos.

// Aleatorio con semilla: el mismo grafo se dibuja siempre igual
function azar(semilla) { let s = semilla >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

const K = 60, CELDA = 500, CORTE2 = CELDA * CELDA;

// comunidad[i]: índice de comunidad del nodo i; muelles: Int32Array [a0, b0, a1, b1…]. Devuelve Float64Array [x0, y0, x1, y1…]
export function calcular(comunidad, muelles, semilla) {
  const n = comunidad.length, pos = new Float64Array(2 * n), vx = new Float64Array(n), vy = new Float64Array(n);
  if (!n) return pos;
  const rnd = azar(semilla);
  const ncom = new Set(comunidad).size, orden = new Map();
  for (let i = 0; i < n; i++) {
    if (!orden.has(comunidad[i])) orden.set(comunidad[i], orden.size);
    const ang = (orden.get(comunidad[i]) / ncom) * Math.PI * 2;
    pos[2 * i] = Math.cos(ang) * 300 + (rnd() - 0.5) * 120; pos[2 * i + 1] = Math.sin(ang) * 300 + (rnd() - 0.5) * 120;
  }
  for (let it = 0, temp = 1; it < 350; it++, temp *= 0.99) {
    const rejilla = new Map(), cx = new Int32Array(n), cy = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      cx[i] = Math.floor(pos[2 * i] / CELDA); cy[i] = Math.floor(pos[2 * i + 1] / CELDA);
      const k = cx[i] * 200003 + cy[i], c = rejilla.get(k);
      if (c) c.push(i); else rejilla.set(k, [i]);
    }
    for (let i = 0; i < n; i++) {
      const xi = pos[2 * i], yi = pos[2 * i + 1];
      for (let gx = cx[i] - 1; gx <= cx[i] + 1; gx++) {
        for (let gy = cy[i] - 1; gy <= cy[i] + 1; gy++) {
          const c = rejilla.get(gx * 200003 + gy);
          if (!c) continue;
          for (let q = 0; q < c.length; q++) {
            const j = c[q];
            if (j <= i) continue;
            let dx = xi - pos[2 * j], dy = yi - pos[2 * j + 1], d2 = dx * dx + dy * dy;
            if (d2 < 0.01) { dx = rnd() - 0.5; dy = rnd() - 0.5; d2 = 0.01; }
            if (d2 > CORTE2) continue;
            const f = (K * K) / d2;
            vx[i] += dx * f; vy[i] += dy * f; vx[j] -= dx * f; vy[j] -= dy * f;
          }
        }
      }
    }
    for (let m = 0; m < muelles.length; m += 2) {
      const a = muelles[m], b = muelles[m + 1], dx = pos[2 * b] - pos[2 * a], dy = pos[2 * b + 1] - pos[2 * a + 1], d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = (d - K) * 0.05;
      vx[a] += (dx / d) * f; vy[a] += (dy / d) * f; vx[b] -= (dx / d) * f; vy[b] -= (dy / d) * f;
    }
    for (let i = 0; i < n; i++) {
      vx[i] -= pos[2 * i] * 0.01; vy[i] -= pos[2 * i + 1] * 0.01;
      const vel = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]), max = 30 * temp + 1;
      if (vel > max) { vx[i] *= max / vel; vy[i] *= max / vel; }
      pos[2 * i] += vx[i]; pos[2 * i + 1] += vy[i]; vx[i] *= 0.5; vy[i] *= 0.5;
    }
  }
  return pos;
}

// Dentro de un worker: recibe {comunidad, muelles, semilla}, responde {pos}. La vista lo cancela con terminate().
if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  self.onmessage = (e) => {
    const pos = calcular(e.data.comunidad, e.data.muelles, e.data.semilla);
    self.postMessage({ pos }, [pos.buffer]);
  };
}
