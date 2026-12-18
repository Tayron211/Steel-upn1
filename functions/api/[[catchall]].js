/**
 * Cloudflare Pages Functions API Handler
 * Handles all /api/* requests 24/7 at the edge with Cloudflare D1 (Serverless SQLite)
 */
import { buildMasterExcelFromTemplate } from '../../src/utils/excelTemplateExporter';
import { 
  pushToExcel, 
  syncBidirectional,
  pullIfExcelChanged, 
  debugInspect, 
  ensureTables,
  getReservasSheetsList,
  appendReservationToExcel,
  deleteReservationFromExcel,
  pullReservationsFromExcel,
  getReservasSheetNameForDate,
  getAccess
} from '../../src/utils/onedriveGraphSync';

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'SAMEORIGIN',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      // Datos siempre frescos: los pollers dependen de ver los cambios al instante
      'Cache-Control': 'no-store'
    }
  });
}

function normalizeDay(day) {
  if (!day) return '';
  return day.trim().toUpperCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function cleanFormula(val) {
  if (val === null || val === undefined) return '';
  const s = String(val).trim();
  const up = s.toUpperCase();
  if (
    up.includes('#N/D') ||
    up.includes('#N/A') ||
    up.includes('#VALOR') ||
    up.includes('#REF!') ||
    up === '#' ||
    up === 'NULL' ||
    up === 'UNDEFINED'
  ) {
    return '';
  }
  return s;
}

function mapTicket(t) {
  return {
    id: t.id,
    periodo: t.periodo,
    fecha: t.fecha,
    dia: t.dia,
    horaReporte: t.hora_reporte,
    rango: t.rango,
    ambiente: t.ambiente,
    piso: t.piso,
    pabellon: t.pabellon,
    tipoSolicitud: t.tipo_solicitud,
    estado: t.estado,
    usuario: t.usuario || (String(t.descripcion_solucion || '').toUpperCase().includes('ALUMNO') ? 'ALUMNO' : 'DOCENTE'),
    descripcionSolucion: t.descripcion_solucion,
    responsable: t.responsable,
    firmaEntrega: t.firma_entrega || null,
    firmaRecepcion: t.firma_recepcion || null,
    firmaDevolucion: t.firma_devolucion || null,
    entregadoPor: t.entregado_por || null,
    recibidoPor: t.recibido_por || null,
    fechaFirma: t.fecha_firma || null,
    fechaDevolucion: t.fecha_devolucion || null
  };
}

// El push a Excel lee todas las tablas de D1. Con escrituras seguidas (ronda de
// asistencia) cada 30 s se agotaba el límite diario de filas leídas. 2 minutos
// mantiene el Excel razonablemente al día con una fracción de las lecturas.
const SYNC_THROTTLE_MS = 120000;

// Columnas ya verificadas y creadas permanentemente en D1
function ensureTicketColumns(db) {
  return Promise.resolve();
}

async function ensureUsersTable(db) {
  if (!db) return;
  try {
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS app_users (
        username TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'asistente',
        password TEXT,
        pabellon TEXT DEFAULT '',
        pisos TEXT DEFAULT '[]',
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      )
    `).run();

    const count = await db.prepare("SELECT COUNT(*) as c FROM app_users").first();
    if (!count || count.c === 0) {
      const baseUsers = [
        ['tsalinas', 'TAYRON SALINAS', 'admin', '1234', '', '[]'],
        ['apascual', 'ALESSANDRO PASCUAL ROMERO', 'admin', '1234', '', '[]'],
        ['admin', 'TAYRON SALINAS', 'admin', '210391', '', '[]'],
        ['apalomino', 'ANTHONY PALOMINO', 'asistente', '1234', '', '[]'],
        ['jmiranda', 'JOSÉ CARLOS MIRANDA ROSALES', 'asistente', '1234', '', '[]'],
        ['fvillafan', 'FRANCISCO ALONSO VILLAFAN COLONIA', 'asistente', '1234', '', '[]'],
        ['jbenites', 'JAVIER ALEXANDER BENITES ALBAN', 'asistente', '1234', '', '[]'],
        ['jgallardo', 'JAEL ZULEMA GALLARDO CARRANZA', 'asistente', '1234', '', '[]'],
        ['evelasquez', 'EDUARDO ANTONIO VELASQUEZ CARRION', 'asistente', '1234', '', '[]'],
        ['jflores', 'JUNIOR MARINO FLORES PUMACAYO', 'asistente', '1234', '', '[]'],
        ['dhusarez', 'DAVID SAMUEL HUSAREZ CABRERA', 'asistente', '1234', '', '[]'],
        ['jvivar', 'JANETH VIVAR PEREZ', 'asistente', '1234', '', '[]']
      ];
      for (const u of baseUsers) {
        await db.prepare(`
          INSERT OR IGNORE INTO app_users (username, name, role, password, pabellon, pisos)
          VALUES (?, ?, ?, ?, ?, ?)
        `).bind(u[0], u[1], u[2], u[3], u[4], u[5]).run();
      }
    } else {
      // Garantizar que los administradores clave sigan existiendo y tengan rol admin
      await db.prepare(`
        INSERT OR IGNORE INTO app_users (username, name, role, password, pabellon, pisos)
        VALUES ('tsalinas', 'TAYRON SALINAS', 'admin', '1234', '', '[]'),
               ('apascual', 'ALESSANDRO PASCUAL ROMERO', 'admin', '1234', '', '[]'),
               ('admin', 'TAYRON SALINAS', 'admin', '210391', '', '[]')
      `).run();
      await db.prepare("UPDATE app_users SET role = 'admin' WHERE username IN ('tsalinas', 'apascual', 'admin')").run();
    }
  } catch (e) {
    console.error('ensureUsersTable error:', e);
  }
}

export async function onRequest(context) {
  const { request, env } = context;
  const response = await handleApiRequest(context);
  try {
    const p = new URL(request.url).pathname;
    const m = request.method;
    // Cada cambio (POST/PUT/DELETE) marca la BD como sucia y dispara la sincronización con OneDrive
    // como máximo una vez cada 30 s (throttle): evita agotar el límite diario de lecturas de filas de D1
    if (
      response.ok &&
      (m === 'POST' || m === 'PUT' || m === 'DELETE') &&
      p.startsWith('/api/') &&
      !p.startsWith('/api/onedrive/')
    ) {
      context.waitUntil(
        (async () => {
          try {
            const db = env.DB;
            await ensureTables(db);
            const nowMs = String(Date.now());
            const prevDirtyRow = await db.prepare("SELECT v FROM onedrive_state WHERE k = 'dirty'").first();
            const wasClean = !prevDirtyRow || prevDirtyRow.v !== '1';
            let onlySheet = null;
            let changedAttendanceRow = null;
            if (p.includes('/attendance')) {
              onlySheet = 'asistencia';
              const attMatch = p.match(/^\/api\/attendance\/([^/]+)$/);
              if (attMatch && m === 'PUT' && wasClean) {
                changedAttendanceRow = await db.prepare(
                  'SELECT nrc, dia, aula, hora_inicio_real, hora_final_real, asistencia, puntualidad, observacion FROM asistencia WHERE id = ?'
                ).bind(attMatch[1]).first();
              }
            } else if (p.includes('/reservations') || p.includes('/reservas')) onlySheet = 'reservas';
            else if (p.includes('/tickets') || p.includes('/atenciones')) onlySheet = 'tickets';
            else if (p.includes('/manual-sheets')) onlySheet = 'manuales';

            await db.prepare("INSERT OR REPLACE INTO onedrive_state (k, v) VALUES ('dirty', '1')").run();
            await db.prepare("INSERT OR REPLACE INTO onedrive_state (k, v) VALUES ('last_write_ts', ?)").bind(nowMs).run();
            if (onlySheet) {
              const prevSheetsRow = await db.prepare("SELECT v FROM onedrive_state WHERE k = 'dirty_sheets'").first();
              const sheetSet = new Set(String(prevSheetsRow?.v || '').split(',').map(s => s.trim()).filter(Boolean));
              sheetSet.add(onlySheet);
              await db.prepare("INSERT OR REPLACE INTO onedrive_state (k, v) VALUES ('dirty_sheets', ?)").bind(Array.from(sheetSet).join(',')).run();
            }
            await pushToExcel(db, { onlySheet, changedAttendanceRow });
          } catch (err) {
            console.error('Auto sync to OneDrive error:', err);
          }
        })()
      );
    }
  } catch (_) {}
  return response;
}

async function handleApiRequest(context) {
  const { request, env } = context;
  const db = env.DB;

  // Deja listos índices/tablas de apoyo (memorizado por isolate). No debe romper
  // la API si algo falla: las optimizaciones son opcionales.
  try { await ensureTables(db); } catch (_) {}

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'SAMEORIGIN',
        'Referrer-Policy': 'strict-origin-when-cross-origin'
      }
    });
  }

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  const method = request.method;

  try {
    // -------------------------------------------------------------
    // 0. USERS & ASSISTANTS: /api/users & /api/assistants
    // -------------------------------------------------------------
    if (path === '/api/users' && method === 'GET') {
      await ensureUsersTable(db);
      const rows = await db.prepare("SELECT username, name, role, CASE WHEN role = 'admin' THEN '' ELSE COALESCE(password, '') END AS password, pabellon, pisos, updated_at FROM app_users ORDER BY CASE WHEN role = 'admin' THEN 0 ELSE 1 END, name ASC").all();
      const mapped = (rows?.results || []).map(r => ({
        ...r,
        pisos: (() => { try { return JSON.parse(r.pisos || '[]'); } catch (_) { return []; } })()
      }));
      return json({ success: true, count: mapped.length, data: mapped });
    }

    if (path === '/api/users' && method === 'POST') {
      await ensureUsersTable(db);
      const body = await request.json();
      const username = String(body.username || '').trim().toLowerCase();
      const name = String(body.name || '').trim().toUpperCase();
      const role = body.role === 'admin' ? 'admin' : 'asistente';
      const password = String(body.password || '1234').trim();
      const pabellon = String(body.pabellon || '').trim();
      const pisos = JSON.stringify(Array.isArray(body.pisos) ? body.pisos : []);
      if (!username || !name) {
        return json({ success: false, message: 'Usuario y Nombre son requeridos' }, 400);
      }
      await db.prepare(`
        INSERT INTO app_users (username, name, role, password, pabellon, pisos, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(username) DO UPDATE SET
          name = excluded.name,
          role = excluded.role,
          password = CASE WHEN excluded.password != '' THEN excluded.password ELSE app_users.password END,
          pabellon = excluded.pabellon,
          pisos = excluded.pisos,
          updated_at = datetime('now')
      `).bind(username, name, role, password, pabellon, pisos).run();
      return json({ success: true, data: { username, name, role, pabellon, pisos: JSON.parse(pisos) } });
    }

    const userAssignMatch = path.match(/^\/api\/users\/([^/]+)\/assignment$/);
    if (userAssignMatch && (method === 'PUT' || method === 'POST')) {
      await ensureUsersTable(db);
      const username = decodeURIComponent(userAssignMatch[1]).trim().toLowerCase();
      const body = await request.json();
      const pabellon = String(body.pabellon || '').trim();
      const pisos = JSON.stringify(Array.isArray(body.pisos) ? body.pisos : []);
      
      await db.prepare(`
        INSERT INTO app_users (username, name, role, password, pabellon, pisos, updated_at)
        VALUES (?, ?, 'asistente', '1234', ?, ?, datetime('now'))
        ON CONFLICT(username) DO UPDATE SET
          pabellon = excluded.pabellon,
          pisos = excluded.pisos,
          updated_at = datetime('now')
      `).bind(username, username.toUpperCase(), pabellon, pisos).run();

      return json({ success: true, username, pabellon, pisos: JSON.parse(pisos) });
    }

    const userPasswordMatch = path.match(/^\/api\/users\/([^/]+)\/password$/);
    if (userPasswordMatch && (method === 'PUT' || method === 'POST')) {
      await ensureUsersTable(db);
      const username = decodeURIComponent(userPasswordMatch[1]).trim().toLowerCase();
      if (['tsalinas', 'apascual', 'admin'].includes(username)) {
        return json({ success: false, message: 'No se puede cambiar la contraseña de un administrador raíz desde aquí' }, 400);
      }
      const body = await request.json();
      const password = String(body.password || '').trim();
      const name = String(body.name || username).trim().toUpperCase();
      if (!password || password.length < 3) {
        return json({ success: false, message: 'La contraseña debe tener al menos 3 caracteres' }, 400);
      }
      await db.prepare(`
        INSERT INTO app_users (username, name, role, password, pabellon, pisos, updated_at)
        VALUES (?, ?, 'asistente', ?, '', '[]', datetime('now'))
        ON CONFLICT(username) DO UPDATE SET
          password = excluded.password,
          updated_at = datetime('now')
      `).bind(username, name, password).run();
      return json({ success: true, username });
    }

    const userDeleteMatch = path.match(/^\/api\/users\/([^/]+)$/);
    if (userDeleteMatch && method === 'DELETE') {
      await ensureUsersTable(db);
      const username = decodeURIComponent(userDeleteMatch[1]).trim().toLowerCase();
      if (['tsalinas', 'apascual', 'admin'].includes(username)) {
        return json({ success: false, message: 'No se puede eliminar un administrador raíz' }, 400);
      }
      await db.prepare("DELETE FROM app_users WHERE LOWER(username) = ?").bind(username).run();
      return json({ success: true, deleted: username });
    }

    if (path === '/api/assistants' && method === 'GET') {
      const officialList = [
        'ANTHONY PALOMINO',
        'TAYRON SALINAS',
        'ALESSANDRO PASCUAL',
        'FRANCISCO VILLAFAN',
        'JOSE MIRANDA',
        'JAEL GALLARDO',
        'JANETH VIVAR PEREZ'
      ];
      return json({ success: true, count: officialList.length, data: officialList });
    }

    // -------------------------------------------------------------
    // 1. ATTENDANCE: /api/attendance
    // -------------------------------------------------------------
    if (path === '/api/attendance' && method === 'GET') {
      const dia = url.searchParams.get('dia');
      const pabellon = url.searchParams.get('pabellon');
      const piso = url.searchParams.get('piso');
      const hora = url.searchParams.get('hora');
      const horaDesde = url.searchParams.get('hora_desde');
      const search = url.searchParams.get('search');
      const nrc = url.searchParams.get('nrc');

      let query = 'SELECT * FROM asistencia WHERE 1=1';
      const params = [];

      if (dia) {
        const normD = normalizeDay(dia);
        query += ' AND (dia = ? OR dia LIKE ?)';
        params.push(normD, `${normD}%`);
      }
      if (pabellon) {
        query += ' AND (UPPER(piso_pabellon) LIKE ? OR UPPER(aula) LIKE ?)';
        params.push(`%- ${pabellon.toUpperCase()}%`, `${pabellon.toUpperCase()}%`);
      }
      if (piso) {
        const pisoItems = piso.split(',').map(p => p.trim()).filter(Boolean);
        const orClauses = [];
        for (const item of pisoItems) {
          const pUpper = item.toUpperCase();
          if (pUpper.includes('SOT')) {
            orClauses.push("(UPPER(piso_pabellon) LIKE '%SOT%' OR UPPER(piso_pabellon) LIKE '%SÓT%' OR UPPER(aula) LIKE 'AS%')");
          } else {
            const digit = pUpper.includes('1') || pUpper.includes('PRIMER') ? '1' :
                          pUpper.includes('2') || pUpper.includes('SEGUNDO') ? '2' :
                          pUpper.includes('3') || pUpper.includes('TERCER') ? '3' :
                          pUpper.includes('4') || pUpper.includes('CUARTO') ? '4' :
                          pUpper.includes('5') || pUpper.includes('QUINTO') ? '5' : '';
            if (digit) {
              orClauses.push(`(UPPER(piso_pabellon) LIKE ? OR UPPER(piso_pabellon) LIKE ? OR UPPER(piso_pabellon) LIKE ? OR UPPER(piso_pabellon) LIKE ? OR UPPER(aula) LIKE ? OR UPPER(aula) LIKE ? OR UPPER(aula) LIKE ? OR UPPER(aula) LIKE ?)`);
              params.push(`%${digit}ER%`, `%${digit}DO%`, `%${digit}TO%`, `%PISO ${digit}%`, `_${digit}__%`, `_${digit}_%`, `A-${digit}%`, `B-${digit}%`);
            } else {
              orClauses.push('UPPER(piso_pabellon) LIKE ?');
              params.push(`%${pUpper}%`);
            }
          }
        }
        if (orClauses.length > 0) {
          query += ` AND (${orClauses.join(' OR ')})`;
        }
      }
      if (hora) {
        query += ' AND hora_inicio_prog = ?';
        params.push(hora);
      } else if (horaDesde) {
        query += ' AND hora_inicio_prog >= ?';
        params.push(horaDesde);
      }
      if (nrc) {
        query += ' AND (nrc = ? OR CAST(nrc AS TEXT) = ? OR CAST(nrc AS TEXT) LIKE ?)';
        params.push(nrc, nrc, `%${nrc}%`);
      }
      const docenteParam = url.searchParams.get('docente');
      const codDocParam = url.searchParams.get('codigo_docente');
      if (codDocParam && docenteParam) {
        query += ' AND (codigo_docente = ? OR UPPER(TRIM(docente)) = UPPER(TRIM(?)))';
        params.push(codDocParam, docenteParam);
      } else if (docenteParam) {
        query += ' AND UPPER(TRIM(docente)) = UPPER(TRIM(?))';
        params.push(docenteParam);
      } else if (codDocParam) {
        query += ' AND codigo_docente = ?';
        params.push(codDocParam);
      }
      if (search) {
        query += ' AND (LOWER(docente) LIKE ? OR LOWER(curso) LIKE ? OR LOWER(aula) LIKE ? OR LOWER(carrera) LIKE ? OR CAST(nrc AS TEXT) LIKE ?)';
        const s = `%${search.toLowerCase()}%`;
        params.push(s, s, s, s, s);
      }

      query += ' ORDER BY hora_inicio_prog ASC, aula ASC';

      const stmt = db.prepare(query);
      const { results } = params.length > 0 ? await stmt.bind(...params).all() : await stmt.all();

      const mapped = results.map(r => ({
        id: r.id,
        pisoPabellon: cleanFormula(r.piso_pabellon),
        sede: cleanFormula(r.sede),
        periodo: cleanFormula(r.periodo),
        dia: r.dia,
        horaInicioProg: r.hora_inicio_prog,
        horaFinalProg: r.hora_final_prog,
        aula: cleanFormula(r.aula),
        nrc: cleanFormula(r.nrc),
        listaCruzada: cleanFormula(r.lista_cruzada),
        codigoDocente: cleanFormula(r.codigo_docente),
        docente: cleanFormula(r.docente),
        curso: cleanFormula(r.curso),
        carrera: cleanFormula(r.carrera),
        horaInicioReal: r.hora_inicio_real,
        horaFinalReal: r.hora_final_real,
        asistencia: r.asistencia,
        puntualidad: r.puntualidad,
        observacion: cleanFormula(r.observacion),
        real: r.real_horas,
        ciclo: r.ciclo
      }));

      return json({ success: true, count: mapped.length, data: mapped });
    }

    // PUT /api/attendance/:id
    const attendanceMatch = path.match(/^\/api\/attendance\/([^/]+)$/);
    if (attendanceMatch && method === 'PUT') {
      const id = attendanceMatch[1];
      const body = await request.json();

      const fields = [];
      const values = [];

      if ('asistencia' in body) { fields.push('asistencia = ?'); values.push(body.asistencia); }
      if ('puntualidad' in body) { fields.push('puntualidad = ?'); values.push(body.puntualidad); }
      if ('horaInicioReal' in body) { fields.push('hora_inicio_real = ?'); values.push(body.horaInicioReal); }
      if ('horaFinalReal' in body) { fields.push('hora_final_real = ?'); values.push(body.horaFinalReal); }
      if ('observacion' in body) { fields.push('observacion = ?'); values.push(body.observacion); }
      if ('docente' in body) { fields.push('docente = ?'); values.push(body.docente); }

      if (fields.length > 0) {
        fields.push("updated_at = datetime('now')");
        values.push(id);
        const updateSql = `UPDATE asistencia SET ${fields.join(', ')} WHERE id = ?`;
        await db.prepare(updateSql).bind(...values).run();
      }

      const updated = await db.prepare('SELECT * FROM asistencia WHERE id = ?').bind(id).first();
      return json({ success: true, data: updated });
    }

    // POST /api/attendance/reset-future (Limpia marcas obsoletas/ficticias de días posteriores al actual)
    if (path === '/api/attendance/reset-future' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const targetDays = body.days || ['MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO', 'DOMINGO'];
      let changes = 0;
      for (const d of targetDays) {
        const normD = normalizeDay(d);
        const res = await db.prepare(`
          UPDATE asistencia 
          SET asistencia = 'PENDIENTE', puntualidad = '-', hora_inicio_real = '', hora_final_real = '', updated_at = datetime('now')
          WHERE (dia = ? OR dia LIKE ?)
        `).bind(normD, `${normD}%`).run();
        changes += res.meta?.changes || 0;
      }
      return json({ success: true, message: `Se limpiaron ${changes} registros a PENDIENTE para los días especificados.`, resetCount: changes });
    }

    // POST /api/attendance/clear-columns (Limpia las 5 columnas: HORA INICIO REAL, HORA FINAL REAL, ASISTENCIA, PUNTUALIDAD, OBSERVACIÓN)
    if (path === '/api/attendance/clear-columns' && method === 'POST') {
      const res = await db.prepare(`
        UPDATE asistencia 
        SET asistencia = 'PENDIENTE', 
            puntualidad = '-', 
            hora_inicio_real = '', 
            hora_final_real = '', 
            observacion = '', 
            updated_at = datetime('now')
      `).run();
      const changes = res.meta?.changes || 0;
      return json({ 
        success: true, 
        message: `Se limpiaron las 5 columnas de asistencia para ${changes} registros.`, 
        changes 
      });
    }

    // -------------------------------------------------------------
    // 2. TICKETS / PRÉSTAMOS: /api/tickets
    // -------------------------------------------------------------
    if (path.startsWith('/api/tickets')) {
      await ensureTicketColumns(db);
    }

    if (path === '/api/tickets' && method === 'GET') {
      const estado = url.searchParams.get('estado');
      const activeOnly = url.searchParams.get('active') === '1';
      if (url.searchParams.get('count') === '1') {
        // Solo devuelve el número, sin traer todas las filas al cliente (contador del header)
        let csql = "SELECT COUNT(*) AS c FROM tickets WHERE (periodo IS NULL OR periodo != '2026-1')";
        const cparams = [];
        if (activeOnly || estado === 'PENDIENTE') {
          csql += " AND TRIM(COALESCE(estado, '')) IN ('PENDIENTE', 'EN PROCESO')";
        } else if (estado) {
          csql += ' AND estado = ?';
          cparams.push(estado);
        }
        const cr = cparams.length > 0 ? await db.prepare(csql).bind(...cparams).all() : await db.prepare(csql).all();
        return json({ success: true, count: cr.results && cr.results[0] ? Number(cr.results[0].c) : 0 });
      }
      let sql = "SELECT * FROM tickets WHERE (periodo IS NULL OR periodo != '2026-1')";
      const params = [];
      if (estado) {
        sql += ' AND estado = ?';
        params.push(estado);
      }
      sql += ' ORDER BY created_at DESC';

      const stmt = db.prepare(sql);
      const { results } = params.length > 0 ? await stmt.bind(...params).all() : await stmt.all();

      const mapped = results.map(mapTicket);

      return json({ success: true, count: mapped.length, data: mapped });
    }

    if (path === '/api/tickets/clear-concluded' && method === 'POST') {
      await db.prepare("DELETE FROM tickets WHERE estado = 'ATENDIDO' OR estado = 'DEVUELTO' OR periodo = '2026-1'").run();
      return json({ success: true, message: 'Devoluciones eliminadas exitosamente' });
    }

    // Un solo ticket: lo usa el modal de firmas para no releer toda la tabla
    const ticketMatch = path.match(/^\/api\/tickets\/([^/]+)$/);
    if (ticketMatch && method === 'GET') {
      const t = await db.prepare('SELECT * FROM tickets WHERE id = ?').bind(ticketMatch[1]).first();
      if (!t) return json({ success: false, error: 'Ticket no encontrado' }, 404);
      return json({ success: true, data: mapTicket(t) });
    }

    if (path === '/api/tickets' && method === 'POST') {
      const body = await request.json();
      const id = `ticket_new_${Date.now()}`;
      const now = new Date();
      const fecha = body.fecha || now.toISOString().split('T')[0];
      const days = ['DOMINGO', 'LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'];
      const dia = body.dia || days[now.getDay()];
      const horaReporte = body.horaReporte || body.hora_reporte || now.toTimeString().slice(0, 5);
      const inferredUsuario = body.usuario
        ? String(body.usuario).toUpperCase().trim()
        : String(body.descripcionSolucion || '').toUpperCase().includes('ALUMNO')
          ? 'ALUMNO'
          : 'DOCENTE';

      const ins = {
        id,
        periodo: '226434',
        fecha,
        dia,
        hora_reporte: horaReporte,
        rango: body.rango || '',
        ambiente: body.ambiente || '',
        piso: body.piso || '',
        pabellon: body.pabellon || '',
        tipo_solicitud: body.tipoSolicitud || body.tipo_solicitud || 'PROYECTOR',
        estado: body.estado || 'EN PROCESO',
        usuario: inferredUsuario,
        descripcion_solucion: body.descripcionSolucion || body.descripcion_solucion || '',
        responsable: body.responsable || 'OPERACIONES SEDE',
        firma_entrega: body.firmaEntrega || null,
        firma_recepcion: body.firmaRecepcion || null,
        entregado_por: body.entregadoPor || null,
        recibido_por: body.recibidoPor || null,
        fecha_firma: body.fechaFirma || (body.firmaEntrega || body.firmaRecepcion ? now.toISOString() : null)
      };

      await db.prepare(`
        INSERT INTO tickets (
          id, periodo, fecha, dia, hora_reporte, rango, ambiente, piso, pabellon, 
          tipo_solicitud, estado, usuario, descripcion_solucion, responsable,
          firma_entrega, firma_recepcion, entregado_por, recibido_por, fecha_firma,
          created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `).bind(
        ins.id, ins.periodo, ins.fecha, ins.dia, ins.hora_reporte,
        ins.rango, ins.ambiente, ins.piso, ins.pabellon, ins.tipo_solicitud,
        ins.estado, ins.usuario, ins.descripcion_solucion, ins.responsable,
        ins.firma_entrega, ins.firma_recepcion, ins.entregado_por, ins.recibido_por, ins.fecha_firma
      ).run();

      const created = {
        id: ins.id,
        periodo: ins.periodo,
        fecha: ins.fecha,
        dia: ins.dia,
        horaReporte: ins.hora_reporte,
        rango: ins.rango,
        ambiente: ins.ambiente,
        piso: ins.piso,
        pabellon: ins.pabellon,
        tipoSolicitud: ins.tipo_solicitud,
        estado: ins.estado,
        usuario: ins.usuario,
        descripcionSolucion: ins.descripcion_solucion,
        responsable: ins.responsable,
        firmaEntrega: ins.firma_entrega,
        firmaRecepcion: ins.firma_recepcion,
        entregadoPor: ins.entregado_por,
        recibidoPor: ins.recibido_por,
        fechaFirma: ins.fecha_firma
      };

      return json({ success: true, data: created });
    }

    if (ticketMatch && method === 'PUT') {
      const id = ticketMatch[1];
      const body = await request.json();
      const fields = [];
      const values = [];

      if ('estado' in body) { fields.push('estado = ?'); values.push(body.estado); }
      if ('descripcionSolucion' in body) { fields.push('descripcion_solucion = ?'); values.push(body.descripcionSolucion); }
      if ('responsable' in body) { fields.push('responsable = ?'); values.push(body.responsable); }
      if ('firmaEntrega' in body) { fields.push('firma_entrega = ?'); values.push(body.firmaEntrega); }
      if ('firmaRecepcion' in body) { fields.push('firma_recepcion = ?'); values.push(body.firmaRecepcion); }
      if ('firmaDevolucion' in body) { fields.push('firma_devolucion = ?'); values.push(body.firmaDevolucion); }
      if ('entregadoPor' in body) { fields.push('entregado_por = ?'); values.push(body.entregadoPor); }
      if ('recibidoPor' in body) { fields.push('recibido_por = ?'); values.push(body.recibidoPor); }
      if ('fechaFirma' in body) { fields.push('fecha_firma = ?'); values.push(body.fechaFirma); }
      if ('fechaDevolucion' in body) { fields.push('fecha_devolucion = ?'); values.push(body.fechaDevolucion); }

      if (fields.length > 0) {
        fields.push("updated_at = datetime('now')");
        values.push(id);
        await db.prepare(`UPDATE tickets SET ${fields.join(', ')} WHERE id = ?`).bind(...values).run();
      }

      const updated = await db.prepare('SELECT * FROM tickets WHERE id = ?').bind(id).first();
      return json({ 
        success: true, 
        data: updated ? {
          id: updated.id,
          periodo: updated.periodo,
          fecha: updated.fecha,
          dia: updated.dia,
          horaReporte: updated.hora_reporte,
          rango: updated.rango,
          ambiente: updated.ambiente,
          piso: updated.piso,
          pabellon: updated.pabellon,
          tipoSolicitud: updated.tipo_solicitud,
          estado: updated.estado,
          descripcionSolucion: updated.descripcion_solucion,
          responsable: updated.responsable,
          firmaEntrega: updated.firma_entrega || null,
          firmaRecepcion: updated.firma_recepcion || null,
          firmaDevolucion: updated.firma_devolucion || null,
          entregadoPor: updated.entregado_por || null,
          recibidoPor: updated.recibido_por || null,
          fechaFirma: updated.fecha_firma || null,
          fechaDevolucion: updated.fecha_devolucion || null
        } : null 
      });
    }

    if (ticketMatch && method === 'DELETE') {
      const id = ticketMatch[1];
      await db.prepare('DELETE FROM tickets WHERE id = ?').bind(id).run();
      return json({ success: true, message: 'Ticket eliminado' });
    }

    // -------------------------------------------------------------
    // 3. ROOMS: /api/rooms
    // -------------------------------------------------------------
    if (path === '/api/rooms' && method === 'GET') {
      const { results } = await db.prepare(`
        SELECT * FROM ambientes 
        WHERE UPPER(COALESCE(tipo, '')) <> 'OFICINA'
          AND UPPER(COALESCE(nombre, '')) NOT LIKE '%OFICINA%'
          AND UPPER(TRIM(COALESCE(abrv, ''))) <> 'OFICINA'
        ORDER BY pabellon ASC, 
                 CASE 
                   WHEN piso LIKE '%SÓT%' OR piso LIKE '%SOT%' THEN 0
                   WHEN piso LIKE '%1%' OR piso LIKE '%PRIMER%' THEN 1
                   WHEN piso LIKE '%2%' OR piso LIKE '%SEGUNDO%' THEN 2
                   WHEN piso LIKE '%3%' OR piso LIKE '%TERCER%' THEN 3
                   WHEN piso LIKE '%4%' OR piso LIKE '%CUARTO%' THEN 4
                   WHEN piso LIKE '%5%' OR piso LIKE '%QUINTO%' THEN 5
                   ELSE 6
                 END ASC, 
                 abrv ASC
      `).all();
      return json({ success: true, count: results.length, data: results });
    }

    // -------------------------------------------------------------
    // 3.5 ASISTENTES Y RESPONSABLES: /api/assistants
    // -------------------------------------------------------------
    if (path === '/api/assistants' && method === 'GET') {
      // LISTA OFICIAL Y ÚNICA AUTORIZADA
      const officialList = [
        'ANTHONY PALOMINO',
        'TAYRON SALINAS',
        'ALESSANDRO PASCUAL',
        'FRANCISCO VILLAFAN',
        'JOSE MIRANDA',
        'JAEL GALLARDO',
        'JANETH VIVAR PEREZ'
      ];

      return json({ success: true, count: officialList.length, data: officialList });
    }

    // -------------------------------------------------------------
    // 4. MANUAL SHEETS: /api/manual-sheets
    // -------------------------------------------------------------
    if (path === '/api/manual-sheets' && method === 'GET') {
      // Limpiar automáticamente filas fantasma de plantilla vacía en Excel (#N/D y sin nrc/fecha)
      try {
        await db.prepare(`
          DELETE FROM hojas_manuales 
          WHERE (nrc IS NULL OR TRIM(nrc) = '') 
            AND (fecha IS NULL OR TRIM(fecha) = '') 
            AND (docente IS NULL OR TRIM(docente) = '' OR docente LIKE '%#N/D%' OR docente LIKE '%#N/A%')
        `).run();
      } catch (_) {}

      const { results } = await db.prepare(`
        SELECT * FROM hojas_manuales 
        WHERE (docente IS NOT NULL AND TRIM(docente) != '' AND docente NOT LIKE '%#N/D%' AND docente NOT LIKE '%#N/A%') 
           OR (nrc IS NOT NULL AND TRIM(nrc) != '') 
           OR (fecha IS NOT NULL AND TRIM(fecha) != '')
        ORDER BY codigo DESC, fecha DESC, id DESC
      `).all();

      const cleanedResults = results.map(r => ({
        ...r,
        docente: cleanFormula(r.docente),
        curso: cleanFormula(r.curso),
        carrera: cleanFormula(r.carrera),
        motivo: cleanFormula(r.motivo),
        asistente: cleanFormula(r.asistente),
        aula: cleanFormula(r.aula),
        nrc: cleanFormula(r.nrc),
        docente_reemplazo: cleanFormula(r.docente_reemplazo)
      }));

      return json({ success: true, count: cleanedResults.length, data: cleanedResults });
    }

    if (path === '/api/manual-sheets' && method === 'POST') {
      const body = await request.json();
      
      // Limpiar filas fantasma si las hubiera
      try {
        await db.prepare(`
          DELETE FROM hojas_manuales 
          WHERE (nrc IS NULL OR TRIM(nrc) = '') 
            AND (fecha IS NULL OR TRIM(fecha) = '') 
            AND (docente IS NULL OR TRIM(docente) = '' OR docente LIKE '%#N/D%' OR docente LIKE '%#N/A%')
        `).run();
      } catch (_) {}

      let codigo = (body.codigo || '').trim().toUpperCase().replace(/^LNI-/i, 'LN1-');
      if (codigo) {
        // Asegurar formato LN1-XXX
        const m = codigo.match(/^(?:LN\d*-)?(\d+)$/i);
        if (m) {
          codigo = `LN1-${m[1].padStart(3, '0')}`;
        }
        // Validación estricta: El código es ÚNICO e IRREPETIBLE entre hojas REALES
        const existing = await db.prepare(`
          SELECT id, codigo FROM hojas_manuales 
          WHERE UPPER(TRIM(REPLACE(codigo, 'LNI-', 'LN1-'))) = ?
            AND ((docente IS NOT NULL AND TRIM(docente) != '' AND docente NOT LIKE '%#N/D%' AND docente NOT LIKE '%#N/A%') 
                 OR (nrc IS NOT NULL AND TRIM(nrc) != '') 
                 OR (fecha IS NOT NULL AND TRIM(fecha) != ''))
        `).bind(codigo).first();

        if (existing) {
          return json({
            success: false,
            error: `El código "${codigo}" ya está registrado y no puede repetirse.`
          }, 409);
        }
      } else {
        // Siguiente código según el mayor LN1-XXX de hojas REALES
        const { results: codes } = await db.prepare(`
          SELECT codigo FROM hojas_manuales 
          WHERE (docente IS NOT NULL AND TRIM(docente) != '' AND docente NOT LIKE '%#N/D%' AND docente NOT LIKE '%#N/A%') 
             OR (nrc IS NOT NULL AND TRIM(nrc) != '') 
             OR (fecha IS NOT NULL AND TRIM(fecha) != '')
        `).all();
        const maxNum = (codes || []).reduce((max, r) => {
          const m = String(r.codigo || '').match(/LN\d*-(\d+)/i);
          const n = m ? parseInt(m[1], 10) : 0;
          return n > max ? n : max;
        }, 0);
        codigo = `LN1-${String(maxNum + 1).padStart(3, '0')}`;
      }

      const id = `manual_new_${Date.now()}`;
      const fecha = body.fecha || new Date().toISOString().split('T')[0];
      let motivo = String(body.motivo || 'DOCENTE SIN ACCESOS').trim();
      let suplente = String(body.docenteReemplazo || body.docente_reemplazo || '').trim().toUpperCase();
      if (!suplente) {
        const m = motivo.match(/REEMPLAZO\s*\(([^)]+)\)/i);
        if (m) suplente = m[1].trim().toUpperCase();
      }
      motivo = motivo.replace(/\s*\([^)]*\)\s*$/, '').trim();

      let carrera = String(body.carrera || '').trim();
      let curso = String(body.curso || '').trim();
      let docente = String(body.docente || '').trim();

      // Si carrera o datos clave vienen vacíos, resolver automáticamente desde la tabla asistencia por NRC o Curso
      if ((!carrera || !curso || !docente) && (body.nrc || curso)) {
        const cleanNrc = String(body.nrc || '').trim();
        const paddedNrc = cleanNrc ? cleanNrc.padStart(5, '0') : '';
        const unpaddedNrc = cleanNrc ? cleanNrc.replace(/^0+/, '') : '';
        const match = await db.prepare(`
          SELECT carrera, curso, docente FROM asistencia 
          WHERE (
            (? != '' AND (nrc = ? OR nrc = ? OR nrc = ? OR nrc LIKE ?))
            OR (? != '' AND UPPER(TRIM(curso)) = UPPER(TRIM(?)))
          ) AND carrera IS NOT NULL AND TRIM(carrera) != ''
          LIMIT 1
        `).bind(
          cleanNrc, cleanNrc, paddedNrc, unpaddedNrc, `%${cleanNrc}%`,
          curso, curso
        ).first();

        if (match) {
          if (!carrera && match.carrera) carrera = String(match.carrera).trim();
          if (!curso && match.curso) curso = String(match.curso).trim();
          if (!docente && match.docente) docente = String(match.docente).trim();
        }
      }

      await db.prepare(`
        INSERT INTO hojas_manuales (id, periodo, codigo, fecha, nrc, docente, curso, carrera, motivo, asistente, detalle, aula, hora_inicio, hora_fin, firma_docente, docente_reemplazo, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `).bind(
        id,
        body.periodo || '2026-2',
        codigo,
        fecha,
        body.nrc ? String(body.nrc) : '',
        docente,
        curso,
        carrera,
        motivo,
        body.asistente || 'OPERACIONES',
        body.detalle || '',
        body.aula || '',
        body.hora_inicio || '',
        body.hora_fin || '',
        body.firma_docente || '',
        suplente
      ).run();

      const created = await db.prepare('SELECT * FROM hojas_manuales WHERE id = ?').bind(id).first();
      return json({ success: true, data: created });
    }

    // -------------------------------------------------------------
    // 5. RESERVATIONS: /api/reservations (CONTROL DOCENTE - TAY.xlsx · Hoja RESERVAS)
    // -------------------------------------------------------------
    if (path === '/api/reservations/sheets' && method === 'GET') {
      return json({
        success: true,
        count: 1,
        data: [{ id: 'RESERVAS', name: 'RESERVAS', cleanName: 'RESERVAS', isCurrent: true }]
      });
    }

    if (path === '/api/reservations/pull' && method === 'POST') {
      try {
        const pullRes = await pullReservationsFromExcel(db);
        return json(pullRes);
      } catch (err) {
        console.error('Error importando reservas de Excel:', err);
        return json({ success: false, error: err.message }, 500);
      }
    }

    if (path === '/api/reservations' && method === 'GET') {
      const sheet = url.searchParams.get('sheet') || url.searchParams.get('hoja');
      const mes = url.searchParams.get('mes');
      const fecha = url.searchParams.get('fecha');
      const dia = url.searchParams.get('dia');
      const docente = url.searchParams.get('docente');
      const usuario = url.searchParams.get('usuario');

      let query = 'SELECT * FROM reservas WHERE 1=1';
      const params = [];

      if (sheet && sheet.toUpperCase() !== 'RESERVAS') {
        query += ' AND (TRIM(hoja) = TRIM(?) OR hoja LIKE ?)';
        params.push(sheet, `%${sheet.trim()}%`);
      }
      if (mes) {
        query += ' AND UPPER(mes) = ?';
        params.push(mes.toUpperCase().trim());
      }
      if (fecha) {
        query += ' AND fecha = ?';
        params.push(fecha);
      }
      if (dia) {
        query += ' AND UPPER(dia) = ?';
        params.push(dia.toUpperCase());
      }
      if (docente) {
        query += ' AND UPPER(docente) LIKE ?';
        params.push(`%${docente.toUpperCase().trim()}%`);
      }
      if (usuario) {
        query += ' AND UPPER(usuario) LIKE ?';
        params.push(`%${usuario.toUpperCase().trim()}%`);
      }
      query += ' ORDER BY created_at DESC, fecha DESC, inicio ASC';

      const { results } = await db.prepare(query).bind(...params).all();
      return json({ success: true, count: results.length, data: results });
    }

    if (path === '/api/reservations' && method === 'POST') {
      const body = await request.json();
      const months = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SETIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
      const days = ['DOMINGO', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];

      const requestedRooms = (body.aula || '')
        .split(',')
        .map(s => s.trim().toUpperCase())
        .filter(Boolean);

      const inicio = body.inicio || body.hora_inicio || body.horaInicio || '08:00';
      const final = body.final || body.hora_fin || body.horaFin || '10:00';
      const aula = (body.aula || '').toUpperCase().trim();
      const ubicacion = body.ubicacion || '';
      const docente = (body.docente || '').toUpperCase().trim();
      const motivo = (body.motivo || body.detalle || body.actividades || 'RESERVA DE AULA').toUpperCase().trim();
      const detalle = motivo;
      const usuario = (body.usuario || 'OPERACIONES').toUpperCase().trim();
      const prioridad = body.prioridad || 'NORMAL';
      const obs = (body.obs || body.observaciones || '').trim();
      const hoja = 'RESERVAS';

      // Soporte para reservas en Rango de Días (body.dates: array de fechas YYYY-MM-DD)
      const datesToProcess = Array.isArray(body.dates) && body.dates.length > 0
        ? body.dates
        : [body.fecha || new Date().toISOString().split('T')[0]];

      const normRoom = (c) => String(c || '').toUpperCase().replace(/[\s\-_]+/g, '').trim();
      const normDate = (d) => {
        if (!d) return '';
        const str = String(d).trim();
        if (/^\d{5}(?:\.\d+)?$/.test(str)) {
          const dtSerial = new Date(Math.round((Math.floor(Number(str)) - 25569) * 86400000));
          if (!Number.isNaN(dtSerial.getTime())) return dtSerial.toISOString().slice(0, 10);
        }
        const ymd = str.match(/(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
        if (ymd) return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
        const dmy = str.match(/(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/);
        if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
        return str.slice(0, 10);
      };
      const toMins = (tStr) => {
        if (tStr == null || tStr === '') return null;
        const s = String(tStr).trim().toLowerCase();
        const m = s.match(/(\d{1,2})\s*[:.]\s*(\d{2})/);
        if (!m) return null;
        let h = Number(m[1]);
        const mins = Number(m[2]);
        if (!Number.isFinite(h) || !Number.isFinite(mins) || h > 24 || mins > 59) return null;
        const isPM = /\b(p\.?\s*m\.?)\b/.test(s) || (s.includes('pm') && !s.includes('am'));
        const isAM = /\b(a\.?\s*m\.?)\b/.test(s) || s.includes('am');
        if (isPM && h < 12) h += 12;
        if (isAM && h === 12) h = 0;
        return h * 60 + mins;
      };

      let customRoomSchedules = null;
      if (obs && obs.startsWith('{')) {
        try {
          const parsedObs = JSON.parse(obs);
          if (parsedObs && parsedObs.schedules) customRoomSchedules = parsedObs.schedules;
        } catch (_) {}
      }

      // Cargar reservas y únicamente las clases de los días solicitados (ahorra lecturas de D1)
      const uniqueDias = Array.from(new Set(
        datesToProcess.map(f => {
          const dt = new Date(f + 'T12:00:00');
          return normalizeDay(days[dt.getDay()] || 'LUNES');
        })
      ));
      const diaPlaceholders = uniqueDias.map(() => '?').join(',');
      const [allResQuery, allClassQuery] = await Promise.all([
        db.prepare('SELECT id, fecha, dia, inicio, final, aula, docente, detalle, motivo, obs FROM reservas').all(),
        uniqueDias.length > 0
          ? db.prepare(`SELECT aula, dia, hora_inicio_prog, hora_final_prog, curso, docente FROM asistencia WHERE UPPER(TRIM(dia)) IN (${diaPlaceholders})`).bind(...uniqueDias).all()
          : Promise.resolve({ results: [] })
      ]);
      const allExistingReservas = allResQuery?.results || [];
      const allScheduledClasses = allClassQuery?.results || [];

      // PASO 1: Validación estricta de cruce de horario para CADA fecha y CADA aula solicitada
      for (const curFecha of datesToProcess) {
        const dt = new Date(curFecha + 'T12:00:00');
        const dia = days[dt.getDay()] || 'LUNES';
        const targetIso = normDate(curFecha);

        for (const reqRoom of requestedRooms) {
          const normReqRoom = normRoom(reqRoom);
          const roomSched = (customRoomSchedules && (customRoomSchedules[reqRoom] || customRoomSchedules[normReqRoom])) || null;
          const reqStartStr = (roomSched && roomSched.inicio) || inicio;
          const reqEndStr = (roomSched && roomSched.final) || final;
          const reqStartM = toMins(reqStartStr);
          const reqEndM = toMins(reqEndStr);
          if (reqStartM === null || reqEndM === null) continue;

          // 1A. Cruce con reservas existentes
          for (const existing of allExistingReservas) {
            const existingRooms = String(existing.aula || '')
              .split(/[,;/|]+/)
              .map(s => normRoom(s))
              .filter(Boolean);
            if (!existingRooms.includes(normReqRoom)) continue;

            let exSched = null;
            if (existing.obs && typeof existing.obs === 'string' && existing.obs.startsWith('{')) {
              try {
                const parsedEx = JSON.parse(existing.obs);
                if (parsedEx?.schedules) {
                  exSched = parsedEx.schedules[reqRoom] || parsedEx.schedules[normReqRoom] || null;
                }
              } catch (_) {}
            }

            const exFecha = normDate((exSched && exSched.fecha) || existing.fecha);
            const sameDay = exFecha && targetIso
              ? (exFecha === targetIso)
              : (normalizeDay(existing.dia) === normalizeDay(dia));
            if (!sameDay) continue;

            const exStartStr = (exSched && exSched.inicio) || existing.inicio || '';
            const exEndStr = (exSched && exSched.final) || existing.final || '';
            const exStartM = toMins(exStartStr);
            const exEndM = toMins(exEndStr);
            const overlaps = exStartM === null || exEndM === null || (exStartM < reqEndM && exEndM > reqStartM);
            if (overlaps) {
              return json({
                success: false,
                error: `Cruce detectado (Reserva): El aula ${reqRoom} ya se encuentra reservada el día ${targetIso} (${dia}) por ${existing.docente || 'otro usuario'} de ${exStartStr || '--:--'} a ${exEndStr || '--:--'}.`
              }, 400);
            }
          }

          // 1B. Cruce con clases académicas programadas
          for (const cls of allScheduledClasses) {
            if (normRoom(cls.aula) !== normReqRoom) continue;
            if (normalizeDay(cls.dia) !== normalizeDay(dia)) continue;
            const cStartM = toMins(cls.hora_inicio_prog);
            const cEndM = toMins(cls.hora_final_prog);
            if (cStartM !== null && cEndM !== null && cStartM < reqEndM && cEndM > reqStartM) {
              return json({
                success: false,
                error: `Cruce detectado (Clase): El aula ${reqRoom} tiene clase programada (${cls.curso || 'Curso'}) el ${dia} de ${cls.hora_inicio_prog} a ${cls.hora_final_prog}.`
              }, 400);
            }
          }
        }
      }

      // PASO 2: Inserción de todas las fechas validadas sin cruces
      const createdList = [];
      const baseGroupId = body.group_id || `grp_${Date.now()}`;

      for (let i = 0; i < datesToProcess.length; i++) {
        const curFecha = datesToProcess[i];
        const dt = new Date(curFecha + 'T12:00:00');
        const mes = months[dt.getMonth()] || 'NOVIEMBRE';
        const dia = days[dt.getDay()] || 'LUNES';
        const id = `res_${Date.now()}_${i}`;

        let finalObs = obs;
        if (datesToProcess.length > 1) {
          try {
            let obsObj = {};
            if (obs.startsWith('{')) obsObj = JSON.parse(obs);
            else if (obs) obsObj.note = obs;
            obsObj.group_id = baseGroupId;
            obsObj.range_index = i + 1;
            obsObj.range_total = datesToProcess.length;
            finalObs = JSON.stringify(obsObj);
          } catch (_) {
            finalObs = `${obs} [Rango: ${datesToProcess[0]} a ${datesToProcess[datesToProcess.length - 1]}]`;
          }
        }

        await db.prepare(`
          INSERT INTO reservas (id, fecha, mes, dia, inicio, final, aula, ubicacion, docente, detalle, motivo, usuario, prioridad, obs, hoja, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        `).bind(
          id,
          curFecha,
          mes,
          dia,
          inicio,
          final,
          aula,
          ubicacion,
          docente,
          detalle,
          motivo,
          usuario,
          prioridad,
          finalObs,
          hoja
        ).run();

        const created = await db.prepare('SELECT * FROM reservas WHERE id = ?').bind(id).first();
        if (created) createdList.push(created);
      }

      return json({
        success: true,
        count: createdList.length,
        data: createdList[0],
        allCreated: createdList,
        sheet: hoja
      });
    }

    const reservationMatch = path.match(/^\/api\/reservations\/([^/]+)$/);
    if (reservationMatch && method === 'DELETE') {
      const id = reservationMatch[1];
      await db.prepare('DELETE FROM reservas WHERE id = ?').bind(id).run();
      return json({ success: true, message: 'Reserva eliminada' });
    }

    if (path === '/api/sync-excel') {
      return json({ 
        success: true, 
        message: 'Base de datos Cloudflare D1 activa 24/7 y sincronizada.',
        data: { message: 'Base de datos Cloudflare D1 activa 24/7 y sincronizada.' }
      });
    }

    // -------------------------------------------------------------
    // IMPORTACIÓN MASIVA DE EXCEL A CLOUDFLARE D1 (TODAS LAS HOJAS)
    // -------------------------------------------------------------
    if (path === '/api/import-excel-data' && method === 'POST') {
      const body = await request.json();
      const {
        asistencia = [],
        tickets = [],
        manualSheets = [],
        reservas = [],
        ambientes = [],
        clearExisting = true
      } = body;

      if (clearExisting && asistencia.length > 0) {
        await db.prepare('DELETE FROM asistencia').run();
      }

      if (asistencia.length > 0) {
        const chunkSize = 50;
        for (let i = 0; i < asistencia.length; i += chunkSize) {
          const chunk = asistencia.slice(i, i + chunkSize);
          const stmts = chunk.map((a, idx) => {
            const id = a.id || `asist_imp_${Date.now()}_${i + idx}`;
            return db.prepare(`
              INSERT OR REPLACE INTO asistencia (
                id, piso_pabellon, sede, periodo, dia, hora_inicio_prog, hora_final_prog,
                aula, nrc, lista_cruzada, codigo_docente, docente, curso, carrera,
                hora_inicio_real, hora_final_real, asistencia, puntualidad, observacion,
                real_horas, ciclo, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
            `).bind(
              id,
              cleanFormula(a.pisoPabellon || a.piso_pabellon || ''),
              cleanFormula(a.sede || 'Comas'),
              cleanFormula(a.periodo || '2026-2'),
              normalizeDay(a.dia || ''),
              a.horaInicioProg || a.hora_inicio_prog || '',
              a.horaFinalProg || a.hora_final_prog || '',
              cleanFormula((a.aula || '').trim().toUpperCase()),
              cleanFormula(a.nrc ? String(a.nrc).trim() : ''),
              cleanFormula(a.listaCruzada || a.lista_cruzada || ''),
              cleanFormula(a.codigoDocente || a.codigo_docente || ''),
              cleanFormula((a.docente || '').trim().toUpperCase()),
              cleanFormula((a.curso || '').trim().toUpperCase()),
              cleanFormula(a.carrera || ''),
              a.horaInicioReal || a.hora_inicio_real || '',
              a.horaFinalReal || a.hora_final_real || '',
              (a.asistencia || 'PENDIENTE').trim().toUpperCase(),
              a.puntualidad || '-',
              cleanFormula(a.observacion || ''),
              a.real !== undefined && a.real !== null ? Number(a.real) : null,
              cleanFormula(a.ciclo || '')
            );
          });
          await db.batch(stmts);
        }
      }

      if (tickets.length > 0) {
        try {
          await db.prepare('ALTER TABLE tickets ADD COLUMN usuario TEXT DEFAULT "DOCENTE"').run();
        } catch (_) {}
        const stmts = tickets.map((t, idx) => {
          const id = t.id || `ticket_imp_${Date.now()}_${idx}`;
          const usuarioVal = String(t.usuario || 'DOCENTE').trim().toUpperCase().includes('ALUMNO') ? 'ALUMNO' : 'DOCENTE';
          return db.prepare(`
            INSERT OR REPLACE INTO tickets (
              id, periodo, fecha, dia, hora_reporte, rango, ambiente, piso, pabellon,
              tipo_solicitud, estado, usuario, descripcion_solucion, responsable, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
          `).bind(
            id, t.periodo || '2026-2', t.fecha || '', normalizeDay(t.dia || ''),
            t.horaReporte || t.hora_reporte || '', t.rango || '',
            (t.ambiente || '').trim().toUpperCase(), t.piso || '', t.pabellon || '',
            t.tipoSolicitud || t.tipo_solicitud || '', (t.estado || 'ATENDIDO').trim().toUpperCase(),
            usuarioVal, t.descripcionSolucion || t.descripcion_solucion || '', t.responsable || ''
          );
        });
        for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
      }

      if (manualSheets.length > 0) {
        const stmts = manualSheets
          .filter(m => (m.codigo || m.n_hoja))
          .map((m, idx) => {
            const codigo = String(m.codigo || m.n_hoja).toUpperCase().replace(/^LNI-/, 'LN1-');
            return db.prepare(`
              INSERT INTO hojas_manuales (id, periodo, codigo, fecha, nrc, docente, curso, carrera, motivo, asistente, docente_reemplazo, created_at)
              VALUES (?, '2026-2', ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
              ON CONFLICT(codigo) DO UPDATE SET
                fecha = excluded.fecha, nrc = excluded.nrc, docente = excluded.docente, curso = excluded.curso,
                carrera = excluded.carrera, motivo = excluded.motivo, asistente = excluded.asistente,
                docente_reemplazo = excluded.docente_reemplazo
            `).bind(
              m.id || `manual_imp_${Date.now()}_${idx}`, codigo, m.fecha || '', m.nrc ? String(m.nrc) : '',
              (m.docente || '').trim().toUpperCase(), (m.curso || '').trim().toUpperCase(), m.carrera || '',
              m.motivo || '', m.asistente || m.observacion || '', (m.docente_reemplazo || m.docenteReemplazo || '').trim().toUpperCase()
            );
          });
        for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
      }

      if (reservas.length > 0) {
        const stmts = reservas.map((r, idx) => db.prepare(`
          INSERT OR REPLACE INTO reservas (id, fecha, mes, dia, inicio, final, aula, ubicacion, docente, detalle, usuario, prioridad, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        `).bind(
          r.id || `res_imp_${Date.now()}_${idx}`, r.fecha || '', (r.mes || '').toUpperCase(), normalizeDay(r.dia || ''),
          r.inicio || '', r.final || '', (r.aula || r.ambiente || '').trim().toUpperCase(), r.ubicacion || r.piso_pabellon || '',
          (r.docente || r.responsable || '').toUpperCase(), (r.detalle || r.motivo || '').toUpperCase(),
          (r.usuario || 'OPERACIONES').toUpperCase(), (r.prioridad || 'NORMAL').toUpperCase()
        ));
        for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
      }

      if (ambientes.length > 0) {
        if (clearExisting) {
          await db.prepare('DELETE FROM ambientes').run();
        }
        const chunkSize = 50;
        for (let i = 0; i < ambientes.length; i += chunkSize) {
          const chunk = ambientes.slice(i, i + chunkSize);
          const stmts = chunk.map(amb => {
            return db.prepare(`
              INSERT OR REPLACE INTO ambientes (
                abrv, nombre, pc, aforo, pabellon, piso, ubicacion, tipo
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `).bind(
              (amb.abrv || '').trim().toUpperCase(),
              amb.nombre || '',
              amb.pc ? Number(amb.pc) : 0,
              amb.aforo ? Number(amb.aforo) : 30,
              amb.pabellon || '',
              amb.piso || '',
              amb.ubicacion || '',
              amb.tipo || 'AULA'
            );
          });
          await db.batch(stmts);
        }
      }

      return json({
        success: true,
        message: `Base de datos sincronizada: ${asistencia.length} clases, ${tickets.length} atenciones, ${manualSheets.length} hojas manuales y ${reservas.length} reservas.`,
        data: {
          count: asistencia.length,
          ticketsCount: tickets.length,
          manualCount: manualSheets.length,
          reservasCount: reservas.length
        }
      });
    }

    // -------------------------------------------------------------
    // 6. DASHBOARD: /api/dashboard
    // -------------------------------------------------------------
    if (path === '/api/dashboard' && method === 'GET') {
      const days = ['DOMINGO', 'LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'];
      const todayName = days[new Date().getDay()];
      const diaParam = url.searchParams.get('dia');
      const dia = diaParam ? normalizeDay(diaParam) : todayName;

      const classesRes = await db.prepare('SELECT puntualidad, asistencia, observacion FROM asistencia WHERE dia = ? OR dia LIKE ?').bind(dia, `${dia}%`).all();
      const classes = classesRes?.results || [];

      const totalClasses = classes.length;
      let puntual = 0, tarde = 0, falta = 0, reemplazo = 0, pendientes = 0;

      for (const c of classes) {
        const p = (c.puntualidad || '').toUpperCase();
        const a = (c.asistencia || '').toUpperCase();
        const obs = String(c.observacion || '').trim().toUpperCase();
        const isSpFalta = ['CLASE REMOTA', 'CLASE ADELANTADA', 'NO CORRESPONDE A LA SEMANA', 'NO LE CORRESPONDE EN LA SEMANA'].includes(obs);

        if (p === 'PUNTUAL') puntual++;
        else if (p === 'TARDE') tarde++;
        else if (a === 'NO' || isSpFalta) falta++;
        else if (a.includes('REEMPLAZO')) reemplazo++;
        else pendientes++;
      }

      const totalAsistieron = puntual + tarde + reemplazo;
      const pctAsistencia = totalClasses > 0 ? Math.round((totalAsistieron / totalClasses) * 100) : 0;

      const ticketsRes = await db.prepare('SELECT estado, tipo_solicitud FROM tickets').all();
      const tickets = ticketsRes?.results || [];
      let ticketsPendientes = 0, ticketsEnProceso = 0, ticketsAtendidos = 0;
      const categoryCounts = {};

      for (const t of tickets) {
        const est = (t.estado || '').toUpperCase();
        if (est === 'PENDIENTE') ticketsPendientes++;
        else if (est === 'EN PROCESO') ticketsEnProceso++;
        else if (est === 'ATENDIDO') ticketsAtendidos++;

        const cat = (t.tipo_solicitud || 'Otros').trim() || 'Otros';
        categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
      }

      return json({
        success: true,
        data: {
          dia,
          totalClasses,
          puntual,
          tarde,
          falta,
          reemplazo,
          pendientes,
          pctAsistencia,
          ticketsPendientes,
          ticketsEnProceso,
          ticketsAtendidos,
          categoryCounts
        }
      });
    }

    // -------------------------------------------------------------
    // 7. ALL DATA SNAPSHOT (para sincronización en vivo con OneDrive / Excel): /api/all-data
    // -------------------------------------------------------------
    if (path === '/api/all-data' && method === 'GET') {
      const waitParam = Number(url.searchParams.get('wait') || 0);
      if (waitParam > 0 && waitParam <= 5000) {
        await new Promise(resolve => setTimeout(resolve, waitParam));
      }
      const [asistRes, ticketRes, manualRes, resRes] = await Promise.all([
        db.prepare('SELECT * FROM asistencia ORDER BY hora_inicio_prog ASC, aula ASC').all(),
        db.prepare('SELECT * FROM tickets ORDER BY created_at DESC').all(),
        db.prepare(`
          SELECT * FROM hojas_manuales 
          WHERE (docente IS NOT NULL AND docente != '') 
             OR (nrc IS NOT NULL AND nrc != '') 
             OR (curso IS NOT NULL AND curso != '')
          ORDER BY fecha DESC, id DESC
        `).all(),
        db.prepare('SELECT * FROM reservas ORDER BY created_at DESC, fecha DESC, inicio ASC').all()
      ]);

      const asistencia = (asistRes.results || []).map(r => ({
        id: r.id,
        pisoPabellon: r.piso_pabellon,
        sede: r.sede,
        periodo: r.periodo,
        dia: r.dia,
        horaInicioProg: r.hora_inicio_prog,
        horaFinalProg: r.hora_final_prog,
        aula: r.aula,
        nrc: r.nrc,
        listaCruzada: r.lista_cruzada,
        codigoDocente: r.codigo_docente,
        docente: r.docente,
        curso: r.curso,
        carrera: r.carrera,
        horaInicioReal: r.hora_inicio_real,
        horaFinalReal: r.hora_final_real,
        asistencia: r.asistencia,
        puntualidad: r.puntualidad,
        observacion: r.observacion,
        real: r.real_horas,
        ciclo: r.ciclo
      }));

      const tickets = (ticketRes.results || []).map(t => ({
        id: t.id,
        periodo: t.periodo,
        fecha: t.fecha,
        dia: t.dia,
        horaReporte: t.hora_reporte,
        rango: t.rango,
        ambiente: t.ambiente,
        piso: t.piso,
        pabellon: t.pabellon,
        tipoSolicitud: t.tipo_solicitud,
        estado: t.estado,
        usuario: t.usuario || (String(t.descripcion_solucion || '').toUpperCase().includes('ALUMNO') ? 'ALUMNO' : 'DOCENTE'),
        descripcionSolucion: t.descripcion_solucion,
        responsable: t.responsable
      }));

      return json({
        success: true,
        updatedAt: new Date().toISOString(),
        data: {
          asistencia,
          tickets,
          manualSheets: manualRes.results || [],
          reservas: resRes.results || []
        }
      });
    }

    // -------------------------------------------------------------
    // 8. LIVE EXCEL FILE ENDPOINT: /api/export-excel
    // Devuelve el archivo CONTROL DOCENTE.xlsx en vivo con el formato, colores y fórmulas originales
    // -------------------------------------------------------------
    if (path === '/api/export-excel' && method === 'GET') {
      const tplUrl = new URL('/CONTROL_DOCENTE.xlsx', request.url);
      const tplRes = env.ASSETS ? await env.ASSETS.fetch(tplUrl) : await fetch(tplUrl);
      if (!tplRes.ok) {
        return json({ error: 'No se pudo cargar la plantilla maestra CONTROL_DOCENTE.xlsx' }, 500);
      }

      const [tplBuffer, asistRes, ticketRes, manualRes, resRes] = await Promise.all([
        tplRes.arrayBuffer(),
        db.prepare('SELECT * FROM asistencia ORDER BY hora_inicio_prog ASC, aula ASC').all(),
        db.prepare('SELECT * FROM tickets ORDER BY created_at DESC').all(),
        db.prepare(`
          SELECT * FROM hojas_manuales 
          WHERE (docente IS NOT NULL AND docente != '') 
             OR (nrc IS NOT NULL AND nrc != '') 
             OR (curso IS NOT NULL AND curso != '')
          ORDER BY fecha DESC, id DESC
        `).all(),
        db.prepare('SELECT * FROM reservas ORDER BY created_at DESC, fecha DESC, inicio ASC').all()
      ]);

      const asistencia = (asistRes.results || []).map(r => ({
        id: r.id,
        pisoPabellon: r.piso_pabellon,
        sede: r.sede,
        periodo: r.periodo,
        dia: r.dia,
        horaInicioProg: r.hora_inicio_prog,
        horaFinalProg: r.hora_final_prog,
        aula: r.aula,
        nrc: r.nrc,
        listaCruzada: r.lista_cruzada,
        codigoDocente: r.codigo_docente,
        docente: r.docente,
        curso: r.curso,
        carrera: r.carrera,
        horaInicioReal: r.hora_inicio_real,
        horaFinalReal: r.hora_final_real,
        asistencia: r.asistencia,
        puntualidad: r.puntualidad,
        observacion: r.observacion,
        real: r.real_horas,
        ciclo: r.ciclo
      }));

      const tickets = (ticketRes.results || []).map(t => ({
        id: t.id,
        periodo: t.periodo,
        fecha: t.fecha,
        dia: t.dia,
        horaReporte: t.hora_reporte,
        rango: t.rango,
        ambiente: t.ambiente,
        piso: t.piso,
        pabellon: t.pabellon,
        tipoSolicitud: t.tipo_solicitud,
        estado: t.estado,
        usuario: t.usuario || (String(t.descripcion_solucion || '').toUpperCase().includes('ALUMNO') ? 'ALUMNO' : 'DOCENTE'),
        descripcionSolucion: t.descripcion_solucion,
        responsable: t.responsable
      }));

      const outputUint8 = buildMasterExcelFromTemplate(new Uint8Array(tplBuffer), {
        asistencia,
        tickets,
        manualSheets: manualRes.results || [],
        reservas: resRes.results || []
      });

      return new Response(outputUint8, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="CONTROL DOCENTE.xlsx"',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }

    // -------------------------------------------------------------
    // 9. CONEXIÓN DIRECTA MICROSOFT GRAPH ONEDRIVE UPN (/api/onedrive/*)
    // Sincroniza directamente CONTROL DOCENTE - Copia.xlsx / TAY.xlsx en la nube en tiempo real
    // -------------------------------------------------------------
    const TENANT_ID = 'ae544a57-aecb-4bf9-828a-5b520732b110';
    const CLIENT_ID = 'd3590ed6-52b3-4102-aeff-aad2292ab01c';

    if (path.startsWith('/api/onedrive/')) {
      await db.prepare(`
        CREATE TABLE IF NOT EXISTS onedrive_auth (
          id TEXT PRIMARY KEY,
          refresh_token TEXT,
          access_token TEXT,
          expires_at INTEGER,
          item_id TEXT,
          file_name TEXT,
          last_web_hash TEXT,
          last_excel_hash TEXT,
          updated_at TEXT
        )
      `).run();
    }

    if (path === '/api/onedrive/status' && method === 'GET') {
      const row = await db.prepare('SELECT item_id, file_name, updated_at, refresh_token FROM onedrive_auth WHERE id = ?').bind('primary').first();
      const acc = row?.refresh_token ? await getAccess(db).catch(() => null) : null;
      return json({
        success: true,
        connected: Boolean(acc),
        fileName: acc?.row?.file_name || row?.file_name || 'CONTROL DOCENTE - TEST.xlsx',
        itemId: acc?.row?.item_id || row?.item_id || null,
        updatedAt: row?.updated_at || null
      });
    }

    if (path === '/api/onedrive/device-code' && method === 'POST') {
      const dcRes = await fetch(`https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/devicecode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: CLIENT_ID,
          scope: 'https://graph.microsoft.com/.default offline_access'
        })
      });
      const dcJson = await dcRes.json();
      if (!dcRes.ok || !dcJson.user_code) {
        return json({
          success: false,
          error: dcJson.error_description || dcJson.error || 'Microsoft no devolvió un código de acceso'
        }, 400);
      }
      return json({ success: true, data: dcJson });
    }

    if (path === '/api/onedrive/poll-token' && method === 'POST') {
      const { device_code } = await request.json();
      const tkRes = await fetch(`https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
          client_id: CLIENT_ID,
          device_code
        })
      });
      const tkJson = await tkRes.json();
      if (!tkRes.ok || !tkJson.access_token) {
        return json({
          success: false,
          pending: tkJson.error === 'authorization_pending',
          error: tkJson.error_description || tkJson.error || 'Esperando autorización'
        });
      }

      let itemId = null;
      let fileName = 'CONTROL DOCENTE - TEST.xlsx';
      try {
        // 1. Buscar directamente por ruta/nombre exacto en la raíz de OneDrive
        const directRes = await fetch("https://graph.microsoft.com/v1.0/me/drive/root:/CONTROL%20DOCENTE%20-%20TEST.xlsx?$select=id,name", {
          headers: { Authorization: `Bearer ${tkJson.access_token}` }
        });
        if (directRes.ok) {
          const dJson = await directRes.json();
          if (dJson?.id) {
            itemId = dJson.id;
            fileName = dJson.name || fileName;
          }
        }
        // 2. Fallback por búsqueda si está en una subcarpeta
        if (!itemId) {
          const searchRes = await fetch("https://graph.microsoft.com/v1.0/me/drive/root/search(q='CONTROL DOCENTE')", {
            headers: { Authorization: `Bearer ${tkJson.access_token}` }
          });
          if (searchRes.ok) {
            const sJson = await searchRes.json();
            const match = (sJson.value || []).find(f => String(f.name || '').trim().toUpperCase() === 'CONTROL DOCENTE - TEST.xlsx'.toUpperCase()) ||
                          (sJson.value || []).find(f => String(f.name || '').toUpperCase().includes('TEST')) ||
                          (sJson.value || []).find(f => String(f.name || '').toUpperCase().includes('COPIA')) ||
                          (sJson.value || [])[0];
            if (match) {
              itemId = match.id;
              fileName = match.name;
            }
          }
        }
      } catch (_) {}

      const expiresAt = Date.now() + Number(tkJson.expires_in || 3600) * 1000;
      await db.prepare(`
        INSERT OR REPLACE INTO onedrive_auth (
          id, refresh_token, access_token, expires_at, item_id, file_name, updated_at
        ) VALUES ('primary', ?, ?, ?, ?, ?, datetime('now'))
      `).bind(tkJson.refresh_token || '', tkJson.access_token, expiresAt, itemId || '', fileName).run();

      return json({
        success: true,
        connected: true,
        fileName,
        itemId
      });
    }

    if (path === '/api/onedrive/sync' && method === 'POST') {
      const result = await syncBidirectional(db);
      return json(result);
    }

    if (path === '/api/web-sign' && method === 'GET') {
      // Marca barata de "¿la BD cambió?" para el polling de la app y el watcher del Excel local (1 fila leída)
      await ensureTables(db);
      const waitParam = Number(url.searchParams.get('wait') || 0);
      let r = await db.prepare("SELECT v FROM onedrive_state WHERE k = 'last_write_ts'").first();
      // Long-poll opcional (usado por el script de Excel Online): espera y
      // vuelve a leer. Cuesta 2 filas en vez de traer todas las tablas cada 2 s.
      if (waitParam > 0 && waitParam <= 5000) {
        await new Promise((resolve) => setTimeout(resolve, waitParam));
        r = await db.prepare("SELECT v FROM onedrive_state WHERE k = 'last_write_ts'").first();
      }
      return json({ success: true, ts: r ? Number(r.v) : 0 });
    }

    if (path === '/api/onedrive/debug' && method === 'GET') {
      return json(await debugInspect(db));
    }

    if (path === '/api/onedrive/pull' && method === 'POST') {
      const result = await pullIfExcelChanged(db);
      return json(result);
    }

    return json({ error: 'Ruta no encontrada', path }, 404);
  } catch (err) {
    return json({ error: err.message, stack: err.stack }, 500);
  }
}
