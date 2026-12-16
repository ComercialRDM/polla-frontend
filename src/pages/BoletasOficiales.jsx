import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    oficialResumen, oficialConfig, oficialPropuesta, oficialRevisarLote, oficialAprobarLote, oficialLote, oficialAvanzar,
    oficialDetener, oficialReanudar, oficialPrueba, oficialPorAtender, oficialAtendido, oficialRetenciones, oficialRetener,
    oficialLiberar, oficialImagen, oficialRecordatorios, oficialRecordatorioPrueba, oficialRevisarTandaRec, oficialAprobarTandaRec,
    oficialAvanzarTandaRec, oficialDetenerTandaRec, oficialCompletar,
} from '../api';

// Envío de las boletas OFICIALES del sorteo (29/01/2027), que reemplazan a las
// anteriores. Todas las reglas de seguridad viven en el servidor; esta pantalla
// solo muestra y pide. Permisos: cualquier cuenta ve, detiene, pausa y marca
// atendidos; solo ADMIN prueba, envía, retiene y (con código 2FA) aprueba lotes,
// reanuda y activa el envío.

const n3 = (n) => String(n).padStart(3, '0');
const TIPO_LOTE = { oficial: 'Normal', ajuste: 'Ajuste', nuevas: 'Boletas nuevas' };
// Regla del concurso: todo lote va por WhatsApp y correo (el servidor rechaza otra cosa).
const CANALES = ['whatsapp', 'correo'];
const fecha = (iso) => (iso ? new Date(iso).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' }) : '');
const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(1).replace('.', ',')} %` : '0 %');

const ESTADO_LOTE = {
    aprobado: ['Aprobado, sin enviar', 'bg-sky-500 text-zinc-950'],
    enviando: ['Enviando', 'bg-amber-400 text-zinc-950'],
    detenido: ['Detenido', 'bg-red-500 text-white'],
    terminado: ['Terminado', 'bg-emerald-500 text-zinc-950'],
};
const ESTADO_ENVIO = {
    enviando: ['⏳ Enviando', 'text-zinc-300'],
    enviado: ['📤 Enviado', 'text-sky-300'],
    fallido: ['✗ Falló', 'text-red-300'],
    cancelado: ['🚫 Canceló WhatsApp', 'text-amber-300'],
    omitido: ['⏭ Omitido', 'text-zinc-400'],
};
const RESPUESTA = {
    ok: ['✓ Confirmó sus datos', 'text-emerald-300'],
    entendido: ['✓ Recibió el ajuste', 'text-emerald-300'],
    error: ['⚠ Hay un error', 'text-red-300'],
    duda: ['❓ Tiene dudas', 'text-amber-300'],
};

function descargarCsv(nombre, filas) {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = '﻿' + filas.map((f) => f.map(esc).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = nombre;
    a.click();
    URL.revokeObjectURL(a.href);
}

const boton = 'px-4 py-2 rounded-full text-sm font-bold disabled:opacity-40';
const campo = 'rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white focus:outline-none focus:border-amber-400';

function CampoCodigo({ valor, onCambio }) {
    return (
        <input value={valor} onChange={(e) => onCambio(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric"
            autoComplete="one-time-code" placeholder="Código 2FA" className={`${campo} w-32 tracking-widest text-center`} />
    );
}

function Aviso({ aviso }) {
    if (!aviso) return null;
    return (
        <p className={`rounded-xl px-4 py-3 text-sm ${aviso.tipo === 'ok' ? 'bg-emerald-500/10 border border-emerald-500/40 text-emerald-200' : 'bg-red-500/15 border border-red-500/50 text-red-200'}`}>
            {aviso.texto}
        </p>
    );
}

// Botones de número de boleta: al tocarlos se abre la imagen oficial y se
// compara su huella con la cargada (si se conoce).
function Boletas({ numeros, anuladas = [], sha, onVer }) {
    return (
        <span className="flex flex-wrap gap-x-2 gap-y-1">
            {numeros.map((n) => (
                <button key={n} type="button" onClick={() => onVer(n, sha?.[n])} className="underline text-amber-300">#{n3(n)}</button>
            ))}
            {anuladas.map((n) => <span key={n} className="line-through text-zinc-500" title="Anulada">#{n3(n)}</span>)}
        </span>
    );
}

// ── Encabezado: interruptor y pruebas ────────────────────────────────────────
function Interruptor({ token, r, esAdmin, manejar, onCambio }) {
    const [codigo, setCodigo] = useState('');
    const [aviso, setAviso] = useState(null);
    const [ocupado, setOcupado] = useState(false);
    const activo = r.interruptor === 'activo';

    async function cambiar(valor) {
        setOcupado(true); setAviso(null);
        try {
            const res = manejar(await oficialConfig(token, valor === 'activo' ? { interruptor: valor, codigo_2fa: codigo } : { interruptor: valor }));
            if (!res?.success) { setAviso({ tipo: 'error', texto: res?.error || 'No se pudo cambiar' }); return; }
            setCodigo('');
            onCambio();
        } finally { setOcupado(false); }
    }

    const pruebas = [
        ['oficial_whatsapp', 'WhatsApp normal'], ['oficial_correo', 'Correo normal'],
        ['ajuste_whatsapp', 'WhatsApp ajuste'], ['ajuste_correo', 'Correo ajuste'],
        ['nuevas_whatsapp', 'WhatsApp boletas nuevas'], ['nuevas_correo', 'Correo boletas nuevas'],
    ];
    return (
        <section className={`rounded-2xl border-2 p-4 flex flex-col gap-3 ${activo ? 'border-emerald-500 bg-emerald-500/5' : 'border-zinc-700 bg-zinc-900'}`}>
            <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                    <p className="text-xs text-zinc-400">Interruptor del envío oficial</p>
                    <p className={`text-xl font-bold ${activo ? 'text-emerald-300' : 'text-zinc-200'}`}>{activo ? '🟢 ACTIVO: los lotes aprobados pueden enviarse' : '⏸ EN PAUSA: no sale nada a clientes'}</p>
                </div>
                {activo ? (
                    <button type="button" disabled={ocupado} onClick={() => cambiar('pausado')} className={`${boton} bg-red-500 text-white`}>⏸ Pausar envío</button>
                ) : esAdmin ? (
                    <div className="flex gap-2 items-center flex-wrap">
                        <CampoCodigo valor={codigo} onCambio={setCodigo} />
                        <button type="button" disabled={ocupado || codigo.length !== 6} onClick={() => cambiar('activo')} className={`${boton} bg-emerald-500 text-zinc-950`}>Activar envío</button>
                    </div>
                ) : <span className="text-xs text-zinc-500">Solo un administrador puede activarlo.</span>}
            </div>
            <div className="flex gap-3 flex-wrap text-xs">
                {pruebas.map(([k, t]) => (
                    <span key={k} className={r.pruebas_ok?.[k] ? 'text-emerald-300' : 'text-zinc-500'}>{r.pruebas_ok?.[k] ? '✓' : '○'} Prueba {t}</span>
                ))}
            </div>
            <Aviso aviso={aviso} />
        </section>
    );
}

// ── Resumen por sede ─────────────────────────────────────────────────────────
function Resumen({ r }) {
    const t = r.por_sede.reduce((a, s) => {
        for (const k of ['validas', 'enviadas', 'confirmadas', 'con_problema', 'pendientes', 'anuladas']) a[k] = (a[k] || 0) + s[k];
        return a;
    }, {});
    const filas = [...r.por_sede, { sede: 'Total', ...t }];
    return (
        <section className="flex flex-col gap-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                    ['Boletas válidas', t.validas, 'text-white'],
                    ['Enviadas', `${t.enviadas || 0} · ${pct(t.enviadas, t.validas)}`, 'text-sky-300'],
                    ['Confirmadas', `${t.confirmadas || 0} · ${pct(t.confirmadas, t.enviadas)}`, 'text-emerald-300'],
                    ['Por atender', r.por_atender, r.por_atender ? 'text-red-300' : 'text-zinc-300'],
                ].map(([e, v, c]) => (
                    <div key={e} className="rounded-xl bg-zinc-900 border border-zinc-800 px-4 py-3">
                        <p className="text-xs text-zinc-400">{e}</p>
                        <p className={`text-2xl font-bold ${c}`}>{v ?? 0}</p>
                    </div>
                ))}
            </div>
            <div className="overflow-x-auto rounded-xl border border-zinc-800">
                <table className="w-full text-sm">
                    <thead className="bg-zinc-900 text-zinc-400">
                        <tr>{['Sede', 'Válidas', 'Enviadas', 'Confirmadas', 'Error o dudas', 'Pendientes', 'Anuladas', '% enviadas'].map((h) => <th key={h} className="px-3 py-2 text-left">{h}</th>)}</tr>
                    </thead>
                    <tbody>
                        {filas.map((s) => (
                            <tr key={s.sede} className={`border-t border-zinc-800 ${s.sede === 'Total' ? 'font-bold' : ''}`}>
                                <td className="px-3 py-2">{s.sede}</td><td className="px-3 py-2">{s.validas}</td><td className="px-3 py-2">{s.enviadas}</td>
                                <td className="px-3 py-2">{s.confirmadas}</td><td className="px-3 py-2">{s.con_problema}</td><td className="px-3 py-2">{s.pendientes}</td>
                                <td className="px-3 py-2">{s.anuladas}</td><td className="px-3 py-2">{pct(s.enviadas, s.validas)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <p className="text-xs text-zinc-500">{r.retenidas} boleta(s) retenida(s) · {r.carga.boletas} boletas oficiales cargadas ({r.carga.anuladas} anuladas).</p>
        </section>
    );
}

// Boletas vigentes que todavía no tienen su boleta oficial (si falló la generación
// automática). Generarlas no envía nada y nunca reemplaza una oficial existente.
function OficialesFaltantes({ token, r, esAdmin, manejar, onCambio }) {
    const [aviso, setAviso] = useState(null);
    const [ocupado, setOcupado] = useState(false);
    if (!r.faltan_oficial) return <p className="text-xs text-emerald-300">✓ Todas las boletas vigentes tienen su boleta oficial.</p>;
    async function generar() {
        setOcupado(true); setAviso(null);
        try {
            const res = manejar(await oficialCompletar(token, { dry_run: false }));
            setAviso(res?.success
                ? { tipo: 'ok', texto: `Se generaron ${res.generadas.length} boleta(s) oficial(es). Faltan ${res.faltan}.` }
                : { tipo: 'error', texto: res?.error || res?.detenido || `Fallaron: ${(res?.fallidas || []).map((f) => `${n3(f.numero)} (${f.error})`).join(', ')}` });
            onCambio();
        } finally { setOcupado(false); }
    }
    return (
        <section className="rounded-xl border border-amber-400/50 bg-amber-400/5 px-4 py-3 flex flex-col gap-2">
            <p className="text-sm text-amber-200">⚠ {r.faltan_oficial} boleta(s) vigente(s) sin boleta oficial (quedaron para reintento).</p>
            {esAdmin && <button type="button" disabled={ocupado} onClick={generar} className={`${boton} bg-amber-400 text-zinc-950 self-start`}>Generar las que faltan (hasta 50)</button>}
            <Aviso aviso={aviso} />
        </section>
    );
}

// ── Detalle de un lote ───────────────────────────────────────────────────────
function DetalleLote({ token, id, esAdmin, manejar, onVer, onCambio }) {
    const [d, setD] = useState(null);
    const [aviso, setAviso] = useState(null);
    const [enviando, setEnviando] = useState(false);
    const [motivo, setMotivo] = useState('');
    const [codigo, setCodigo] = useState('');
    const seguir = useRef(false);

    const cargar = useCallback(async () => {
        const r = manejar(await oficialLote(token, id));
        if (r?.success) setD(r); else setAviso({ tipo: 'error', texto: r?.error || 'No se pudo cargar el lote' });
    }, [token, id, manejar]);
    useEffect(() => {
        let vivo = true;
        oficialLote(token, id).then((r) => {
            if (!vivo) return;
            if (manejar(r)?.success) setD(r); else setAviso({ tipo: 'error', texto: r?.error || 'No se pudo cargar el lote' });
        });
        return () => { vivo = false; };
    }, [token, id, manejar]);
    useEffect(() => () => { seguir.current = false; }, []);

    // Envía de a 5 clientes hasta terminar, detenerse o que se pulse "Pausar".
    async function enviar() {
        setEnviando(true); setAviso(null); seguir.current = true;
        try {
            while (seguir.current) {
                const r = manejar(await oficialAvanzar(token, id, 5));
                await cargar();
                if (!r?.success) { setAviso({ tipo: 'error', texto: r?.error || 'No se pudo enviar' }); break; }
                if (r.estado_lote === 'terminado') { setAviso({ tipo: 'ok', texto: `Lote ${id} terminado.` }); break; }
                if (r.estado_lote === 'detenido') { setAviso({ tipo: 'error', texto: 'El lote se detuvo automáticamente. Revisa el motivo arriba.' }); break; }
            }
        } finally { seguir.current = false; setEnviando(false); onCambio(); }
    }

    async function detener() {
        const r = manejar(await oficialDetener(token, id, motivo));
        setAviso(r?.success ? { tipo: 'ok', texto: 'Lote detenido.' } : { tipo: 'error', texto: r?.error || 'No se pudo detener' });
        if (r?.success) setMotivo('');
        seguir.current = false;
        cargar(); onCambio();
    }

    async function reanudar() {
        const r = manejar(await oficialReanudar(token, id, codigo));
        setAviso(r?.success ? { tipo: 'ok', texto: 'Lote reanudado. Ya puedes seguir enviando.' } : { tipo: 'error', texto: r?.error || 'No se pudo reanudar' });
        setCodigo('');
        cargar(); onCambio();
    }

    function exportar() {
        const filas = [['Cliente', 'Sede', 'Boletas', 'Anuladas', 'Celular', 'Correo', 'Canal', 'Estado', 'Detalle', 'Enviado', 'Respuesta', 'Respondió']];
        for (const c of d.clientes) {
            const envs = c.envios.length ? c.envios : [{}];
            for (const e of envs) {
                filas.push([c.nombre, c.sedes.join(', '), c.numeros.map(n3).join(' '), c.anuladas.map(n3).join(' '), c.celular, c.correo,
                    e.canal, e.estado || 'pendiente', e.detalle, fecha(e.enviado_en), e.respuesta, fecha(e.respondido_en)]);
            }
        }
        descargarCsv(`sorteo_lote_${id}_${new Date().toISOString().slice(0, 10)}.csv`, filas);
    }

    if (!d) return <><Aviso aviso={aviso} /><p className="text-zinc-400">Cargando lote…</p></>;
    const { lote } = d;
    const hechos = new Set(d.envios.map((e) => e.clave)).size;
    const [etq, color] = ESTADO_LOTE[lote.estado] || [lote.estado, 'bg-zinc-700'];
    return (
        <section className="flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                    <h3 className="text-xl font-bold">Lote {lote.id} · {TIPO_LOTE[lote.tipo] || lote.tipo} · {lote.canales.join(' + ')}</h3>
                    <p className="text-xs text-zinc-400">Aprobado por {lote.aprobado_por} · {fecha(lote.creado_en)} · {hechos} de {d.clientes.length} clientes procesados</p>
                    {lote.motivo && <p className="text-sm text-amber-200 mt-1">Motivo: {lote.motivo}</p>}
                </div>
                <span className={`px-3 py-1 rounded-full text-xs font-bold ${color}`}>{etq}</span>
            </div>
            <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                <div className="h-full bg-emerald-500" style={{ width: `${(hechos / Math.max(d.clientes.length, 1)) * 100}%` }} />
            </div>

            <div className="flex gap-2 flex-wrap items-center">
                {esAdmin && ['aprobado', 'enviando'].includes(lote.estado) && (enviando
                    ? <button type="button" onClick={() => { seguir.current = false; }} className={`${boton} bg-zinc-200 text-zinc-950`}>⏸ Pausar después de esta tanda</button>
                    : <button type="button" onClick={enviar} className={`${boton} bg-emerald-500 text-zinc-950`}>📤 Enviar el lote ({d.clientes.length - hechos} pendientes)</button>)}
                {['aprobado', 'enviando'].includes(lote.estado) && (
                    <span className="flex gap-2 items-center">
                        <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo para detener" className={`${campo} w-56`} />
                        <button type="button" disabled={!motivo.trim()} onClick={detener} className={`${boton} bg-red-500 text-white`}>⛔ Detener</button>
                    </span>
                )}
                {esAdmin && lote.estado === 'detenido' && (
                    <span className="flex gap-2 items-center">
                        <CampoCodigo valor={codigo} onCambio={setCodigo} />
                        <button type="button" disabled={codigo.length !== 6} onClick={reanudar} className={`${boton} bg-amber-400 text-zinc-950`}>Reanudar</button>
                    </span>
                )}
                <button type="button" onClick={exportar} className={`${boton} bg-zinc-800 text-white`}>⬇ Descargar (CSV)</button>
            </div>
            <Aviso aviso={aviso} />

            <div className="overflow-x-auto rounded-xl border border-zinc-800">
                <table className="w-full text-sm">
                    <thead className="bg-zinc-900 text-zinc-400 text-left">
                        <tr><th className="px-3 py-2">Cliente</th><th className="px-3 py-2">Boletas</th><th className="px-3 py-2">Contacto</th><th className="px-3 py-2">Envío</th><th className="px-3 py-2">Respuesta</th></tr>
                    </thead>
                    <tbody>
                        {d.clientes.map((c) => (
                            <tr key={c.clave} className="border-t border-zinc-800 align-top">
                                <td className="px-3 py-2"><div className="font-semibold text-white">{c.nombre}</div><div className="text-xs text-zinc-500">{c.sedes.join(', ')} · {c.facturas.join(', ')}</div></td>
                                <td className="px-3 py-2"><Boletas numeros={c.numeros} anuladas={c.anuladas} sha={d.sha256} onVer={onVer} /></td>
                                <td className="px-3 py-2 text-xs">{c.celular && <div>{c.celular}</div>}{c.correo && <div className="break-all">{c.correo}</div>}</td>
                                <td className="px-3 py-2 text-xs">
                                    {!c.envios.length && <span className="text-zinc-500">Pendiente</span>}
                                    {c.envios.map((e) => {
                                        const [t, col] = ESTADO_ENVIO[e.estado] || [e.estado, ''];
                                        return <div key={e.id} className={col} title={e.detalle || ''}>{e.canal !== 'ninguno' ? `${e.canal}: ` : ''}{t} {fecha(e.enviado_en)}{e.detalle && e.estado !== 'enviado' ? ` · ${e.detalle}` : ''}</div>;
                                    })}
                                </td>
                                <td className="px-3 py-2 text-xs">
                                    {c.envios.filter((e) => e.respuesta).map((e) => {
                                        const [t, col] = RESPUESTA[e.respuesta] || [e.respuesta, ''];
                                        return <div key={e.id} className={col}>{t} {fecha(e.respondido_en)}{e.atendido_en ? ' · atendido' : ''}</div>;
                                    })}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </section>
    );
}

function Lotes({ token, r, esAdmin, manejar, onVer, onCambio, loteInicial }) {
    const [actual, setActual] = useState(loteInicial || r.lotes[r.lotes.length - 1]?.id || null);
    if (!r.lotes.length) return <p className="text-zinc-400">Todavía no hay lotes. Créalo en la pestaña "Nuevo lote".</p>;
    return (
        <section className="flex flex-col gap-4">
            <div className="flex gap-1.5 flex-wrap">
                {r.lotes.map((l) => (
                    <button key={l.id} type="button" onClick={() => setActual(l.id)}
                        title={`${(ESTADO_LOTE[l.estado] || [l.estado])[0]} · ${l.clientes} clientes · ${l.enviados} enviados · ${l.fallidos} fallidos`}
                        className={`min-w-9 h-9 px-2 rounded-lg text-sm font-bold ${(ESTADO_LOTE[l.estado] || ['', 'bg-zinc-800'])[1]} ${l.id === actual ? 'ring-2 ring-white' : ''}`}>
                        {l.tipo === 'ajuste' ? 'A' : l.tipo === 'nuevas' ? 'N' : ''}{l.id}
                    </button>
                ))}
            </div>
            <div className="flex gap-3 flex-wrap text-xs text-zinc-400">
                {Object.entries(ESTADO_LOTE).map(([k, [t, c]]) => <span key={k} className="flex items-center gap-1"><span className={`w-3 h-3 rounded ${c}`} />{t}</span>)}
                <span>· "A" = lote de ajuste · "N" = boletas nuevas</span>
            </div>
            {actual && <DetalleLote key={actual} token={token} id={actual} esAdmin={esAdmin} manejar={manejar} onVer={onVer} onCambio={onCambio} />}
        </section>
    );
}

// ── Nuevo lote: propuesta → revisión del servidor → aprobación ───────────────
function NuevoLote({ token, esAdmin, manejar, onVer, onCreado }) {
    const [tipo, setTipo] = useState('oficial');
    const canales = CANALES;
    const [cantidad, setCantidad] = useState(50);
    const [prop, setProp] = useState(null);
    const [marcados, setMarcados] = useState({});
    const [revision, setRevision] = useState(null);
    const [confirmacion, setConfirmacion] = useState('');
    const [codigo, setCodigo] = useState('');
    const [correoPrueba, setCorreoPrueba] = useState('');
    const [aviso, setAviso] = useState(null);
    const [ocupado, setOcupado] = useState(false);

    const elegidos = useMemo(() => (prop?.clientes || []).filter((c) => marcados[c.clave]).map((c) => c.clave), [prop, marcados]);
    // La verificación solo vale para la lista exacta que se verificó.
    const claveLista = JSON.stringify([tipo, [...canales].sort(), elegidos]);
    const [verificacion, setVerificacion] = [revision?.clave === claveLista ? revision.r : null, (r) => setRevision(r && { clave: claveLista, r })];

    async function cargar() {
        setOcupado(true); setAviso(null); setVerificacion(null);
        try {
            const r = manejar(await oficialPropuesta(token, { tipo, canales, cantidad }));
            if (!r?.success) { setAviso({ tipo: 'error', texto: r?.error || 'No se pudo cargar la propuesta' }); return; }
            setProp(r);
            setMarcados(Object.fromEntries(r.clientes.map((c) => [c.clave, true])));
        } finally { setOcupado(false); }
    }

    async function revisar() {
        setOcupado(true); setAviso(null);
        try {
            const r = manejar(await oficialRevisarLote(token, { tipo, canales, claves: elegidos }));
            setVerificacion(r);
            if (!r?.success) setAviso({ tipo: 'error', texto: r?.error || 'Hay clientes con problemas: quítalos de la lista.' });
        } finally { setOcupado(false); }
    }

    async function aprobar() {
        setOcupado(true); setAviso(null);
        try {
            const r = manejar(await oficialAprobarLote(token, { tipo, canales, claves: elegidos, confirmacion, codigo_2fa: codigo }));
            setCodigo('');
            if (!r?.success) { setAviso({ tipo: 'error', texto: r?.error || 'No se pudo aprobar el lote' }); return; }
            setProp(null); setVerificacion(null); setConfirmacion('');
            onCreado(r.lote_id);
        } finally { setOcupado(false); }
    }

    async function prueba(canal) {
        const primero = prop?.clientes?.find((c) => marcados[c.clave]);
        if (!primero) return;
        setOcupado(true); setAviso(null);
        try {
            const r = manejar(await oficialPrueba(token, { tipo, clave: primero.clave, canal, correo_prueba: correoPrueba }));
            setAviso(r?.success
                ? { tipo: 'ok', texto: `Prueba enviada (${canal === 'whatsapp' ? 'número de control' : correoPrueba}) con los datos de ${primero.nombre}. Ábrela y toca el botón: cuenta como validada cuando llega la respuesta.` }
                : { tipo: 'error', texto: r?.error || r?.resultado?.detalle || 'La prueba falló' });
        } finally { setOcupado(false); }
    }

    const problemas = (revision?.r?.revision || []).filter((x) => x.problemas?.length);
    return (
        <section className="flex flex-col gap-4">
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 flex flex-wrap gap-4 items-end">
                <label className="flex flex-col gap-1 text-xs text-zinc-400">Tipo
                    <select value={tipo} onChange={(e) => setTipo(e.target.value)} className={campo}>
                        <option value="oficial">Normal</option><option value="ajuste">Ajuste (Aranjuez)</option>
                        <option value="nuevas">Boletas nuevas (en vivo, por corte)</option>
                    </select>
                </label>
                <div className="flex flex-col gap-1 text-xs text-zinc-400">Canales
                    <span className="text-sm text-white py-2">WhatsApp + correo <span className="text-zinc-500">(obligatorio)</span></span>
                </div>
                <label className="flex flex-col gap-1 text-xs text-zinc-400">Clientes (máx. 60)
                    <input type="number" min={1} max={60} value={cantidad} onChange={(e) => setCantidad(Math.min(60, Math.max(1, Number(e.target.value) || 1)))} className={`${campo} w-24`} />
                </label>
                <button type="button" disabled={ocupado} onClick={cargar} className={`${boton} bg-white text-zinc-950`}>Proponer siguientes clientes</button>
            </div>

            <Aviso aviso={aviso} />

            {prop && (
                <>
                    <p className="text-sm text-zinc-300">
                        {prop.disponibles} clientes listos para enviar · se proponen {prop.clientes.length}. Quedan fuera:{' '}
                        {Object.entries(prop.excluidos).map(([m, n]) => `${m} (${n})`).join(' · ') || 'ninguno'}.
                        {(prop.solo_whatsapp > 0 || prop.solo_correo > 0) && <> Solo por un canal: {prop.solo_whatsapp} solo WhatsApp · {prop.solo_correo} solo correo.</>}
                    </p>
                    {prop.tipo === 'nuevas' && (
                        <div className="text-xs text-zinc-300 flex flex-col gap-1">
                            <p>Cortes cerrados: {prop.cortes.map((g) => `${g.corte ? fecha(g.corte) : 'sin corte'} (${g.clientes} clientes, ${g.boletas} boletas)`).join(' · ') || 'ninguno'}.
                                {prop.boletas_en_corte_abierto > 0 && ` ${prop.boletas_en_corte_abierto} boleta(s) esperan a que cierre su corte.`}
                                {prop.repetidos > 0 && ` ${prop.repetidos} cliente(s) ya habían recibido otras boletas (solo se les envían las nuevas).`}</p>
                            {!prop.en_horario && <p className="text-amber-300">Fuera de horario: las boletas nuevas solo salen entre 8:00 a. m. y 7:00 p. m.</p>}
                        </div>
                    )}
                    <div className="overflow-x-auto rounded-xl border border-zinc-800 max-h-[28rem]">
                        <table className="w-full text-sm">
                            <thead className="bg-zinc-900 text-zinc-400 text-left sticky top-0">
                                <tr>
                                    <th className="px-3 py-2"><input type="checkbox" checked={elegidos.length === prop.clientes.length}
                                        onChange={(e) => setMarcados(Object.fromEntries(prop.clientes.map((c) => [c.clave, e.target.checked])))} /></th>
                                    <th className="px-3 py-2">Cliente</th><th className="px-3 py-2">Boletas</th><th className="px-3 py-2">Contacto</th>
                                </tr>
                            </thead>
                            <tbody>
                                {prop.clientes.map((c) => {
                                    const rev = revision?.r?.revision?.find((x) => x.clave === c.clave);
                                    const p = rev?.problemas || [];
                                    const avisos = [...new Set([...(c.avisos || []), ...(rev?.avisos || [])])];
                                    const avisoCanal = rev?.aviso_canal || c.aviso_canal;
                                    return (
                                        <tr key={c.clave} className={`border-t border-zinc-800 align-top ${p.length ? 'bg-red-500/10' : ''}`}>
                                            <td className="px-3 py-2"><input type="checkbox" checked={!!marcados[c.clave]} onChange={(e) => setMarcados((m) => ({ ...m, [c.clave]: e.target.checked }))} /></td>
                                            <td className="px-3 py-2"><div className="font-semibold text-white">{c.nombre}</div><div className="text-xs text-zinc-500">{c.sedes.join(', ')} · {c.facturas.join(', ')}</div>
                                                {c.cliente_repetido && <div className="text-xs text-sky-300">Ya recibió {c.ya_recibidas.map(n3).join(', ')}: solo se le envían las nuevas</div>}
                                                {c.corte && <div className="text-xs text-zinc-500">Corte {fecha(c.corte)}</div>}
                                                {avisoCanal && <div className="text-xs text-amber-300">📵 {avisoCanal}</div>}
                                                {avisos.map((x) => <div key={x} className="text-xs text-zinc-400">ℹ {x}</div>)}
                                                {p.map((x) => <div key={x} className="text-xs text-red-300">⚠ {x}</div>)}</td>
                                            <td className="px-3 py-2"><Boletas numeros={c.numeros} anuladas={c.anuladas} onVer={onVer} /></td>
                                            <td className="px-3 py-2 text-xs">{c.celular && <div>{c.celular}</div>}{c.correo && <div className="break-all">{c.correo}</div>}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    {esAdmin && (
                        <div className="flex gap-2 flex-wrap items-center text-sm">
                            <span className="text-zinc-400">Prueba con el primer cliente marcado:</span>
                            <button type="button" disabled={ocupado || !elegidos.length} onClick={() => prueba('whatsapp')} className={`${boton} bg-zinc-800 text-white`}>📲 al número de control</button>
                            <input value={correoPrueba} onChange={(e) => setCorreoPrueba(e.target.value.trim())} placeholder="correo de prueba" className={`${campo} w-56`} />
                            <button type="button" disabled={ocupado || !elegidos.length || !correoPrueba} onClick={() => prueba('correo')} className={`${boton} bg-zinc-800 text-white`}>📧 al correo de prueba</button>
                        </div>
                    )}

                    <div className="rounded-2xl border-2 border-amber-400/60 bg-amber-400/5 p-4 flex flex-col gap-3">
                        <p className="font-bold">Paso 1 · Verificación del servidor ({elegidos.length} clientes)</p>
                        <p className="text-xs text-zinc-400">El servidor vuelve a revisar cada cliente: duplicados de celular o correo, cancelados, retenidos, ya enviados u otro lote activo{tipo === 'nuevas' ? ', y la triple verificación de duplicados (factura, cédula y nombre)' : ''}. No envía nada.</p>
                        <button type="button" disabled={ocupado || !elegidos.length} onClick={revisar} className={`${boton} bg-amber-400 text-zinc-950 self-start`}>Verificar lista</button>
                        {verificacion?.success && <p className="text-emerald-300 text-sm">✓ Los {verificacion.clientes} clientes pasaron la verificación.</p>}
                        {problemas.length > 0 && <p className="text-red-300 text-sm">✗ {problemas.length} cliente(s) con problemas (en rojo arriba). Desmárcalos y verifica otra vez.</p>}

                        {verificacion?.success && (esAdmin ? (
                            <>
                                <p className="font-bold mt-2">Paso 2 · Aprobar el lote</p>
                                <p className="text-xs text-zinc-400">Aprobar no envía: deja el lote listo. El envío se hace en la pestaña "Lotes" con el interruptor activo.</p>
                                <div className="flex gap-2 flex-wrap items-center">
                                    <input value={confirmacion} onChange={(e) => setConfirmacion(e.target.value.replace(/\D/g, ''))} inputMode="numeric"
                                        placeholder={`Escribe ${elegidos.length} para confirmar`} className={`${campo} w-56`} />
                                    <CampoCodigo valor={codigo} onCambio={setCodigo} />
                                    <button type="button" disabled={ocupado || confirmacion !== String(elegidos.length) || codigo.length !== 6} onClick={aprobar}
                                        className={`${boton} bg-emerald-500 text-zinc-950`}>Aprobar lote de {elegidos.length} clientes</button>
                                </div>
                            </>
                        ) : <p className="text-xs text-zinc-400">Solo un administrador puede aprobar el lote.</p>)}
                    </div>
                </>
            )}
        </section>
    );
}

// ── Por atender: "Hay un error" / "Tengo dudas" ──────────────────────────────
function PorAtender({ token, manejar, onVer, onCambio }) {
    const [lista, setLista] = useState(null);
    const [notas, setNotas] = useState({});
    const [aviso, setAviso] = useState(null);
    const cargar = useCallback(async () => {
        const r = manejar(await oficialPorAtender(token));
        if (r?.success) setLista(r.respuestas); else setAviso({ tipo: 'error', texto: r?.error || 'No se pudo cargar' });
    }, [token, manejar]);
    useEffect(() => {
        let vivo = true;
        oficialPorAtender(token).then((r) => { if (vivo && manejar(r)?.success) setLista(r.respuestas); });
        return () => { vivo = false; };
    }, [token, manejar]);

    async function atender(id) {
        const r = manejar(await oficialAtendido(token, id, notas[id] || ''));
        if (!r?.success) { setAviso({ tipo: 'error', texto: r?.error || 'No se pudo guardar' }); return; }
        setNotas((n) => ({ ...n, [id]: '' }));
        cargar(); onCambio();
    }

    function exportar() {
        const filas = [['Cliente', 'Sede', 'Factura', 'Celular', 'Correo', 'Boletas', 'Respuesta', 'Respondió', 'Lote', 'Atendido', 'Por', 'Nota']];
        for (const x of lista) {
            filas.push([x.nombre, x.sedes.join(', '), x.facturas.join(', '), x.celular, x.correo, x.numeros.map(n3).join(' '),
                (RESPUESTA[x.respuesta] || [x.respuesta])[0], fecha(x.respondido_en), x.lote_id, fecha(x.atendido_en), x.atendido_por, x.atendido_nota]);
        }
        descargarCsv(`sorteo_por_atender_${new Date().toISOString().slice(0, 10)}.csv`, filas);
    }

    if (!lista) return <><Aviso aviso={aviso} /><p className="text-zinc-400">Cargando…</p></>;
    const pend = lista.filter((x) => !x.atendido_en);
    const hechos = lista.filter((x) => x.atendido_en);
    return (
        <section className="flex flex-col gap-4">
            <div className="flex justify-between items-center gap-3 flex-wrap">
                <p className="text-sm text-zinc-300">Clientes que respondieron <b>"Hay un error"</b> o <b>"Tengo dudas"</b>. Contáctalos por Live Chat o llamada y anota qué se hizo.</p>
                <button type="button" onClick={exportar} className={`${boton} bg-zinc-800 text-white`}>⬇ Descargar (CSV)</button>
            </div>
            <Aviso aviso={aviso} />
            {!pend.length && <p className="text-emerald-300">✓ No hay clientes por atender.</p>}
            {pend.map((x) => (
                <article key={x.id} className="rounded-xl border border-red-500/40 bg-red-500/5 p-4 flex flex-col gap-2 text-sm">
                    <div className="flex justify-between gap-2 flex-wrap">
                        <span className="font-bold text-white">{x.nombre}</span>
                        <span className={(RESPUESTA[x.respuesta] || ['', ''])[1]}>{(RESPUESTA[x.respuesta] || [x.respuesta])[0]} · {fecha(x.respondido_en)}</span>
                    </div>
                    <div className="text-xs text-zinc-400">{x.sedes.join(', ')} · facturas {x.facturas.join(', ')} · lote {x.lote_id} · {x.canal} · {x.celular || ''} {x.correo || ''}</div>
                    <Boletas numeros={x.numeros} anuladas={x.anuladas || []} onVer={onVer} />
                    <div className="flex gap-2">
                        <input value={notas[x.id] || ''} onChange={(e) => setNotas((n) => ({ ...n, [x.id]: e.target.value }))} placeholder="¿Qué se hizo? (obligatorio)" className={`${campo} flex-1`} />
                        <button type="button" disabled={!(notas[x.id] || '').trim()} onClick={() => atender(x.id)} className={`${boton} bg-emerald-500 text-zinc-950`}>✓ Atendido</button>
                    </div>
                </article>
            ))}
            {hechos.length > 0 && (
                <details className="rounded-xl border border-zinc-800 p-4">
                    <summary className="cursor-pointer text-sm text-zinc-300">Atendidos ({hechos.length})</summary>
                    <ul className="mt-3 flex flex-col gap-2 text-xs text-zinc-400">
                        {hechos.map((x) => <li key={x.id}><b className="text-zinc-200">{x.nombre}</b> · {(RESPUESTA[x.respuesta] || [x.respuesta])[0]} · {x.atendido_por} {fecha(x.atendido_en)}: {x.atendido_nota}</li>)}
                    </ul>
                </details>
            )}
        </section>
    );
}

// ── Boletas retenidas ────────────────────────────────────────────────────────
function Retenidas({ token, esAdmin, manejar, onVer, onCambio }) {
    const [lista, setLista] = useState(null);
    const [numero, setNumero] = useState('');
    const [motivo, setMotivo] = useState('');
    const [aviso, setAviso] = useState(null);
    const cargar = useCallback(async () => {
        const r = manejar(await oficialRetenciones(token));
        if (r?.success) setLista(r.retenidas);
    }, [token, manejar]);
    useEffect(() => {
        let vivo = true;
        oficialRetenciones(token).then((r) => { if (vivo && manejar(r)?.success) setLista(r.retenidas); });
        return () => { vivo = false; };
    }, [token, manejar]);

    async function retener() {
        const r = manejar(await oficialRetener(token, Number(numero), motivo));
        setAviso(r?.success ? { tipo: 'ok', texto: `Boleta ${n3(numero)} retenida.` } : { tipo: 'error', texto: r?.error || 'No se pudo retener' });
        if (r?.success) { setNumero(''); setMotivo(''); cargar(); onCambio(); }
    }
    async function liberar(n) {
        const r = manejar(await oficialLiberar(token, n));
        setAviso(r?.success ? { tipo: 'ok', texto: `Boleta ${n3(n)} liberada: vuelve a la cola de envío.` } : { tipo: 'error', texto: r?.error || 'No se pudo liberar' });
        cargar(); onCambio();
    }

    return (
        <section className="flex flex-col gap-4">
            <p className="text-sm text-zinc-300">Una boleta retenida <b>no se envía ni entra a ningún lote</b> hasta que se libere (por ejemplo, una factura en revisión). Si ya estaba en un lote aprobado, se omite al enviar.</p>
            {esAdmin && (
                <div className="flex gap-2 flex-wrap">
                    <input value={numero} onChange={(e) => setNumero(e.target.value.replace(/\D/g, ''))} placeholder="N.º de boleta" className={`${campo} w-32`} />
                    <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (obligatorio)" className={`${campo} flex-1 min-w-56`} />
                    <button type="button" disabled={!numero || !motivo.trim()} onClick={retener} className={`${boton} bg-amber-400 text-zinc-950`}>Retener</button>
                </div>
            )}
            <Aviso aviso={aviso} />
            {lista && !lista.length && <p className="text-zinc-400">No hay boletas retenidas.</p>}
            {lista?.map((x) => (
                <div key={x.numero} className="rounded-xl border border-amber-400/40 bg-amber-400/5 px-4 py-3 flex justify-between gap-3 flex-wrap text-sm">
                    <div>
                        <button type="button" onClick={() => onVer(x.numero)} className="underline text-amber-300 font-bold">#{n3(x.numero)}</button>{' '}
                        <b>{x.nombre}</b> · {x.sede} · factura {x.factura}
                        <div className="text-xs text-zinc-400">{x.motivo} · {x.actor} {fecha(x.creado_en)}</div>
                    </div>
                    {esAdmin && <button type="button" onClick={() => liberar(x.numero)} className={`${boton} bg-zinc-800 text-white`}>Liberar</button>}
                </div>
            ))}
        </section>
    );
}

// ── Pestaña principal ────────────────────────────────────────────────────────
// ── Recordatorios: pedir la confirmación de datos una sola vez ───────────────
const CASOS = {
    A: ['A · Vio sus boletas y no contestó', 'Se le reenvía la pregunta "¿Tus datos están correctos?" (WhatsApp, entre 3 y 22 h después de abrir; sin plantilla).'],
    B: ['B · No tocó ningún botón', 'Plantilla de recordatorio por WhatsApp, 24 h o más después del envío.'],
    C: ['C · Solo correo', 'Correo de recordatorio con los botones de confirmación, 48 h o más después del envío.'],
};
const ESTADO_TANDA = {
    aprobada: ['Aprobada, sin enviar', 'bg-sky-500 text-zinc-950'],
    enviando: ['Enviando', 'bg-amber-400 text-zinc-950'],
    detenida: ['Detenida', 'bg-red-500 text-white'],
    terminada: ['Terminada', 'bg-emerald-500 text-zinc-950'],
};

function TandaRec({ token, t, esAdmin, manejar, onCambio }) {
    const [motivo, setMotivo] = useState('');
    const [ocupado, setOcupado] = useState(false);
    const [aviso, setAviso] = useState(null);
    const parar = useRef(false);
    const [eTxt, eCls] = ESTADO_TANDA[t.estado] || [t.estado, 'bg-zinc-700'];
    const pendientes = t.clientes - t.enviados - t.fallidos - t.omitidos;

    async function enviar() {
        setOcupado(true); setAviso(null); parar.current = false;
        try {
            for (;;) {
                const r = manejar(await oficialAvanzarTandaRec(token, t.id, 5));
                if (!r?.success) { setAviso({ tipo: 'error', texto: r?.error || 'No se pudo enviar' }); break; }
                await onCambio();
                if (r.estado_tanda !== 'enviando' || !r.pendientes || parar.current) break;
                await new Promise((ok) => setTimeout(ok, 1500));
            }
        } finally { setOcupado(false); }
    }
    async function detener() {
        parar.current = true;
        const r = manejar(await oficialDetenerTandaRec(token, t.id, motivo));
        setAviso(r?.success ? { tipo: 'ok', texto: 'Tanda detenida.' } : { tipo: 'error', texto: r?.error || 'No se pudo detener' });
        await onCambio();
    }
    return (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3 flex flex-col gap-2">
            <div className="flex flex-wrap gap-2 items-center justify-between">
                <p className="font-bold">Tanda {t.id} · caso {t.caso} · {t.clientes} clientes</p>
                <span className={`px-3 py-1 rounded-full text-xs font-bold ${eCls}`}>{eTxt}</span>
            </div>
            <p className="text-xs text-zinc-400">Aprobada por {t.aprobado_por} · {fecha(t.creado_en)} · enviados {t.enviados} · fallidos {t.fallidos} · omitidos {t.omitidos}{t.motivo ? ` · ${t.motivo}` : ''}</p>
            {['aprobada', 'enviando'].includes(t.estado) && (
                <div className="flex gap-2 flex-wrap items-center">
                    {esAdmin && <button type="button" disabled={ocupado} onClick={enviar} className={`${boton} bg-emerald-500 text-zinc-950`}>📤 Enviar recordatorios ({pendientes} pendientes)</button>}
                    <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo para detener" className={`${campo} w-56`} />
                    <button type="button" disabled={!motivo.trim()} onClick={detener} className={`${boton} bg-red-600 text-white`}>⛔ Detener</button>
                </div>
            )}
            <Aviso aviso={aviso} />
        </div>
    );
}

function Recordatorios({ token, esAdmin, manejar, onVer }) {
    const [caso, setCaso] = useState('A');
    const [datos, setDatos] = useState(null);
    const [version, setVersion] = useState(0);
    const [marcados, setMarcados] = useState({});
    const [revision, setRevision] = useState(null);
    const [confirmacion, setConfirmacion] = useState('');
    const [codigo, setCodigo] = useState('');
    const [correoPrueba, setCorreoPrueba] = useState('');
    const [aviso, setAviso] = useState(null);
    const [ocupado, setOcupado] = useState(false);

    useEffect(() => {
        let vivo = true;
        oficialRecordatorios(token, caso, 60).then((res) => {
            if (!vivo) return;
            const r = manejar(res);
            if (!r?.success) { setAviso({ tipo: 'error', texto: r?.error || 'No se pudieron cargar los recordatorios' }); return; }
            setDatos(r);
            setMarcados(Object.fromEntries(r.propuesta.map((c) => [c.clave, true])));
        });
        return () => { vivo = false; };
    }, [token, manejar, caso, version]);
    const recargar = useCallback(async () => setVersion((v) => v + 1), []);

    const propuesta = datos?.caso === caso ? datos.propuesta : [];
    const elegidos = propuesta.filter((c) => marcados[c.clave]).map((c) => c.clave);
    const claveLista = JSON.stringify([caso, elegidos]);
    const verificacion = revision?.clave === claveLista ? revision.r : null;
    const problemas = (verificacion?.revision || []).filter((x) => x.problemas?.length);

    async function revisar() {
        setOcupado(true); setAviso(null);
        try {
            const r = manejar(await oficialRevisarTandaRec(token, { caso, claves: elegidos }));
            setRevision({ clave: claveLista, r });
            if (!r?.success) setAviso({ tipo: 'error', texto: r?.error || 'Hay clientes con problemas: quítalos de la lista.' });
        } finally { setOcupado(false); }
    }
    async function aprobar() {
        setOcupado(true); setAviso(null);
        try {
            const r = manejar(await oficialAprobarTandaRec(token, { caso, claves: elegidos, confirmacion, codigo_2fa: codigo }));
            setCodigo('');
            if (!r?.success) { setAviso({ tipo: 'error', texto: r?.error || 'No se pudo aprobar la tanda' }); return; }
            setRevision(null); setConfirmacion('');
            setAviso({ tipo: 'ok', texto: `Tanda ${r.tanda_id} aprobada. Envíala abajo con el interruptor activo.` });
            await recargar();
        } finally { setOcupado(false); }
    }
    async function prueba() {
        const primero = propuesta.find((c) => marcados[c.clave]);
        setOcupado(true); setAviso(null);
        try {
            const r = manejar(await oficialRecordatorioPrueba(token, { caso, clave: primero?.clave, correo_prueba: correoPrueba }));
            setAviso(r?.success
                ? { tipo: 'ok', texto: `Prueba del caso ${caso} enviada (${caso === 'C' ? correoPrueba : 'número de control'}). Revísala antes de aprobar.` }
                : { tipo: 'error', texto: r?.error || r?.resultado?.detalle || 'La prueba falló' });
            await recargar();
        } finally { setOcupado(false); }
    }

    if (!datos) return <><Aviso aviso={aviso} /><p className="text-zinc-400">Cargando recordatorios…</p></>;
    return (
        <section className="flex flex-col gap-4">
            <p className="rounded-xl bg-zinc-900 border border-zinc-800 px-4 py-3 text-sm text-zinc-300">
                A cada cliente se le recuerda <b>una sola vez</b> que confirme sus datos. No se le recuerda a quien ya respondió, canceló o tiene boletas retenidas.
                Solo sale con el interruptor activo y entre 8:00 a. m. y 7:00 p. m.{' '}
                {!datos.en_horario && <b className="text-amber-300">Ahora está fuera de horario.</b>}
                {datos.efecto?.recordados > 0 && <> · Recordados: <b>{datos.efecto.recordados}</b>, respondieron después: <b>{datos.efecto.respondieron_despues}</b> ({pct(datos.efecto.respondieron_despues, datos.efecto.recordados)}).</>}
            </p>
            <div className="flex gap-2 flex-wrap">
                {Object.entries(CASOS).map(([k, [t]]) => (
                    <button key={k} type="button" onClick={() => { setCaso(k); setRevision(null); setAviso(null); }}
                        className={`px-4 py-2 rounded-full text-sm font-bold ${caso === k ? 'bg-amber-400 text-zinc-950' : 'bg-zinc-800 text-zinc-300'}`}>
                        {t} ({datos.conteo[k]}) {datos.pruebas_ok[k] ? '✓' : '○'}
                    </button>
                ))}
            </div>
            <p className="text-xs text-zinc-400">{CASOS[caso][1]} {datos.pruebas_ok[caso] ? '✓ Prueba hecha.' : '○ Falta la prueba de este caso.'}
                {caso === 'B' && !datos.flow_ns_oficial_recordatorio && <b className="text-amber-300"> Falta configurar la plantilla de recordatorio (flow) en ManyChat.</b>}</p>
            <Aviso aviso={aviso} />

            {esAdmin && (
                <div className="flex gap-2 flex-wrap items-center text-sm">
                    <span className="text-zinc-400">Prueba del caso {caso}{caso === 'B' ? ' (con los datos del primer cliente marcado)' : ''}:</span>
                    {caso === 'C' && <input value={correoPrueba} onChange={(e) => setCorreoPrueba(e.target.value.trim())} placeholder="correo de prueba" className={`${campo} w-56`} />}
                    <button type="button" disabled={ocupado || (caso === 'C' && !correoPrueba)} onClick={prueba} className={`${boton} bg-zinc-800 text-white`}>
                        {caso === 'C' ? '📧 al correo de prueba' : '📲 al número de control'}</button>
                </div>
            )}

            {propuesta.length === 0 ? <p className="text-zinc-400 text-sm">No hay clientes para recordar en el caso {caso} en este momento.</p> : (
                <>
                    <div className="overflow-x-auto rounded-xl border border-zinc-800 max-h-[24rem]">
                        <table className="w-full text-sm">
                            <thead className="bg-zinc-900 text-zinc-400 text-left sticky top-0">
                                <tr>
                                    <th className="px-3 py-2"><input type="checkbox" checked={elegidos.length === propuesta.length}
                                        onChange={(e) => setMarcados(Object.fromEntries(propuesta.map((c) => [c.clave, e.target.checked])))} /></th>
                                    <th className="px-3 py-2">Cliente</th><th className="px-3 py-2">Boletas</th><th className="px-3 py-2">Destino</th>
                                </tr>
                            </thead>
                            <tbody>
                                {propuesta.map((c) => {
                                    const p = verificacion?.revision?.find((x) => x.clave === c.clave)?.problemas || [];
                                    return (
                                        <tr key={c.clave} className={`border-t border-zinc-800 align-top ${p.length ? 'bg-red-500/10' : ''}`}>
                                            <td className="px-3 py-2"><input type="checkbox" checked={!!marcados[c.clave]} onChange={(e) => setMarcados((m) => ({ ...m, [c.clave]: e.target.checked }))} /></td>
                                            <td className="px-3 py-2"><div className="font-semibold text-white">{c.nombre}</div><div className="text-xs text-zinc-500">{(c.sedes || []).join(', ')}</div>
                                                {p.map((x) => <div key={x} className="text-xs text-red-300">⚠ {x}</div>)}</td>
                                            <td className="px-3 py-2"><Boletas numeros={c.numeros} onVer={onVer} /></td>
                                            <td className="px-3 py-2 text-xs break-all">{c.destino}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                    <div className="rounded-2xl border-2 border-amber-400/60 bg-amber-400/5 p-4 flex flex-col gap-3">
                        <p className="font-bold">Paso 1 · Verificación del servidor ({elegidos.length} clientes)</p>
                        <button type="button" disabled={ocupado || !elegidos.length} onClick={revisar} className={`${boton} bg-amber-400 text-zinc-950 self-start`}>Verificar lista</button>
                        {verificacion?.success && <p className="text-emerald-300 text-sm">✓ Los {verificacion.clientes} clientes pasaron la verificación.</p>}
                        {problemas.length > 0 && <p className="text-red-300 text-sm">✗ {problemas.length} cliente(s) con problemas. Desmárcalos y verifica otra vez.</p>}
                        {verificacion?.success && (esAdmin ? (
                            <>
                                <p className="font-bold mt-2">Paso 2 · Aprobar la tanda</p>
                                <div className="flex gap-2 flex-wrap items-center">
                                    <input value={confirmacion} onChange={(e) => setConfirmacion(e.target.value.replace(/\D/g, ''))} inputMode="numeric"
                                        placeholder={`Escribe ${elegidos.length} para confirmar`} className={`${campo} w-56`} />
                                    <CampoCodigo valor={codigo} onCambio={setCodigo} />
                                    <button type="button" disabled={ocupado || confirmacion !== String(elegidos.length) || codigo.length !== 6} onClick={aprobar}
                                        className={`${boton} bg-emerald-500 text-zinc-950`}>Aprobar tanda de {elegidos.length} clientes</button>
                                </div>
                            </>
                        ) : <p className="text-xs text-zinc-400">Solo un administrador puede aprobar.</p>)}
                    </div>
                </>
            )}

            <h3 className="font-bold mt-2">Tandas de recordatorios</h3>
            {datos.tandas.length === 0 ? <p className="text-zinc-400 text-sm">Todavía no hay tandas.</p>
                : datos.tandas.map((t) => <TandaRec key={t.id} token={token} t={t} esAdmin={esAdmin} manejar={manejar} onCambio={recargar} />)}
        </section>
    );
}

export default function BoletasOficiales({ token, rol, manejar, onAmpliar }) {
    const [r, setR] = useState(null);
    const [vista, setVista] = useState('resumen');
    const [loteNuevo, setLoteNuevo] = useState(null);
    const [aviso, setAviso] = useState(null);
    const esAdmin = rol === 'ADMIN';

    const cargar = useCallback(async () => {
        const res = manejar(await oficialResumen(token));
        if (res?.success) setR(res); else setAviso({ tipo: 'error', texto: res?.error || 'No se pudo cargar el resumen' });
    }, [token, manejar]);
    useEffect(() => {
        let vivo = true;
        oficialResumen(token).then((res) => {
            if (!vivo) return;
            if (manejar(res)?.success) setR(res); else setAviso({ tipo: 'error', texto: res?.error || 'No se pudo cargar el resumen' });
        });
        return () => { vivo = false; };
    }, [token, manejar]);

    const ver = useCallback(async (n, shaEsperado) => {
        try {
            const img = await oficialImagen(token, n);
            if (shaEsperado && img.sha256 !== shaEsperado) {
                setAviso({ tipo: 'error', texto: `✗ La imagen de la boleta ${n3(n)} NO coincide con la oficial cargada. No la envíes y avisa.` });
            }
            onAmpliar(img.url);
        } catch { setAviso({ tipo: 'error', texto: `No se pudo abrir la boleta ${n3(n)}` }); }
    }, [token, onAmpliar]);

    if (!r) return <><Aviso aviso={aviso} /><p className="text-zinc-400">Cargando boletas oficiales…</p></>;
    const pestañas = [
        ['resumen', '📊 Resumen'], ['lotes', `📦 Lotes (${r.lotes.length})`], ['nuevo', '➕ Nuevo lote'],
        ['atender', `🆘 Por atender (${r.por_atender})`], ['recordatorios', '🔔 Recordatorios'], ['retenidas', `⏸ Retenidas (${r.retenidas})`],
    ];
    return (
        <div className="flex flex-col gap-5">
            <p className="rounded-xl bg-sky-500/10 border border-sky-500/40 px-4 py-3 text-sm text-sky-100">
                Boletas <b>oficiales</b> del sorteo del <b>29 de enero de 2027</b> (Resolución Edusuerte 103). Reemplazan a las anteriores, que ya no se pueden enviar.
            </p>
            <Interruptor token={token} r={r} esAdmin={esAdmin} manejar={manejar} onCambio={cargar} />
            <div className="flex gap-2 flex-wrap">
                {pestañas.map(([k, t]) => (
                    <button key={k} type="button" onClick={() => setVista(k)}
                        className={`px-4 py-2 rounded-full text-sm font-bold ${vista === k ? 'bg-white text-zinc-950' : 'bg-zinc-800 text-zinc-300'}`}>{t}</button>
                ))}
                <button type="button" onClick={cargar} className="px-3 py-2 rounded-full text-sm bg-zinc-900 text-zinc-400">↻ Actualizar</button>
            </div>
            <Aviso aviso={aviso} />
            {vista === 'resumen' && <><Resumen r={r} /><OficialesFaltantes token={token} r={r} esAdmin={esAdmin} manejar={manejar} onCambio={cargar} /></>}
            {vista === 'lotes' && <Lotes key={loteNuevo || 0} token={token} r={r} esAdmin={esAdmin} manejar={manejar} onVer={ver} onCambio={cargar} loteInicial={loteNuevo} />}
            {vista === 'nuevo' && <NuevoLote token={token} esAdmin={esAdmin} manejar={manejar} onVer={ver}
                onCreado={async (id) => { await cargar(); setLoteNuevo(id); setVista('lotes'); setAviso({ tipo: 'ok', texto: `Lote ${id} aprobado. Revísalo y envíalo desde aquí.` }); }} />}
            {vista === 'atender' && <PorAtender token={token} manejar={manejar} onVer={ver} onCambio={cargar} />}
            {vista === 'recordatorios' && <Recordatorios token={token} esAdmin={esAdmin} manejar={manejar} onVer={ver} />}
            {vista === 'retenidas' && <Retenidas token={token} esAdmin={esAdmin} manejar={manejar} onVer={ver} onCambio={cargar} />}
        </div>
    );
}
