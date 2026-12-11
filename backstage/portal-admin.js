/* ENTRE Backstage · Portal de marcas (lo que el equipo publica para cada marca).
   Vista #marca:<id>. Usa el mismo Supabase que Backstage (window.__sb). */
(function () {
  const sb = window.__sb;
  const { S, esc, render, renderNav, toast, may, opts, money, MES, myName } = window.BS || {};
  if (!S) { console.error('Backstage no expuso BS'); return; }
  const st = document.createElement('style');
  st.textContent = 'form[data-pxf] input:not([type=checkbox]):not([type=file]),form[data-pxf] select,form[data-pxf] textarea{font:inherit;font-size:15px;padding:10px 12px;border:1.5px solid #D9CFC3;border-radius:8px;background:#fff;color:inherit;width:100%;box-sizing:border-box}form[data-pxf] input:focus,form[data-pxf] select:focus,form[data-pxf] textarea:focus{outline:2px solid #C4593A;outline-offset:1px}';
  document.head.appendChild(st);
  const PX = { brand: null, items: [], tab: 'temporada', edit: null, chan: null, unread: {}, pending: {}, pendingTabs: {}, loading: false, access: [] };
  const isAdmin = () => !!S.isOwner;
  const KTAB = { reporte: 'reportes', actividad: 'actividad', producto: 'ventas', venta: 'ventas', liquidacion: 'ventas', cargo: 'pagos', documento: 'documentos' };
  const isPend = (r) => !r.visible && r.estado === 'pendiente';
  const stChip = (r) => r.visible ? '<span class="chip" style="background:var(--sage,#DCE3D6)">Publicado</span>' : r.estado === 'pendiente' ? `<span class="chip" style="background:var(--peach,#F6D7C5)">Por aprobar</span>${r.por ? `<br><span class="meta">de ${esc(r.por)}</span>` : ''}` : r.estado === 'rechazado' ? `<span class="chip" style="background:#F3D2CC">Con cambios</span>${r.nota_revision ? `<br><span class="meta">${esc(r.nota_revision)}</span>` : ''}` : '<span class="chip">Borrador</span>';
  const TABS = [['temporada', 'Temporada y accesos'], ['reportes', 'Reportes'], ['actividad', 'En el estudio'], ['ventas', 'Ventas e inventario'], ['pagos', 'Pagos'], ['documentos', 'Documentos'], ['mensajes', 'Mensajes']];
  const PAQ = [['emerging', 'Emerging'], ['established', 'Established'], ['expanding', 'Expanding'], ['medida', 'A la medida'], ['otro', 'Otro']];
  const MOD = [['directa', 'Venta directa (la marca vende)'], ['entre', 'Venta a través de ENTRE'], ['ambas', 'Ambas'], ['exhibicion', 'Solo exhibición']];
  const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : 0; };
  const nid = (k) => k + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const today = () => new Date().toISOString().slice(0, 10);
  const of = (k) => PX.items.filter((i) => i.kind === k).map((i) => ({ id: i.id, visible: i.visible, created: i.created_at, ...i.data }));
  const brandRow = () => (S.brands || []).find((b) => b.id === PX.brand) || {};
  const dayf = (d) => { if (!d) return '—'; const x = new Date(String(d).length <= 10 ? d + 'T12:00:00' : d); return isNaN(x) ? esc(d) : x.getDate() + ' ' + MES[x.getMonth()].slice(0, 3) + ' ' + x.getFullYear(); };
  const ok = (r, msg) => { if (r.error) { toast('No se pudo guardar: ' + (r.error.message || 'error')); return false; } if (msg) toast(msg); return true; };

  /* ---------- datos ---------- */
  async function load() {
    if (!PX.brand) return;
    PX.loading = true;
    const [a, b] = await Promise.all([
      sb.from('brand_items').select('*').eq('brand_id', PX.brand),
      sb.from('brand_access').select('email').eq('brand_id', PX.brand)
    ]);
    PX.loading = false;
    PX.items = a.data || []; PX.access = (b.data || []).map((x) => x.email).sort();
    if (S.view === 'marca') render();
  }
  async function loadUnread() {
    const [r, q] = await Promise.all([sb.from('brand_items').select('brand_id,data').eq('kind', 'mensaje'), sb.from('brand_items').select('brand_id,kind,data').eq('visible', false)]);
    const u = {}; (r.data || []).forEach((m) => { if (m.data && m.data.de === 'marca' && !m.data.leido) u[m.brand_id] = (u[m.brand_id] || 0) + 1; });
    const pd = {}; (q.data || []).forEach((m) => { if (m.data && m.data.estado === 'pendiente') pd[m.brand_id] = (pd[m.brand_id] || 0) + 1; });
    PX.unread = u; PX.pending = pd; if (typeof renderNav === 'function') renderNav(); if (S.view === 'marcas') render();
  }
  function subscribe() {
    if (PX.chan) sb.removeChannel(PX.chan);
    PX.chan = sb.channel('px-items').on('postgres_changes', { event: '*', schema: 'public', table: 'brand_items' }, (pl) => {
      const bid = (pl.new && pl.new.brand_id) || (pl.old && pl.old.brand_id);
      if (pl.new && pl.new.kind === 'mensaje' && pl.new.data && pl.new.data.de === 'marca' && pl.eventType === 'INSERT') {
        const b = (S.brands || []).find((x) => x.id === bid); toast('Mensaje nuevo de ' + ((b && b.name) || 'una marca'));
      }
      if (isAdmin() && pl.new && pl.new.visible === false && pl.new.data && pl.new.data.estado === 'pendiente' && !(pl.old && pl.old.data && pl.old.data.estado === 'pendiente')) {
        const b = (S.brands || []).find((x) => x.id === bid); toast((pl.new.data.por || 'El equipo') + ' mandó algo para aprobar en ' + ((b && b.name) || 'una marca'));
      }
      loadUnread(); if (!bid || bid === PX.brand) load();
    }).subscribe();
  }
  async function upsert(id, kind, data, visible) {
    const row = { id, brand_id: PX.brand, kind, data };
    if (visible !== undefined) row.visible = visible;
    return sb.from('brand_items').upsert(row);
  }
  async function patch(id, fields) {
    const it = PX.items.find((x) => x.id === id); if (!it) return { error: { message: 'no existe' } };
    return sb.from('brand_items').update({ data: { ...it.data, ...fields } }).eq('id', id);
  }
  async function upload(file) {
    const safe = file.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '-');
    const path = PX.brand + '/' + Date.now().toString(36) + '-' + safe;
    const r = await sb.storage.from('marcas').upload(path, file, { contentType: file.type || undefined });
    if (r.error) { toast('No se pudo subir el archivo.'); return null; }
    return { path, name: file.name };
  }

  /* ---------- vista ---------- */
  const field = (label, html) => `<label style="display:flex;flex-direction:column;gap:6px;font-size:14px;font-weight:500">${label}${html}</label>`;
  const inp = (n, v, t, extra) => `<input name="${n}" type="${t || 'text'}" value="${esc(v == null ? '' : v)}"${extra || ''}>`;
  const formWrap = (id, title, body, submit) => `<form class="card" data-pxf="${id}" style="display:flex;flex-direction:column;gap:14px;margin-bottom:16px"><h2 style="margin:0">${title}</h2>${body}<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn solid">${submit}</button>${PX.edit ? '<button type="button" class="btn" data-px="cancel">Cancelar</button>' : ''}</div></form>`;
  const g2 = (a) => `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px">${a.join('')}</div>`;
  const rowBtns = (id, extra) => {
    const it = PX.items.find((x) => x.id === id) || {}; const d = { visible: it.visible, ...(it.data || {}) };
    const appr = isAdmin() && isPend(d) ? `<button class="btn sm solid" data-px="approve" data-id="${esc(id)}">Aprobar</button><button class="btn sm" data-px="reject" data-id="${esc(id)}">Pedir cambios</button>` : '';
    const canEdit = isAdmin() || !it.visible;
    return `<span style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">${appr}${isAdmin() ? (extra || '') : ''}${canEdit ? `<button class="btn sm" data-px="edit" data-id="${esc(id)}">Editar</button><button class="btn sm" data-px="del" data-id="${esc(id)}">Borrar</button>` : ''}</span>`;
  };
  const stCell = (r) => `<td>${stChip(r)}</td>`;
  const editing = (k) => { const e = PX.edit && PX.items.find((x) => x.id === PX.edit && x.kind === k); return e ? { id: e.id, visible: e.visible, ...e.data } : null; };

  function tabTemporada() {
    const t = of('temporada')[0] || {};
    const b = brandRow();
    if (!isAdmin()) return `<div class="card"><h2 style="margin:0">Temporada</h2><p class="meta" style="margin:6px 0 14px">La temporada y los accesos de la marca los configura Ale.</p>
      <p style="margin:0">${esc(t.titulo || 'Sin título')} · ${esc((PAQ.find((x) => x[0] === t.paquete) || [, 'Plan por confirmar'])[1])}</p><p class="meta" style="margin:4px 0 0">${t.inicio ? dayf(t.inicio) + ' — ' + dayf(t.fin) : 'Fechas por confirmar'} · ${esc((MOD.find((x) => x[0] === t.modalidad) || [, 'Venta por confirmar'])[1])}${t.comision ? ' · comisión ' + esc(t.comision) + '%' : ''}</p>
      <p class="meta" style="margin:14px 0 0">${PX.access.length} ${PX.access.length === 1 ? 'persona de la marca tiene' : 'personas de la marca tienen'} acceso.</p></div>`;
    return `<form class="card" data-pxf="temporada" style="display:flex;flex-direction:column;gap:14px;margin-bottom:16px">
      <h2 style="margin:0">Temporada</h2><p class="meta" style="margin:0">Esto es lo primero que ve la marca al entrar.</p>
      ${g2([field('Nombre que verá la marca', inp('marca', t.marca || b.name)), field('Título de la temporada', inp('titulo', t.titulo, 'text', ' placeholder="Ej. Temporada fin de año"'))])}
      ${g2([field('Plan', `<select name="paquete"><option value="">Por confirmar</option>${opts(PAQ, t.paquete)}</select>`), field('Cómo se vende', `<select name="modalidad"><option value="">Por confirmar</option>${opts(MOD, t.modalidad)}</select>`)])}
      ${g2([field('Inicio', inp('inicio', t.inicio, 'date')), field('Fin', inp('fin', t.fin, 'date')), field('Comisión de ENTRE en ventas (%)', inp('comision', t.comision, 'number', ' min="0" max="100" step="0.5"'))])}
      ${field('Nota para la marca (opcional)', `<textarea name="nota" rows="2">${esc(t.nota || '')}</textarea>`)}
      <div><button class="btn solid">Guardar temporada</button></div></form>
    <div class="card"><h2 style="margin:0">Quién puede entrar</h2>
      <p class="meta" style="margin:6px 0 14px">Cada correo entra en <b>entre-world.com/mi-marca</b> con un link que le llega a su correo. Solo ve esta marca.</p>
      ${PX.access.length ? `<ul style="list-style:none;padding:0;margin:0 0 14px;display:flex;flex-direction:column;gap:8px">${PX.access.map((e) => `<li style="display:flex;justify-content:space-between;gap:12px;align-items:center;border-bottom:1px solid var(--line);padding-bottom:8px"><span>${esc(e)}</span><button class="btn sm" data-px="acc-del" data-id="${esc(e)}">Quitar</button></li>`).join('')}</ul>` : '<p class="empty" style="margin:0 0 14px">Aún nadie de la marca tiene acceso.</p>'}
      <form data-pxf="acceso" style="display:flex;gap:8px;flex-wrap:wrap"><input name="email" type="email" required placeholder="correo@marca.com" style="flex:1;min-width:220px" aria-label="Correo de la marca"><button class="btn solid">Dar acceso</button></form>
      ${PX.access.length ? `<button class="btn sm" data-px="copy-inv" style="margin-top:14px">Copiar mensaje de invitación</button>` : ''}
    </div>`;
  }
  function tabReportes() {
    const e = editing('reporte') || {};
    const reps = of('reporte').sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
    return formWrap('reporte', e.id ? 'Editar reporte' : 'Nuevo reporte',
      g2([field('Tipo', `<select name="tipo">${opts([['pistas', 'Pistas del mes'], ['final', 'Reporte final'], ['otro', 'Otro']], e.tipo || 'pistas')}</select>`), field('Título', inp('titulo', e.titulo, 'text', ' required placeholder="Ej. Pistas de diciembre"')), field('Fecha', inp('fecha', e.fecha || today(), 'date'))]) +
      field('Resumen que verá la marca', `<textarea name="resumen" rows="5" placeholder="Lo más importante que encontramos, en lenguaje claro.">${esc(e.resumen || '')}</textarea>`) +
      field('Archivo (PDF o presentación, opcional)' + (e.archivo ? ` <span class="meta">actual: ${esc(e.archivo.name)}</span>` : ''), '<input name="archivo" type="file">') +
      (isAdmin() ? `<label style="display:flex;gap:10px;align-items:center;font-size:15px"><input type="checkbox" name="visible" style="width:20px;height:20px"${e.id ? (e.visible ? ' checked' : '') : ''}> Publicar ya (si no, se guarda como borrador y la marca no lo ve)</label>` : ''),
      e.id ? 'Guardar cambios' : 'Guardar reporte') +
      (reps.length ? `<div class="card scroll"><table class="list stack"><thead><tr><th>Reporte</th><th>Fecha</th><th>Estado</th><th></th></tr></thead><tbody>${reps.map((r) => `<tr><td><b>${esc(r.titulo)}</b><br><span class="meta">${r.tipo === 'final' ? 'Reporte final' : r.tipo === 'pistas' ? 'Pistas del mes' : 'Otro'}${r.archivo ? ' · ' + esc(r.archivo.name) : ''}</span></td><td>${dayf(r.fecha)}</td><td>${stChip(r)}</td><td>${rowBtns(r.id, isPend(r) ? '' : `<button class="btn sm${r.visible ? '' : ' solid'}" data-px="vis" data-id="${esc(r.id)}">${r.visible ? 'Ocultar' : 'Publicar'}</button>`)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="card"><p class="empty">Aún no hay reportes para esta marca.</p></div>');
  }
  function tabActividad() {
    const e = editing('actividad') || {};
    const act = of('actividad').sort((a, b) => String(b.semana).localeCompare(String(a.semana)));
    return formWrap('actividad', e.id ? 'Editar semana' : 'Registrar semana',
      g2([field('Semana que empieza el', inp('semana', e.semana || today(), 'date', ' required')), field('Personas que lo vieron', inp('vieron', e.vieron, 'number', ' min="0"')), field('Lo probaron o tocaron', inp('probaron', e.probaron, 'number', ' min="0"')), field('Preguntaron por la marca', inp('preguntaron', e.preguntaron, 'number', ' min="0"')), field('Compraron', inp('compraron', e.compraron, 'number', ' min="0"'))]) +
      field('Frases que escuchamos (una por línea, sin nombres)', `<textarea name="frases" rows="3" placeholder="Me encanta el olor, pero no sé cuánto dura">${esc(e.frases || '')}</textarea>`) +
      field('Nota para la marca (opcional)', `<textarea name="nota" rows="2">${esc(e.nota || '')}</textarea>`),
      e.id ? 'Guardar cambios' : 'Guardar semana') +
      (act.length ? `<div class="card scroll"><table class="list stack"><thead><tr><th>Semana</th><th>Vieron</th><th>Probaron</th><th>Preguntaron</th><th>Compraron</th><th>Estado</th><th></th></tr></thead><tbody>${act.map((a) => `<tr><td>${dayf(a.semana)}</td><td>${num(a.vieron)}</td><td>${num(a.probaron)}</td><td>${num(a.preguntaron)}</td><td>${num(a.compraron)}</td>${stCell(a)}<td>${rowBtns(a.id)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="card"><p class="empty">Aún no hay semanas registradas.</p></div>');
  }
  function tabVentas() {
    const prods = of('producto'); const ventas = of('venta').sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))); const liqs = of('liquidacion');
    const ep = editing('producto') || {}; const ev = editing('venta') || {}; const el = editing('liquidacion') || {};
    const t = of('temporada')[0] || {}; const com = num(t.comision);
    const vendido = ventas.reduce((s, v) => s + num(v.monto), 0);
    const pagado = liqs.filter((l) => l.pago === 'pagado').reduce((s, l) => s + num(l.monto), 0);
    return `<div class="kpis" style="margin-bottom:16px"><div class="kpi"><b>${money(vendido)}</b><span>Vendido</span></div><div class="kpi"><b>${money(vendido * (1 - com / 100))}</b><span>Le toca a la marca${com ? ' (−' + com + '%)' : ''}</span></div><div class="kpi"><b>${money(pagado)}</b><span>Ya le pagamos</span></div><div class="kpi"><b>${money(vendido * (1 - com / 100) - pagado)}</b><span>Por pagarle</span></div></div>
    ${formWrap('venta', ev.id ? 'Editar venta' : 'Registrar venta',
      prods.length ? g2([field('Fecha', inp('fecha', ev.fecha || today(), 'date', ' required')), field('Producto', `<select name="productoId" required>${prods.map((p) => `<option value="${esc(p.id)}" data-precio="${num(p.precio)}"${p.id === ev.productoId ? ' selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select>`), field('Piezas', inp('piezas', ev.piezas || 1, 'number', ' min="1" required')), field('Monto total con IVA', inp('monto', ev.monto, 'number', ' min="0" step="0.01" placeholder="Se calcula con el precio"'))]) : '<p class="empty" style="margin:0">Primero registra los productos que dejó la marca.</p>',
      ev.id ? 'Guardar cambios' : 'Registrar venta')}
    ${ventas.length ? `<div class="card scroll" style="margin-bottom:16px"><table class="list stack"><thead><tr><th>Fecha</th><th>Producto</th><th>Piezas</th><th>Monto</th><th>Estado</th><th></th></tr></thead><tbody>${ventas.map((v) => { const p = prods.find((x) => x.id === v.productoId); return `<tr><td>${dayf(v.fecha)}</td><td>${esc(p ? p.nombre : '—')}</td><td>${num(v.piezas)}</td><td>${money(v.monto)}</td>${stCell(v)}<td>${rowBtns(v.id)}</td></tr>`; }).join('')}</tbody></table></div>` : ''}
    ${formWrap('producto', ep.id ? 'Editar producto' : 'Inventario: agregar producto',
      g2([field('Producto', inp('nombre', ep.nombre, 'text', ' required')), field('Precio al público (con IVA)', inp('precio', ep.precio, 'number', ' min="0" step="0.01"')), field('Piezas que dejó', inp('entregadas', ep.entregadas, 'number', ' min="0"'))]),
      ep.id ? 'Guardar cambios' : 'Agregar producto')}
    ${prods.length ? `<div class="card scroll" style="margin-bottom:16px"><table class="list stack"><thead><tr><th>Producto</th><th>Precio</th><th>Dejó</th><th>Vendidas</th><th>Quedan</th><th>Estado</th><th></th></tr></thead><tbody>${prods.map((p) => { const v = ventas.filter((x) => x.productoId === p.id).reduce((s, x) => s + num(x.piezas), 0); return `<tr><td>${esc(p.nombre)}</td><td>${money(p.precio)}</td><td>${num(p.entregadas)}</td><td>${v}</td><td>${Math.max(0, num(p.entregadas) - v)}</td>${stCell(p)}<td>${rowBtns(p.id)}</td></tr>`; }).join('')}</tbody></table></div>` : ''}
    ${formWrap('liquidacion', el.id ? 'Editar pago a la marca' : 'Pago a la marca por sus ventas',
      g2([field('Concepto', inp('concepto', el.concepto || 'Ventas de ' + MES[new Date().getMonth()].toLowerCase(), 'text', ' required')), field('Fecha', inp('fecha', el.fecha || today(), 'date')), field('Monto', inp('monto', el.monto, 'number', ' min="0" step="0.01" required')), field('Pago', `<select name="pago">${opts([['proceso', 'En proceso'], ['pagado', 'Pagado']], el.pago || 'proceso')}</select>`)]),
      el.id ? 'Guardar cambios' : 'Registrar pago a la marca')}
    ${liqs.length ? `<div class="card scroll"><table class="list stack"><thead><tr><th>Concepto</th><th>Fecha</th><th>Monto</th><th>Pago</th><th>Estado</th><th></th></tr></thead><tbody>${liqs.map((l) => `<tr><td>${esc(l.concepto)}</td><td>${dayf(l.fecha)}</td><td>${money(l.monto)}</td><td><span class="chip">${l.pago === 'pagado' ? 'Pagado' : 'En proceso'}</span></td>${stCell(l)}<td>${rowBtns(l.id)}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  }
  function tabPagos() {
    const e = editing('cargo') || {};
    const cs = of('cargo').sort((a, b) => String(a.vence || '').localeCompare(String(b.vence || '')));
    const pend = cs.filter((c) => c.pago !== 'pagado').reduce((s, c) => s + num(c.monto), 0);
    return `<div class="kpis" style="margin-bottom:16px"><div class="kpi"><b>${money(pend)}</b><span>Pendiente de pago</span></div><div class="kpi"><b>${money(cs.filter((c) => c.pago === 'pagado').reduce((s, c) => s + num(c.monto), 0))}</b><span>Ya pagó</span></div></div>
    ${formWrap('cargo', e.id ? 'Editar pago' : 'Lo que paga la marca',
      g2([field('Concepto', inp('concepto', e.concepto, 'text', ' required placeholder="Ej. Temporada diciembre (precio especial)"')), field('Monto con IVA', inp('monto', e.monto, 'number', ' min="0" step="0.01" required')), field('Fecha límite', inp('vence', e.vence, 'date')), field('Pago', `<select name="pago">${opts([['pendiente', 'Pendiente'], ['pagado', 'Pagado']], e.pago || 'pendiente')}</select>`), field('Pagado el', inp('pagadoEl', e.pagadoEl, 'date'))]),
      e.id ? 'Guardar cambios' : 'Agregar')}
    ${cs.length ? `<div class="card scroll"><table class="list stack"><thead><tr><th>Concepto</th><th>Fecha límite</th><th>Monto</th><th>Pago</th><th>Estado</th><th></th></tr></thead><tbody>${cs.map((c) => `<tr><td>${esc(c.concepto)}</td><td>${dayf(c.vence)}</td><td>${money(c.monto)}</td><td><span class="chip">${c.pago === 'pagado' ? 'Pagado' : 'Pendiente'}</span></td>${stCell(c)}<td>${rowBtns(c.id, c.pago !== 'pagado' && c.visible ? `<button class="btn sm solid" data-px="paid" data-id="${esc(c.id)}">Marcar pagado</button>` : '')}</td></tr>`).join('')}</tbody></table></div>` : '<div class="card"><p class="empty">Aún no hay pagos registrados.</p></div>'}
    <p class="meta" style="margin-top:12px">Esto es lo que ve la marca. Para tus cuentas internas sigue registrando los cobros en Pagos y cobros.</p>`;
  }
  function tabDocumentos() {
    const e = editing('documento') || {};
    const ds = of('documento');
    return formWrap('documento', e.id ? 'Editar documento' : 'Compartir documento',
      g2([field('Título', inp('titulo', e.titulo, 'text', ' required placeholder="Ej. Contrato de temporada"')), field('Fecha', inp('fecha', e.fecha || today(), 'date'))]) +
      field('Archivo' + (e.archivo ? ` <span class="meta">actual: ${esc(e.archivo.name)}</span>` : ''), `<input name="archivo" type="file"${e.id ? '' : ' required'}>`),
      e.id ? 'Guardar cambios' : 'Compartir con la marca') +
      (ds.length ? `<div class="card scroll"><table class="list stack"><thead><tr><th>Documento</th><th>Fecha</th><th>Estado</th><th></th></tr></thead><tbody>${ds.map((d) => `<tr><td>${esc(d.titulo)}<br><span class="meta">${esc(d.archivo ? d.archivo.name : '')}</span></td><td>${dayf(d.fecha)}</td>${stCell(d)}<td>${rowBtns(d.id, d.archivo ? `<button class="btn sm" data-px="open-file" data-id="${esc(d.archivo.path)}">Abrir</button>` : '')}</td></tr>`).join('')}</tbody></table></div>` : '<div class="card"><p class="empty">Aún no hay documentos compartidos.</p></div>');
  }
  function tabMensajes() {
    const ms = of('mensaje').sort((a, b) => (a.at || 0) - (b.at || 0));
    return `<div class="card"><div id="pxmsgs" style="display:flex;flex-direction:column;gap:10px;max-height:460px;overflow-y:auto;padding:4px">${ms.length ? ms.map((m) => `<div style="max-width:78%;padding:12px 16px;border-radius:14px;white-space:pre-wrap;${m.de === 'marca' ? 'align-self:flex-start;background:var(--peach)' : 'align-self:flex-end;background:var(--cream)'}">${esc(m.texto)}<small style="display:block;margin-top:4px;font-size:12px;color:var(--soft,#6E5E5B)">${esc(m.de === 'marca' ? (m.autor || 'La marca') : (m.autor || 'ENTRE'))} · ${m.at ? new Date(m.at).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}</small></div>`).join('') : '<p class="empty">Aún no hay mensajes con esta marca.</p>'}</div>
      <form data-pxf="mensaje" style="display:flex;gap:10px;margin-top:16px;align-items:flex-end"><label style="flex:1"><span class="meta" style="display:block;margin-bottom:6px">Responder como ENTRE</span><textarea name="texto" rows="2" required></textarea></label><button class="btn solid">Enviar</button></form></div>`;
  }

  window.viewMarcaPortal = function () {
    if (!may('marcas')) return '<p class="empty">No tienes acceso a Marcas. Pídeselo a Ale.</p>';
    const b = brandRow();
    if (!PX.items.length && !PX.loading && PX._loadedFor !== PX.brand) { PX._loadedFor = PX.brand; load(); }
    const unread = PX.unread[PX.brand] || 0;
    const pendBy = {}; PX.items.forEach((x) => { if (!x.visible && x.data && x.data.estado === 'pendiente') { const t = KTAB[x.kind]; if (t) pendBy[t] = (pendBy[t] || 0) + 1; } });
    const nPend = Object.values(pendBy).reduce((s, n) => s + n, 0);
    const banner = isAdmin()
      ? (nPend ? `<div class="banner" style="display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:16px;background:var(--peach,#F6D7C5);border-style:solid"><span><b>${nPend} ${nPend === 1 ? 'cosa espera' : 'cosas esperan'} tu aprobación</b> · ${Object.entries(pendBy).map(([t, n]) => esc((TABS.find((x) => x[0] === t) || [, t])[1]) + ' (' + n + ')').join(', ')}</span><button class="btn sm solid" data-px="approve-all">Aprobar todo</button></div>` : '')
      : `<div class="banner" style="margin-bottom:16px">Lo que guardes aquí le llega a Ale para aprobación. La marca lo ve cuando ella lo aprueba.</div>`;
    let body = '';
    try { body = { temporada: tabTemporada, reportes: tabReportes, actividad: tabActividad, ventas: tabVentas, pagos: tabPagos, documentos: tabDocumentos, mensajes: tabMensajes }[PX.tab](); } catch (e) { console.error(e); body = '<p class="empty">Algo falló al mostrar esta sección.</p>'; }
    return `<p style="margin:0 0 8px"><a href="#marcas">← Marcas</a></p>
    <div class="top"><div><span class="hand">lo que ve la marca</span><h1>${esc(b.name || 'Marca')}</h1><p class="meta" style="margin:8px 0 0">La marca ve aquí solo lo publicado, en <b>entre-world.com/mi-marca</b>.</p></div>${isAdmin() ? `<a class="btn" href="/mi-marca/?ver=${encodeURIComponent(PX.brand)}" target="_blank" rel="noopener">Ver como la marca ↗</a>` : ''}</div>${banner}
    <div class="tools" role="tablist" style="flex-wrap:wrap;gap:6px">${TABS.map(([k, l]) => `<button class="btn sm${PX.tab === k ? ' solid' : ''}" role="tab" aria-selected="${PX.tab === k}" data-px="tab" data-id="${k}">${l}${k === 'mensajes' && unread ? ` <span class="n">${unread}</span>` : ''}${pendBy[k] ? ` <span class="n" title="por aprobar">${pendBy[k]}</span>` : ''}</button>`).join('')}</div>
    ${PX.loading && !PX.items.length ? '<p class="meta">Cargando…</p>' : body}`;
  };
  window.pxOpen = function (id) {
    if (PX.brand !== id) { PX.brand = id; PX.items = []; PX.access = []; PX.edit = null; PX._loadedFor = null; PX.tab = 'temporada'; }
    load();
  };
  window.pxUnread = (id) => id ? (PX.unread[id] || 0) : Object.values(PX.unread).reduce((a, b) => a + b, 0) + (isAdmin() ? Object.values(PX.pending).reduce((a, b) => a + b, 0) : 0);
  window.pxPending = (id) => isAdmin() ? (PX.pending[id] || 0) : 0;
  window.pxKeep = function () { const a = document.activeElement; const f = a && a.closest && a.closest('form[data-pxf]'); return !!(f && [...f.querySelectorAll('input,textarea')].some((x) => x.type !== 'file' && x.type !== 'checkbox' && x.value && x.value !== x.defaultValue)); };

  async function markRead() {
    const ms = PX.items.filter((i) => i.kind === 'mensaje' && i.data && i.data.de === 'marca' && !i.data.leido);
    if (!ms.length) return;
    await Promise.all(ms.map((m) => sb.from('brand_items').update({ data: { ...m.data, leido: true } }).eq('id', m.id)));
    loadUnread(); load();
  }

  /* ---------- acciones ---------- */
  document.addEventListener('click', async (ev) => {
    const el = ev.target.closest('[data-px]'); if (!el) return;
    ev.preventDefault();
    const a = el.dataset.px, id = el.dataset.id;
    if (a === 'tab') { PX.tab = id; PX.edit = null; render(); if (id === 'mensajes') { markRead(); setTimeout(() => { const b = document.getElementById('pxmsgs'); if (b) b.scrollTop = b.scrollHeight; }, 30); } return; }
    if (a === 'cancel') { PX.edit = null; render(); return; }
    if (a === 'edit') { PX.edit = id; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (a === 'del') { if (!confirm('¿Borrar esto? La marca dejará de verlo.')) return; const r = await sb.from('brand_items').delete().eq('id', id); if (ok(r, 'Borrado')) load(); return; }
    if (a === 'vis') { const it = PX.items.find((x) => x.id === id); const r = await sb.from('brand_items').update({ visible: !it.visible }).eq('id', id); if (ok(r, it.visible ? 'Ahora es borrador' : 'Publicado: la marca ya lo ve')) load(); return; }
    if (a === 'approve') { const it = PX.items.find((x) => x.id === id); const r = await sb.from('brand_items').update({ visible: true, data: { ...it.data, estado: 'aprobado', aprobadoPor: myName(), aprobado: Date.now() } }).eq('id', id); if (ok(r, 'Aprobado: la marca ya lo ve')) { load(); loadUnread(); } return; }
    if (a === 'reject') { const nota = prompt('¿Qué hay que cambiar? (lo verá quien lo mandó)'); if (nota === null) return; const it = PX.items.find((x) => x.id === id); const r = await sb.from('brand_items').update({ visible: false, data: { ...it.data, estado: 'rechazado', nota_revision: nota.trim() } }).eq('id', id); if (ok(r, 'Devuelto con tus comentarios')) { load(); loadUnread(); } return; }
    if (a === 'approve-all') { const ps = PX.items.filter((x) => !x.visible && x.data && x.data.estado === 'pendiente'); if (!ps.length || !confirm('¿Aprobar y publicar ' + ps.length + ' cosas para esta marca?')) return; await Promise.all(ps.map((it) => sb.from('brand_items').update({ visible: true, data: { ...it.data, estado: 'aprobado', aprobadoPor: myName(), aprobado: Date.now() } }).eq('id', it.id))); toast('Todo aprobado'); load(); loadUnread(); return; }
    if (a === 'paid') { const r = await patch(id, { pago: 'pagado', pagadoEl: today() }); if (ok(r, 'Marcado como pagado')) load(); return; }
    if (a === 'acc-del') { if (!confirm('¿Quitarle el acceso a ' + id + '?')) return; const r = await sb.from('brand_access').delete().eq('brand_id', PX.brand).eq('email', id); if (ok(r, 'Acceso quitado')) load(); return; }
    if (a === 'open-file') { const w = window.open('', '_blank'); const r = await sb.storage.from('marcas').createSignedUrl(id, 600); if (r.error) { if (w) w.close(); toast('No se pudo abrir.'); return; } if (w) w.location = r.data.signedUrl; return; }
    if (a === 'copy-inv') {
      const b = brandRow();
      const txt = `¡Hola! Ya está listo el espacio de ${b.name || 'tu marca'} en ENTRE ✦\n\nAhí vas a ver cómo va tu temporada en el estudio, tus reportes de pistas, la actividad de cada semana, tus ventas y pagos, y puedes escribirnos.\n\nEntra a https://entre-world.com/mi-marca/ , escribe este mismo correo y te llega un link para entrar (sin contraseña). Si no lo ves, revisa spam.`;
      try { await navigator.clipboard.writeText(txt); toast('Mensaje copiado. Pégalo en WhatsApp o correo.'); } catch (e) { prompt('Copia el mensaje:', txt); }
    }
  });

  document.addEventListener('change', (ev) => {
    const f = ev.target.closest('form[data-pxf="venta"]'); if (!f) return;
    if (ev.target.name === 'productoId' || ev.target.name === 'piezas') {
      const o = f.productoId.selectedOptions[0]; const p = o ? num(o.dataset.precio) : 0;
      if (p) f.monto.value = (p * num(f.piezas.value)).toFixed(2).replace(/\.00$/, '');
    }
  });

  document.addEventListener('submit', async (ev) => {
    const f = ev.target.closest('form[data-pxf]'); if (!f) return;
    ev.preventDefault();
    const k = f.dataset.pxf; const fd = Object.fromEntries(new FormData(f)); const btn = f.querySelector('button:not([type=button])'); if (btn) btn.disabled = true;
    try {
      let r;
      if (k === 'temporada') {
        r = await upsert(PX.brand + '__temporada', 'temporada', { marca: fd.marca.trim(), titulo: fd.titulo.trim(), paquete: fd.paquete, modalidad: fd.modalidad, inicio: fd.inicio, fin: fd.fin, comision: fd.comision, nota: fd.nota.trim() }, true);
        if (ok(r, 'Temporada guardada')) load(); return;
      }
      if (k === 'acceso') {
        const em = fd.email.trim().toLowerCase();
        r = await sb.from('brand_access').upsert({ email: em, brand_id: PX.brand });
        if (ok(r, 'Listo: ' + em + ' ya puede entrar')) { f.reset(); load(); } return;
      }
      if (k === 'mensaje') {
        r = await upsert(nid('msg'), 'mensaje', { de: 'entre', autor: myName() + ' · ENTRE', texto: fd.texto.trim(), at: Date.now() }, true);
        if (ok(r)) { f.reset(); await load(); const b = document.getElementById('pxmsgs'); if (b) b.scrollTop = b.scrollHeight; } return;
      }
      const prev = PX.edit ? PX.items.find((x) => x.id === PX.edit) : null;
      const id = prev ? prev.id : nid(k);
      let data = { ...(prev ? prev.data : {}) }; let visible = prev ? prev.visible : true;
      const fileIn = f.querySelector('input[type=file]');
      if (fileIn && fileIn.files[0]) { toast('Subiendo archivo…'); const up = await upload(fileIn.files[0]); if (!up) return; data.archivo = up; }
      if (k === 'reporte') { Object.assign(data, { tipo: fd.tipo, titulo: fd.titulo.trim(), fecha: fd.fecha, resumen: fd.resumen.trim() }); visible = !!fd.visible; }
      if (k === 'actividad') Object.assign(data, { semana: fd.semana, vieron: num(fd.vieron), probaron: num(fd.probaron), preguntaron: num(fd.preguntaron), compraron: num(fd.compraron), frases: fd.frases.trim(), nota: fd.nota.trim() });
      if (k === 'producto') Object.assign(data, { nombre: fd.nombre.trim(), precio: num(fd.precio), entregadas: num(fd.entregadas) });
      if (k === 'venta') { const p = of('producto').find((x) => x.id === fd.productoId); Object.assign(data, { fecha: fd.fecha, productoId: fd.productoId, piezas: num(fd.piezas), monto: fd.monto !== '' ? num(fd.monto) : num(p && p.precio) * num(fd.piezas) }); }
      if (k === 'liquidacion') Object.assign(data, { concepto: fd.concepto.trim(), fecha: fd.fecha, monto: num(fd.monto), pago: fd.pago });
      if (k === 'cargo') Object.assign(data, { concepto: fd.concepto.trim(), monto: num(fd.monto), vence: fd.vence, pago: fd.pago, pagadoEl: fd.pago === 'pagado' ? (fd.pagadoEl || today()) : '' });
      if (k === 'documento') Object.assign(data, { titulo: fd.titulo.trim(), fecha: fd.fecha });
      if (isAdmin()) { data.estado = 'aprobado'; data.aprobadoPor = myName(); if (k !== 'reporte') visible = true; }
      else { visible = false; data.estado = 'pendiente'; data.por = myName(); data.enviado = Date.now(); delete data.nota_revision; }
      r = await upsert(id, k, data, visible);
      const msg = !isAdmin() ? 'Enviado a Ale para aprobación' : k === 'reporte' ? (visible ? 'Publicado: la marca ya lo ve' : 'Guardado como borrador') : 'Publicado: la marca ya lo ve';
      if (ok(r, msg)) { PX.edit = null; f.reset(); load(); loadUnread(); }
    } finally { if (btn) btn.disabled = false; }
  });

  if (sb) { subscribe(); loadUnread(); }
  // Si Backstage abrió directo en #marca:<id>, volver a enrutar ahora que este módulo existe
  if (decodeURIComponent(location.hash).startsWith('#marca:')) window.dispatchEvent(new HashChangeEvent('hashchange'));
})();
