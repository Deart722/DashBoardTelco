// Aplica el tema guardado antes de pintar la página (evita el parpadeo claro→oscuro). Sin valor guardado o con «sistema», sigue al sistema.
try { const t = localStorage.getItem("dbt.tema"); if (t === "light" || t === "dark") document.documentElement.dataset.theme = t; } catch { /* sin almacenamiento: tema del sistema */ }
