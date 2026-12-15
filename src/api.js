import { obtenerToken } from './utils/sesion';

const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:4000';

function authHeader() {
    const token = obtenerToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request(path, options = {}) {
    const { headers, ...rest } = options;
    let res;
    try {
        res = await fetch(`${API_BASE}${path}`, {
            credentials: 'include',
            ...rest,
            headers: { 'Content-Type': 'application/json', ...(headers || {}) },
        });
    } catch {
        window.dispatchEvent(new CustomEvent('backend:down'));
        throw new Error('Sin conexión con el servidor');
    }

    window.dispatchEvent(new CustomEvent('backend:up'));

    let data = null;
    try {
        data = await res.json();
    } catch {
        data = null;
    }

    if (!res.ok && !data) {
        throw new Error(`Error ${res.status}`);
    }

    return data;
}

export function obtenerPartidos() {
    return request('/api/partidos');
}

export function obtenerResumenUsuario() {
    return request('/api/polla/resumen-usuario', { headers: authHeader() });
}

export function obtenerMisPronosticos() {
    return request('/api/polla/mis-pronosticos', { headers: authHeader() });
}

export function obtenerMisPronosticosToken(tokenAcceso) {
    return request(`/api/polla/mis-pronosticos-token?token_acceso=${encodeURIComponent(tokenAcceso)}`);
}

export function cerrarSesionRemota() {
    return request('/api/auth/logout', { method: 'POST' });
}

export function obtenerPartidosFlash() {
    return request('/api/polla/flash');
}

export function votarFlash({ celular, partido_id, local, visitante }) {
    return request('/api/polla/votar-flash', {
        method: 'POST',
        body: JSON.stringify({ celular, partido_id, local, visitante }),
    });
}

// `atribucion` = el objeto de src/lib/attribution.js getStoredAttribution()
// (utm_source/medium/campaign/content/term, referrer, landing_page,
// first_touch_at). Se manda tal cual con nombres snake_case porque asi los
// espera el backend (ver src/utils/atribucion.js en polla-backend).
function camposAtribucion(atribucion) {
    if (!atribucion) return {};
    return {
        utm_source: atribucion.utmSource,
        utm_medium: atribucion.utmMedium,
        utm_campaign: atribucion.utmCampaign,
        utm_content: atribucion.utmContent,
        utm_term: atribucion.utmTerm,
        referrer: atribucion.referrer,
        landing_page: atribucion.landingPage,
        first_touch_at: atribucion.firstTouchAt,
    };
}

export function crearLinkPago({ nombre, correo, celular, partido_id, valor, ref, aff_token, atribucion, acepta_terminos }) {
    return request('/api/transacciones/crear-link', {
        method: 'POST',
        body: JSON.stringify({ nombre, correo, celular, partido_id, valor, ref, aff_token, acepta_terminos, ...camposAtribucion(atribucion) }),
    });
}

export async function crearTransferencia({ nombre, correo, celular, partido_id, valor, comprobante, metodo, ref, aff_token, atribucion, acepta_terminos }) {
    const formData = new FormData();
    formData.append('nombre', nombre);
    formData.append('correo', correo);
    formData.append('celular', celular);
    formData.append('partido_id', partido_id);
    formData.append('valor', valor);
    formData.append('comprobante', comprobante);
    if (metodo) formData.append('metodo', metodo);
    if (ref) formData.append('ref', ref);
    if (aff_token) formData.append('aff_token', aff_token);
    formData.append('acepta_terminos', acepta_terminos ? 'true' : '');
    Object.entries(camposAtribucion(atribucion)).forEach(([clave, valorCampo]) => {
        if (valorCampo) formData.append(clave, valorCampo);
    });

    const res = await fetch(`${API_BASE}/api/transacciones/crear-transferencia`, {
        method: 'POST',
        body: formData,
    });

    let data = null;
    try {
        data = await res.json();
    } catch {
        data = null;
    }

    if (!res.ok && !data) {
        throw new Error(`Error ${res.status}`);
    }

    return data;
}

export function obtenerBancosPse() {
    return request('/api/transacciones/bancos-pse');
}

export function crearPSE({ nombre, correo, celular, partido_id, valor, tipo_documento, documento, financial_institution_code, ref, aff_token, atribucion, acepta_terminos }) {
    return request('/api/transacciones/crear-pse', {
        method: 'POST',
        body: JSON.stringify({ nombre, correo, celular, partido_id, valor, tipo_documento, documento, financial_institution_code, ref, aff_token, acepta_terminos, ...camposAtribucion(atribucion) }),
    });
}

export function crearBancolombia({ nombre, correo, celular, partido_id, valor, ref, aff_token, atribucion, acepta_terminos }) {
    return request('/api/transacciones/crear-bancolombia', {
        method: 'POST',
        body: JSON.stringify({ nombre, correo, celular, partido_id, valor, ref, aff_token, acepta_terminos, ...camposAtribucion(atribucion) }),
    });
}

export function obtenerInfoPolla(token_acceso) {
    const params = new URLSearchParams({ token_acceso });
    return request(`/api/polla/info?${params.toString()}`);
}

export function verificarAcceso({ contacto }) {
    const params = new URLSearchParams({ contacto });
    return request(`/api/polla/verificar-acceso?${params.toString()}`);
}

export function obtenerRanking(partidoId) {
    return request(`/api/partidos/${partidoId}/ranking`);
}

export function obtenerResumenPublico(partidoId) {
    return request(`/api/partidos/${partidoId}/resumen-publico`);
}

export function obtenerPronosticosPublicos(partidoId) {
    return request(`/api/partidos/${partidoId}/pronosticos-publicos`);
}

// Suscribe a eventos en tiempo real (SSE) del partido. `onActualizado` se llama
// cada vez que el backend avisa que cambió el ranking/marcador.
export function suscribirseEventosPartido(partidoId, onActualizado) {
    const eventSource = new EventSource(`${API_BASE}/api/partidos/${partidoId}/eventos`);
    eventSource.addEventListener('actualizado', onActualizado);
    return eventSource;
}

export function actualizarEquiposFavoritos({ token_acceso, equipos_favoritos }) {
    return request('/api/polla/equipos-favoritos', {
        method: 'PUT',
        body: JSON.stringify({ token_acceso, equipos_favoritos }),
    });
}

export function votar({ token_acceso, partido_id, local, visitante }) {
    return request('/api/polla/votar', {
        method: 'POST',
        body: JSON.stringify({ token_acceso, partido_id, local, visitante }),
    });
}

export function obtenerDatosRegistroPorToken(token) {
    return request(`/api/polla/datos-registro/${token}`);
}

export function registrarCuenta({ celular, password, nombre, correo, equipos_favoritos }) {
    return request('/api/auth/registro', {
        method: 'POST',
        body: JSON.stringify({ celular, password, nombre, correo, equipos_favoritos }),
    });
}

export function iniciarSesion({ celular, password }) {
    return request('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ celular, password }),
    });
}

export function solicitarCodigoTelefono(celular) {
    return request('/api/auth/telefono/solicitar-codigo', {
        method: 'POST',
        body: JSON.stringify({ celular }),
    });
}

export function verificarCodigoTelefono({ celular, codigo }) {
    return request('/api/auth/telefono/verificar-codigo', {
        method: 'POST',
        body: JSON.stringify({ celular, codigo }),
    });
}

export function solicitarCodigoCorreo(correo) {
    return request('/api/auth/correo/solicitar-codigo', {
        method: 'POST',
        body: JSON.stringify({ correo }),
    });
}

export function verificarCodigoCorreo({ correo, codigo }) {
    return request('/api/auth/correo/verificar-codigo', {
        method: 'POST',
        body: JSON.stringify({ correo, codigo }),
    });
}

export function completarRegistroTelefono({ celular, registro_token, nombre, equipos_favoritos }) {
    return request('/api/auth/telefono/completar', {
        method: 'POST',
        body: JSON.stringify({ celular, registro_token, nombre, equipos_favoritos }),
    });
}

export function solicitarResetPassword({ celular, metodo = 'whatsapp' }) {
    return request('/api/auth/solicitar-reset', {
        method: 'POST',
        body: JSON.stringify({ celular, metodo }),
    });
}

export function restablecerPassword({ celular, codigo, nueva_password }) {
    return request('/api/auth/restablecer-password', {
        method: 'POST',
        body: JSON.stringify({ celular, codigo, nueva_password }),
    });
}

export function loginConGoogle(credential) {
    return request('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({ credential }),
    });
}

export function completarRegistroGoogle({ credential, celular, equipos_favoritos }) {
    return request('/api/auth/google/completar', {
        method: 'POST',
        body: JSON.stringify({ credential, celular, equipos_favoritos }),
    });
}

export function adminLogin(usuario, password, totp_code) {
    return request('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ usuario, password, ...(totp_code ? { totp_code } : {}) }),
    });
}

export function admin2faEstado(token) {
    return request('/api/admin/2fa/estado', { headers: { Authorization: `Bearer ${token}` } });
}

export function admin2faSetup(token) {
    return request('/api/admin/2fa/setup', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
}

export function admin2faConfirmar(token, code) {
    return request('/api/admin/2fa/confirmar', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code }),
    });
}

export function admin2faDesactivar(token, code) {
    return request('/api/admin/2fa/desactivar', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code }),
    });
}

export function admin2faVerificar(token, code) {
    return request('/api/admin/2fa/verificar', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code }),
    });
}

export function adminPendientes(token) {
    return request('/api/admin/pendientes', {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminSimuladorMetricas(token) {
    return request('/api/admin/simulador/metricas', {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminAprobar(token, transaccion_id) {
    return request('/api/admin/aprobar', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ transaccion_id }),
    });
}

export function adminCrearPartido(token, { equipo_local, equipo_visitante, fecha_hora_inicio, fase = 'grupos' }) {
    return request('/api/admin/partidos', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ equipo_local, equipo_visitante, fecha_hora_inicio, fase }),
    });
}

export function adminActualizarPartido(token, id, cambios) {
    return request(`/api/admin/partidos/${id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(cambios),
    });
}

export function adminEliminarPartido(token, id) {
    return request(`/api/admin/partidos/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminRechazar(token, transaccion_id) {
    return request('/api/admin/rechazar', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ transaccion_id }),
    });
}

export function adminNotificarRecompra(token, { partido_id_origen, partido_id_destino }) {
    return request('/api/admin/notificar-recompra', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ partido_id_origen, partido_id_destino }),
    });
}

export function localLogin(usuario, password, totp_code) {
    return request('/api/local/login', {
        method: 'POST',
        body: JSON.stringify({ usuario, password, ...(totp_code ? { totp_code } : {}) }),
    });
}

export function localBuscarBono(token, tokenAcceso) {
    return request(`/api/local/bono/${tokenAcceso}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function localEstadisticas(token) {
    return request('/api/local/estadisticas', {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminApuestas(token, { partido_id, page = 1, limit = 100, search = '' }) {
    const params = new URLSearchParams({ partido_id, page, limit, search });
    return request(`/api/admin/apuestas?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminApuestasExport(token, partidoId) {
    return request(`/api/admin/apuestas/export?partido_id=${partidoId}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function localRedimirBono(token, tokenAcceso, monto, sede) {
    return request('/api/local/bono/redimir', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ token_acceso: tokenAcceso, monto, sede }),
    });
}

export function adminRedencionesResumen(token, fecha) {
    const params = fecha ? `?fecha=${fecha}` : '';
    return request(`/api/admin/redenciones/resumen${params}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminRedencionesExport(token, desde, hasta) {
    const params = new URLSearchParams({ desde, hasta });
    return request(`/api/admin/redenciones/export?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export async function adminAbrirComprobante(token, transaccion_id) {
    const res = await fetch(`${API_BASE}/api/admin/comprobante/${transaccion_id}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
        throw new Error('No se pudo cargar el comprobante');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
}

export function urlCalendarioIcs(calendarioToken) {
    return `${API_BASE}/api/polla/calendario/${calendarioToken}.ics`;
}

export function obtenerPozo() {
    return request('/api/polla/pozo');
}

export function obtenerResultadosFinales() {
    return request('/api/polla/resultados-finales');
}

export function adminTestWhatsapp(token, celular) {
    return request('/api/admin/test-whatsapp', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ celular }),
    });
}

export function adminRankingGlobal(token, limit = 100) {
    return request(`/api/admin/ranking-global?limit=${limit}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminEliminarUsuario(token, id) {
    return request(`/api/admin/usuarios/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminMarcarUsuarioTest(token, id, es_test) {
    return request(`/api/admin/usuarios/${id}/es-test`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ es_test }),
    });
}

export function adminCrearEspeciales(token, { personas, valorBono, intentos }) {
    return request('/api/admin/especiales/crear', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ personas, valorBono, intentos }),
    });
}

export function adminListarEspeciales(token) {
    return request('/api/admin/especiales', {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminRankingEspeciales(token) {
    return request('/api/admin/ranking-especiales', {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminInvitarEspecial(token, id) {
    return request(`/api/admin/especiales/${id}/invitar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminReenviarBono(token, id) {
    return request(`/api/admin/especiales/${id}/reenviar-bono`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
    });
}

export async function subirFotoPerfil(tokenAcceso, foto) {
    const formData = new FormData();
    formData.append('token_acceso', tokenAcceso);
    formData.append('foto', foto);
    const res = await fetch(`${API_BASE}/api/polla/foto-perfil`, { method: 'POST', body: formData });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error || `Error ${res.status}`);
    return data;
}

export async function registrarInfluencer({ nombre, correo, celular, red_contenido, foto, autoriza_foto }) {
    const formData = new FormData();
    formData.append('nombre', nombre);
    formData.append('correo', correo);
    formData.append('celular', celular);
    formData.append('red_contenido', red_contenido);
    formData.append('autoriza_foto', autoriza_foto ? 'true' : 'false');
    if (foto) formData.append('foto', foto);

    const res = await fetch(`${API_BASE}/api/influencers/registrar`, {
        method: 'POST',
        body: formData,
    });

    let data = null;
    try {
        data = await res.json();
    } catch {
        data = null;
    }
    if (!res.ok && !data) {
        throw new Error(`Error ${res.status}`);
    }
    return data;
}

export function adminListarRegistrosInfluencer(token) {
    return request('/api/admin/influencers/registros', {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminMarcarRegistroInfluencer(token, id, atendido) {
    return request(`/api/admin/influencers/registros/${id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ atendido }),
    });
}

export async function adminAbrirFotoRegistroInfluencer(token, id) {
    const res = await fetch(`${API_BASE}/api/admin/influencers/registros/${id}/foto`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
        throw new Error('No se pudo cargar la foto');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
}

export function registrarClicAfiliado({ codigo_afiliado, utm_source, utm_medium, utm_campaign }) {
    return request('/api/referidos/clic', {
        method: 'POST',
        body: JSON.stringify({ codigo_afiliado, utm_source, utm_medium, utm_campaign }),
    });
}

export function adminVentasPorCanal(token, fecha_inicio, fecha_fin) {
    const params = fecha_inicio && fecha_fin ? `?fecha_inicio=${fecha_inicio}&fecha_fin=${fecha_fin}` : '';
    return request(`/api/admin/ventas-por-canal${params}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminVentasPorCampana(token) {
    return request('/api/admin/ventas-por-campana', {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminRankingAmigos(token) {
    return request('/api/admin/ranking-amigos', {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminListarAfiliados(token) {
    return request('/api/admin/afiliados', {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminEditarAfiliado(token, id, { porcentaje_comision, activo }) {
    return request(`/api/admin/afiliados/${id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ porcentaje_comision, activo }),
    });
}

export function adminListarComisiones(token, estado) {
    const params = estado ? `?estado=${encodeURIComponent(estado)}` : '';
    return request(`/api/admin/comisiones${params}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminActualizarEstadoComision(token, id, estado) {
    return request(`/api/admin/comisiones/${id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ estado }),
    });
}

export function obtenerRankingInfluencers(token) {
    return request(`/api/polla/ranking-influencers?token_acceso=${encodeURIComponent(token)}`);
}

export function obtenerRankingGeneral(token) {
    return request(`/api/polla/ranking-general?token_acceso=${encodeURIComponent(token)}`);
}

export function urlFotoInfluencer(usuarioId) {
    return `${API_BASE}/api/polla/foto-influencer/${usuarioId}`;
}

export function adminFlashGanadores(token) {
    return request('/api/admin/flash-ganadores', {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminRankingFinal(token) {
    return request('/api/admin/ranking-final', {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminBonosColombia(token) {
    return request('/api/admin/bonos-colombia', {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminMarcarReclamado(token, id) {
    return request(`/api/admin/bonos-colombia/${id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminPronosticosLanding(token, { partido_id, busqueda } = {}) {
    const qs = new URLSearchParams();
    if (partido_id) qs.set('partido_id', partido_id);
    if (busqueda)   qs.set('busqueda', busqueda);
    return request(`/api/admin/pronosticos-landing?${qs}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function local2faEstado(token) {
    return request('/api/local/2fa/estado', { headers: { Authorization: `Bearer ${token}` } });
}

export function local2faSetup(token) {
    return request('/api/local/2fa/setup', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
}

export function local2faConfirmar(token, code) {
    return request('/api/local/2fa/confirmar', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code }),
    });
}

export function local2faDesactivar(token, code) {
    return request('/api/local/2fa/desactivar', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code }),
    });
}

export function localResetPassword(correo) {
    return request('/api/local/reset-password', {
        method: 'POST',
        body: JSON.stringify({ correo }),
    });
}

export function adminLocalUsuarios(token) {
    return request('/api/admin/local-usuarios', {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminCrearLocalUsuario(token, { usuario, password, nombre_local, correo }) {
    return request('/api/admin/local-usuarios', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ usuario, password, nombre_local, correo }),
    });
}

export function adminResetLocalPassword(token, id) {
    return request(`/api/admin/local-usuarios/${id}/reset-password`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminToggleLocalUsuario(token, id) {
    return request(`/api/admin/local-usuarios/${id}/toggle`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminUsuarios(token) {
    return request('/api/admin/usuarios', {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminReportes(token, fecha_inicio, fecha_fin) {
    return request(`/api/admin/reportes?fecha_inicio=${fecha_inicio}&fecha_fin=${fecha_fin}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function registrarCompartida(token_acceso, partido_id) {
    return request('/api/polla/registrar-compartida', {
        method: 'POST',
        body: JSON.stringify({ token_acceso, partido_id }),
    });
}

export function crearGrupo({ token_acceso, nombre, partido_id }) {
    return request('/api/grupo', {
        method: 'POST',
        body: JSON.stringify({ token_acceso, nombre, partido_id }),
    });
}

export function obtenerMisGrupos(token_acceso) {
    return request(`/api/grupo/mio?token_acceso=${encodeURIComponent(token_acceso)}`);
}

export function obtenerGrupo(token_grupo, token_acceso) {
    const q = token_acceso ? `?token_acceso=${encodeURIComponent(token_acceso)}` : '';
    return request(`/api/grupo/${token_grupo}${q}`);
}

export function unirseGrupo(token_grupo, token_acceso) {
    return request(`/api/grupo/${token_grupo}/unirse`, {
        method: 'POST',
        body: JSON.stringify({ token_acceso }),
    });
}

export function actualizarPerfilDemografico({ token_acceso, fecha_nacimiento, sexo }) {
    return request('/api/polla/perfil-demografico', {
        method: 'PATCH',
        body: JSON.stringify({ token_acceso, fecha_nacimiento, sexo }),
    });
}

export function actualizarDispositivo(token_acceso, { dispositivo, pwa_instalada } = {}) {
    const body = { token_acceso };
    if (dispositivo) body.dispositivo = dispositivo;
    if (pwa_instalada === true) body.pwa_instalada = true;
    return request('/api/polla/dispositivo', { method: 'PATCH', body: JSON.stringify(body) });
}

export function adminDemograficos(token) {
    return request('/api/admin/demograficos', { headers: { Authorization: `Bearer ${token}` } });
}

export function adminDispositivos(token) {
    return request('/api/admin/dispositivos', { headers: { Authorization: `Bearer ${token}` } });
}

export function adminMarketingResumen(token) {
    return request('/api/admin/marketing/resumen', { headers: { Authorization: `Bearer ${token}` } });
}

export function adminMarketingAgregarGasto(token, { tipo, descripcion, monto, fecha }) {
    return request('/api/admin/marketing/gastos', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ tipo, descripcion, monto, fecha }),
    });
}

export function adminMarketingEliminarGasto(token, id) {
    return request(`/api/admin/marketing/gastos/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
    });
}

// ── Growth Checklist ──────────────────────────────────────────────────────────
export function checklistCategorias(token, fecha) {
    const q = fecha ? `?fecha=${fecha}` : '';
    return request(`/api/admin/checklist/categorias${q}`, { headers: { Authorization: `Bearer ${token}` } });
}
export function checklistMatriz(token, dias = 7) {
    return request(`/api/admin/checklist/matriz?dias=${dias}`, { headers: { Authorization: `Bearer ${token}` } });
}
export function checklistResumenDia(token, fecha) {
    const q = fecha ? `?fecha=${fecha}` : '';
    return request(`/api/admin/checklist/resumen-dia${q}`, { headers: { Authorization: `Bearer ${token}` } });
}
export function checklistMarcarCheck(token, { actividad_id, fecha, completada, nota, valor_ejecutado }) {
    return request('/api/admin/checklist/check', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ actividad_id, fecha, completada, nota, valor_ejecutado }),
    });
}
export function checklistGetNota(token, fecha, tipo) {
    return request(`/api/admin/checklist/nota?fecha=${fecha}&tipo=${tipo}`, { headers: { Authorization: `Bearer ${token}` } });
}
export function checklistGuardarNota(token, { fecha, tipo, contenido, enviar }) {
    return request('/api/admin/checklist/nota', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fecha, tipo, contenido, enviar }),
    });
}
export function checklistCrearCategoria(token, datos) {
    return request('/api/admin/checklist/categorias', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(datos),
    });
}
export function checklistEditarCategoria(token, id, datos) {
    return request(`/api/admin/checklist/categorias/${id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(datos),
    });
}
export function checklistCrearActividad(token, datos) {
    return request('/api/admin/checklist/actividades', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(datos),
    });
}
export function checklistEditarActividad(token, id, datos) {
    return request(`/api/admin/checklist/actividades/${id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(datos),
    });
}
export function checklistHistorial(token, tipo, limit = 7) {
    return request(`/api/admin/checklist/historial?tipo=${tipo}&limit=${limit}`, { headers: { Authorization: `Bearer ${token}` } });
}

// ── Regalo de Bono ────────────────────────────────────────────────────────────
export function confirmarRegalo(token_acceso) {
    return request('/api/polla/confirmar-regalo', {
        method: 'POST',
        body: JSON.stringify({ token_acceso }),
    });
}
export function solicitarRegalo(token_acceso, datos, codigo_confirmacion) {
    return request('/api/polla/regalo/solicitar', {
        method: 'POST',
        body: JSON.stringify({ token_acceso, ...datos, codigo_confirmacion }),
    });
}
export function misSolicitudesRegalo(token_acceso) {
    return request(`/api/polla/regalo/mis-solicitudes?token_acceso=${encodeURIComponent(token_acceso)}`);
}
export function adminListarRegalos(token, estado = 'PENDIENTE') {
    return request(`/api/admin/regalos?estado=${estado}`, { headers: { Authorization: `Bearer ${token}` } });
}
export function adminAprobarRegalo(token, id) {
    return request(`/api/admin/regalos/${id}/aprobar`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
}
export function adminRechazarRegalo(token, id, motivo = '') {
    return request(`/api/admin/regalos/${id}/rechazar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ motivo }),
    });
}
export async function adminDescargarReporteRegalos(token, { desde, hasta, formato }) {
    const params = new URLSearchParams({ formato, ...(desde && { desde }), ...(hasta && { hasta }) });
    const res = await fetch(`${API_BASE}/api/admin/regalos/reporte?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error('Error al generar el reporte');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `regalos-bonos-${Date.now()}.${formato === 'excel' ? 'xlsx' : 'csv'}`;
    a.click();
    URL.revokeObjectURL(url);
}

// ── Moderación de fotos de perfil (admin) ─────────────────────────────────

export function adminListarFotosPendientes(token) {
    return request('/api/admin/fotos-pendientes', { headers: { Authorization: `Bearer ${token}` } });
}

export function adminPreviewFotoUrl(usuarioId) {
    return `${API_BASE}/api/admin/fotos/${usuarioId}/preview`;
}

export function adminAprobarFoto(token, usuarioId) {
    return request(`/api/admin/fotos/${usuarioId}/aprobar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function adminRechazarFoto(token, usuarioId, razon) {
    return request(`/api/admin/fotos/${usuarioId}/rechazar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ razon }),
    });
}

// ── CRM Influencers Pre-seleccionados ────────────────────────────────────────

export function adminListarPreseleccionados(token) {
    return request('/api/admin/preseleccionados', { headers: { Authorization: `Bearer ${token}` } });
}

export function adminCrearPreseleccionado(token, datos) {
    return request('/api/admin/preseleccionados', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(datos),
    });
}

export function adminEditarPreseleccionado(token, id, datos) {
    return request(`/api/admin/preseleccionados/${id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(datos),
    });
}

export function adminEliminarPreseleccionado(token, id) {
    return request(`/api/admin/preseleccionados/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function pronosticoLanding({ nombre, apellido, celular, partido_id, pred_local, pred_visitante }) {
    return request('/api/polla/pronostico-landing', {
        method: 'POST',
        body: JSON.stringify({ nombre, apellido, celular, partido_id, pred_local, pred_visitante }),
    });
}

// ── Marcas Participantes ──────────────────────────────────────────────────────

export function adminListarMarcas(token) {
    return request('/api/admin/marcas', { headers: { Authorization: `Bearer ${token}` } });
}

export function adminCrearMarca(token, formData) {
    return fetch(`${API_BASE}/api/admin/marcas`, {
        method: 'POST',
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
    }).then((r) => r.json());
}

export function adminEditarMarca(token, id, formData) {
    return fetch(`${API_BASE}/api/admin/marcas/${id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
    }).then((r) => r.json());
}

export function adminEliminarMarca(token, id) {
    return request(`/api/admin/marcas/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
    });
}

export function registrarMarcaPublica(formData, registroToken) {
    return fetch(`${API_BASE}/api/marcas/registro?token=${encodeURIComponent(registroToken)}`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
    }).then((r) => r.json());
}

export { API_BASE };

// ── Rifa iPhone 18 Pro: revisión de boletas (/revisionboletas) ──────────────
const rifaHeaders = (token) => ({ Authorization: `Bearer ${token}` });

export function rifaResumen(token) {
    return request('/api/admin/rifa/resumen', { headers: rifaHeaders(token) });
}

export function rifaLote(token, n) {
    return request(`/api/admin/rifa/lotes/${n}`, { headers: rifaHeaders(token) });
}

export async function rifaImagen(token, numero) {
    const res = await fetch(`${API_BASE}/api/admin/rifa/boletas/${numero}/imagen`, { headers: rifaHeaders(token) });
    if (!res.ok) throw new Error(`Error ${res.status}`);
    const blob = await res.blob();
    // Huella calculada en el navegador: se compara con la de la imagen auditada.
    const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    const sha256 = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
    return { url: URL.createObjectURL(blob), sha256 };
}

export function rifaRevisarLote(token, n, decisiones) {
    return request(`/api/admin/rifa/lotes/${n}/revision`, {
        method: 'POST', headers: rifaHeaders(token), body: JSON.stringify({ decisiones }),
    });
}

export function rifaCambiarCanal(token, numero, canal, motivo) {
    return request(`/api/admin/rifa/boletas/${numero}/canal`, {
        method: 'POST', headers: rifaHeaders(token), body: JSON.stringify({ canal, motivo }),
    });
}

export function rifaPendientes(token) {
    return request('/api/admin/rifa/pendientes', { headers: rifaHeaders(token) });
}

export function rifaEnvioResumen(token) {
    return request('/api/admin/rifa/envio/resumen', { headers: rifaHeaders(token) });
}

export function rifaEnvioConfig(token, flow_ns) {
    return request('/api/admin/rifa/envio/config', { method: 'POST', headers: rifaHeaders(token), body: JSON.stringify({ flow_ns }) });
}

export function rifaEnvioPrueba(token) {
    return request('/api/admin/rifa/envio/prueba', { method: 'POST', headers: rifaHeaders(token), body: '{}' });
}

export function rifaEnvioLote(token, cantidad) {
    return request('/api/admin/rifa/envio/lote', { method: 'POST', headers: rifaHeaders(token), body: JSON.stringify({ cantidad }) });
}

export function rifaCortes(token) {
    return request('/api/admin/rifa/cortes', { headers: rifaHeaders(token) });
}

export function rifaCorte(token, iso) {
    return request(`/api/admin/rifa/cortes/${encodeURIComponent(iso)}`, { headers: rifaHeaders(token) });
}

export function rifaRevisarCorte(token, iso, decisiones) {
    return request(`/api/admin/rifa/cortes/${encodeURIComponent(iso)}/revision`, {
        method: 'POST', headers: rifaHeaders(token), body: JSON.stringify({ decisiones }),
    });
}

// ── Cuenta del panel (todos los roles): 2FA, cambio y recuperación de contraseña ──
const cuentaHeaders = (token) => ({ Authorization: `Bearer ${token}` });

export function cuenta2faEstado(token) {
    return request('/api/cuenta/2fa/estado', { headers: cuentaHeaders(token) });
}

export function cuenta2faSetup(token) {
    return request('/api/cuenta/2fa/setup', { method: 'POST', headers: cuentaHeaders(token), body: '{}' });
}

export function cuenta2faConfirmar(token, code) {
    return request('/api/cuenta/2fa/confirmar', { method: 'POST', headers: cuentaHeaders(token), body: JSON.stringify({ code }) });
}

export function cuentaCambiarPassword(token, actual, nueva) {
    return request('/api/cuenta/cambiar-password', { method: 'POST', headers: cuentaHeaders(token), body: JSON.stringify({ actual, nueva }) });
}

export function cuentaRecuperar(usuario) {
    return request('/api/cuenta/recuperar', { method: 'POST', body: JSON.stringify({ usuario }) });
}

export function cuentaRestablecer(token, nueva) {
    return request('/api/cuenta/restablecer', { method: 'POST', body: JSON.stringify({ token, nueva }) });
}

export function rifaEnvioReintentarFallidos(token) {
    return request('/api/admin/rifa/envio/reintentar-fallidos', { method: 'POST', headers: rifaHeaders(token), body: '{}' });
}

export function rifaEnvioContactoManychat(token, cedula, subscriber_id) {
    return request('/api/admin/rifa/envio/contacto-manychat', { method: 'POST', headers: rifaHeaders(token), body: JSON.stringify({ cedula, subscriber_id }) });
}

// ── Rifa: envío de boletas por correo ───────────────────────────────────────
export function rifaCorreoResumen(token) {
    return request('/api/admin/rifa/correo/resumen', { headers: rifaHeaders(token) });
}

export function rifaCorreoPrueba(token) {
    return request('/api/admin/rifa/correo/prueba', { method: 'POST', headers: rifaHeaders(token), body: '{}' });
}

export function rifaCorreoLote(token, cantidad) {
    return request('/api/admin/rifa/correo/lote', { method: 'POST', headers: rifaHeaders(token), body: JSON.stringify({ cantidad }) });
}

export function rifaCorreoReintentar(token) {
    return request('/api/admin/rifa/correo/reintentar-fallidos', { method: 'POST', headers: rifaHeaders(token), body: '{}' });
}

// ── Rifa: recordatorio por WhatsApp a quienes no abrieron sus boletas ───────
export function rifaRecordatorioResumen(token) {
    return request('/api/admin/rifa/envio/recordatorio/resumen', { headers: rifaHeaders(token) });
}

export function rifaRecordatorioConfig(token, flow_ns) {
    return request('/api/admin/rifa/envio/recordatorio/config', { method: 'POST', headers: rifaHeaders(token), body: JSON.stringify({ flow_ns }) });
}

export function rifaRecordatorioPrueba(token) {
    return request('/api/admin/rifa/envio/recordatorio/prueba', { method: 'POST', headers: rifaHeaders(token), body: '{}' });
}

export function rifaRecordatorioLote(token, cantidad) {
    return request('/api/admin/rifa/envio/recordatorio/lote', { method: 'POST', headers: rifaHeaders(token), body: JSON.stringify({ cantidad }) });
}

// ── Sorteo: envío de las boletas OFICIALES (pestaña "Boletas oficiales") ─────
const OF = '/api/admin/rifa/oficial';
const ofPost = (token, ruta, body = {}) => request(`${OF}${ruta}`, { method: 'POST', headers: rifaHeaders(token), body: JSON.stringify(body) });

export function oficialResumen(token) {
    return request(`${OF}/resumen`, { headers: rifaHeaders(token) });
}

export function oficialConfig(token, body) {
    return ofPost(token, '/config', body);
}

export function oficialPropuesta(token, { tipo, canales, cantidad }) {
    const q = new URLSearchParams({ tipo, canales: canales.join(','), cantidad: String(cantidad) });
    return request(`${OF}/propuesta?${q}`, { headers: rifaHeaders(token) });
}

export function oficialRevisarLote(token, body) {
    return ofPost(token, '/lotes', { ...body, dry_run: true });
}

export function oficialAprobarLote(token, body) {
    return ofPost(token, '/lotes', { ...body, dry_run: false });
}

export function oficialLote(token, id) {
    return request(`${OF}/lotes/${id}`, { headers: rifaHeaders(token) });
}

export function oficialAvanzar(token, id, cantidad) {
    return ofPost(token, `/lotes/${id}/avanzar`, { cantidad });
}

export function oficialDetener(token, id, motivo) {
    return ofPost(token, `/lotes/${id}/detener`, { motivo });
}

export function oficialReanudar(token, id, codigo2fa) {
    return ofPost(token, `/lotes/${id}/reanudar`, { codigo_2fa: codigo2fa });
}

export function oficialPrueba(token, body) {
    return ofPost(token, '/prueba', body);
}

// Genera las boletas oficiales que falten (dry_run: true solo cuenta). No envía nada.
export function oficialCompletar(token, body) {
    return ofPost(token, '/oficiales/completar', body);
}

export function oficialPorAtender(token) {
    return request(`${OF}/por-atender`, { headers: rifaHeaders(token) });
}

export function oficialAtendido(token, id, nota) {
    return ofPost(token, `/envios/${id}/atendido`, { nota });
}

export function oficialRetenciones(token) {
    return request(`${OF}/retenciones`, { headers: rifaHeaders(token) });
}

export function oficialRetener(token, numero, motivo) {
    return ofPost(token, '/retenciones', { numero, motivo });
}

export function oficialLiberar(token, numero) {
    return ofPost(token, '/retenciones', { numero, quitar: true });
}

export async function oficialImagen(token, numero) {
    const res = await fetch(`${API_BASE}${OF}/boletas/${numero}/imagen`, { headers: rifaHeaders(token) });
    if (!res.ok) throw new Error(`Error ${res.status}`);
    const blob = await res.blob();
    // Huella calculada en el navegador: se compara con la de la imagen oficial cargada.
    const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    const sha256 = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
    return { url: URL.createObjectURL(blob), sha256 };
}

// Recordatorio de confirmación de datos (una vez por cliente)
export function oficialRecordatorios(token, caso, cantidad = 50) {
    const q = new URLSearchParams({ caso, cantidad: String(cantidad) });
    return request(`${OF}/recordatorios?${q}`, { headers: rifaHeaders(token) });
}

export function oficialRecordatorioPrueba(token, body) {
    return ofPost(token, '/recordatorios/prueba', body);
}

export function oficialRevisarTandaRec(token, body) {
    return ofPost(token, '/recordatorios/tandas', { ...body, dry_run: true });
}

export function oficialAprobarTandaRec(token, body) {
    return ofPost(token, '/recordatorios/tandas', { ...body, dry_run: false });
}

export function oficialAvanzarTandaRec(token, id, cantidad) {
    return ofPost(token, `/recordatorios/tandas/${id}/avanzar`, { cantidad });
}

export function oficialDetenerTandaRec(token, id, motivo) {
    return ofPost(token, `/recordatorios/tandas/${id}/detener`, { motivo });
}

export function oficialTandaRec(token, id) {
    return request(`${OF}/recordatorios/tandas/${id}`, { headers: rifaHeaders(token) });
}
