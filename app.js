const STORAGE_KEY = "electroautomatismos-biomed-v2";
const LEGACY_STORAGE_KEY = "electroautomatismos-biomed-v1";
const API_BASE = `${window.location.origin}/api`;

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const today = () => new Date().toISOString().slice(0, 10);
const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char]));
const normalizeText = value => String(value || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

let importedRows = [];
let importMode = "inventory";
let logoTargetInstitutionId = null;
let pendingTemplateImage = "";
let pendingSignatureImage = "";
let currentReportId = null;

const defaultTemplateFields = {
  technical: {
    sources: ["Electricidad"],
    voltageMin: "110",
    voltageMax: "110",
    currentMin: "0.5",
    currentMax: "0.5",
    power: "20",
    frequency: "50/60",
    pressure: "0",
    speed: "0",
    temperature: "25",
    weight: "1"
  },
  accessories: [{ name: "Por registrar", brand: "N/R", model: "N/R", serial: "N/R" }],
  support: { manual: "No", plans: "No", use: "Médico", risk: "Alto" },
  technology: ["Electrónico"],
  biomedicalClass: ["Diagnóstico"]
};

const demoState = {
  institutions: [
    {
      id: "inst-1",
      name: "E.S.E. Hospital Pijiño del Carmen",
      nit: "819001274-7",
      code: "4754500046",
      address: "Carrera 5 # 7A-119",
      city: "Pijiño del Carmen",
      department: "Magdalena",
      logo: "",
      sites: [
        { id: "site-1", name: "Sede principal", type: "Sede principal", city: "Pijiño del Carmen", address: "Carrera 5 # 7A-119" },
        { id: "site-2", name: "Centro de Salud Filadelfia", type: "Centro de salud", city: "Pijiño del Carmen", address: "Corregimiento Filadelfia" },
        { id: "site-3", name: "Puesto de Salud Cabrera", type: "Puesto de salud", city: "Pijiño del Carmen", address: "Corregimiento Cabrera" }
      ]
    },
    {
      id: "inst-2",
      name: "E.S.E. Hospital Local San José",
      nit: "900172640-2",
      code: "4700101123",
      address: "Calle 16 # 8-20",
      city: "Santa Marta",
      department: "Magdalena",
      logo: "",
      sites: [
        { id: "site-4", name: "Sede Central", type: "Sede principal", city: "Santa Marta", address: "Calle 16 # 8-20" },
        { id: "site-5", name: "Centro de Salud La Esperanza", type: "Centro de salud", city: "Santa Marta", address: "Barrio La Esperanza" }
      ]
    }
  ],
  templates: [
    createTemplate({ id: "tpl-1", name: "Desfibrilador", brand: "Hearth Save", model: "YA5", riskClass: "IIB", healthRegistration: "2023EBC-0026515" }),
    createTemplate({ id: "tpl-2", name: "Succionador", brand: "Cami", model: "New Aspiret", riskClass: "IIA" }),
    createTemplate({ id: "tpl-3", name: "Monitor de signos vitales", brand: "Northern Meditec", model: "Aquarius", riskClass: "IIB", healthRegistration: "2023EBC-0026515" }),
    createTemplate({ id: "tpl-4", name: "Equipo de rayos X fijo", brand: "Siemens", model: "Multix Select", riskClass: "IIB", periodicity: "Semestral" })
  ],
  profiles: [
    { id: "prof-1", name: "Profesional biomédico 1", role: "Profesional biomédico", signature: "" },
    { id: "prof-2", name: "Profesional biomédico 2", role: "Profesional biomédico", signature: "" }
  ],
  scheduleSettings: {},
  reports: [],
  equipment: [
    createEquipment({ id: "eq-1", templateId: "tpl-1", institutionId: "inst-1", siteId: "site-1", item: 1, area: "Urgencias", room: "Ambulancia OWA 020", serial: "97848", status: "Operativo", createdAt: "2026-06-28", professionalId: "prof-1" }),
    createEquipment({ id: "eq-2", templateId: "tpl-2", institutionId: "inst-1", siteId: "site-1", item: 2, area: "Urgencias", room: "Ambulancia OWA 020", serial: "353637", status: "Operativo", createdAt: "2026-06-27", professionalId: "prof-1" }),
    createEquipment({ id: "eq-3", templateId: "tpl-3", institutionId: "inst-1", siteId: "site-1", item: 3, area: "Urgencias", room: "Ambulancia OWA 020", serial: "JH01CA16051", status: "Operativo", createdAt: "2026-06-26", professionalId: "prof-2" }),
    createEquipment({ id: "eq-4", templateId: "tpl-4", institutionId: "inst-2", siteId: "site-4", item: 1, area: "Imágenes diagnósticas", room: "Sala de radiología", serial: "RX-71892", status: "Operativo", createdAt: "2026-06-10", professionalId: "prof-1" })
  ]
};

let state = loadState();

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function structuredCopy(value) {
  return JSON.parse(JSON.stringify(value));
}

function templateKey(input = {}) {
  return [input.name, input.brand, input.model].map(normalizeText).join("|");
}

function createTemplate(input = {}) {
  return {
    id: input.id || uid("tpl"),
    name: input.name || "",
    brand: input.brand || "",
    model: input.model || "",
    riskClass: input.riskClass || "IIB",
    healthRegistration: input.healthRegistration || "",
    periodicity: input.periodicity || "Automática",
    image: input.image || "",
    technical: { ...defaultTemplateFields.technical, ...(input.technical || {}) },
    accessories: Array.isArray(input.accessories) && input.accessories.length ? input.accessories : structuredCopy(defaultTemplateFields.accessories),
    support: { ...defaultTemplateFields.support, ...(input.support || {}) },
    technology: Array.isArray(input.technology) ? input.technology : [input.technology || "Electrónico"].filter(Boolean),
    biomedicalClass: Array.isArray(input.biomedicalClass) ? input.biomedicalClass : [input.biomedicalClass || "Diagnóstico"].filter(Boolean),
    updatedAt: input.updatedAt || today()
  };
}

function createEquipment(input = {}) {
  return {
    id: input.id || uid("eq"),
    templateId: input.templateId || "",
    institutionId: input.institutionId || "",
    siteId: input.siteId || "",
    item: Number(input.item || 1),
    area: input.area || "",
    room: input.room || "",
    serial: input.serial || input.numero_serie || "",
    status: input.status || input.estado_equipo || "Operativo",
    professionalId: input.professionalId || "",
    areaChief: input.areaChief || "",
    createdAt: input.createdAt || today(),
    name: input.name || "",
    brand: input.brand || "",
    model: input.model || "",
    riskClass: input.riskClass || "",
    healthRegistration: input.healthRegistration || ""
  };
}

function createReport(input = {}) {
  return {
    id: input.id || uid("rep"),
    number: input.number || 0,
    equipmentId: input.equipmentId || "",
    institutionId: input.institutionId || "",
    siteId: input.siteId || "",
    area: input.area || "",
    date: input.date || today(),
    serviceType: input.serviceType || "Preventivo",
    otherService: input.otherService || "",
    initialState: input.initialState || "Buen estado",
    initialDetails: Array.isArray(input.initialDetails) ? input.initialDetails : [],
    accessoryState: input.accessoryState || "Buen estado",
    protocol: Array.isArray(input.protocol) ? input.protocol : defaultProtocolItems(),
    observations: input.observations || "",
    professionalId: input.professionalId || "",
    workerSignature: input.workerSignature || "",
    receivedBy: input.receivedBy || "",
    receiverSignature: input.receiverSignature || "",
    status: normalizeText(input.status) === "al dia" ? "Al día" : (input.status || "Pendiente"),
    createdAt: input.createdAt || today()
  };
}

function nextReportNumber() {
  const max = Math.max(2884, ...((state?.reports || []).map(report => Number(report.number) || 0)));
  return max + 1;
}

function defaultProtocolItems() {
  return [
    "Ubicación y desconexión de cables, conectores y/o módulos",
    "Verificación del sistema eléctrico (batería, fuente de voltaje, adaptador, switch, on/off, otros)",
    "Verificación del sistema electrónico (pistas conductivas, componentes electrónicos, conectores, otros)",
    "Verificación del sistema neumático (válvulas, mangueras, tanques, otros)",
    "Verificación del sistema mecánico (ruedas, soportes, barandas, otros)",
    "Verificación del sistema hidráulico (gatos, piñones, otros) lubricación de partes y/o accesorios mecánicos e hidráulicos",
    "Limpieza de pistas conductivas, componentes electrónicos y conectores",
    "Limpieza de partes y/o accesorios mecánicos e hidráulicos",
    "Limpieza de partes y/o accesorios eléctricos",
    "Montajes de tarjetas, partes módulos y conexiones eléctricas",
    "Prueba de funcionamiento inicial",
    "Limpieza integral externa del equipo y/o accesorios",
    "Prueba de funcionamiento final en presencia del operador"
  ];
}

function normalizeState(input) {
  const next = {
    institutions: Array.isArray(input?.institutions) ? input.institutions : [],
    equipment: Array.isArray(input?.equipment) ? input.equipment : [],
    templates: Array.isArray(input?.templates) ? input.templates : [],
    profiles: Array.isArray(input?.profiles) ? input.profiles : [],
    scheduleSettings: input?.scheduleSettings && typeof input.scheduleSettings === "object" ? input.scheduleSettings : {},
    reports: Array.isArray(input?.reports) ? input.reports : []
  };

  next.institutions = next.institutions.map(inst => ({
    id: inst.id || uid("inst"),
    name: inst.name || inst.nombre || "Institución sin nombre",
    nit: inst.nit || "",
    code: inst.code || inst.codigo_habilitacion || "",
    address: inst.address || "",
    city: inst.city || "",
    department: inst.department || "",
    logo: inst.logo || "",
    sites: Array.isArray(inst.sites) ? inst.sites.map(site => ({
      id: site.id || uid("site"),
      name: site.name || site.nombre || "Sede sin nombre",
      type: site.type || site.tipo || "Sede principal",
      city: site.city || "",
      address: site.address || ""
    })) : []
  }));

  next.templates = next.templates.map(createTemplate);
  next.profiles = next.profiles.length ? next.profiles.map(profile => ({
    id: profile.id || uid("prof"),
    name: profile.name || "Profesional biomédico",
    role: profile.role || "Profesional biomédico",
    signature: profile.signature || ""
  })) : structuredCopy(demoState.profiles);

  const templateByKey = new Map(next.templates.map(template => [templateKey(template), template]));
  const equipmentTemplatesToCreate = [];

  next.equipment = next.equipment.map(item => {
    const equipment = createEquipment(item);
    if (!equipment.templateId) {
      const key = templateKey(item);
      let template = templateByKey.get(key);
      if (!template && key !== "||") {
        template = createTemplate({
          name: item.name || "Equipo sin nombre",
          brand: item.brand || "N/R",
          model: item.model || "N/R",
          riskClass: item.riskClass || "IIB",
          healthRegistration: item.healthRegistration || "",
          technical: item.technical,
          support: item.support,
          technology: item.technology,
          biomedicalClass: item.biomedicalClass
        });
        templateByKey.set(key, template);
        equipmentTemplatesToCreate.push(template);
      }
      equipment.templateId = template?.id || "";
    }
    if (!equipment.professionalId && next.profiles[0]) equipment.professionalId = next.profiles[0].id;
    return equipment;
  });

  if (equipmentTemplatesToCreate.length) next.templates.push(...equipmentTemplatesToCreate);
  next.reports = next.reports.map(createReport);
  return next;
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY));
    if (saved?.institutions && saved?.equipment) return normalizeState(saved);
  } catch (error) {
    console.warn("No fue posible leer los datos locales", error);
  }
  return normalizeState(demoState);
}

function saveState() {
  state = normalizeState(state);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  saveStateToServer();
  renderAll();
}

async function loadStateFromServer() {
  try {
    const response = await fetch(`${API_BASE}/state`);
    if (response.status === 401) {
      window.location.href = "/login";
      return;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const serverState = await response.json();
    if (serverState?.institutions && serverState?.equipment) {
      state = normalizeState(serverState);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      renderAll();
      showToast("Base de datos SQLite conectada");
    }
  } catch (error) {
    console.info("Modo sin servidor: usando guardado del navegador", error.message);
  }
}

async function saveStateToServer() {
  try {
    const response = await fetch(`${API_BASE}/state`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state)
    });
    if (response.status === 401) {
      window.location.href = "/login";
      return;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (error) {
    console.info("No se pudo guardar en SQLite; queda guardado en el navegador", error.message);
  }
}

function institutionById(id) {
  return state.institutions.find(inst => inst.id === id);
}

function siteById(instId, siteId) {
  return institutionById(instId)?.sites.find(site => site.id === siteId);
}

function templateById(id) {
  return state.templates.find(template => template.id === id);
}

function profileById(id) {
  return state.profiles.find(profile => profile.id === id);
}

function resolvedEquipment(equipment) {
  const template = templateById(equipment.templateId) || {};
  return {
    ...equipment,
    name: template.name || equipment.name || "",
    brand: template.brand || equipment.brand || "",
    model: template.model || equipment.model || "",
    riskClass: template.riskClass || equipment.riskClass || "",
    healthRegistration: template.healthRegistration || equipment.healthRegistration || "",
    periodicity: equipmentPeriod(template.name ? template : equipment),
    template
  };
}

function equipmentPeriod(equipment) {
  if (equipment.periodicity && equipment.periodicity !== "Automática") return equipment.periodicity;
  return /(rayos?\s*x|radiograf|nevera|congelador)/i.test(equipment.name || "") ? "Semestral" : "Trimestral";
}

function statusClass(status) {
  if (status === "Operativo") return "operativo";
  if (status === "En mantenimiento") return "mantenimiento";
  return "fuera";
}

function renderAll() {
  renderDashboard();
  renderInstitutions();
  renderTemplates();
  renderProfiles();
  renderReports();
  refreshSelectors();
  renderInventory();
  renderSchedule();
}

function renderDashboard() {
  const equipment = state.equipment.map(resolvedEquipment);
  const operational = equipment.filter(eq => eq.status === "Operativo").length;
  $("#statEquipment").textContent = equipment.length;
  $("#statOperational").textContent = operational;
  $("#statOperationalNote").textContent = `${equipment.length ? Math.round(operational * 100 / equipment.length) : 0}% del inventario`;
  $("#statTemplates").textContent = state.templates.length;
  $("#statInstitutions").textContent = state.institutions.length;
  $("#statSitesNote").textContent = `${state.institutions.reduce((sum, inst) => sum + inst.sites.length, 0)} sedes registradas`;
  const pendingReports = state.reports.filter(report => report.status !== "Al día").length;
  $("#statReportsPending").textContent = pendingReports;
  $("#statReportsNote").textContent = `${state.reports.length} informes generados`;

  const upcoming = getUpcomingMaintenances();
  $("#upcomingList").innerHTML = upcoming.length ? upcoming.slice(0, 4).map(({ equipment, date }) => {
    const inst = institutionById(equipment.institutionId);
    const site = siteById(equipment.institutionId, equipment.siteId);
    return `<div class="upcoming-item">
      <time><b>${date.toLocaleDateString("es-CO", { day: "2-digit" })}</b><span>${date.toLocaleDateString("es-CO", { month: "short" })}</span></time>
      <div><strong>${escapeHtml(equipment.name)} · ${escapeHtml(equipment.brand)}</strong><small>${escapeHtml(inst?.name)} · ${escapeHtml(site?.name)}</small></div>
      <span class="frequency">${equipment.periodicity}</span>
    </div>`;
  }).join("") : `<div class="empty-state">No hay mantenimientos próximos en los siguientes 30 días.</div>`;

  $("#institutionSummary").innerHTML = state.institutions.slice(0, 3).map(inst => {
    const count = state.equipment.filter(eq => eq.institutionId === inst.id).length;
    return `<div class="institution-mini">${logoBlock(inst)}
      <div><strong>${escapeHtml(inst.name)}</strong><small>${escapeHtml(inst.city)} · ${inst.sites.length} sedes</small></div><b>${count}</b>
    </div>`;
  }).join("") || `<div class="empty-state">Agregue su primera institución.</div>`;

  $("#recentEquipment").innerHTML = [...state.equipment].map(resolvedEquipment).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5).map(eq => {
    const inst = institutionById(eq.institutionId);
    const site = siteById(eq.institutionId, eq.siteId);
    return `<tr>
      <td>${equipmentCell(eq)}</td>
      <td><b>${escapeHtml(inst?.name || "")}</b><small>${escapeHtml(site?.name || "")}</small></td>
      <td>${escapeHtml(eq.area)}<small>${escapeHtml(eq.room)}</small></td>
      <td>${escapeHtml(eq.serial)}</td>
      <td><span class="badge ${statusClass(eq.status)}">${escapeHtml(eq.status)}</span></td>
      <td><button class="row-action" data-life-sheet="${eq.id}">Hoja de vida</button></td>
    </tr>`;
  }).join("");
}

function logoBlock(inst, className = "institution-logo") {
  return inst?.logo ? `<img class="${className}" src="${inst.logo}" alt="Logo ${escapeHtml(inst.name)}">` : `<div class="hospital-icon ${className}">🏥</div>`;
}

function equipmentImageBlock(template, className = "equipment-thumb") {
  if (template?.image) return `<img class="${className} equipment-photo-thumb" src="${template.image}" alt="${escapeHtml(template.name)}">`;
  const initials = (template?.name || "EQ").split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  return `<div class="${className}">${escapeHtml(initials)}</div>`;
}

function equipmentCell(eq) {
  return `<div class="equipment-cell">${equipmentImageBlock(eq.template)}
    <div><strong>${escapeHtml(eq.name)}</strong><small>${escapeHtml(eq.brand)} · ${escapeHtml(eq.model)}</small></div>
  </div>`;
}

function renderInstitutions() {
  $("#institutionCards").innerHTML = state.institutions.map(inst => {
    const equipment = state.equipment.filter(eq => eq.institutionId === inst.id);
    return `<article class="institution-card">
      <div class="institution-head">
        ${logoBlock(inst)}
        <div><h3>${escapeHtml(inst.name)}</h3><p>${escapeHtml(inst.city)} · NIT ${escapeHtml(inst.nit || "N/R")}</p></div>
      </div>
      <div class="institution-numbers">
        <div><b>${equipment.length}</b><span>Equipos</span></div>
        <div><b>${equipment.filter(eq => eq.status === "Operativo").length}</b><span>Operativos</span></div>
        <div><b>${inst.sites.length}</b><span>Sedes</span></div>
      </div>
      <div class="institution-actions">
        <button class="secondary-button compact-button" data-upload-logo="${inst.id}">Subir logo</button>
        ${inst.logo ? `<button class="danger-button compact-button" data-delete-logo="${inst.id}">Eliminar logo</button>` : ""}
        <button class="danger-button compact-button" data-delete-institution="${inst.id}">Eliminar institución</button>
      </div>
      <div class="site-list">${inst.sites.map(site => {
        const count = equipment.filter(eq => eq.siteId === site.id).length;
        return `<div class="site-pill">
          <span>${escapeHtml(site.type)}</span><b>${escapeHtml(site.name)}</b><small>${count} equipos</small>
          <button class="row-action danger-text" data-delete-site="${inst.id}|${site.id}">Eliminar</button>
        </div>`;
      }).join("")}</div>
      <button class="wide-link" data-add-site="${inst.id}">Agregar sede o puesto de salud <span>＋</span></button>
    </article>`;
  }).join("") || `<div class="empty-state">Todavía no hay instituciones registradas.</div>`;
}

function renderTemplates() {
  const query = normalizeText($("#templateSearch")?.value || "");
  const templates = state.templates.filter(template => !query || normalizeText(`${template.name} ${template.brand} ${template.model}`).includes(query));
  $("#templateTable").innerHTML = templates.map(template => {
    const used = state.equipment.filter(eq => eq.templateId === template.id).length;
    return `<tr>
      <td>${equipmentImageBlock(template, "template-photo")}</td>
      <td><b>${escapeHtml(template.name)}</b><small>Plantilla técnica</small></td>
      <td>${escapeHtml(template.brand)}<small>${escapeHtml(template.model)}</small></td>
      <td>${escapeHtml(template.riskClass)}</td>
      <td>${equipmentPeriod(template)}</td>
      <td>${used} equipos</td>
      <td>
        <button class="row-action" data-template-sheet="${template.id}">Hoja general</button><br>
        <button class="row-action" data-edit-template="${template.id}">Editar</button>
      </td>
    </tr>`;
  }).join("") || `<tr><td colspan="7" class="empty-state">No hay plantillas con ese filtro.</td></tr>`;
  $("#templateCount").textContent = `${templates.length} plantillas`;
}

function renderProfiles() {
  $("#profileCards").innerHTML = state.profiles.map(profile => `<article class="profile-card">
    <div class="avatar large-avatar">${escapeHtml(profile.name.split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase())}</div>
    <div>
      <h3>${escapeHtml(profile.name)}</h3>
      <p>${escapeHtml(profile.role)}</p>
      <div class="signature-preview">${profile.signature ? `<img src="${profile.signature}" alt="Firma">` : `<span>Sin firma cargada</span>`}</div>
      <div class="institution-actions">
        <button class="secondary-button compact-button" data-edit-profile="${profile.id}">Editar</button>
        <button class="danger-button compact-button" data-delete-profile="${profile.id}">Eliminar</button>
      </div>
    </div>
  </article>`).join("") || `<div class="empty-state">Agregue los perfiles de los profesionales biomédicos.</div>`;
}

function renderReports() {
  const table = $("#reportsTable");
  if (!table) return;
  const instId = $("#reportInstitution")?.value || "";
  const siteId = $("#reportSite")?.value || "";
  const area = normalizeText($("#reportAreaFilter")?.value || "");
  const month = $("#reportMonthFilter")?.value || "";
  const reports = state.reports.filter(report => {
    return (!instId || report.institutionId === instId)
      && (!siteId || report.siteId === siteId)
      && (!area || normalizeText(report.area).includes(area))
      && (!month || String(report.date || "").startsWith(month));
  });

  table.innerHTML = reports.map(report => {
    const eq = resolvedEquipment(state.equipment.find(item => item.id === report.equipmentId) || {});
    const inst = institutionById(report.institutionId);
    return `<tr>
      <td><b>${escapeHtml(report.number || "N/R")}</b></td>
      <td>${equipmentCell(eq)}</td>
      <td>${escapeHtml(inst?.name || "")}<small>${escapeHtml(report.area || "")}</small></td>
      <td>${escapeHtml(report.date || "")}</td>
      <td><span class="badge ${normalizeText(report.status) === "al dia" ? "operativo" : "mantenimiento"}">${escapeHtml(report.status)}</span></td>
      <td>
        <button class="row-action" data-edit-report="${report.id}">Editar</button><br>
        <button class="row-action" data-print-one-report="${report.id}">Imprimir</button><br>
        <button class="row-action danger-text" data-delete-report="${report.id}">Eliminar</button>
      </td>
    </tr>`;
  }).join("") || `<tr><td colspan="6" class="empty-state">No hay informes con ese filtro.</td></tr>`;
  $("#reportsCount").textContent = `${reports.length} ${reports.length === 1 ? "informe" : "informes"}`;
}

function refreshSelectors() {
  const institutionOptions = state.institutions.map(inst => `<option value="${inst.id}">${escapeHtml(inst.name)}</option>`).join("");
  const institutionFilterCurrent = $("#institutionFilter").value;
  $("#institutionFilter").innerHTML = `<option value="">Todas las instituciones</option>${institutionOptions}`;
  $("#institutionFilter").value = state.institutions.some(inst => inst.id === institutionFilterCurrent) ? institutionFilterCurrent : "";

  ["equipmentInstitution", "importInstitution", "scheduleInstitution", "bulkInstitution", "reportInstitution", "generatorInstitution"].forEach(id => {
    const select = $(`#${id}`);
    if (!select) return;
    const current = select.value;
    select.innerHTML = ["bulkInstitution", "reportInstitution"].includes(id) ? `<option value="">Todas</option>${institutionOptions}` : institutionOptions;
    if (state.institutions.some(inst => inst.id === current)) select.value = current;
  });

  const templateOptions = state.templates.map(template => `<option value="${template.id}">${escapeHtml(template.name)} · ${escapeHtml(template.brand)} · ${escapeHtml(template.model)}</option>`).join("");
  $("#equipmentTemplate").innerHTML = templateOptions || `<option value="">Primero cree una plantilla</option>`;

  const profileOptions = state.profiles.map(profile => `<option value="${profile.id}">${escapeHtml(profile.name)} · ${escapeHtml(profile.role)}</option>`).join("");
  $("#equipmentProfessional").innerHTML = `<option value="">Sin seleccionar</option>${profileOptions}`;

  updateSiteSelect($("#equipmentInstitution"), $("#equipmentSite"));
  updateSiteSelect($("#importInstitution"), $("#importSite"));
  updateSiteSelect($("#scheduleInstitution"), $("#scheduleSite"), true);
  updateSiteSelect($("#bulkInstitution"), $("#bulkSite"), true);
  updateSiteSelect($("#reportInstitution"), $("#reportSite"), true);
  updateSiteSelect($("#generatorInstitution"), $("#generatorSite"));
  updateAreaSelect($("#scheduleInstitution"), $("#scheduleSite"), $("#scheduleArea"), true);
  updateAreaSelect($("#generatorInstitution"), $("#generatorSite"), $("#generatorArea"));
  applyScheduleControls();

  const generatorProfiles = state.profiles.map(profile => `<option value="${profile.id}">${escapeHtml(profile.name)} · ${escapeHtml(profile.role)}</option>`).join("");
  if ($("#generatorProfessional")) $("#generatorProfessional").innerHTML = generatorProfiles;

  const currentYear = $("#scheduleYear").value || String(new Date().getFullYear());
  $("#scheduleYear").innerHTML = [2025, 2026, 2027, 2028, 2029].map(item => `<option>${item}</option>`).join("");
  $("#scheduleYear").value = currentYear;
}

function updateSiteSelect(institutionSelect, siteSelect, includeAll = false) {
  if (!institutionSelect || !siteSelect) return;
  const inst = institutionById(institutionSelect.value);
  siteSelect.innerHTML = includeAll ? `<option value="">Todas las sedes</option>` : "";
  siteSelect.innerHTML += (inst?.sites || []).map(site => `<option value="${site.id}">${escapeHtml(site.name)}</option>`).join("");
}

function updateAreaSelect(institutionSelect, siteSelect, areaSelect, includeAll = false) {
  if (!institutionSelect || !siteSelect || !areaSelect) return;
  const instId = institutionSelect.value;
  const siteId = siteSelect.value;
  const areas = [...new Set(state.equipment
    .filter(eq => (!instId || eq.institutionId === instId) && (!siteId || eq.siteId === siteId))
    .map(eq => eq.area)
    .filter(Boolean)
  )].sort((a, b) => a.localeCompare(b, "es"));
  const current = areaSelect.value;
  areaSelect.innerHTML = includeAll ? `<option value="">Todas las áreas</option>` : "";
  areaSelect.innerHTML += areas.map(area => `<option value="${escapeHtml(area)}">${escapeHtml(area)}</option>`).join("");
  if (areas.includes(current)) areaSelect.value = current;
}

function scheduleKey(instId, siteId, area) {
  return [instId || "all", siteId || "all", normalizeText(area || "all")].join("|");
}

function scheduleInstitutionKey(instId) {
  return `institution|${instId || "all"}`;
}

function addMonthsKeepingDay(date, months) {
  const result = new Date(date);
  const day = result.getDate();
  result.setMonth(result.getMonth() + months);
  if (result.getDate() !== day) result.setDate(0);
  return nextWeekday(result);
}

function nextWeekday(date) {
  const result = new Date(date);
  const day = result.getDay();
  if (day === 6) result.setDate(result.getDate() + 2);
  if (day === 0) result.setDate(result.getDate() + 1);
  return result;
}

function weekLabel(date, showYear = false) {
  const week = Math.ceil(date.getDate() / 7);
  const month = date.toLocaleDateString("es-CO", { month: "short" }).replace(".", "");
  return `${week} Sem de ${month}${showYear ? ` ${String(date.getFullYear()).slice(2)}` : ""}`;
}

function applyScheduleControls() {
  if (!$("#scheduleInstitution")) return;
  const instId = $("#scheduleInstitution").value;
  const siteId = $("#scheduleSite").value;
  const area = $("#scheduleArea").value;
  const instSetting = state.scheduleSettings[scheduleInstitutionKey(instId)] || {};
  if ($("#scheduleFormat") && instSetting.format) $("#scheduleFormat").value = instSetting.format;
  if ($("#scheduleAllowCrossYear") && typeof instSetting.allowCrossYear === "boolean") $("#scheduleAllowCrossYear").checked = instSetting.allowCrossYear;
  const areaSetting = state.scheduleSettings[scheduleKey(instId, siteId, area)] || {};
  if ($("#scheduleAreaStart")) $("#scheduleAreaStart").value = areaSetting.startDate || "";
}

function renderInventory() {
  const query = normalizeText($("#inventorySearch").value);
  const instFilter = $("#institutionFilter").value;
  const statusFilter = $("#statusFilter").value;
  const filtered = state.equipment.map(resolvedEquipment).filter(eq => {
    const text = normalizeText(`${eq.name} ${eq.brand} ${eq.model} ${eq.serial} ${eq.area} ${eq.room}`);
    return (!query || text.includes(query)) && (!instFilter || eq.institutionId === instFilter) && (!statusFilter || eq.status === statusFilter);
  });

  $("#inventoryTable").innerHTML = filtered.map(eq => {
    return `<tr>
      <td>${eq.item}</td>
      <td>${equipmentCell(eq)}</td>
      <td>${escapeHtml(eq.brand)}<small>${escapeHtml(eq.model)}</small></td>
      <td>${escapeHtml(eq.area)}<small>${escapeHtml(eq.room)}</small></td>
      <td>${escapeHtml(eq.serial)}</td>
      <td><span class="badge ${statusClass(eq.status)}">${escapeHtml(eq.status)}</span></td>
      <td>${eq.periodicity}</td>
      <td><button class="row-action" data-life-sheet="${eq.id}">Hoja de vida</button><br><button class="row-action" data-edit-equipment="${eq.id}">Editar variables</button></td>
    </tr>`;
  }).join("") || `<tr><td colspan="8" class="empty-state">No hay equipos con ese filtro.</td></tr>`;
  $("#inventoryCount").textContent = `${filtered.length} ${filtered.length === 1 ? "equipo" : "equipos"}`;
}

function getScheduleDates(eq, year) {
  const period = equipmentPeriod(eq);
  const instId = eq.institutionId || $("#scheduleInstitution")?.value || "";
  const siteId = eq.siteId || $("#scheduleSite")?.value || "";
  const setting = state.scheduleSettings[scheduleKey(instId, siteId, eq.area)] || {};
  const start = setting.startDate ? nextWeekday(new Date(`${setting.startDate}T00:00:00`)) : nextWeekday(new Date(Number(year), period === "Semestral" ? 5 : 1, 16));
  const step = period === "Semestral" ? 6 : period === "Anual" ? 12 : 3;
  const count = period === "Semestral" ? 2 : period === "Anual" ? 1 : 4;
  return Array.from({ length: count }, (_, index) => addMonthsKeepingDay(start, step * index));
}

function getUpcomingMaintenances() {
  const now = new Date();
  const limit = new Date();
  limit.setDate(now.getDate() + 30);
  const years = [now.getFullYear(), now.getFullYear() + 1];
  return state.equipment.map(resolvedEquipment)
    .flatMap(equipment => years.flatMap(year => getScheduleDates(equipment, year).map(date => ({ equipment, date }))))
    .filter(item => item.date >= now && item.date <= limit)
    .sort((a, b) => a.date - b.date);
}

function renderSchedule() {
  const instId = $("#scheduleInstitution").value;
  const siteId = $("#scheduleSite").value;
  const year = $("#scheduleYear").value || new Date().getFullYear();
  const areaFilter = $("#scheduleArea")?.value || "";
  const instSetting = state.scheduleSettings[scheduleInstitutionKey(instId)] || {};
  const format = $("#scheduleFormat")?.value || instSetting.format || "week";
  const allowCrossYear = $("#scheduleAllowCrossYear") ? $("#scheduleAllowCrossYear").checked : (instSetting.allowCrossYear ?? true);
  const inst = institutionById(instId);
  const site = siteById(instId, siteId);
  const equipment = state.equipment.map(resolvedEquipment).filter(eq => eq.institutionId === instId && (!siteId || eq.siteId === siteId) && (!areaFilter || eq.area === areaFilter));
  $("#scheduleDocTitle").textContent = inst ? inst.name : "Seleccione una institución";
  $("#scheduleDocMeta").textContent = inst ? `${site?.name || "Todas las sedes"} · ${inst.nit ? `NIT ${inst.nit}` : ""} · ${inst.city || ""}` : "Mantenimiento preventivo de equipos biomédicos";
  $("#scheduleDocDate").textContent = new Date().toLocaleDateString("es-CO");
  $("#scheduleTable").innerHTML = equipment.map(eq => {
    const dates = getScheduleDates(eq, year)
      .filter(date => allowCrossYear || date.getFullYear() === Number(year))
      .map(date => format === "week" ? weekLabel(date, date.getFullYear() !== Number(year)) : date.toLocaleDateString("es-CO", { month: "short", day: "2-digit", year: date.getFullYear() !== Number(year) ? "2-digit" : undefined }))
      .join(" · ");
    return `<tr><td>${eq.item}</td><td><b>${escapeHtml(eq.name)}</b></td><td>${escapeHtml(eq.brand)}<br>${escapeHtml(eq.model)}</td><td>${escapeHtml(eq.serial)}</td><td>${escapeHtml(eq.area)}<br>${escapeHtml(eq.room)}</td><td>${eq.periodicity}</td><td>${dates}</td><td>Mantenimiento preventivo: ajuste, limpieza, revisión y pruebas de funcionamiento.</td></tr>`;
  }).join("") || `<tr><td colspan="8" class="empty-state">Seleccione una institución con equipos registrados.</td></tr>`;
}

function openModal(id) {
  $("#modalBackdrop").hidden = false;
  $$(".modal").forEach(modal => modal.hidden = true);
  $(`#${id}`).hidden = false;
}

function closeModal() {
  $("#modalBackdrop").hidden = true;
  $$(".modal").forEach(modal => modal.hidden = true);
}

function openInstitution() {
  $("#institutionForm").reset();
  openModal("institutionModal");
}

function openSite(institutionId) {
  $("#siteForm").reset();
  $("#siteForm").elements.institutionId.value = institutionId;
  openModal("siteModal");
}

function nextItem(institutionId) {
  return Math.max(0, ...state.equipment.filter(eq => eq.institutionId === institutionId).map(eq => Number(eq.item))) + 1;
}

function openEquipment(eq) {
  const form = $("#equipmentForm");
  form.reset();
  $("#equipmentModalTitle").textContent = eq ? "Editar equipo instalado" : "Registrar equipo instalado";
  const resolved = eq ? resolvedEquipment(eq) : null;
  form.elements.id.value = eq?.id || "";
  if (eq) {
    form.elements.templateId.value = eq.templateId || "";
    form.elements.institutionId.value = eq.institutionId;
    updateSiteSelect($("#equipmentInstitution"), $("#equipmentSite"));
    form.elements.siteId.value = eq.siteId;
    form.elements.item.value = eq.item;
    form.elements.status.value = eq.status;
    form.elements.area.value = eq.area;
    form.elements.room.value = eq.room;
    form.elements.serial.value = eq.serial;
    form.elements.areaChief.value = eq.areaChief || "";
    form.elements.professionalId.value = eq.professionalId || "";
  } else {
    form.elements.templateId.value = state.templates[0]?.id || "";
    form.elements.institutionId.value = state.institutions[0]?.id || "";
    updateSiteSelect($("#equipmentInstitution"), $("#equipmentSite"));
    form.elements.item.value = nextItem(form.elements.institutionId.value);
    form.elements.professionalId.value = state.profiles[0]?.id || "";
  }
  openModal("equipmentModal");
}

function setCheckboxGroup(groupName, values = []) {
  $$(`[data-checkbox-group="${groupName}"] input`).forEach(input => input.checked = values.includes(input.value));
}

function getCheckboxGroup(groupName) {
  return $$(`[data-checkbox-group="${groupName}"] input:checked`).map(input => input.value);
}

function renderAccessoryEditor(accessories = []) {
  const rows = accessories.length ? accessories : structuredCopy(defaultTemplateFields.accessories);
  $("#accessoryEditor").innerHTML = rows.map((accessory, index) => `<div class="accessory-row">
    <input placeholder="Nombre" value="${escapeHtml(accessory.name || "")}" data-accessory="${index}" data-field="name">
    <input placeholder="Marca / N/R" value="${escapeHtml(accessory.brand || "N/R")}" data-accessory="${index}" data-field="brand">
    <input placeholder="Modelo / N/R" value="${escapeHtml(accessory.model || "N/R")}" data-accessory="${index}" data-field="model">
    <input placeholder="Serie / N/R" value="${escapeHtml(accessory.serial || "N/R")}" data-accessory="${index}" data-field="serial">
    <button type="button" class="danger-button compact-button" data-remove-accessory="${index}">×</button>
  </div>`).join("");
}

function getAccessoryRows() {
  const rows = [];
  $$("#accessoryEditor [data-accessory]").forEach(input => {
    const index = Number(input.dataset.accessory);
    rows[index] ||= {};
    rows[index][input.dataset.field] = input.value.trim();
  });
  const cleaned = rows.filter(row => Object.values(row).some(Boolean)).map(row => ({
    name: row.name || "Por registrar",
    brand: row.brand || "N/R",
    model: row.model || "N/R",
    serial: row.serial || "N/R"
  }));
  return cleaned.length ? cleaned : structuredCopy(defaultTemplateFields.accessories);
}

function openTemplate(template) {
  const form = $("#templateForm");
  form.reset();
  pendingTemplateImage = template?.image || "";
  $("#templateModalTitle").textContent = template ? "Editar equipo" : "Agregar equipo";
  const data = template ? createTemplate(template) : createTemplate({ name: "", brand: "", model: "" });
  form.elements.id.value = data.id && template ? data.id : "";
  ["name", "brand", "model", "riskClass", "healthRegistration", "periodicity"].forEach(name => form.elements[name].value = data[name] || "");
  Object.entries(data.technical).forEach(([key, value]) => {
    if (form.elements[key]) form.elements[key].value = value || "";
  });
  form.elements.manual.value = data.support.manual || "No";
  form.elements.plans.value = data.support.plans || "No";
  form.elements.use.value = data.support.use || "Médico";
  form.elements.risk.value = data.support.risk || "Alto";
  setCheckboxGroup("sources", data.technical.sources || []);
  setCheckboxGroup("technology", data.technology || []);
  setCheckboxGroup("biomedicalClass", data.biomedicalClass || []);
  renderAccessoryEditor(data.accessories);
  openModal("templateModal");
}

function openProfile(profile) {
  const form = $("#profileForm");
  form.reset();
  pendingSignatureImage = profile?.signature || "";
  $("#profileModalTitle").textContent = profile ? "Editar perfil" : "Nuevo perfil";
  form.elements.id.value = profile?.id || "";
  form.elements.name.value = profile?.name || "";
  form.elements.role.value = profile?.role || "Profesional biomédico";
  openModal("profileModal");
}

function applyTemplateToInventory(template) {
  state.equipment.forEach(eq => {
    if (eq.templateId === template.id) {
      eq.name = template.name;
      eq.brand = template.brand;
      eq.model = template.model;
      eq.riskClass = template.riskClass;
      eq.healthRegistration = template.healthRegistration;
    }
  });
}

function openLifeSheetByEquipment(id) {
  const source = state.equipment.find(item => item.id === id);
  if (!source) return;
  const eq = resolvedEquipment(source);
  $("#lifeSheet").innerHTML = lifeSheetHtml(eq, { mode: "inventory" });
  openModal("lifeSheetModal");
}

function openLifeSheetByTemplate(id) {
  const template = templateById(id);
  if (!template) return;
  $("#lifeSheet").innerHTML = lifeSheetHtml(templateToSheetEquipment(template), { mode: "template" });
  openModal("lifeSheetModal");
}

function templateToSheetEquipment(template) {
  return {
    id: template.id,
    templateId: template.id,
    institutionId: "",
    siteId: "",
    item: "",
    area: "",
    room: "",
    serial: "",
    status: "",
    professionalId: "",
    areaChief: "",
    name: template.name,
    brand: template.brand,
    model: template.model,
    riskClass: template.riskClass,
    healthRegistration: template.healthRegistration,
    periodicity: equipmentPeriod(template),
    template
  };
}

function companyLogoHtml() {
  return `<div class="life-logo"><div class="brand-mark"><span>e</span><i></i></div><b>electroautomatismos.st</b></div>`;
}

function lifeLogoHtml(eq, mode) {
  if (mode === "template") return companyLogoHtml();
  const inst = institutionById(eq.institutionId);
  if (inst?.logo) return `<div class="life-logo"><img class="life-logo-img" src="${inst.logo}" alt="Logo ${escapeHtml(inst.name)}"></div>`;
  return companyLogoHtml();
}

function checkList(items, selected = []) {
  return items.map(item => `<span class="${selected.includes(item) ? "checked" : ""}">${escapeHtml(item)}</span>`).join("");
}

function lifeField(label, value) {
  return `<div class="life-field"><label>${escapeHtml(label)}</label><b>${escapeHtml(value || "N/R")}</b></div>`;
}

function lifeSheetHtml(eq, { mode = "inventory" } = {}) {
  const template = eq.template || templateById(eq.templateId) || createTemplate(eq);
  const inst = institutionById(eq.institutionId);
  const site = siteById(eq.institutionId, eq.siteId);
  const profile = profileById(eq.professionalId);
  const technical = template.technical || defaultTemplateFields.technical;
  const accessories = (template.accessories?.length ? template.accessories : defaultTemplateFields.accessories).slice(0, 3);
  const headerSubtitle = mode === "template" ? "Plantilla general · electroautomatismos.st" : (inst?.name || "electroautomatismos.st");

  return `<article class="life-sheet-page">
    <div class="life-header">
      ${lifeLogoHtml(eq, mode)}
      <div><h1>HOJA DE VIDA TÉCNICA DE EQUIPO BIOMÉDICO</h1><span>${escapeHtml(headerSubtitle)}</span></div>
      <div><b>FECHA</b><span>${new Date().toLocaleDateString("es-CO")}</span><strong>DOCUMENTO CONTROLADO</strong></div>
    </div>

    <section class="life-section">
      <div class="life-title">1. IDENTIFICACIÓN DEL EQUIPO</div>
      <div class="life-grid cols-4">
        ${lifeField("Nombre del equipo", eq.name)}
        ${lifeField("Marca", eq.brand)}
        ${lifeField("Modelo", eq.model)}
        ${lifeField("Serie / Inventario", mode === "template" ? "" : eq.serial)}
        ${lifeField("Área / centro de costos", mode === "template" ? "" : eq.area)}
        ${lifeField("Sala / ubicación", mode === "template" ? "" : eq.room)}
        ${lifeField("Sede", mode === "template" ? "" : site?.name)}
        ${lifeField("Estado", mode === "template" ? "" : eq.status)}
        ${lifeField("Institución", mode === "template" ? "electroautomatismos.st" : inst?.name)}
        ${lifeField("Clasificación de riesgo INVIMA", eq.riskClass)}
        ${lifeField("Registro sanitario", eq.healthRegistration)}
        ${lifeField("Periodicidad", equipmentPeriod(template))}
      </div>
      ${template.image ? `<div class="life-equipment-image"><span>Imagen de referencia del equipo</span><img src="${template.image}" alt="${escapeHtml(template.name)}"></div>` : ""}
    </section>

    <section class="life-section">
      <div class="life-title">2. REGISTRO TÉCNICO DEL EQUIPO</div>
      <div class="life-tech">
        <div><h3>Fuentes de funcionamiento</h3><div class="check-list">${checkList(["Agua", "Aire", "Gas", "Electricidad", "Vapor", "Derivados del petróleo", "Otros"], technical.sources || [])}</div></div>
        <div class="tech-values">
          <span>□ Voltaje mín.: <b>${escapeHtml(technical.voltageMin)} V</b></span>
          <span>□ Voltaje máx.: <b>${escapeHtml(technical.voltageMax)} V</b></span>
          <span>□ Corriente mín.: <b>${escapeHtml(technical.currentMin)} A</b></span>
          <span>□ Corriente máx.: <b>${escapeHtml(technical.currentMax)} A</b></span>
          <span>□ Potencia: <b>${escapeHtml(technical.power)} W</b></span>
          <span>□ Frecuencia: <b>${escapeHtml(technical.frequency)} Hz</b></span>
          <span>□ Presión: <b>${escapeHtml(technical.pressure)} mmHg</b></span>
          <span>□ Velocidad: <b>${escapeHtml(technical.speed)} m/s</b></span>
          <span>□ Temperatura ambiente: <b>${escapeHtml(technical.temperature)} °C</b></span>
          <span>□ Peso: <b>${escapeHtml(technical.weight)} kg</b></span>
        </div>
      </div>
    </section>

    <section class="life-section">
      <div class="life-title">3. ACCESORIOS / COMPONENTES</div>
      <div class="life-accessory-head"><div>Nombre</div><div>Marca</div><div>Modelo</div><div>Serie / Identificación</div></div>
      <div class="life-accessory-grid">
        ${accessories.map(item => `<div>${escapeHtml(item.name || "Por registrar")}</div><div>${escapeHtml(item.brand || "N/R")}</div><div>${escapeHtml(item.model || "N/R")}</div><div>${escapeHtml(item.serial || "N/R")}</div>`).join("")}
      </div>
    </section>

    <section class="life-section">
      <div class="life-title">4. REGISTRO DE APOYO TÉCNICO</div>
      <div class="life-grid cols-4">
        ${lifeField("Manuales", template.support?.manual)}
        ${lifeField("Planos", template.support?.plans)}
        ${lifeField("Uso", template.support?.use)}
        ${lifeField("Riesgo", template.support?.risk)}
      </div>
    </section>

    <div class="life-two-cols">
      <section class="life-section">
        <div class="life-title">5. CLASE DE TECNOLOGÍA PREDOMINANTE</div>
        <div class="check-list compact">${checkList(["Eléctrico", "Electrónico", "Mecánico", "Hidráulico", "Neumático", "Vapor", "Otro"], template.technology || [])}</div>
      </section>
      <section class="life-section">
        <div class="life-title">6. CLASIFICACIÓN BIOMÉDICA</div>
        <div class="check-list compact">${checkList(["Diagnóstico", "Tratamiento y mantenimiento de la vida", "Rehabilitación", "Prevención", "Análisis de laboratorio"], template.biomedicalClass || [])}</div>
      </section>
    </div>

    <div class="life-sign">
      <div><span>Realizado por:</span>${profile?.signature ? `<img class="signature-img" src="${profile.signature}" alt="Firma">` : ""}<b>${escapeHtml(profile ? `${profile.name} · ${profile.role}` : "Profesional biomédico · electroautomatismos.st")}</b></div>
      <div><span>Jefe de área / centro</span><b>${escapeHtml(eq.areaChief || "")}</b></div>
    </div>
  </article>`;
}

function switchView(view) {
  $$(".view").forEach(item => item.classList.remove("active"));
  $(`#${view}View`)?.classList.add("active");
  $$("#mainNav .nav-item").forEach(item => item.classList.toggle("active", item.dataset.view === view));
  const titles = { dashboard: "Buenos días, equipo", institutions: "Instituciones", inventory: "Inventario biomédico", templates: "Equipos", profiles: "Perfiles profesionales", reports: "Informes", schedules: "Cronogramas" };
  $("#pageTitle").textContent = titles[view] || "Gestión biomédica";
  $("#breadcrumbs").textContent = `Gestión biomédica / ${titles[view] || ""}`;
  $(".sidebar").classList.remove("open");
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2600);
}

async function resizeImage(file, maxWidth, maxHeight, quality = 0.86) {
  if (!file) return "";
  if (!file.type.startsWith("image/")) throw new Error("Seleccione un archivo de imagen");
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const image = await new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = dataUrl;
  });
  const ratio = Math.min(maxWidth / image.width, maxHeight / image.height, 1);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * ratio);
  canvas.height = Math.round(image.height * ratio);
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}

async function parseFileRows(file) {
  const extension = file.name.split(".").pop().toLowerCase();
  if (extension === "csv") {
    const text = await file.text();
    return csvToRows(text);
  }
  if (typeof XLSX === "undefined") throw new Error("La librería Excel no cargó. Use CSV o revise vendor/xlsx.full.min.js.");
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  return XLSX.utils.sheet_to_json(sheet, { defval: "" });
}

function csvToRows(text) {
  const rows = [];
  let current = "";
  let row = [];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];
    if (char === '"' && quoted && next === '"') {
      current += '"';
      i++;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(current);
      current = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") i++;
      row.push(current);
      if (row.some(cell => cell.trim())) rows.push(row);
      row = [];
      current = "";
    } else {
      current += char;
    }
  }
  row.push(current);
  if (row.some(cell => cell.trim())) rows.push(row);
  const headers = rows.shift()?.map(normalizeHeader) || [];
  return rows.map(values => Object.fromEntries(headers.map((header, index) => [header, values[index] || ""])));
}

function normalizeHeader(header) {
  return normalizeText(header).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function rowValue(row, aliases) {
  for (const alias of aliases) {
    const found = Object.keys(row).find(key => normalizeHeader(key) === normalizeHeader(alias));
    if (found && row[found] !== undefined && row[found] !== "") return row[found];
  }
  return "";
}

function mapInventoryRow(row) {
  const name = rowValue(row, ["nombre de equipo", "nombre del equipo", "equipo", "descripcion del equipo"]);
  const brand = rowValue(row, ["marca"]);
  const model = rowValue(row, ["modelo"]);
  const template = findOrCreateTemplate({ name, brand, model });
  return createEquipment({
    templateId: template.id,
    item: rowValue(row, ["item", "ítem"]),
    area: rowValue(row, ["area", "área", "servicio", "centro de costos"]),
    room: rowValue(row, ["sala", "ubicacion", "ubicación"]),
    serial: rowValue(row, ["numero de serie", "número de serie", "serie", "serial", "inventario"]),
    status: rowValue(row, ["estado", "estado del equipo"]) || "Operativo",
    professionalId: state.profiles[0]?.id || ""
  });
}

function mapTemplateRow(row) {
  return createTemplate({
    name: rowValue(row, ["nombre de equipo", "nombre del equipo", "equipo", "descripcion del equipo"]) || "Equipo sin nombre",
    brand: rowValue(row, ["marca"]) || "N/R",
    model: rowValue(row, ["modelo"]) || "N/R",
    riskClass: rowValue(row, ["clasificacion de riesgo", "clasificación de riesgo invima", "riesgo invima"]) || "IIB",
    healthRegistration: rowValue(row, ["registro sanitario", "permiso de comercializacion"]) || "",
    periodicity: rowValue(row, ["periodicidad"]) || "Automática"
  });
}

function findOrCreateTemplate(input) {
  const key = templateKey(input);
  let template = state.templates.find(item => templateKey(item) === key);
  if (!template) {
    template = createTemplate({
      name: input.name || "Equipo sin nombre",
      brand: input.brand || "N/R",
      model: input.model || "N/R"
    });
    state.templates.push(template);
  }
  return template;
}

async function readImportFile(file) {
  try {
    const rows = await parseFileRows(file);
    importedRows = importMode === "templates" ? rows.map(mapTemplateRow) : rows.map(mapInventoryRow);
    $("#confirmImportButton").disabled = !importedRows.length;
    $("#importPreview").innerHTML = `<b>${importedRows.length} registros detectados</b><div class="preview-list">${importedRows.slice(0, 6).map(row => {
      const name = row.name || templateById(row.templateId)?.name || "Equipo";
      const brand = row.brand || templateById(row.templateId)?.brand || "";
      const model = row.model || templateById(row.templateId)?.model || "";
      return `<span>${escapeHtml(name)} · ${escapeHtml(brand)} · ${escapeHtml(model)}</span>`;
    }).join("")}</div>`;
  } catch (error) {
    showToast(error.message);
  }
}

function csvEscape(value) {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

function downloadCsv(filename, rows) {
  const csv = "\uFEFF" + rows.map(row => row.map(csvEscape).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function exportInventoryCsv() {
  const rows = [["Ítem", "Institución", "Sede", "Área", "Sala", "Nombre de equipo", "Marca", "Modelo", "Número de serie", "Estado", "Periodicidad"]];
  state.equipment.map(resolvedEquipment).forEach(eq => {
    rows.push([eq.item, institutionById(eq.institutionId)?.name || "", siteById(eq.institutionId, eq.siteId)?.name || "", eq.area, eq.room, eq.name, eq.brand, eq.model, eq.serial, eq.status, eq.periodicity]);
  });
  downloadCsv(`inventario-biomedico-${today()}.csv`, rows);
}

function exportTemplatesCsv() {
  const rows = [["Nombre de equipo", "Marca", "Modelo", "Clasificación de riesgo INVIMA", "Registro sanitario", "Periodicidad"]];
  state.templates.forEach(template => rows.push([template.name, template.brand, template.model, template.riskClass, template.healthRegistration, equipmentPeriod(template)]));
  downloadCsv(`plantillas-equipos-${today()}.csv`, rows);
}

function openImport(mode = "inventory") {
  importMode = mode;
  importedRows = [];
  $("#excelFile").value = "";
  $("#confirmImportButton").disabled = true;
  $("#importPreview").innerHTML = "";
  $("#importTitle").textContent = mode === "templates" ? "Importar plantillas de equipos" : "Importar inventario desde Excel";
  $("#inventoryImportTargets").hidden = mode === "templates";
  $("#mappingHelpText").textContent = mode === "templates"
    ? "Nombre del equipo · Marca · Modelo · Clasificación de riesgo INVIMA · Registro sanitario · Periodicidad"
    : "Ítem · Área · Sala · Nombre del equipo · Marca · Modelo · Número de serie · Estado del equipo";
  $("#confirmImportButton").textContent = mode === "templates" ? "Importar plantillas" : "Importar equipos";
  openModal("importModal");
}

function deleteSite(payload) {
  const [instId, siteId] = payload.split("|");
  const inst = institutionById(instId);
  const site = siteById(instId, siteId);
  if (!inst || !site) return;
  const equipmentCount = state.equipment.filter(eq => eq.institutionId === instId && eq.siteId === siteId).length;
  const message = equipmentCount
    ? `Esta sede tiene ${equipmentCount} equipos. Si la elimina también se quitarán esos equipos del inventario. ¿Desea continuar?`
    : `¿Eliminar la sede "${site.name}"?`;
  if (!confirm(message)) return;
  inst.sites = inst.sites.filter(item => item.id !== siteId);
  state.equipment = state.equipment.filter(eq => !(eq.institutionId === instId && eq.siteId === siteId));
  saveState();
  showToast("Sede eliminada");
}

function deleteInstitution(id) {
  const inst = institutionById(id);
  if (!inst) return;
  const equipmentCount = state.equipment.filter(eq => eq.institutionId === id).length;
  const reportCount = state.reports.filter(report => report.institutionId === id).length;
  const ok = confirm(`¿Eliminar la institución "${inst.name}"?\n\nTambién se eliminarán ${inst.sites.length} sedes, ${equipmentCount} equipos instalados e ${reportCount} informes asociados. Las plantillas maestras NO se eliminan.`);
  if (!ok) return;
  state.institutions = state.institutions.filter(item => item.id !== id);
  state.equipment = state.equipment.filter(eq => eq.institutionId !== id);
  state.reports = state.reports.filter(report => report.institutionId !== id);
  saveState();
  showToast("Institución eliminada");
}

function getBulkLifeSheets() {
  const source = $("#bulkSource").value;
  if (source === "templates") return state.templates.map(template => lifeSheetHtml(templateToSheetEquipment(template), { mode: "template" }));
  const instId = $("#bulkInstitution").value;
  const siteId = $("#bulkSite").value;
  const area = normalizeText($("#bulkArea").value);
  return state.equipment.map(resolvedEquipment)
    .filter(eq => (!instId || eq.institutionId === instId) && (!siteId || eq.siteId === siteId) && (!area || normalizeText(eq.area).includes(area)))
    .map(eq => lifeSheetHtml(eq, { mode: "inventory" }));
}

function generateBulkLifeSheets() {
  const sheets = getBulkLifeSheets();
  if (!sheets.length) return showToast("No hay hojas de vida para ese filtro");
  $("#bulkPrintArea").innerHTML = sheets.join("");
  closeModal();
  document.body.classList.add("print-bulk");
  setTimeout(() => window.print(), 120);
}

function reportEquipment(report) {
  return resolvedEquipment(state.equipment.find(eq => eq.id === report.equipmentId) || {});
}

function openReportGenerator() {
  $("#generatorDate").value = today();
  $("#generatorReceivedBy").value = "";
  clearCanvas("generatorWorkerCanvas");
  clearCanvas("generatorReceiverCanvas");
  refreshSelectors();
  initSignatureCanvas("generatorWorkerCanvas");
  initSignatureCanvas("generatorReceiverCanvas");
  openModal("reportGeneratorModal");
}

function generateReportsForArea() {
  const instId = $("#generatorInstitution").value;
  const siteId = $("#generatorSite").value;
  const area = $("#generatorArea").value;
  const date = $("#generatorDate").value || today();
  const professionalId = $("#generatorProfessional").value;
  const receivedBy = $("#generatorReceivedBy").value.trim();
  const workerSignature = canvasDataUrl("generatorWorkerCanvas");
  const receiverSignature = canvasDataUrl("generatorReceiverCanvas");
  const equipment = state.equipment.filter(eq => eq.institutionId === instId && eq.siteId === siteId && eq.area === area);
  if (!equipment.length) return showToast("No hay equipos en esa área");
  let reportNumber = nextReportNumber();
  equipment.forEach(eq => {
    state.reports.push(createReport({
      number: reportNumber++,
      equipmentId: eq.id,
      institutionId: instId,
      siteId,
      area,
      date,
      professionalId,
      receivedBy,
      workerSignature,
      receiverSignature,
      status: workerSignature || receiverSignature ? "Al día" : "Pendiente"
    }));
  });
  closeModal();
  saveState();
  showToast(`${equipment.length} informes generados`);
}

function serviceReportHtml(report, editable = false) {
  const eq = reportEquipment(report);
  const inst = institutionById(report.institutionId);
  const site = siteById(report.institutionId, report.siteId);
  const profile = profileById(report.professionalId);
  const date = report.date ? new Date(`${report.date}T00:00:00`) : new Date();
  const check = (value, current) => value === current ? "checked" : "";
  const checked = list => item => (list || []).includes(item) ? "checked" : "";
  const protocol = defaultProtocolItems();
  const field = (name, value, rows = 1) => editable
    ? rows > 1 ? `<textarea data-report-field="${name}">${escapeHtml(value || "")}</textarea>` : `<input data-report-field="${name}" value="${escapeHtml(value || "")}">`
    : escapeHtml(value || "");
  return `<article class="service-report" data-report-id="${report.id}">
    <div class="service-header">
      <div class="service-brand"><strong>ELECTRO</strong><b>AUTOMATISMOS.ST</b><span>NIT: 77176191-4</span></div>
      <div class="service-center">MANTENIMIENTO, VENTA, REPARACIÓN E INSTALACIÓN DE EQUIPOS BIOMÉDICOS Y DE OFICINA, INSUMOS HOSPITALARIOS<br><b>BRINDAMOS ASESORÍA CONTACTO: 301 501 6237</b></div>
      <div class="service-number"><b>INFORME DE SERVICIOS</b><strong>N° ${escapeHtml(report.number)}</strong><table><tr><th>DÍA</th><th>MES</th><th>AÑO</th></tr><tr><td>${date.getDate()}</td><td>${date.getMonth() + 1}</td><td>${String(date.getFullYear()).slice(2)}</td></tr></table></div>
    </div>
    <div class="service-info">
      <div><label>CLIENTE:</label><span>${escapeHtml(inst?.name || "")}</span></div>
      <div><label>CIUDAD/DPTO:</label><span>${escapeHtml(`${inst?.city || ""} - ${inst?.department || ""}`)}</span></div>
      <div><label>EQUIPO:</label><span>${escapeHtml(eq.name || "")}</span><label>MARCA:</label><span>${escapeHtml(eq.brand || "")}</span></div>
      <div><label>MODELO:</label><span>${escapeHtml(eq.model || "")}</span><label>SERIE:</label><span>${escapeHtml(eq.serial || "")}</span></div>
      <div><label>SERVICIO/UBICACIÓN</label><span>${escapeHtml(eq.area || site?.name || "")}</span></div>
    </div>
    <div class="service-row checks"><b>TIPO DE SERVICIO</b>${["Preventivo", "Correctivo", "Garantía", "Otro"].map(item => `<label>${item}<input type="radio" name="serviceType-${report.id}" value="${item}" ${check(item, report.serviceType)} ${editable ? "" : "disabled"}></label>`).join("")}<span>CUAL ${field("otherService", report.otherService)}</span></div>
    <div class="service-box">
      <h3>INSPECCIÓN INICIAL DEL EQUIPO</h3>
      <div class="service-three">
        <div>${["Buen estado", "Regular estado", "Mal estado"].map(item => `<label>${item}<input type="radio" name="initialState-${report.id}" value="${item}" ${check(item, report.initialState)} ${editable ? "" : "disabled"}></label>`).join("")}</div>
        <div>${["Deterioro físico", "Mal funcionamiento", "Fuera de servicio"].map(item => `<label>${item}<input type="checkbox" value="${item}" data-report-list="initialDetails" ${checked(report.initialDetails)(item)} ${editable ? "" : "disabled"}></label>`).join("")}</div>
        <div><b>ACCESORIOS</b>${["Buen estado", "Regular estado", "Mal estado"].map(item => `<label>${item}<input type="radio" name="accessoryState-${report.id}" value="${item}" ${check(item, report.accessoryState)} ${editable ? "" : "disabled"}></label>`).join("")}</div>
      </div>
    </div>
    <div class="service-box protocol-box"><h3>PROTOCOLO DE MANTENIMIENTO</h3>${protocol.map(item => `<label>${escapeHtml(item)}<input type="checkbox" value="${escapeHtml(item)}" data-report-list="protocol" ${checked(report.protocol)(item)} ${editable ? "" : "disabled"}></label>`).join("")}</div>
    <div class="service-box observations"><h3>OBSERVACIONES Y REPUESTOS / ACCESORIOS</h3>${field("observations", report.observations, 3)}</div>
    <div class="service-footer">
      <div><label>TRABAJO REALIZADO POR:</label><span>${escapeHtml(profile?.name || "")}</span>${report.workerSignature ? `<img src="${report.workerSignature}" alt="Firma">` : ""}</div>
      <div><label>RECIBIDO A SATISFACCIÓN:</label><span>${field("receivedBy", report.receivedBy)}</span>${report.receiverSignature ? `<img src="${report.receiverSignature}" alt="Firma recibido">` : ""}</div>
      <div><label>CARGO:</label><span>${escapeHtml(profile?.role || "")}</span></div>
    </div>
  </article>`;
}

function openReport(id) {
  currentReportId = id;
  const report = state.reports.find(item => item.id === id);
  if (!report) return;
  $("#reportEditor").innerHTML = serviceReportHtml(report, true);
  openModal("reportModal");
}

function saveCurrentReport() {
  const report = state.reports.find(item => item.id === currentReportId);
  const root = $("#reportEditor .service-report");
  if (!report || !root) return;
  $$("[data-report-field]", root).forEach(input => report[input.dataset.reportField] = input.value);
  report.serviceType = $(`input[name="serviceType-${report.id}"]:checked`, root)?.value || report.serviceType;
  report.initialState = $(`input[name="initialState-${report.id}"]:checked`, root)?.value || report.initialState;
  report.accessoryState = $(`input[name="accessoryState-${report.id}"]:checked`, root)?.value || report.accessoryState;
  report.initialDetails = $$('input[data-report-list="initialDetails"]:checked', root).map(input => input.value);
  report.protocol = $$('input[data-report-list="protocol"]:checked', root).map(input => input.value);
  report.status = (report.workerSignature || report.receiverSignature || report.observations || report.receivedBy) ? "Al día" : "Pendiente";
  saveState();
  showToast("Informe guardado");
}

function printReports(ids = null) {
  const selected = ids ? state.reports.filter(report => ids.includes(report.id)) : state.reports.filter(report => {
    const instId = $("#reportInstitution")?.value || "";
    const siteId = $("#reportSite")?.value || "";
    const area = normalizeText($("#reportAreaFilter")?.value || "");
    const month = $("#reportMonthFilter")?.value || "";
    return (!instId || report.institutionId === instId) && (!siteId || report.siteId === siteId) && (!area || normalizeText(report.area).includes(area)) && (!month || String(report.date || "").startsWith(month));
  });
  if (!selected.length) return showToast("No hay informes para imprimir");
  $("#reportsPrintArea").innerHTML = selected.map(report => serviceReportHtml(report, false)).join("");
  closeModal();
  document.body.classList.add("print-reports");
  setTimeout(() => window.print(), 120);
}

function initSignatureCanvas(id) {
  const canvas = $(`#${id}`);
  if (!canvas || canvas.dataset.ready) return;
  canvas.dataset.ready = "1";
  const ctx = canvas.getContext("2d");
  let drawing = false;
  const point = event => {
    const rect = canvas.getBoundingClientRect();
    const touch = event.touches?.[0];
    return { x: (touch?.clientX ?? event.clientX) - rect.left, y: (touch?.clientY ?? event.clientY) - rect.top };
  };
  const start = event => { event.preventDefault(); drawing = true; const p = point(event); ctx.beginPath(); ctx.moveTo(p.x, p.y); };
  const move = event => { if (!drawing) return; event.preventDefault(); const p = point(event); ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.strokeStyle = "#111"; ctx.lineTo(p.x, p.y); ctx.stroke(); };
  const end = () => { drawing = false; };
  canvas.addEventListener("mousedown", start);
  canvas.addEventListener("mousemove", move);
  window.addEventListener("mouseup", end);
  canvas.addEventListener("touchstart", start, { passive: false });
  canvas.addEventListener("touchmove", move, { passive: false });
  canvas.addEventListener("touchend", end);
}

function clearCanvas(id) {
  const canvas = $(`#${id}`);
  if (!canvas) return;
  canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
}

function canvasDataUrl(id) {
  const canvas = $(`#${id}`);
  if (!canvas) return "";
  const blank = document.createElement("canvas");
  blank.width = canvas.width;
  blank.height = canvas.height;
  return canvas.toDataURL() === blank.toDataURL() ? "" : canvas.toDataURL("image/png");
}

document.addEventListener("click", event => {
  if (event.target.matches(".modal-close")) closeModal();
  const view = event.target.closest("[data-view]")?.dataset.view || event.target.closest("[data-view-link]")?.dataset.viewLink;
  if (view) switchView(view);
  const action = event.target.closest("[data-action]")?.dataset.action;
  if (action === "open-institution") openInstitution();
  if (action === "open-equipment") openEquipment();
  if (action === "open-template") openTemplate();
  if (action === "open-profile") openProfile();
  if (action === "open-import") openImport("inventory");
  if (action === "open-template-import") openImport("templates");
  if (action === "open-bulk-life-sheets") openModal("bulkLifeSheetModal");
  if (action === "open-report-generator") openReportGenerator();
  if (action === "print-reports") printReports();

  const addSite = event.target.closest("[data-add-site]")?.dataset.addSite;
  if (addSite) openSite(addSite);

  const deleteSiteId = event.target.closest("[data-delete-site]")?.dataset.deleteSite;
  if (deleteSiteId) deleteSite(deleteSiteId);

  const deleteInstitutionId = event.target.closest("[data-delete-institution]")?.dataset.deleteInstitution;
  if (deleteInstitutionId) deleteInstitution(deleteInstitutionId);

  const uploadLogo = event.target.closest("[data-upload-logo]")?.dataset.uploadLogo;
  if (uploadLogo) {
    logoTargetInstitutionId = uploadLogo;
    $("#institutionLogoInput").click();
  }

  const deleteLogo = event.target.closest("[data-delete-logo]")?.dataset.deleteLogo;
  if (deleteLogo && confirm("¿Eliminar el logo de esta institución?")) {
    institutionById(deleteLogo).logo = "";
    saveState();
    showToast("Logo eliminado");
  }

  const editEquipment = event.target.closest("[data-edit-equipment]")?.dataset.editEquipment;
  if (editEquipment) openEquipment(state.equipment.find(eq => eq.id === editEquipment));

  const lifeSheet = event.target.closest("[data-life-sheet]")?.dataset.lifeSheet;
  if (lifeSheet) openLifeSheetByEquipment(lifeSheet);

  const editTemplate = event.target.closest("[data-edit-template]")?.dataset.editTemplate;
  if (editTemplate) openTemplate(templateById(editTemplate));

  const templateSheet = event.target.closest("[data-template-sheet]")?.dataset.templateSheet;
  if (templateSheet) openLifeSheetByTemplate(templateSheet);

  const editProfile = event.target.closest("[data-edit-profile]")?.dataset.editProfile;
  if (editProfile) openProfile(profileById(editProfile));

  const deleteProfile = event.target.closest("[data-delete-profile]")?.dataset.deleteProfile;
  if (deleteProfile && confirm("¿Eliminar este perfil profesional?")) {
    state.profiles = state.profiles.filter(profile => profile.id !== deleteProfile);
    state.equipment.forEach(eq => { if (eq.professionalId === deleteProfile) eq.professionalId = ""; });
    saveState();
  }

  const editReport = event.target.closest("[data-edit-report]")?.dataset.editReport;
  if (editReport) openReport(editReport);

  const printOneReport = event.target.closest("[data-print-one-report]")?.dataset.printOneReport;
  if (printOneReport) printReports([printOneReport]);

  const deleteReport = event.target.closest("[data-delete-report]")?.dataset.deleteReport;
  if (deleteReport && confirm("¿Eliminar este informe de servicio?")) {
    state.reports = state.reports.filter(report => report.id !== deleteReport);
    saveState();
    showToast("Informe eliminado");
  }

  const clearCanvasId = event.target.closest("[data-clear-canvas]")?.dataset.clearCanvas;
  if (clearCanvasId) clearCanvas(clearCanvasId);

  const removeAccessory = event.target.closest("[data-remove-accessory]")?.dataset.removeAccessory;
  if (removeAccessory !== undefined) {
    event.target.closest(".accessory-row")?.remove();
    $$("#accessoryEditor .accessory-row").forEach((row, index) => {
      $$("[data-accessory]", row).forEach(input => input.dataset.accessory = index);
      $("[data-remove-accessory]", row).dataset.removeAccessory = index;
    });
  }
});

$("#menuButton").addEventListener("click", () => $(".sidebar").classList.toggle("open"));
$("#inventorySearch").addEventListener("input", renderInventory);
$("#institutionFilter").addEventListener("change", renderInventory);
$("#statusFilter").addEventListener("change", renderInventory);
$("#templateSearch").addEventListener("input", renderTemplates);
$("#equipmentInstitution").addEventListener("change", () => { updateSiteSelect($("#equipmentInstitution"), $("#equipmentSite")); $("#equipmentForm").elements.item.value = nextItem($("#equipmentInstitution").value); });
$("#importInstitution").addEventListener("change", () => updateSiteSelect($("#importInstitution"), $("#importSite")));
$("#bulkInstitution").addEventListener("change", () => updateSiteSelect($("#bulkInstitution"), $("#bulkSite"), true));
$("#scheduleInstitution").addEventListener("change", () => { updateSiteSelect($("#scheduleInstitution"), $("#scheduleSite"), true); updateAreaSelect($("#scheduleInstitution"), $("#scheduleSite"), $("#scheduleArea"), true); applyScheduleControls(); renderSchedule(); });
$("#scheduleSite").addEventListener("change", () => { updateAreaSelect($("#scheduleInstitution"), $("#scheduleSite"), $("#scheduleArea"), true); applyScheduleControls(); renderSchedule(); });
$("#scheduleArea").addEventListener("change", () => { applyScheduleControls(); renderSchedule(); });
$("#scheduleFormat").addEventListener("change", renderSchedule);
$("#scheduleAllowCrossYear").addEventListener("change", renderSchedule);
$("#scheduleYear").addEventListener("change", renderSchedule);
$("#generateScheduleButton").addEventListener("click", () => {
  const instId = $("#scheduleInstitution").value;
  const siteId = $("#scheduleSite").value;
  const area = $("#scheduleArea").value;
  const startDate = $("#scheduleAreaStart").value;
  if (instId && area && startDate) state.scheduleSettings[scheduleKey(instId, siteId, area)] = { startDate };
  if (instId) state.scheduleSettings[scheduleInstitutionKey(instId)] = { format: $("#scheduleFormat").value, allowCrossYear: $("#scheduleAllowCrossYear").checked };
  saveState();
  renderSchedule();
  showToast("Cronograma actualizado");
});
$("#exportCsvButton").addEventListener("click", exportInventoryCsv);
$("#exportTemplatesCsvButton").addEventListener("click", exportTemplatesCsv);
$("#generateBulkLifeSheetsButton").addEventListener("click", generateBulkLifeSheets);
$("#reportInstitution").addEventListener("change", () => { updateSiteSelect($("#reportInstitution"), $("#reportSite"), true); renderReports(); });
$("#reportSite").addEventListener("change", renderReports);
$("#reportAreaFilter").addEventListener("input", renderReports);
$("#reportMonthFilter").addEventListener("change", renderReports);
$("#filterReportsButton").addEventListener("click", renderReports);
$("#generatorInstitution").addEventListener("change", () => { updateSiteSelect($("#generatorInstitution"), $("#generatorSite")); updateAreaSelect($("#generatorInstitution"), $("#generatorSite"), $("#generatorArea")); });
$("#generatorSite").addEventListener("change", () => updateAreaSelect($("#generatorInstitution"), $("#generatorSite"), $("#generatorArea")));
$("#generateReportsButton").addEventListener("click", generateReportsForArea);
$("#saveReportButton").addEventListener("click", saveCurrentReport);
$("#printReportButton").addEventListener("click", () => currentReportId && printReports([currentReportId]));

$("#globalSearch").addEventListener("keydown", event => {
  if (event.key === "Enter") {
    $("#inventorySearch").value = event.target.value;
    switchView("inventory");
    renderInventory();
  }
});

$("#institutionForm").addEventListener("submit", event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  state.institutions.push({
    id: uid("inst"),
    name: data.name,
    nit: data.nit,
    code: data.code,
    address: data.address,
    city: data.city,
    department: data.department,
    logo: "",
    sites: [{ id: uid("site"), name: data.siteName, type: "Sede principal", city: data.city, address: data.address }]
  });
  event.currentTarget.reset();
  closeModal();
  saveState();
  showToast("Institución creada correctamente");
});

$("#siteForm").addEventListener("submit", event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  institutionById(data.institutionId)?.sites.push({ id: uid("site"), name: data.name, type: data.type, city: data.city, address: data.address });
  closeModal();
  saveState();
  showToast("Sede agregada correctamente");
});

$("#equipmentForm").addEventListener("submit", event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  const existing = state.equipment.find(eq => eq.id === data.id);
  const payload = createEquipment(data);
  if (existing) Object.assign(existing, payload, { id: existing.id, createdAt: existing.createdAt });
  else state.equipment.push(payload);
  closeModal();
  saveState();
  showToast(existing ? "Equipo instalado actualizado" : "Equipo instalado registrado");
});

$("#templateForm").addEventListener("submit", event => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  const existing = state.templates.find(template => template.id === data.id);
  const template = createTemplate({
    ...data,
    id: existing?.id || data.id || uid("tpl"),
    image: pendingTemplateImage,
    technical: {
      sources: getCheckboxGroup("sources"),
      voltageMin: data.voltageMin,
      voltageMax: data.voltageMax,
      currentMin: data.currentMin,
      currentMax: data.currentMax,
      power: data.power,
      frequency: data.frequency,
      pressure: data.pressure,
      speed: data.speed,
      temperature: data.temperature,
      weight: data.weight
    },
    accessories: getAccessoryRows(),
    support: { manual: data.manual, plans: data.plans, use: data.use, risk: data.risk },
    technology: getCheckboxGroup("technology"),
    biomedicalClass: getCheckboxGroup("biomedicalClass")
  });
  if (existing) Object.assign(existing, template);
  else state.templates.push(template);
  applyTemplateToInventory(template);
  closeModal();
  saveState();
  showToast(existing ? "Plantilla actualizada y aplicada al inventario" : "Plantilla creada");
});

$("#profileForm").addEventListener("submit", event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  const existing = state.profiles.find(profile => profile.id === data.id);
  const profile = { id: existing?.id || data.id || uid("prof"), name: data.name, role: data.role, signature: pendingSignatureImage };
  if (existing) Object.assign(existing, profile);
  else state.profiles.push(profile);
  closeModal();
  saveState();
  showToast(existing ? "Perfil actualizado" : "Perfil creado");
});

$("#institutionLogoInput").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file || !logoTargetInstitutionId) return;
  try {
    institutionById(logoTargetInstitutionId).logo = await resizeImage(file, 260, 130, 0.88);
    saveState();
    showToast("Logo cargado");
  } catch (error) {
    showToast(error.message);
  } finally {
    event.target.value = "";
    logoTargetInstitutionId = null;
  }
});

$("#templateImageFile").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    pendingTemplateImage = await resizeImage(file, 380, 260, 0.86);
    showToast("Imagen de referencia cargada");
  } catch (error) {
    showToast(error.message);
  }
});

$("#signatureFile").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    pendingSignatureImage = await resizeImage(file, 420, 140, 0.9);
    showToast("Firma cargada");
  } catch (error) {
    showToast(error.message);
  }
});

$("#addAccessoryButton").addEventListener("click", () => {
  const index = $$("#accessoryEditor .accessory-row").length;
  $("#accessoryEditor").insertAdjacentHTML("beforeend", `<div class="accessory-row">
    <input placeholder="Nombre" data-accessory="${index}" data-field="name">
    <input placeholder="Marca / N/R" value="N/R" data-accessory="${index}" data-field="brand">
    <input placeholder="Modelo / N/R" value="N/R" data-accessory="${index}" data-field="model">
    <input placeholder="Serie / N/R" value="N/R" data-accessory="${index}" data-field="serial">
    <button type="button" class="danger-button compact-button" data-remove-accessory="${index}">×</button>
  </div>`);
});

const dropZone = $("#dropZone");
["dragenter", "dragover"].forEach(type => dropZone.addEventListener(type, event => { event.preventDefault(); dropZone.classList.add("dragover"); }));
["dragleave", "drop"].forEach(type => dropZone.addEventListener(type, event => { event.preventDefault(); dropZone.classList.remove("dragover"); }));
dropZone.addEventListener("drop", event => { if (event.dataTransfer.files[0]) readImportFile(event.dataTransfer.files[0]); });
$("#excelFile").addEventListener("change", event => { if (event.target.files[0]) readImportFile(event.target.files[0]); });
$("#confirmImportButton").addEventListener("click", () => {
  if (importMode === "templates") {
    importedRows.forEach(template => {
      const existing = state.templates.find(item => templateKey(item) === templateKey(template));
      if (existing) Object.assign(existing, { ...existing, ...template, id: existing.id });
      else state.templates.push(template);
    });
    closeModal();
    saveState();
    return showToast(`${importedRows.length} plantillas importadas`);
  }
  const institutionId = $("#importInstitution").value;
  const siteId = $("#importSite").value;
  if (!institutionId || !siteId) return showToast("Seleccione una institución y una sede");
  let next = nextItem(institutionId);
  const newEquipment = importedRows.map(row => createEquipment({ ...row, item: row.item || next++, institutionId, siteId }));
  state.equipment.push(...newEquipment);
  closeModal();
  saveState();
  showToast(`${newEquipment.length} equipos importados correctamente`);
});

$("#printLifeSheetButton").addEventListener("click", () => window.print());
$("#printScheduleButton").addEventListener("click", () => {
  document.body.classList.add("print-schedule");
  window.print();
  setTimeout(() => document.body.classList.remove("print-schedule"), 500);
});

$("#logoutButton")?.addEventListener("click", async () => {
  await fetch("/auth/logout", { method: "POST" }).catch(() => {});
  window.location.href = "/login";
});

window.addEventListener("afterprint", () => {
  document.body.classList.remove("print-schedule");
  document.body.classList.remove("print-bulk");
  document.body.classList.remove("print-reports");
  $("#bulkPrintArea").innerHTML = "";
  $("#reportsPrintArea").innerHTML = "";
});

renderAll();
loadStateFromServer();
