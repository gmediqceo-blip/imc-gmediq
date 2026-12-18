-- Oculta los cuatro servicios; conserva las sesiones que se hayan registrado con ellos.
update public.tratamientos_cosmetologia set activo = false
where nombre in ('EMZero + Exilis (combinada)', 'Masaje reductor', 'Dermapen capilar', 'Dermapen facial');
