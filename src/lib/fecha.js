// =====================================================================
//  Fechas en hora de Ecuador.
//
//  toISOString() da la fecha en UTC. Como Ecuador es UTC-5, de las 19h00
//  en adelante devolvía la de mañana: una sesión guardada a las 20h00
//  quedaba con la fecha del día siguiente.
// =====================================================================
const FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' });

export const hoyEC = (d = new Date()) => {
  const p = Object.fromEntries(FMT.formatToParts(d).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
};

// 'AAAA-MM-DD' → Date al mediodía local, para que sumar días no salte de fecha.
export const aFecha = iso => new Date(String(iso).slice(0, 10) + 'T12:00:00');
export const aISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const sumarDias = (iso, n) => { const d = aFecha(iso); d.setDate(d.getDate() + n); return aISO(d); };
export const diaSemana = iso => aFecha(iso).getDay() || 7; // 1 = lunes … 7 = domingo
export const lunesDe = iso => sumarDias(iso, 1 - diaSemana(iso));
export const formato = (iso, o) => { const t = aFecha(iso).toLocaleDateString('es-EC', o); return t.charAt(0).toUpperCase() + t.slice(1); };
