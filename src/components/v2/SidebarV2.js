// ═══════════════════════════════════════════════════════════════════════
// Sidebar V2 — Navegación lateral izquierda con trama hexagonal
// Adaptado del mockup Sidebar.jsx (sin selector demo)
// ═══════════════════════════════════════════════════════════════════════

import { Icon, Inicial } from './Icon';

const NAV = [
  { grupo: 'Clínica', items: [
    { key: 'agenda', label: 'Agenda', icon: 'calendar-days' },
    { key: 'pacientes', label: 'Pacientes', icon: 'users' },
  ]},
  { grupo: 'Recursos', items: [
    { key: 'banco_ejercicios', label: 'Ejercicios', icon: 'dumbbell' },
    { key: 'usuarios', label: 'Equipo', icon: 'user-cog' },
  ]},
  { grupo: 'Administración', items: [
    { key: 'caja', label: 'Caja', icon: 'wallet' },
    { key: 'inventario', label: 'Inventario', icon: 'package' },
  ]},
];

const ROL_LABEL = {
  admin: 'Administrador',
  fisioterapeuta: 'Fisioterapeuta',
  medico: 'Médico',
  nutricionista: 'Nutricionista',
  secretaria: 'Secretaria',
  cosmetologa: 'Cosmetóloga',
};

export default function SidebarV2({ active, onSelect, usuario, onLogout, onAbrirPerfil, miembroCaja, verInventario, compacta }) {
  // Filtrar items según rol (Equipo solo para admin, Caja solo para
  // quien esté dado de alta en el módulo)
  const navFiltered = NAV.map(g => ({
    ...g,
    items: g.items.filter(it => {
      if (it.key === 'usuarios' && usuario?.rol !== 'admin') return false;
      if (it.key === 'caja' && !miembroCaja) return false;
      if (it.key === 'inventario' && !verInventario) return false;
      return true;
    }),
  })).filter(g => g.items.length > 0);

  return (
    <>
    {/* Hueco que reserva el ancho: el sidebar sale del flujo al fijarse */}
    <div style={{ width: compacta ? 72 : 236, flexShrink: 0 }} aria-hidden />

    <aside
      style={{
        // Fijo al viewport, no a la página. Antes crecía con el contenido,
        // así que para cerrar sesión en una lista larga había que bajar
        // hasta el final del documento a buscar el botón.
        position: 'fixed',
        top: 0,
        left: 0,
        width: compacta ? 72 : 236,
        height: '100vh',
        zIndex: 20,
        background: 'var(--ink)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {/* Trama hexagonal decorativa */}
      <div
        style={{
          position: 'absolute',
          left: -20,
          bottom: -30,
          width: 280,
          height: 320,
          opacity: 0.13,
          pointerEvents: 'none',
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='52' viewBox='0 0 60 52'%3E%3Cpath d='M30 0l30 17.32v34.64L30 69.28 0 51.96V17.32z' fill='none' stroke='%231E7CB5' stroke-width='1'/%3E%3C/svg%3E\")",
          backgroundSize: '60px 52px',
        }}
      />

      {/* Logo arriba */}
      <div style={{ padding: compacta ? '16px 10px 14px' : '22px 20px 26px', position: 'relative' }}>
        <img
          src="/logo-imc-blanco.png"
          alt="IMC — Instituto Metabólico Corporal"
          style={{ width: compacta ? 52 : 132, display: 'block' }}
        />
      </div>

      {/* Navegación */}
      {/* Si algún día la navegación no cabe, que scrollee ella y no se
          lleve consigo la tarjeta del usuario */}
      <nav style={{ padding: compacta ? '0 6px' : '0 12px', position: 'relative', flex: 1, overflowY: 'auto' }}>
        {navFiltered.map(g => (
          <div key={g.grupo} style={{ marginBottom: compacta ? 0 : 22 }}>
            {!compacta && <p
              style={{
                fontSize: 10,
                fontWeight: 600,
                letterSpacing: '.14em',
                textTransform: 'uppercase',
                color: 'rgba(255,255,255,.34)',
                padding: '0 10px 9px',
              }}
            >
              {g.grupo}
            </p>}
            {g.items.map(it => {
              const on = active === it.key;
              return (
                <button
                  key={it.key}
                  onClick={() => onSelect(it.key)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    flexDirection: compacta ? 'column' : 'row',
                    alignItems: 'center',
                    gap: compacta ? 4 : 11,
                    padding: compacta ? '9px 2px' : '10px 11px',
                    marginBottom: 3,
                    background: on ? 'rgba(255,255,255,.10)' : 'transparent',
                    border: 'none',
                    borderRadius: 10,
                    color: on ? '#fff' : 'rgba(255,255,255,.62)',
                    fontFamily: 'inherit',
                    fontSize: compacta ? 11 : 13.5,
                    fontWeight: on ? 600 : 500,
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'all .14s ease',
                  }}
                >
                  <Icon
                    name={it.icon}
                    size={17}
                    strokeWidth={on ? 2 : 1.7}
                    color={on ? '#7FC0EC' : 'rgba(255,255,255,.5)'}
                  />
                  {it.label}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Card de usuario abajo */}
      {usuario && (
        <div style={{ padding: compacta ? 6 : 14, position: 'relative' }}>
          <div
            style={{
              background: 'rgba(255,255,255,.07)',
              border: '1px solid rgba(255,255,255,.09)',
              borderRadius: 12,
              padding: compacta ? '9px 4px' : '11px 12px',
              display: 'flex',
              flexDirection: compacta ? 'column' : 'row',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <div
              onClick={onAbrirPerfil}
              title="Ver mi perfil"
              style={{ cursor: onAbrirPerfil ? 'pointer' : 'default' }}
            >
              <Inicial nombre={usuario.nombre} size={34} tone="strong" />
            </div>
            <div style={{ flex: 1, minWidth: 0, display: compacta ? 'none' : 'block' }}>
              <p
                style={{
                  color: '#fff',
                  fontSize: 12.5,
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  margin: 0,
                }}
              >
                {usuario.nombre} {usuario.apellido}
              </p>
              <p
                style={{
                  color: 'rgba(255,255,255,.45)',
                  fontSize: 11,
                  margin: 0,
                }}
              >
                {ROL_LABEL[usuario.rol] || usuario.rol}
              </p>
            </div>
            <button
              onClick={onLogout}
              title="Cerrar sesión"
              style={{
                width: 28,
                height: 28,
                border: 'none',
                borderRadius: 8,
                background: 'rgba(255,255,255,.08)',
                color: 'rgba(255,255,255,.6)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="log-out" size={14} />
            </button>
          </div>
        </div>
      )}
    </aside>
    </>
  );
}
